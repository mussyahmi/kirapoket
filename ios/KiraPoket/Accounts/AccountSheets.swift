import KiraCore
import SwiftUI

/// The Accounts sheets, as `src/app/(app)/accounts/page.tsx` and in its
/// words; laid out as the Categories sheets (`docs/ui-patterns.md`).
/// Android's AccountSheets.kt.

// ── Detail ─────────────────────────────────────────────────────────────────

/// The web's detail dialog: balance, type, the set-aside and archived notes, then the actions.
struct AccountSheet: View {
    let account: Account
    let onTransactions: () -> Void
    let onEdit: () -> Void
    let onArchive: () -> Void
    let onDelete: () -> Void
    private let space = KiraTheme.spacing

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                HStack(spacing: space.md) {
                    Image(systemName: typeSymbol(account.type)).font(.system(size: 14, weight: .medium))
                        .foregroundStyle(accountColor(account.type))
                        .frame(width: 32, height: 32)
                        .background(accountWash(account.type), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
                    Text(account.name).font(KiraTheme.font("base", .medium))
                }
                SheetPanel {
                    HStack {
                        SheetCaps("Balance")
                        Spacer()
                        Text(summaryMoney(account.balance)).font(KiraTheme.font("lg", .bold))
                    }
                }
                HStack {
                    Text("Type").muted()
                    Spacer()
                    Text(typeLabel(account.type)).fontWeight(.medium)
                }
                .font(KiraTheme.font("sm"))
                // Only when set: the line's presence is the information.
                if account.earmarked {
                    SheetPanel { Text("Set aside. Counted in your balance, but never counted as money that's free to spend.").font(KiraTheme.font("xs")).muted() }
                }
                if account.archived {
                    SheetPanel { Text("Archived. Hidden from pickers and left out of your total balance. Its past transactions are untouched.").font(KiraTheme.font("xs")).muted() }
                }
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
                        Button(action: onArchive) {
                            Label(account.archived ? "Unarchive" : "Archive",
                                  systemImage: account.archived ? "arrow.uturn.backward" : "archivebox")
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

// ── Add and edit ───────────────────────────────────────────────────────────

/// Which form is open: a new account, or one being edited.
struct AccountFormRequest: Identifiable {
    var editing: Account? = nil
    var id: String { editing.map { "edit-\($0.id)" } ?? "add" }
}

/// The web's add/edit dialog, as a sheet. Checked and written by KiraCore's AccountRules.
struct AccountFormSheet: View {
    let editing: Account?
    let onCancel: () -> Void
    /// Writes what a save writes (`accountWriteFields`); throws when the write fails, so the sheet stays open.
    let onSave: ([String: Any]) async throws -> Void

    /// With a minus key: a credit card's balance is negative, and the decimal pad has none.
    static let balanceKeyboard: UIKeyboardType = .numbersAndPunctuation

    @State private var form: AccountForm
    @State private var saving = false
    @State private var error: String?
    private let space = KiraTheme.spacing

    init(editing: Account?, onCancel: @escaping () -> Void, onSave: @escaping ([String: Any]) async throws -> Void) {
        self.editing = editing; self.onCancel = onCancel; self.onSave = onSave
        _form = State(initialValue: editing.map {
            AccountForm(name: $0.name, type: $0.type, balance: accountBalanceInput($0.balance), earmarked: $0.earmarked)
        } ?? AccountForm())
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                Text(editing != nil ? "Edit account" : "Add account").font(KiraTheme.font("base", .medium))
                Field("Name") {
                    TextField("e.g. Maybank", text: $form.name).fieldBox()
                }
                Field("Type") {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: space.sm), count: 3), spacing: space.sm) {
                        ForEach(accountTypes, id: \.0) { value, label in
                            let on = form.type == value
                            Button { form.type = value } label: {
                                Text(label).font(KiraTheme.font("sm", .medium))
                                    .foregroundStyle(on ? KiraTheme.color("primary-foreground") : KiraTheme.color("muted-foreground"))
                                    .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                                    .background(on ? KiraTheme.color("primary") : .clear, in: Capsule())
                                    .overlay(Capsule().strokeBorder(on ? .clear : KiraTheme.color("border")))
                                    .contentShape(Capsule())
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(on ? .isSelected : [])
                        }
                    }
                }
                Field("Current balance (RM)") {
                    TextField("0.00", text: $form.balance).keyboardType(Self.balanceKeyboard).fieldBox()
                }
                // An envelope's balance is real but spoken for.
                Toggle(isOn: $form.earmarked) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Money already set aside").font(KiraTheme.font("sm", .medium))
                        Text("An envelope you fund on payday, like fuel or groceries. Still counted in your balance, never counted as free to spend.")
                            .font(KiraTheme.font("xs")).muted()
                    }
                }
                .tint(KiraTheme.color("primary"))
                if let error {
                    Text(error).font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
                }
                VStack(spacing: space.sm) {
                    SolidButton(label: saving ? "Saving..." : editing != nil ? "Save changes" : "Add", enabled: !saving) { save() }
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

    private func save() {
        if let problem = validateAccountForm(form) { error = problem; return }
        error = nil
        saving = true
        Task {
            do { try await onSave(accountWriteFields(form)) }
            catch { self.error = "Couldn't save the account. Nothing was changed. Check your connection and try again." }
            saving = false
        }
    }
}

// ── Archive and delete ─────────────────────────────────────────────────────

/// The web's "Archive account" confirm. Unarchive needs none: the caller writes it at once.
struct ArchiveAccountSheet: View {
    let target: Account
    let onCancel: () -> Void
    let onConfirm: () async throws -> Void
    @State private var saving = false
    @State private var failed = false

    var body: some View {
        ConfirmFrame {
            Text("Archive account").font(KiraTheme.font("base", .medium))
            (Text("Archive ") + Text(target.name).bold()
             + Text("? It will be hidden from your account lists and pickers, and its balance of ")
             + Text(summaryMoney(target.balance)).bold() + Text(" will be left out of your total."))
                .font(KiraTheme.font("sm")).muted()
            Text("Nothing is deleted. Its past transactions stay exactly as they are, and you can unarchive it at any time.")
                .font(KiraTheme.font("sm")).muted()
            if failed {
                Text("Couldn't archive the account. Nothing was changed. Try again.")
                    .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
            }
            VStack(spacing: KiraTheme.spacing.sm) {
                SolidButton(label: saving ? "Archiving..." : "Archive", enabled: !saving) {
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

/// The web's delete confirm. `count` is every transaction on the account,
/// all time; nothing is offered until it lands.
struct DeleteAccountSheet: View {
    let target: Account
    let count: () async throws -> Int
    let onArchiveInstead: () -> Void
    let onViewLinked: () -> Void
    let onCancel: () -> Void
    let onConfirm: () async throws -> Void
    @State private var linked: Int?
    // Offline the count fails: refuse rather than guess from the loaded
    // cycles, since a queued delete would land over older transactions.
    @State private var countFailed = false
    @State private var deleting = false
    @State private var failed = false

    var body: some View {
        let state = accountDeleteState(linkedTxCount: linked, archived: target.archived, countFailed: countFailed)
        let n = linked ?? 0
        ConfirmFrame {
            Text(state.kind == "blocked" || state.kind == "failed" ? "Can't delete this account" : "Delete this account?").font(KiraTheme.font("base", .medium))
            switch state.kind {
            case "failed":
                Text("Couldn't check this account's transactions. Check your connection and try again.")
                    .font(KiraTheme.font("sm")).foregroundStyle(KiraTheme.color("danger"))
            case "checking":
                Text("Checking linked transactions…").font(KiraTheme.font("sm")).muted()
            case "blocked":
                (Text("\(n) transaction\(n == 1 ? "" : "s")").fontWeight(.semibold).foregroundColor(KiraTheme.color("foreground"))
                 + Text(" still \(n == 1 ? "points" : "point") at \(target.name). Reassign or delete \(n == 1 ? "it" : "them") first."))
                    .font(KiraTheme.font("sm")).muted()
                if state.offerArchive {
                    Text("Archiving keeps all of it. The account drops out of your lists and total balance, and every transaction stays where it is.")
                        .font(KiraTheme.font("sm")).muted()
                }
                OutlineButton(label: "View linked transactions", action: onViewLinked)
            default:
                (Text(target.name).bold() + Text(" will be deleted for good, and its balance of ")
                 + Text(summaryMoney(target.balance)).bold() + Text(" will leave your total. You can't undo this."))
                    .font(KiraTheme.font("sm")).muted()
                Text("No transactions use this account, so your records and other accounts stay exactly as they are.")
                    .font(KiraTheme.font("sm")).muted()
            }
            if failed {
                Text("Couldn't delete the account. Nothing was deleted. Check your connection and try again.")
                    .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
            }
            VStack(spacing: KiraTheme.spacing.sm) {
                if state.kind == "blocked" || state.kind == "failed" {
                    if state.offerArchive { SolidButton(label: "Archive instead", action: onArchiveInstead) }
                    OutlineButton(label: "Cancel", action: onCancel)
                } else {
                    // Kept in place, disabled, while the count loads, so the buttons don't jump.
                    SolidButton(label: deleting ? "Deleting..." : "Delete", destructive: true,
                                enabled: state.kind == "free" && !deleting) {
                        deleting = true; failed = false
                        Task {
                            do { try await onConfirm() } catch { failed = true }
                            deleting = false
                        }
                    }
                    OutlineButton(label: "Cancel", action: onCancel).disabled(deleting)
                }
            }
            .padding(.top, KiraTheme.spacing.sm)
        }
        .interactiveDismissDisabled(deleting)
        .task(id: target.id) {
            do { linked = try await count() } catch { countFailed = true }
        }
    }
}
