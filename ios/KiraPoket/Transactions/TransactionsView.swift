import KiraCore
import SwiftUI

/// This cycle's transactions, newest first, grouped by day, worded exactly as
/// the web words them (all of it from KiraCore, held to `fixtures/balance.json`).
/// Android's TransactionsScreen. Tapping a row opens the detail sheet.
///
/// Reads nothing: these are the rows Home already loaded for its figures.
/// Until Home has loaded, this shows Home's own loading and error states, as
/// Android does: the list has nothing of its own to show.
struct TransactionsView: View {
    let home: HomeModel
    let uid: String
    let onEdit: (KiraCore.Transaction) -> Void
    let onMessage: (String) -> Void

    @State private var open: KiraCore.Transaction?
    @State private var confirmDelete: KiraCore.Transaction?
    private let space = KiraTheme.spacing

    var body: some View {
        if let data = home.state.data, let cycle = home.state.cycle {
            list(data, cycle)
        } else {
            HomeView(model: home, uid: uid, onMessage: onMessage)
        }
    }

    private func list(_ data: CycleData, _ cycle: CycleRange) -> some View {
        let categories = Dictionary(data.categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let names = Dictionary(data.accounts.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        let groups = groupByDate(sortTransactions(data.transactions))
        let today = LocalDate.today()

        return ScrollView {
            LazyVStack(alignment: .leading, spacing: space.sm) {
                // The web's header: the cycle, then the count and totals. The
                // title is the navigation bar's.
                VStack(alignment: .leading, spacing: space.xs) {
                    Text("\(cycle.start.formatted("d MMM")) to \(cycle.end.formatted("d MMM"))")
                    if !data.transactions.isEmpty { Text(listSummary(data.transactions)) }
                }
                .font(KiraTheme.font("sm")).muted()
                .padding(.bottom, space.sm)

                if groups.isEmpty {
                    // Says why it is empty and what to do: the empty-state rule.
                    Text("Nothing logged this cycle yet. Tap + to log your first one.")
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
                    .background(KiraTheme.color("muted"), in: RoundedRectangle(cornerRadius: KiraTheme.cardRadius))
                    .clipShape(RoundedRectangle(cornerRadius: KiraTheme.cardRadius))
                }
            }
            .padding(.horizontal, space.lg)
            .padding(.vertical, space.xl)
            .opacity(home.state.refreshing ? 0.6 : 1)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .refreshable { if let m = await home.refresh(uid: uid) { onMessage(m) } }
        #if DEBUG
        .task {
            if CommandLine.arguments.contains("-KiraOpenFirst") { open = groups.first?.transactions.first }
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
                onDelete: { open = nil; confirmDelete = tx })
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

    private func dayHeading(_ group: DayGroup, today: LocalDate) -> some View {
        let day = LocalDate(iso: group.date)
        let net = dayNet(group.transactions)
        let label = day == today ? "Today"
            : day == today.plusDays(-1) ? "Yesterday"
            : day?.formatted("EEEE, d MMMM yyyy") ?? group.date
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
    }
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
