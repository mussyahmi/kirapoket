import KiraCore
import SwiftUI

private let saveFailed = "Couldn't save the category. Nothing was changed. Check your connection and try again."

// ── Item detail ────────────────────────────────────────────────────────────

/// An item's detail sheet, as the website's preview dialog and
/// `docs/ui-patterns.md`'s Detail sheet: identity, the budget fact, due day,
/// note and links; Transactions solid with Edit beside it; Archive and Delete
/// set apart below as labelled tertiary text. Android's ItemSheet.
struct CategoryItemSheet: View {
    let item: KiraCore.Category
    let color: Color
    let cycle: CycleRange
    let spent: Double
    let onTransactions: () -> Void
    let onEdit: () -> Void
    let onArchive: () -> Void
    let onDelete: () -> Void
    private let space = KiraTheme.spacing

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                HStack(spacing: space.md) {
                    Circle().fill(color).frame(width: 10, height: 10)
                        .frame(width: 32, height: 32)
                        .background(color.opacity(0.14), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
                    Text(item.name).font(KiraTheme.font("base", .medium))
                }
                CategoryDetailRows(item: item, cycle: cycle, spent: spent)
                VStack(alignment: .leading, spacing: space.lg) {
                    HStack(spacing: space.sm) {
                        Button(action: onTransactions) {
                            Label("Transactions", systemImage: "list.bullet").font(KiraTheme.font("sm", .semibold))
                                .foregroundStyle(KiraTheme.color("primary-foreground"))
                                .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                        }
                        .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(KiraTheme.color("primary"))
                        OutlineButton(label: "Edit", symbol: "pencil", action: onEdit)
                    }
                    Divider()
                    HStack {
                        // Muted until pressed, a tier below the actions; the
                        // red is kept for the confirm step.
                        Button(action: onArchive) {
                            Label(item.archived ? "Unarchive" : "Archive",
                                  systemImage: item.archived ? "arrow.uturn.backward" : "archivebox")
                                .font(KiraTheme.font("sm", .medium)).frame(minHeight: KiraTheme.touchTarget)
                        }
                        Spacer()
                        Button(action: onDelete) {
                            Label("Delete", systemImage: "trash").font(KiraTheme.font("sm", .medium))
                                .frame(minHeight: KiraTheme.touchTarget)
                        }
                    }
                    .buttonStyle(.plain).muted()
                }
            }
            .padding(space.xl)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .presentationDetents([.medium, .large])
        .frostedSheet()
        .presentationDragIndicator(.visible)
    }
}

/// The website's CategoryDetailRows: what is left leads; spent is the line under the meter.
private struct CategoryDetailRows: View {
    let item: KiraCore.Category
    let cycle: CycleRange
    let spent: Double
    @Environment(\.openURL) private var openURL
    private let space = KiraTheme.spacing

    private enum Standing { case none, exact, over, low, under }

    var body: some View {
        let hasBudget = item.budget != nil
        let total = hasBudget ? effectiveCatBudget(item, cycle) : 0
        let remaining = total - spent
        let state: Standing = !hasBudget || total <= 0 ? .none
            : abs(remaining) < 0.005 ? .exact
            : remaining < 0 ? .over
            : spent / total >= runningLow ? .low : .under
        VStack(alignment: .leading, spacing: space.md) {
            SheetPanel {
                HStack(alignment: .bottom) {
                    VStack(alignment: .leading, spacing: 2) {
                        SheetCaps(state == .none ? "Spent" : state == .over ? "Over by" : "Left")
                        Text(formatRinggit(state == .none ? spent : state == .exact ? 0 : abs(remaining)))
                            .font(KiraTheme.font("2xl", .bold))
                            .foregroundStyle(state == .over ? KiraTheme.color("danger")
                                : state == .low ? KiraTheme.color("warning-strong")
                                : state == .under ? KiraTheme.color("success") : KiraTheme.color("foreground"))
                    }
                    Spacer()
                    if hasBudget {
                        VStack(alignment: .trailing, spacing: 2) {
                            Text("of").font(KiraTheme.font("xs")).muted()
                            Text(formatRinggit(total)).font(KiraTheme.font("sm", .semibold))
                            if item.budgetType == .daily {
                                Text("\(formatRinggit(item.budget ?? 0))/day × \(dailyBudgetDays(item, cycle)) days")
                                    .font(KiraTheme.font("xs")).muted()
                            }
                        }
                    }
                }
                if state != .none {
                    if let view = spendMeterView(spent: spent, total: total, remaining: remaining) {
                        GeometryReader { geo in
                            Capsule().fill(KiraTheme.color("muted"))
                                .overlay(alignment: .leading) {
                                    Capsule().fill(state == .over ? KiraTheme.color("danger")
                                        : state == .exact || state == .low ? KiraTheme.color("warning") : KiraTheme.color("success"))
                                        .frame(width: geo.size.width * min(max(view.fill / 100, 0), 1))
                                }
                        }
                        .frame(height: 8)
                    }
                    Text(state == .exact ? "\(formatRinggit(spent)) spent, exactly on budget" : "\(formatRinggit(spent)) spent this cycle")
                        .font(KiraTheme.font("xs", .medium))
                        .foregroundStyle(state == .over ? KiraTheme.color("danger")
                            : state == .exact ? KiraTheme.color("warning-strong") : KiraTheme.color("muted-foreground"))
                }
            }
            if let day = item.dueDay {
                HStack {
                    Text("Due").muted()
                    Spacer()
                    Text("Day \(day) each month").fontWeight(.medium)
                }
                .font(KiraTheme.font("xs"))
                .padding(.horizontal, space.xs)
            }
            if let note = item.note, !note.trimmingCharacters(in: .whitespaces).isEmpty {
                SheetPanel(spacing: space.xs) {
                    SheetCaps("Note")
                    Text(note).font(KiraTheme.font("sm"))
                }
            }
            if let links = item.links, !links.isEmpty {
                SheetPanel(spacing: space.sm) {
                    SheetCaps("Links")
                    ForEach(links, id: \.self) { link in
                        Button(link) { if let url = URL(string: link) { openURL(url) } }
                            .font(KiraTheme.font("sm")).lineLimit(1).truncationMode(.middle)
                            .foregroundStyle(KiraTheme.color("primary"))
                            .buttonStyle(.plain)
                    }
                }
            }
        }
    }
}

struct SheetPanel<Content: View>: View {
    var spacing: CGFloat = KiraTheme.spacing.md
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: spacing) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, KiraTheme.spacing.lg).padding(.vertical, KiraTheme.spacing.md)
            .background(KiraTheme.color("muted").opacity(0.5), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
    }
}

struct SheetCaps: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text.uppercased()).font(KiraTheme.font("xs", .semibold)).tracking(0.4).muted()
    }
}

struct OutlineButton: View {
    let label: String
    var symbol: String? = nil
    var danger = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Group {
                if let symbol { Label(label, systemImage: symbol) } else { Text(label) }
            }
            .font(KiraTheme.font("sm", .medium))
            .foregroundStyle(KiraTheme.color("foreground"))
            .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
            .overlay(Capsule().strokeBorder(KiraTheme.color("border")))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

struct SolidButton: View {
    let label: String
    var destructive = false
    var enabled = true
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(label).font(KiraTheme.font("sm", .semibold))
                .foregroundStyle(destructive ? .white : KiraTheme.color("primary-foreground"))
                .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .tint(destructive ? KiraTheme.color("destructive") : KiraTheme.color("primary"))
        .disabled(!enabled)
    }
}

// ── Add and edit ───────────────────────────────────────────────────────────

/// The website's add/edit dialog, as a sheet: Name for every level, Type for a
/// new root, and for an item its budget, due day, note and links. Checked and
/// written by KiraCore's CategoryRules. Android's CategoryFormSheet.
struct CategoryFormSheet: View {
    let request: CategoryFormRequest
    let cycle: CycleRange
    let onCancel: () -> Void
    /// Writes the form; throws when the write fails, so the sheet stays open.
    let onSave: (CategoryForm, String?) async throws -> Void

    @State private var form: CategoryForm
    @State private var type: String?
    @State private var saving = false
    @State private var error: String?
    private let space = KiraTheme.spacing

    init(request: CategoryFormRequest, cycle: CycleRange, onCancel: @escaping () -> Void,
         onSave: @escaping (CategoryForm, String?) async throws -> Void) {
        self.request = request; self.cycle = cycle; self.onCancel = onCancel; self.onSave = onSave
        _type = State(initialValue: request.type)
        _form = State(initialValue: request.editing.map { c in
            CategoryForm(name: c.name, budgetType: c.budgetType == .daily ? "daily" : "cycle",
                         budget: c.budget.map(plainAmount) ?? "", budgetWeekdays: initialWeekdays(c),
                         dueDay: c.dueDay.map(String.init) ?? "", note: c.note ?? "",
                         links: c.links ?? [], color: c.color ?? "")
        } ?? CategoryForm())
    }

    private var title: String {
        switch (request.editing?.level, request.level) {
        case (2, _): "Edit subcategory"
        case (3, _): "Edit item"
        case (.some, _): "Edit category"
        case (nil, 1): "Add L1 Category"
        case (nil, 2): "Add subcategory"
        default: "Add item"
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                Text(title).font(KiraTheme.font("base", .medium))
                Field("Name") {
                    TextField("e.g. Groceries", text: $form.name).fieldBox()
                        .disabled(request.editing?.level == 1)
                }
                if request.level == 1 && request.editing == nil {
                    Field("Type") {
                        PillSegmented("Type", options: [("needs", "Needs"), ("wants", "Wants"), ("savings", "Savings")],
                                      selected: type ?? "needs") { type = $0 }
                    }
                }
                if request.level == 3 { itemFields }
                if let error {
                    Text(error).font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
                }
                VStack(spacing: space.sm) {
                    SolidButton(label: saving ? "Saving..." : request.editing != nil ? "Save" : "Add", enabled: !saving) { save() }
                    OutlineButton(label: "Cancel", action: onCancel).disabled(saving)
                }
            }
            .padding(space.xl)
        }
        .scrollDismissesKeyboard(.interactively)
        .foregroundStyle(KiraTheme.color("foreground"))
        .presentationDetents([.large])
        .frostedSheet()
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(saving)
    }

    @ViewBuilder private var itemFields: some View {
        Field("Budget (optional)") {
            PillSegmented("Budget", options: [("cycle", "Whole cycle"), ("daily", "Per day")],
                          selected: form.budgetType) { form.budgetType = $0 }
            Hint(form.budgetType == "cycle" ? "One amount for the whole cycle, like RM400 for groceries."
                 : "An amount for each day you pick, like RM15 for lunch on workdays.")
        }
        Field(form.budgetType == "cycle" ? "Amount (RM)" : "Amount / day (RM)") {
            TextField("0.00", text: $form.budget).keyboardType(.decimalPad).fieldBox()
        }
        if form.budgetType == "daily" {
            WeekdayPicker(value: $form.budgetWeekdays,
                          amount: Double(form.budget.trimmingCharacters(in: .whitespaces)) ?? 0, cycle: cycle)
        }
        Field("Due day (optional)") {
            TextField("e.g. 15", text: $form.dueDay).keyboardType(.numberPad).fieldBox()
            Hint("For bills that come round every month, like a loan or a utility. KiraPoket works out whether it has been paid from what you spend in this category"
                 + (!form.budget.trimmingCharacters(in: .whitespaces).isEmpty && form.budgetType == "cycle"
                    ? ", counting it settled once the budget amount is reached."
                    : ". Set a budget too and it can tell part paid from paid."))
        }
        Field("Note (optional)") {
            TextField("Add a note...", text: $form.note, axis: .vertical).lineLimit(3...)
                .padding(.vertical, KiraTheme.spacing.sm).fieldBox()
        }
        Field("Links (optional)") {
            ForEach(form.links.indices, id: \.self) { i in
                HStack(spacing: 0) {
                    TextField("https://...", text: Binding(get: { form.links.indices.contains(i) ? form.links[i] : "" },
                                                          set: { if form.links.indices.contains(i) { form.links[i] = $0 } }))
                        .keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .fieldBox()
                    Button { form.links.remove(at: i) } label: {
                        Image(systemName: "trash").font(.system(size: 14)).muted()
                            .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Remove link")
                }
            }
            OutlineButton(label: "Add link", symbol: "plus") { form.links.append("") }
        }
    }

    private func save() {
        if let problem = validateCategoryForm(form) { error = problem; return }
        error = nil
        saving = true
        Task {
            do { try await onSave(form, type) } catch { self.error = saveFailed }
            saving = false
        }
    }
}

/// A typed amount shown back as the website shows it: 400, not 400.0.
func plainAmount(_ n: Double) -> String {
    n.rounded() == n && abs(n) < 1e15 ? String(Int64(n)) : String(n)
}

struct Field<Content: View>: View {
    let label: String
    @ViewBuilder let content: Content
    init(_ label: String, @ViewBuilder content: () -> Content) { self.label = label; self.content = content() }

    var body: some View {
        VStack(alignment: .leading, spacing: KiraTheme.spacing.sm) {
            Text(label).font(KiraTheme.font("sm", .medium))
            content
        }
    }
}

private struct Hint: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(KiraTheme.font("xs")).muted() }
}

/// The website's WeekdayPicker: presets, the seven days, and this cycle's count and total.
private struct WeekdayPicker: View {
    @Binding var value: [Int]
    let amount: Double
    let cycle: CycleRange
    private let space = KiraTheme.spacing
    private static let days = [(1, "Mon"), (2, "Tue"), (3, "Wed"), (4, "Thu"), (5, "Fri"), (6, "Sat"), (0, "Sun")]
    private static let presets = [("Every day", [0, 1, 2, 3, 4, 5, 6]), ("Weekdays", [1, 2, 3, 4, 5]), ("Weekends", [0, 6])]

    var body: some View {
        VStack(alignment: .leading, spacing: space.md) {
            ViewThatFits(in: .horizontal) {
                HStack { heading; Spacer(); presetRow }
                VStack(alignment: .leading, spacing: space.xs) { heading; presetRow }
            }
            HStack(spacing: space.xs) {
                ForEach(Self.days, id: \.0) { d, short in
                    let on = value.contains(d)
                    Button {
                        value = on ? value.filter { $0 != d } : (value + [d]).sorted()
                    } label: {
                        Text(short).font(KiraTheme.font("xs", .medium))
                            .foregroundStyle(on ? KiraTheme.color("primary-foreground") : KiraTheme.color("muted-foreground"))
                            .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                            .background(on ? KiraTheme.color("primary") : .clear, in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous).strokeBorder(on ? .clear : KiraTheme.color("border")))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            if value.isEmpty {
                Text("Pick at least one day.").font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
            } else {
                let count = countWeekdays(value, cycle)
                HStack {
                    Text("\(count) \(count == 1 ? "day" : "days") this cycle (\(cycle.start.formatted("d MMM")) – \(cycle.end.formatted("d MMM")))")
                        .font(KiraTheme.font("xs")).muted()
                    Spacer()
                    if amount > 0 { Text(formatRinggit(amount * Double(count))).font(KiraTheme.font("sm", .semibold)) }
                }
                .padding(.horizontal, space.md).padding(.vertical, space.sm)
                .background(KiraTheme.color("muted"), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
            }
            Hint("Repeats every cycle. The number of days is counted again each time.")
        }
    }

    private var heading: some View { Text("Which days?").font(KiraTheme.font("sm", .medium)) }

    private var presetRow: some View {
        HStack(spacing: space.md) {
            ForEach(Self.presets, id: \.0) { label, days in
                let same = Set(value) == Set(days)
                Button(label) { value = days }
                    .font(KiraTheme.font("xs"))
                    .foregroundStyle(same ? KiraTheme.color("foreground") : KiraTheme.color("muted-foreground"))
                    .buttonStyle(.plain)
                    .padding(.vertical, space.xs)
            }
        }
    }
}

// ── Archive and delete ─────────────────────────────────────────────────────

/// `docs/ui-patterns.md`, Confirm dialogs: frosted, the action on top, Cancel under it.
struct ConfirmFrame<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: KiraTheme.spacing.md) { content }
                .padding(KiraTheme.spacing.xl)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .presentationDetents([.medium])
        .frostedSheet()
        .presentationDragIndicator(.visible)
    }
}

struct ArchiveCategorySheet: View {
    let target: KiraCore.Category
    let onCancel: () -> Void
    let onConfirm: () async throws -> Void
    @State private var saving = false
    @State private var failed = false

    var body: some View {
        let verb = target.archived ? "Unarchive" : "Archive"
        ConfirmFrame {
            Text("\(verb) \(target.name)?").font(KiraTheme.font("base", .medium))
            if target.archived {
                Text("It comes back in the picker and the budget list, and any budget on it starts counting again.")
                    .font(KiraTheme.font("sm"))
            } else {
                Text("It drops out of the picker and the budget list, any budget on it stops counting, and it stops falling due."
                     + (target.level == 2 ? " Everything inside it goes too." : ""))
                    .font(KiraTheme.font("sm"))
                Text("Past transactions keep their category, so your reports and history are unchanged. You can bring it back at any time.")
                    .font(KiraTheme.font("xs")).muted()
            }
            if failed {
                Text("Couldn't update the category. Nothing was changed. Check your connection and try again.")
                    .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
            }
            VStack(spacing: KiraTheme.spacing.sm) {
                SolidButton(label: saving ? "Saving…" : verb, enabled: !saving) {
                    saving = true; failed = false
                    Task {
                        do { try await onConfirm() } catch { failed = true }
                        saving = false
                    }
                }
                OutlineButton(label: "Cancel", action: onCancel).disabled(saving)
            }
            .padding(.top, KiraTheme.spacing.sm)
        }
        .interactiveDismissDisabled(saving)
    }
}

struct DeleteCategorySheet: View {
    let target: KiraCore.Category
    let categories: [KiraCore.Category]
    let countLinked: () async throws -> Int
    let onViewLinked: () -> Void
    let onCancel: () -> Void
    let onConfirm: () async throws -> Void
    // An item's transactions are counted on the server, all time; nothing
    // is offered until the answer is in.
    @State private var linked: Int?
    @State private var countFailed = false
    @State private var deleting = false
    @State private var failed = false

    var body: some View {
        let pending = target.level == 3 && linked == nil && !countFailed
        let reason: String? = countFailed ? "Couldn't check this item's transactions. Check your connection and try again."
            : pending ? nil : deleteBlockReason(target, categories, linkedTxCount: linked ?? 0)
        let what = target.level == 3 ? "item" : "subcategory"
        ConfirmFrame {
            Text(reason != nil ? "Can't delete this \(what)" : "Delete this \(what)?").font(KiraTheme.font("base", .medium))
            if let reason {
                Text(reason).font(KiraTheme.font("sm")).foregroundStyle(KiraTheme.color("danger"))
                if target.level == 3 && !countFailed {
                    OutlineButton(label: "View linked transactions", action: onViewLinked)
                }
            } else if pending {
                (Text("Checking whether any transactions use ") + Text(target.name).bold() + Text("…"))
                    .font(KiraTheme.font("sm")).muted()
            } else {
                (Text(target.name).bold() + Text(" and any budget set on it will be deleted for good. You can't undo this."))
                    .font(KiraTheme.font("sm")).muted()
                Text("Your transactions and account balances stay as they are.").font(KiraTheme.font("sm")).muted()
            }
            if failed {
                Text("Couldn't delete the category. Nothing was deleted. Check your connection and try again.")
                    .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
            }
            Group {
                if reason != nil {
                    OutlineButton(label: "OK", action: onCancel)
                } else {
                    VStack(spacing: KiraTheme.spacing.sm) {
                        SolidButton(label: pending ? "Checking…" : deleting ? "Deleting..." : "Delete",
                                    destructive: true, enabled: !pending && !deleting) {
                            deleting = true; failed = false
                            Task {
                                do { try await onConfirm() } catch { failed = true }
                                deleting = false
                            }
                        }
                        OutlineButton(label: "Cancel", action: onCancel).disabled(deleting)
                    }
                }
            }
            .padding(.top, KiraTheme.spacing.sm)
        }
        .interactiveDismissDisabled(deleting)
        .task(id: target.id) {
            guard target.level == 3 else { return }
            do { linked = try await countLinked() } catch { countFailed = true }
        }
    }
}
