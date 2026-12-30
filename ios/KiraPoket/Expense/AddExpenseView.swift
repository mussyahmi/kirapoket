import KiraCore
import SwiftUI

/// Android's AddExpenseScreen: the type switch first, because it decides which
/// sections exist; then amount, date and time, source or accounts, category,
/// whose money and note; the one solid button pinned at the bottom.
struct AddExpenseView: View {
    @Bindable var model: AddExpenseModel
    let onClose: () -> Void
    /// Called with what was saved, so Home folds it in and says so.
    let onSaved: (SaveOutcome, KiraCore.Transaction) -> Void

    @FocusState private var amountFocused: Bool
    private let space = KiraTheme.spacing

    var body: some View {
        let form = model.form
        NavigationStack {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: space.xl) {
                        PillSegmented("Type",
                                      options: [(.expense, "Expense"), (.income, "Income"), (.transfer, "Transfer")],
                                      selected: form.type, height: 40) { model.setType($0) }

                        FormSection("Amount (RM)") {
                            TextField("0.00", text: Binding(get: { form.amount }, set: { model.setAmount($0) }))
                                .keyboardType(.decimalPad)
                                .focused($amountFocused)
                                .font(KiraTheme.font("lg", .semibold))
                                .fieldBox()
                        }

                        FormSection("Date") { dateRow(form) }

                        if form.type == .income {
                            FormSection("Source") {
                                Pills(INCOME_SOURCES.map { ($0.value.rawValue, $0.label) }, selected: form.source.rawValue) {
                                    model.setSource(IncomeSource(rawValue: $0) ?? DEFAULT_INCOME_SOURCE)
                                }
                                Hint(incomeSourceMeta(form.source).hint)
                            }
                        }

                        FormSection(form.type == .transfer ? "From account" : "Account") {
                            if model.accounts.isEmpty {
                                Hint("No accounts yet. Add one on the website first.")
                            } else {
                                Pills(model.accounts.map { ($0.id, $0.name) }, selected: form.accountId, onPick: model.setAccount)
                            }
                        }

                        if form.type == .transfer {
                            FormSection("To account") {
                                let to = model.toAccounts()
                                if to.isEmpty {
                                    Hint("A transfer needs a second account. Add one on the website first.")
                                } else {
                                    Pills(to.map { ($0.id, $0.name) }, selected: form.toAccountId, onPick: model.setToAccount)
                                }
                            }
                        }

                        if form.type == .expense {
                            FormSection("Category") {
                                if model.level1.isEmpty {
                                    Hint("No categories. Add them on the website first.")
                                } else {
                                    Pills(model.level1.map { ($0.id, $0.name) }, selected: form.l1Id, onPick: model.pickL1)
                                }
                            }
                            let l2 = model.level2()
                            if !l2.isEmpty {
                                FormSection("Subcategory") {
                                    Pills(l2.map { ($0.id, $0.name) }, selected: form.l2Id, onPick: model.pickL2)
                                }.id("l2")
                            }
                            let l3 = model.level3()
                            if !l3.isEmpty {
                                FormSection("Item") {
                                    Pills(l3.map { ($0.id, $0.name) }, selected: form.l3Id, onPick: model.pickL3)
                                }.id("l3")
                            }
                            whoseSection(form)
                        }

                        FormSection("Note (optional)") {
                            TextField("Add a note...", text: Binding(get: { form.note }, set: { model.setNote($0) }), axis: .vertical)
                                .lineLimit(1...4)
                                .fieldBox()
                            // Notes used before, one tap to write again; as on the web and Android.
                            let noteOptions = model.noteOptions()
                            if !noteOptions.isEmpty {
                                FlowLayout(spacing: space.sm) {
                                    ForEach(noteOptions, id: \.self) { n in
                                        Pill(label: n, selected: false, truncates: true) { model.setNote(n) }
                                    }
                                }
                            }
                        }
                    }
                    .padding(space.xl)
                }
                // Each level appears below the fold on a phone, so a pick here
                // brings the next one into view, as the web's queueReveal does.
                .onChange(of: form.l1Id) { _, new in if new != nil { withAnimation(KiraTheme.quick) { proxy.scrollTo("l2", anchor: .bottom) } } }
                .onChange(of: form.l2Id) { _, new in if new != nil { withAnimation(KiraTheme.quick) { proxy.scrollTo("l3", anchor: .bottom) } } }
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) { saveBar(form) }
            .foregroundStyle(KiraTheme.color("foreground"))
            .background(KiraTheme.color("background").ignoresSafeArea())
            .navigationTitle(model.isEdit ? "Edit transaction" : "New transaction")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", action: onClose).disabled(form.saving) }
            }
            .sheet(isPresented: Binding(get: { model.form.confirming }, set: { if !$0 { model.dismissConfirm() } })) {
                if let preview = model.preview() {
                    ConfirmSheet(preview: preview, isEdit: model.isEdit, saving: model.form.saving,
                                 onCancel: model.dismissConfirm, onSave: { Task { await save { await model.save() } } })
                }
            }
        }
        // The amount is the first thing typed, nearly always; not on an edit,
        // which opens to be read before it is changed.
        .task {
            #if DEBUG
            // Opens on Income or Transfer, for a look at those forms.
            if let raw = DebugArgs.value("-KiraType"), let type = TxType(rawValue: raw), !model.isEdit {
                model.setType(type)
            }
            // The first category path picked and nothing else, for the tour's
            // look at the note chips. Never submits.
            if CommandLine.arguments.contains("-KiraPick"), !model.isEdit {
                if let a = model.accounts.first { model.setAccount(a.id) }
                if let c = model.level1.first { model.pickL1(c.id) }
                if let c = model.level2().first { model.pickL2(c.id) }
                if let c = model.level3().first { model.pickL3(c.id) }
                return
            }
            if CommandLine.arguments.contains("-KiraReview") {
                model.setAmount(DebugArgs.value("-KiraAmount") ?? "54.90")
                if !model.isEdit {
                    if let a = model.accounts.first { model.setAccount(a.id) }
                    if let c = model.level1.first { model.pickL1(c.id) }
                    if let c = model.level2().first { model.pickL2(c.id) }
                    if let c = model.level3().first { model.pickL3(c.id) }
                    model.setNote(DebugArgs.testNote)
                }
                _ = await model.submit()
                // Saves through the real path, for the round trip on a demo account.
                if CommandLine.arguments.contains("-KiraSave") { await save { await model.save() } }
                return
            }
            #endif
            if !model.isEdit { amountFocused = true }
        }
        .interactiveDismissDisabled(form.saving)
    }

    private func save(_ run: () async -> SaveOutcome?) async {
        if let outcome = await run(), let saved = model.form.saved { onSaved(outcome, saved) }
    }

    @ViewBuilder
    private func dateRow(_ form: ExpenseForm) -> some View {
        let today = LocalDate.today()
        // Wraps rather than squeezes: the pickers drop to a second line on a narrow phone.
        FlowLayout(spacing: space.sm) {
            Pill(label: "Today", selected: form.date == today) { model.setDate(today) }
            Pill(label: "Yesterday", selected: form.date == today.plusDays(-1)) { model.setDate(today.plusDays(-1)) }
            // Date and time travel together: they answer the same question.
            // One above the other once the text is too large for one line.
            ViewThatFits(in: .horizontal) {
                HStack(spacing: space.sm) { datePickers(form, today: today) }
                VStack(alignment: .leading, spacing: space.sm) { datePickers(form, today: today) }
            }
        }
    }

    @ViewBuilder
    private func datePickers(_ form: ExpenseForm, today: LocalDate) -> some View {
        // No future dates: the web's calendar refuses them too.
        DatePicker("Date", selection: Binding(get: { form.date.startOfDay }, set: { model.setDate(LocalDate(date: $0)) }),
                   in: ...today.startOfDay, displayedComponents: .date)
            .labelsHidden()
        DatePicker("Time", selection: Binding(get: { form.date.at(form.time) }, set: { d in
            let c = Calendar.current.dateComponents([.hour, .minute], from: d)
            model.setTime(c.hour ?? 0, c.minute ?? 0)
        }), displayedComponents: .hourAndMinute)
            .labelsHidden()
    }

    @ViewBuilder
    private func whoseSection(_ form: ExpenseForm) -> some View {
        FormSection("Whose money?") {
            Pills([(Whose.mine.rawValue, "Mine"), (Whose.others.rawValue, "Someone else's"), (Whose.both.rawValue, "Both")],
                  selected: form.whose.rawValue) { model.setWhose(Whose(rawValue: $0) ?? .mine) }
            if form.whose == .both {
                Text("Someone else's part (RM)").font(KiraTheme.font("sm", .medium)).padding(.top, space.sm)
                TextField("0.00", text: Binding(get: { form.othersPart }, set: { model.setOthersPart($0) }))
                    .keyboardType(.decimalPad)
                    .fieldBox()
            }
            // The web's three hints, word for word.
            Hint(whoseHint(form))
        }
    }

    private func whoseHint(_ form: ExpenseForm) -> String {
        switch form.whose {
        case .others: "Bought with money you're holding for someone else. Excluded from your spending and budgets."
        case .both: model.ownPart().map {
                "Yours: \(formatRinggit($0)), counted in your spending and budgets. The rest comes out of money you're holding for someone else."
            } ?? "Paid partly with money you're holding for someone else. Only your part counts in your spending and budgets."
        case .mine: "Counts towards your spending and budgets."
        }
    }

    /// The one solid button, reachable with the keyboard up; the error sits
    /// directly above it, since it is about the press just made.
    private func saveBar(_ form: ExpenseForm) -> some View {
        VStack(alignment: .leading, spacing: space.sm) {
            if let error = form.error {
                Text(error).font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger-strong"))
            }
            Button {
                Task { await save { await model.submit() } }
            } label: {
                Text(form.saving ? "Saving…"
                     : model.confirmBeforeSaving ? "Review"
                     : model.isEdit ? "Save changes"
                     : "Save \(form.type.rawValue)")
                    .font(KiraTheme.font("sm", .semibold))
                    .foregroundStyle(KiraTheme.color("primary-foreground"))
                    .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
            }
            .buttonStyle(.pill)
            .disabled(form.saving)
        }
        .padding(.horizontal, space.xl).padding(.vertical, space.md)
        .background(.bar)
    }
}

// ── Pieces ─────────────────────────────────────────────────────────────────

/// A label above its field, as every web field is.
private struct FormSection<Content: View>: View {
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

/// The web's pills: text-sm at normal weight, in the text colour whether
/// picked or not; picked is the brand fill. One that truncates ends in an
/// ellipsis rather than running past the screen, for text the user wrote;
/// any other wraps onto a second line when it is wider than the screen.
struct Pill: View {
    let label: String
    let selected: Bool
    var truncates = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(label).font(KiraTheme.font("sm")).lineLimit(truncates ? 1 : nil).truncationMode(.tail).fixedSize(horizontal: false, vertical: true)
                .multilineTextAlignment(.center)
                .foregroundStyle(selected ? KiraTheme.color("primary-foreground") : KiraTheme.color("foreground"))
                .padding(.horizontal, KiraTheme.spacing.md).padding(.vertical, KiraTheme.spacing.xs)
                .frame(minHeight: 36)
                .background(selected ? KiraTheme.color("primary") : .clear, in: Capsule())
                .overlay(Capsule().strokeBorder(selected ? .clear : KiraTheme.color("border")))
                // Drawn 36pt tall, tapped at 44 (DESIGN.md, Touch).
                .padding(.vertical, 4)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct Pills: View {
    let options: [(id: String, label: String)]
    let selected: String?
    let onPick: (String) -> Void
    init(_ options: [(String, String)], selected: String?, onPick: @escaping (String) -> Void) {
        self.options = options.map { (id: $0.0, label: $0.1) }
        self.selected = selected
        self.onPick = onPick
    }

    var body: some View {
        FlowLayout(spacing: KiraTheme.spacing.sm) {
            ForEach(options, id: \.id) { o in Pill(label: o.label, selected: o.id == selected) { onPick(o.id) } }
        }
    }
}

/// Wraps its children onto as many rows as they need, left to right.
struct FlowLayout: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews)
        return CGSize(width: rows.map(\.width).max() ?? 0, height: rows.last.map { $0.y + $0.height } ?? 0)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for row in arrange(width: bounds.width, subviews) {
            var x = bounds.minX
            for i in row.items {
                let size = measure(subviews[i], width: bounds.width)
                subviews[i].place(at: CGPoint(x: x, y: bounds.minY + row.y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
        }
    }

    /// Its natural size, or, when that is wider than a whole row, the size
    /// it takes at the row's width: a child that can shrink (a truncating
    /// pill) does, one that cannot keeps its size as before.
    private func measure(_ view: LayoutSubview, width: CGFloat) -> CGSize {
        let natural = view.sizeThatFits(.unspecified)
        guard natural.width > width else { return natural }
        return view.sizeThatFits(ProposedViewSize(width: width, height: nil))
    }

    private struct Row { var items: [Int] = []; var width: CGFloat = 0; var height: CGFloat = 0; var y: CGFloat = 0 }

    private func arrange(width: CGFloat, _ subviews: Subviews) -> [Row] {
        var rows = [Row()]
        for (i, view) in subviews.enumerated() {
            let size = measure(view, width: width)
            if !rows[rows.count - 1].items.isEmpty, rows[rows.count - 1].width + spacing + size.width > width {
                let last = rows[rows.count - 1]
                rows.append(Row(y: last.y + last.height + spacing))
            }
            var row = rows[rows.count - 1]
            row.width += (row.items.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.items.append(i)
            rows[rows.count - 1] = row
        }
        return rows
    }
}

extension View {
    /// A plain box, as every web field is.
    func fieldBox() -> some View {
        // Nunito in the field too; a TextField otherwise falls back to the system font.
        font(KiraTheme.font("base"))
            .padding(.horizontal, KiraTheme.spacing.md)
            .frame(minHeight: KiraTheme.touchTarget)
            .background(KiraTheme.color("card"), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous).strokeBorder(KiraTheme.color("input")))
    }
}

extension LocalDate {
    /// Midnight on this day in the device's zone: for the system pickers only.
    var startOfDay: Date {
        Calendar.current.date(from: DateComponents(year: year, month: month, day: day))!
    }

    /// This day at a clock time: for the time picker only.
    func at(_ time: (hour: Int, minute: Int)) -> Date {
        Calendar.current.date(from: DateComponents(year: year, month: month, day: day, hour: time.hour, minute: time.minute))!
    }

    /// The day a picker's Date falls on, in the device's zone.
    init(date: Date) {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        self = LocalDate(iso: String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!))!
    }
}
