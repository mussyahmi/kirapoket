import KiraCore
import SwiftUI

/// Accounts, answering "how much do I have, and where?" (DESIGN.md), as the
/// web's Accounts page and Android's AccountsScreen read: the total and its
/// split by type, then every active account, then the archived ones folded
/// away. Every account opens its sheet; add, edit, reorder, archive and
/// delete as the website does (AccountSheets.swift). Opened from Home's
/// Accounts card.
///
/// The total and the split are KiraCore's (Balance.swift), held to
/// fixtures/balance.json.
struct AccountsView: View {
    let home: HomeModel
    let uid: String
    let store: AccountStore
    let onMessage: (String) -> Void
    /// An account's Transactions, all time, as the website's `/transactions?account=`.
    let onOpenTransactions: (String) -> Void
    /// The "‹ Home" link above the title.
    var back: BackLink?
    @State private var archivedOpen = false
    @State private var detail: Account?
    @State private var form: AccountFormRequest?
    @State private var archiveTarget: Account?
    @State private var deleteTarget: Account?
    private let space = KiraTheme.spacing

    var body: some View {
        if let data = home.state.data {
            page(data)
        } else {
            HomeView(model: home, uid: uid, onMessage: onMessage)
        }
    }

    private func page(_ data: CycleData) -> some View {
        let active = data.activeAccounts
        let archived = data.accounts.filter(\.archived)
        let total = accountsTotal(active.map(\.balance))
        let shares = accountTypeBreakdown(active.map { ($0.type, $0.balance) })

        return KiraScroll {
            VStack(alignment: .leading, spacing: space.xl) {
                // The page's own add, on the right of its title.
                PageTitle(title: "Accounts", back: back) {
                    TitleAddButton(label: "Add account") { form = AccountFormRequest() }
                }
                .padding(.bottom, -space.md)
                answer(total, shares, showSplit: !active.isEmpty && total > 0)
                if active.isEmpty {
                    Text(archived.isEmpty ? "No accounts yet. Add one with the + above."
                                          : "Everything you have is archived. Add a new account, or unarchive one below.")
                        .font(KiraTheme.font("sm")).muted()
                } else {
                    list(active, archived: false)
                }
                if !archived.isEmpty {
                    VStack(alignment: .leading, spacing: space.sm) {
                        archivedToggle(archived.count)
                        if archivedOpen { list(archived, archived: true) }
                    }
                }
            }
            .padding(.horizontal, space.lg)
            .padding(.top, space.sm)
            .padding(.bottom, space.lg)
            .opacity(home.state.refreshing ? 0.6 : 1)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .refreshable { if let m = await home.refresh(uid: uid) { onMessage(m) } }
        .sheet(item: $detail) { a in
            AccountSheet(
                account: a,
                onTransactions: { detail = nil; onOpenTransactions(a.id) },
                onEdit: { detail = nil; form = AccountFormRequest(editing: a) },
                // As the web: archiving asks first, unarchiving just happens.
                onArchive: { detail = nil; if a.archived { unarchive(a) } else { archiveTarget = a } },
                onDelete: { detail = nil; deleteTarget = a })
        }
        .sheet(item: $form) { request in
            AccountFormSheet(editing: request.editing, onCancel: { form = nil }) { fields in
                if let editing = request.editing {
                    let outcome = try await store.updateAccount(id: editing.id, fields: fields)
                    form = nil
                    await finish(outcome, "Account updated.")
                } else {
                    let outcome = try await store.addAccount(uid: uid, fields: fields)
                    form = nil
                    await finish(outcome, "Account created.")
                }
            }
        }
        .sheet(item: $archiveTarget) { a in
            ArchiveAccountSheet(target: a, onCancel: { archiveTarget = nil }) {
                let outcome = try await store.setAccountArchived(uid: uid, id: a.id, name: a.name, archived: true)
                archiveTarget = nil
                archivedOpen = true
                await finish(outcome, "Account archived.")
            }
        }
        .sheet(item: $deleteTarget) { a in
            DeleteAccountSheet(
                target: a,
                count: { try await store.countAccountTransactions(uid: uid, accountId: a.id) },
                onArchiveInstead: { deleteTarget = nil; archiveTarget = a },
                onViewLinked: { deleteTarget = nil; onOpenTransactions(a.id) },
                onCancel: { deleteTarget = nil }) {
                let outcome = try await store.deleteAccount(uid: uid, id: a.id, name: a.name)
                deleteTarget = nil
                await finish(outcome, "Account deleted.")
            }
        }
        #if DEBUG
        .task {
            if CommandLine.arguments.contains("-KiraArchivedOpen") { archivedOpen = true }
            if CommandLine.arguments.contains("-KiraAccountDetail") { detail = active.first }
        }
        #endif
    }

    /// Says what happened, then reads the accounts again.
    private func finish(_ outcome: SaveOutcome, _ saved: String) async {
        switch outcome {
        case .saved: onMessage(saved)
        case .queued: onMessage("Saved on this phone. It will sync when you're back online.")
        }
        if let m = await home.refresh(uid: uid) { onMessage(m) }
    }

    private func unarchive(_ a: Account) {
        Task {
            do { await finish(try await store.setAccountArchived(uid: uid, id: a.id, name: a.name, archived: false), "Account unarchived.") }
            catch { onMessage("Couldn't unarchive the account. Nothing was changed. Try again.") }
        }
    }

    private func reorder(_ ids: [String]) {
        Task {
            do {
                _ = try await store.reorderAccounts(ids)
                if let m = await home.refresh(uid: uid) { onMessage(m) }
            } catch {
                onMessage("Couldn't save the new order. Try again.")
            }
        }
    }

    // MARK: The answer

    /// What everything holds, then where it sits, by type.
    private func answer(_ total: Double, _ shares: [TypeShare], showSplit: Bool) -> some View {
        KiraCard(padding: space.xl) {
            VStack(alignment: .leading, spacing: space.xs) {
                Text("TOTAL BALANCE").font(KiraTheme.font("xs", .medium)).tracking(0.6).muted()
                Text(summaryMoney(total))
                    .font(KiraTheme.font("4xl", .bold))
                    .foregroundStyle(KiraTheme.color(total < 0 ? "danger" : "card-foreground"))
                    .minimumScaleFactor(0.6).lineLimit(1)
                if showSplit {
                    // The web's bar: one segment per type, as wide as its
                    // share, a hairline apart.
                    GeometryReader { geo in
                        let sum = shares.reduce(0) { $0 + $1.total }
                        let gaps = CGFloat(max(shares.count - 1, 0))
                        HStack(spacing: 1) {
                            ForEach(shares, id: \.type) { s in
                                Capsule().fill(accountColor(s.type))
                                    .frame(width: max((geo.size.width - gaps) * s.total / sum, 0))
                            }
                        }
                    }
                    .frame(height: 8)
                    .padding(.top, space.md)
                    FlowLayout(spacing: space.md) {
                        ForEach(shares, id: \.type) { s in
                            HStack(spacing: space.sm) {
                                Circle().fill(accountColor(s.type)).frame(width: 8, height: 8)
                                Text(typeLabel(s.type)).font(KiraTheme.font("xs")).muted()
                                Text(summaryMoney(s.total)).font(KiraTheme.font("xs", .medium))
                            }
                        }
                    }
                    .padding(.top, space.sm)
                }
            }
        }
    }

    // MARK: The list

    private func list(_ accounts: [Account], archived: Bool) -> some View {
        KiraCard(padding: 0) {
            if archived {
                VStack(spacing: 0) {
                    ForEach(Array(accounts.enumerated()), id: \.element.id) { i, a in
                        if i > 0 { Divider().padding(.horizontal, KiraTheme.cardPadding) }
                        row(a, archived: true, grip: nil)
                    }
                }
            } else {
                // Active rows carry the grip; archived rows have none, as the web.
                Reorderable(items: accounts, onReorder: reorder) { a, grip in
                    if a.id != accounts.first?.id { Divider().padding(.horizontal, KiraTheme.cardPadding) }
                    row(a, archived: false, grip: grip)
                }
            }
        }
    }

    /// The web's account row: grip, type medallion, name over type, balance.
    private func row(_ a: Account, archived: Bool, grip: Grip?) -> some View {
        HStack(spacing: 0) {
            if let grip { grip.padding(.leading, space.sm) }
            Button { detail = a } label: {
                HStack(spacing: space.md) {
                    ZStack {
                        RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous).fill(accountWash(a.type))
                        Image(systemName: typeSymbol(a.type)).font(.system(size: 15, weight: .medium))
                            .foregroundStyle(accountColor(a.type))
                    }
                    .frame(width: 36, height: 36)
                    .opacity(archived ? 0.6 : 1)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(a.name).font(KiraTheme.font("sm", .medium)).lineLimit(1)
                        Text(typeLabel(a.type)).font(KiraTheme.font("xs")).muted()
                    }
                    Spacer(minLength: space.sm)
                    Text(summaryMoney(a.balance)).font(KiraTheme.font("sm", .semibold))
                }
                .padding(.leading, grip == nil ? KiraTheme.cardPadding : space.xs)
                .padding(.trailing, KiraTheme.cardPadding)
                .padding(.vertical, space.sm)
                .frame(minHeight: 56)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isButton)
        }
    }

    /// "Archived (2)" and a chevron, as the web's; folded by default.
    private func archivedToggle(_ count: Int) -> some View {
        Button { archivedOpen.toggle() } label: {
            HStack(spacing: space.sm) {
                Image(systemName: "archivebox").font(.system(size: 13))
                Text("Archived (\(count))").font(KiraTheme.font("sm", .medium))
                Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold))
                    .rotationEffect(.degrees(archivedOpen ? 180 : 0))
                Spacer()
            }
            .muted()
            .frame(minHeight: KiraTheme.touchTarget)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(archivedOpen ? "Shown" : "Hidden")
    }
}

// MARK: Account types

private let knownTypes: Set<String> = ["bank", "cash", "ewallet", "credit", "savings", "other"]

/// The web's ACCOUNT_TYPE_LABELS.
func typeLabel(_ type: String) -> String {
    switch type {
    case "bank": "Bank"
    case "cash": "Cash"
    case "ewallet": "E-wallet"
    case "credit": "Credit card"
    case "savings": "Savings"
    default: "Other"
    }
}

/// The web's ACCOUNT_ICON, as SF Symbols. There is no piggy bank, so Savings
/// takes the bank building with a dollar sign.
func typeSymbol(_ type: String) -> String {
    switch type {
    case "bank": "banknote"
    case "cash": "wallet.bifold"
    case "ewallet": "iphone"
    case "credit": "creditcard"
    case "savings": "dollarsign.bank.building"
    default: "ellipsis.circle"
    }
}

func accountColor(_ type: String) -> Color {
    KiraTheme.color("acct-\(knownTypes.contains(type) ? type : "other")")
}

/// The web's tint ramp for a medallion: /12 in light, /20 in dark.
func accountWash(_ type: String) -> Color {
    let base = UIColor(accountColor(type))
    return Color(UIColor { t in base.resolvedColor(with: t).withAlphaComponent(t.userInterfaceStyle == .dark ? 0.2 : 0.12) })
}
