import KiraCore
import SwiftUI

/// This cycle's or last cycle's transactions, newest first, grouped by day,
/// worded exactly as the web words them (all of it from KiraCore, held to
/// `fixtures/balance.json`). Android's TransactionsScreen. Tapping a row opens
/// the detail sheet; its "See all" narrows the list to one category.
///
/// It answers "what did I spend, and where did I leave off?" first: the Last
/// added card, or, narrowed, what that one thing cost and how often.
///
/// Reads nothing: these are the rows Home already loaded for its figures and
/// its comparison with last cycle. Until Home has loaded, this shows Home's
/// own loading and error states, as Android does.
/// Opened from Categories: one category's transactions from all time, as the
/// website's `/transactions?category=` shows them. Loaded by the shell, since
/// Home holds two cycles only; `transactions` is nil while that load runs.
/// Opened from Accounts the same way: one account's rows, out of it and
/// transfers into it, as `/transactions?account=`.
enum ScopeKind: String { case category, account }

struct AllTimeScope: Equatable {
    let kind: ScopeKind
    let id: String
    var transactions: [KiraCore.Transaction]?
    var failed = false
}

struct TransactionsView: View {
    let home: HomeModel
    let uid: String
    let onEdit: (KiraCore.Transaction) -> Void
    let onMessage: (String) -> Void
    var allTime: AllTimeScope? = nil
    /// Back to the normal list from `allTime`.
    var onClearAllTime: () -> Void = {}
    /// A row was deleted here, so the shell reloads `allTime`.
    var onDeleted: () -> Void = {}
    /// The all-time list's "‹ Accounts" or "‹ Categories", back to the page it came from.
    var back: BackLink? = nil

    @State private var open: KiraCore.Transaction?
    @State private var confirmDelete: KiraCore.Transaction?
    /// Which of the two loaded cycles is shown. Kept here, not in HomeModel:
    /// Home's figures never depend on it.
    @State private var showLast = false
    /// The category "See all" narrowed the list to; nil shows everything.
    @State private var filter: KiraCore.Category?
    private let space = KiraTheme.spacing

    var body: some View {
        if let data = home.state.data, let cycle = home.state.cycle {
            list(data, cycle)
        } else {
            HomeView(model: home, uid: uid, onMessage: onMessage)
        }
    }

    private func list(_ data: CycleData, _ thisCycle: CycleRange) -> some View {
        let categories = Dictionary(data.categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let names = Dictionary(data.accounts.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        let last = showLast && home.state.prevCycle != nil && allTime == nil
        let cycle = last ? home.state.prevCycle! : thisCycle
        let period = allTime != nil ? "all time" : last ? "last cycle" : "this cycle"
        let inCycle = allTime.map { $0.transactions ?? [] } ?? (last ? home.state.prevTransactions : data.transactions)
        let filter = allTime.map { $0.kind == .category ? categories[$0.id] : nil } ?? self.filter
        // An account scope narrows nothing further: its rows are the list.
        let scopedAccount = allTime.flatMap { scope in scope.kind == .account ? data.accounts.first { $0.id == scope.id } : nil }
        let shown: [KiraCore.Transaction] = filter.map { f in
            // The category and everything under it, so an L2 takes its items.
            let ids = Set(categorySubtreeIds(data.categories, rootId: f.id))
            return inCycle.filter { $0.categoryId.map(ids.contains) ?? false }
        } ?? inCycle
        let groups = groupByDate(sortTransactions(shown))
        let today = LocalDate.today()

        return KiraScroll {
            LazyVStack(alignment: .leading, spacing: space.sm) {
                PageTitle("Transactions", back: back).padding(.bottom, space.sm)
                if allTime == nil { cycleSwitch(last: last) }
                if let scopedAccount {
                    chip("\(scopedAccount.name) · All time", accessibility: "Showing \(scopedAccount.name). Show everything", clear: onClearAllTime)
                } else if let filter {
                    if allTime != nil { filterChip(filter, label: "\(filter.name) · All time", clear: onClearAllTime) }
                    else { filterChip(filter) }
                }

                // Narrowed to one category, the answer is what it cost. With
                // nothing narrowed the list is the answer: the newest row is
                // right there, so no card repeats it.
                if let filter, let summary = itemSummary(shown) {
                    headline(summary, name: filter.name, period: period)
                }

                // Supporting: the cycle, then the count and totals. All time
                // has no dates to name.
                if allTime == nil { VStack(alignment: .leading, spacing: space.xs) {
                    Text("\(cycle.start.formatted("d MMM")) to \(cycle.end.formatted("d MMM"))")
                    // The headline already says the count and total.
                    if !shown.isEmpty && filter == nil { Text(listSummary(shown)) }
                }
                .font(KiraTheme.font("sm")).muted()
                .padding(.top, space.xs).padding(.bottom, space.sm) }

                if groups.isEmpty {
                    // Says why it is empty and what to do: the empty-state rule.
                    Text(allTime?.failed == true ? "Couldn't load these transactions. Check your connection and try again."
                         : allTime != nil && allTime?.transactions == nil ? "Loading…"
                         : scopedAccount.map { "Nothing on \($0.name) all time." }
                         ?? filter.map { "No \($0.name) \(period)." }
                         ?? (last ? "Nothing was logged last cycle." : "Nothing logged this cycle yet. Tap + to log your first one."))
                        .font(KiraTheme.font("sm")).muted()
                        .multilineTextAlignment(.center)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, space.xxxl)
                }

                ForEach(groups, id: \.date) { group in
                    dayHeading(group, today: today)
                    VStack(spacing: 0) {
                        ForEach(Array(group.transactions.enumerated()), id: \.element.id) { i, tx in
                            // A gap in the page colour, not a drawn line: rows
                            // inside one card need separating, not boxing.
                            if i > 0 { KiraTheme.color("background").frame(height: 1) }
                            Button { open = tx } label: {
                                TxRow(tx: tx, title: txRowTitle(tx, categories), subtitle: txRowSubtitle(tx) { names[$0] })
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .background(KiraTheme.color("muted"), in: RoundedRectangle(cornerRadius: KiraTheme.cardRadius, style: .continuous))
                    .clipShape(RoundedRectangle(cornerRadius: KiraTheme.cardRadius, style: .continuous))
                }
            }
            .padding(.horizontal, space.lg)
            .padding(.top, space.sm)
            .padding(.bottom, space.xl)
            .opacity(home.state.refreshing ? 0.6 : 1)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .refreshable { if let m = await home.refresh(uid: uid) { onMessage(m) } }
        #if DEBUG
        .task {
            if CommandLine.arguments.contains("-KiraOpenFirst") { open = groups.first?.transactions.first }
            // "See all" on the newest expense with a category, as a tap on it would.
            if CommandLine.arguments.contains("-KiraSeeAllFirst"),
               let tx = groups.flatMap(\.transactions).first(where: { seeAllTarget($0, categories) != nil }) {
                self.filter = seeAllTarget(tx, categories)
            }
            // Deletes only the row a round trip added, never anything else.
            if CommandLine.arguments.contains("-KiraDeleteTest"),
               let row = data.transactions.first(where: { $0.note == DebugArgs.testNote }) {
                await delete(row)
            }
        }
        #endif
        .sheet(item: $open) { tx in
            TransactionDetailSheet(
                tx: tx, categories: categories, accountNames: names,
                onEdit: { open = nil; onEdit(tx) },
                onDelete: { open = nil; confirmDelete = tx },
                seeAll: seeAllTarget(tx, categories).map { cat in
                    (name: cat.name, action: {
                        open = nil
                        withAnimation(KiraTheme.quick) { self.filter = cat }
                    })
                })
        }
        .alert(
            confirmDelete.map { "Delete \(txRowTitle($0, categories))?" } ?? "",
            isPresented: Binding(get: { confirmDelete != nil }, set: { if !$0 { confirmDelete = nil } }),
            presenting: confirmDelete
        ) { tx in
            Button("Delete", role: .destructive) { Task { await delete(tx) } }
            Button("Cancel", role: .cancel) {}
        } message: { tx in
            Text(deleteMessage(tx, names) + "\n\nNothing else is touched: your other transactions, accounts and categories stay as they are.")
        }
    }

    /// This cycle / Last cycle: both are already loaded, so switching reads nothing.
    private func cycleSwitch(last: Bool) -> some View {
        HStack(spacing: space.sm) {
            Pill(label: "This cycle", selected: !last) { withAnimation(KiraTheme.quick) { showLast = false } }
            Pill(label: "Last cycle", selected: last) { withAnimation(KiraTheme.quick) { showLast = true } }
                .disabled(home.state.prevCycle == nil)
        }
    }

    /// "Groceries ×": what the list is narrowed to, and the way back.
    private func filterChip(_ category: KiraCore.Category, label: String? = nil, clear: (() -> Void)? = nil) -> some View {
        chip(label ?? category.name, accessibility: "Showing \(category.name). Show everything",
             clear: { if let clear { clear() } else { filter = nil } })
    }

    private func chip(_ label: String, accessibility: String, clear: @escaping () -> Void) -> some View {
        Button { withAnimation(KiraTheme.quick) { clear() } } label: {
            HStack(spacing: space.xs) {
                Text(label).font(KiraTheme.font("sm", .medium)).lineLimit(1)
                Image(systemName: "xmark").font(.system(size: 11, weight: .semibold))
            }
            .foregroundStyle(KiraTheme.color("foreground"))
            .padding(.horizontal, space.md)
            .frame(minHeight: 36)
            .background(KiraTheme.color("muted"), in: Capsule())
            // Drawn 36pt tall, tapped at 44 (DESIGN.md, Touch).
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibility)
    }

    /// Narrowed to one thing: what it cost you, largest, then how often.
    private func headline(_ summary: ItemSummary, name: String, period: String) -> some View {
        KiraCard {
            VStack(alignment: .leading, spacing: space.xs) {
                Text(formatRinggit(summary.total))
                    .font(KiraTheme.font("4xl", .bold))
                    .minimumScaleFactor(0.6).lineLimit(1)
                Text("on \(name) · \(period)").font(KiraTheme.font("sm", .medium))
                Text(summary.label).font(KiraTheme.font("sm")).muted()
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func dayHeading(_ group: DayGroup, today: LocalDate) -> some View {
        let net = dayNet(group.transactions)
        let label = relativeDay(group.date, today: today.description)
            ?? LocalDate(iso: group.date)?.formatted("EEEE, d MMMM yyyy") ?? group.date
        return HStack {
            Text(label).font(KiraTheme.font("xs", .medium)).muted()
            Spacer()
            Text(dayNetLabel(net)).font(KiraTheme.font("xs", .semibold))
                .foregroundStyle(net > 0 ? KiraTheme.color("success-strong")
                    : net < 0 ? KiraTheme.color("danger-strong") : KiraTheme.color("muted-foreground"))
        }
        .padding(.top, space.md).padding(.bottom, space.xs)
    }

    private func delete(_ tx: KiraCore.Transaction) async {
        let outcome = await home.delete(uid: uid, tx: tx)
        confirmDelete = nil
        let message = switch outcome {
        case .saved: "Transaction deleted."
        case .queued: "Deleted on this phone. It will sync when you're back online."
        case nil: "Could not delete it. Nothing was changed; try again."
        }
        onMessage(message)
        if outcome != nil { onDeleted() }
    }
}

/// What "See all" narrows to: an expense's own category (an item, else its
/// subcategory or group). Nil when there is nothing to narrow to.
private func seeAllTarget(_ tx: KiraCore.Transaction, _ categories: [String: KiraCore.Category]) -> KiraCore.Category? {
    guard tx.type == .expense else { return nil }
    return tx.categoryId.flatMap { categories[$0] }
}

/// What deleting changes, as Android's DeleteDialog says it.
private func deleteMessage(_ tx: KiraCore.Transaction, _ names: [String: String]) -> String {
    let amount = formatRinggit(tx.amount)
    let from = names[tx.accountId]
    let to = tx.toAccountId.flatMap { names[$0] }
    switch tx.type {
    case .expense: return "This removes the \(amount) expense" + (from.map { " and puts \(amount) back in \($0)." } ?? ".")
    case .income: return "This removes the \(amount) income" + (from.map { " and takes \(amount) out of \($0)." } ?? ".")
    case .transfer:
        if let from, let to { return "This removes the \(amount) transfer and moves \(amount) back from \(to) to \(from)." }
        return "This removes the \(amount) transfer."
    }
}

/// One row: the type's mark, the title over its line, the amount.
struct TxRow: View {
    let tx: KiraCore.Transaction
    let title: String
    let subtitle: String
    private let space = KiraTheme.spacing

    var body: some View {
        let style = TypeStyle(tx.type)
        HStack(spacing: space.md) {
            Image(systemName: style.symbol).font(.system(size: 13, weight: .semibold))
                .foregroundStyle(style.strong)
                .frame(width: 32, height: 32).background(style.soft, in: Circle())
            VStack(alignment: .leading, spacing: 0) {
                Text(title).font(KiraTheme.font("sm", .medium)).lineLimit(1)
                if !subtitle.isEmpty { Text(subtitle).font(KiraTheme.font("xs")).muted().lineLimit(1) }
            }
            Spacer(minLength: space.md)
            Text(txRowAmount(tx)).font(KiraTheme.font("sm", .semibold)).foregroundStyle(style.strong)
        }
        .padding(.horizontal, space.lg).padding(.vertical, space.md)
        .frame(minHeight: KiraTheme.touchTarget)
        .contentShape(Rectangle())
    }
}
