import KiraCore
import SwiftUI

/// How many rows each card shows before "N more", as on the web.
private let DUE_COLLAPSE = 5
private let ACCOUNTS_COLLAPSE = 4

extension View {
    func muted() -> some View { foregroundStyle(KiraTheme.color("muted-foreground")) }
}

private func titleIcon(_ symbol: String) -> some View {
    Image(systemName: symbol).font(.system(size: 14)).muted()
}

/// A total row under a hairline, as the Due and Accounts cards end.
private struct TotalRow<Note: View>: View {
    let amount: String
    @ViewBuilder var note: Note

    var body: some View {
        VStack(spacing: KiraTheme.spacing.sm) {
            Divider().overlay(KiraTheme.color("border"))
            HStack {
                VStack(alignment: .leading, spacing: 0) {
                    Text("Total").font(KiraTheme.font("sm", .medium))
                    note
                }
                Spacer()
                Text(amount).font(KiraTheme.font("sm", .semibold))
            }
        }
    }
}

/// "3 more" / "Show less", with the chevron turning, as on the web.
private struct MoreToggle: View {
    @Binding var expanded: Bool
    let hidden: Int

    var body: some View {
        Button { withAnimation(KiraTheme.quick) { expanded.toggle() } } label: {
            HStack(spacing: KiraTheme.spacing.xs) {
                Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold))
                    .rotationEffect(.degrees(expanded ? 180 : 0))
                Text(expanded ? "Show less" : "\(hidden) more").font(KiraTheme.font("xs"))
            }
            .muted()
            .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// The web's "Due before payday". Only when something is outstanding: a card
/// that says "nothing due" every day earns no attention on the day it matters.
struct DueCard: View {
    let due: DueBeforePayday
    @State private var showAll = false

    var body: some View {
        if !due.rows.isEmpty {
            KiraCard {
                KiraCardTitle(text: "Due before payday") { titleIcon("calendar.badge.clock") }
                VStack(spacing: KiraTheme.spacing.md) {
                    ForEach(showAll ? due.rows : Array(due.rows.prefix(DUE_COLLAPSE)), id: \.key) { row in
                        HStack {
                            VStack(alignment: .leading, spacing: 0) {
                                Text(row.name).font(KiraTheme.font("sm")).lineLimit(1)
                                Text(row.detail)
                                    .font(KiraTheme.font("xs", row.overdue ? .medium : .regular))
                                    .foregroundStyle(KiraTheme.color(row.overdue ? "danger" : "muted-foreground"))
                            }
                            Spacer(minLength: KiraTheme.spacing.sm)
                            if let amount = row.amount {
                                Text(summaryMoney(amount)).font(KiraTheme.font("sm", .semibold))
                                    .foregroundStyle(KiraTheme.color(row.overdue ? "danger" : "card-foreground"))
                            } else {
                                // No budget means no honest figure: say what would fix it.
                                Text("Set a budget").font(KiraTheme.font("xs")).muted()
                            }
                        }
                        .padding(.vertical, KiraTheme.spacing.xs)
                    }
                    if due.rows.count > DUE_COLLAPSE {
                        MoreToggle(expanded: $showAll, hidden: due.rows.count - DUE_COLLAPSE)
                    }
                    TotalRow(amount: summaryMoney(due.total)) {
                        if due.noAmountCount > 0 {
                            Text("\(due.noAmountCount) without a budget, not counted").font(KiraTheme.font("xs")).muted()
                        }
                    }
                }
            }
        }
    }
}

/// The web's Budget card: the item running out (or the closest to it), what
/// is over or left, a bar of how much is used, and how many share its state.
/// Which item, and the state, come from KiraCore's budgetHeadline.
struct BudgetCard: View {
    let headline: BudgetHeadline
    var onViewAll: () -> Void = {}

    var body: some View {
        let h = headline
        let over = h.state == .over
        KiraCard {
            KiraCardTitle(text: "Budget") { ViewAllLink(what: "budgets", action: onViewAll) }
            VStack(alignment: .leading, spacing: KiraTheme.spacing.sm) {
                HStack {
                    Text(h.lead.name).font(KiraTheme.font("sm")).lineLimit(1)
                    Spacer(minLength: KiraTheme.spacing.sm)
                    Text("\(summaryMoney(abs(h.lead.budget - h.lead.spent))) \(over ? "over" : "left")")
                        .font(KiraTheme.font("sm", .semibold))
                        .foregroundStyle(KiraTheme.color(over ? "danger" : "card-foreground"))
                }
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(KiraTheme.color("muted"))
                        Capsule().fill(KiraTheme.color(h.state == .over ? "danger" : h.state == .low ? "warning" : "primary"))
                            .frame(width: geo.size.width * min(max(h.lead.spent / h.lead.budget, 0), 1))
                    }
                }
                .frame(height: 8)
                Text(caption).font(KiraTheme.font("xs")).muted()
            }
        }
    }

    /// The line under the bar, as the web words it.
    private var caption: String {
        if headline.state == .ok { return "Every item on track" }
        let word = headline.state == .over ? "Over budget" : "Running low"
        return headline.others > 0 ? "\(word), and \(headline.others) more" : word
    }
}

/// The web's Accounts card: name and balance, nothing else.
struct AccountsCard: View {
    let accounts: [Account]
    let onViewAll: () -> Void
    @State private var showAll = false

    var body: some View {
        KiraCard {
            KiraCardTitle(text: "Accounts") { ViewAllLink(what: "accounts", action: onViewAll) }
            if accounts.isEmpty {
                Text("No accounts yet. Add one on the website.").font(KiraTheme.font("sm")).muted()
            } else {
                VStack(spacing: KiraTheme.spacing.md) {
                    ForEach(showAll ? accounts : Array(accounts.prefix(ACCOUNTS_COLLAPSE))) { a in
                        HStack {
                            Text(a.name).font(KiraTheme.font("sm")).lineLimit(1)
                            Spacer(minLength: KiraTheme.spacing.sm)
                            Text(summaryMoney(a.balance)).font(KiraTheme.font("sm", .medium))
                        }
                    }
                    if accounts.count > ACCOUNTS_COLLAPSE {
                        MoreToggle(expanded: $showAll, hidden: accounts.count - ACCOUNTS_COLLAPSE)
                    }
                    TotalRow(amount: summaryMoney(accountsTotal(accounts.map(\.balance)))) { EmptyView() }
                    // Common right after the first expense against the starter
                    // RM0 account: reframe it rather than let it read as debt.
                    if accounts.contains(where: { $0.balance < 0 }) {
                        HStack(alignment: .top, spacing: KiraTheme.spacing.sm) {
                            Image(systemName: "wallet.bifold").font(.system(size: 12)).padding(.top, 2)
                            Text("Balance below zero? Set your account's real starting balance so it reflects what you actually have.")
                                .font(KiraTheme.font("xs"))
                        }
                        .muted()
                    }
                }
            }
        }
    }
}

/// A link that says where it goes, as the web's (docs/ui-patterns.md, "A card
/// that opens a page"); 44pt to tap.
private struct ViewAllLink: View {
    /// Said after "View all", so VoiceOver tells the links apart.
    let what: String
    let action: () -> Void

    var body: some View {
        Button("View all", action: action)
            .font(KiraTheme.font("xs")).muted().buttonStyle(.plain)
            .padding(.horizontal, KiraTheme.spacing.sm)
            .frame(minHeight: KiraTheme.touchTarget).contentShape(Rectangle())
            .accessibilityLabel("View all \(what)")
    }
}

/// needs, wants, savings: the web's l1Color, the neutral dot otherwise.
private func rootColor(_ type: String) -> Color {
    switch type {
    case "needs": KiraTheme.color("cat-needs")
    case "wants": KiraTheme.color("cat-wants")
    case "savings": KiraTheme.color("cat-savings")
    default: KiraTheme.color("acct-other")
    }
}

/// The web's "Spending by Category": the bar and legend, then each root with
/// its subcategories and items under a rail in the root's colour. The open
/// roots are remembered (the web's home:expandedL1); until the user picks,
/// the biggest root is open.
struct SpendingCard: View {
    let breakdown: SpendingBreakdown
    let hasPrev: Bool
    @AppStorage("home.expandedL1") private var savedOpen: String = ""
    @AppStorage("home.expandedL1.set") private var hasSaved = false
    private let space = KiraTheme.spacing

    private var open: Set<String> {
        hasSaved ? Set(savedOpen.split(separator: ",").map(String.init)) : Set([breakdown.openByDefault].compactMap { $0 })
    }

    private func toggle(_ id: String) {
        var next = open
        if next.contains(id) { next.remove(id) } else { next.insert(id) }
        savedOpen = next.sorted().joined(separator: ",")
        hasSaved = true
    }

    var body: some View {
        if breakdown.show {
            KiraCard {
                VStack(alignment: .leading, spacing: 0) {
                    KiraCardTitle("Spending by category")
                    if hasPrev { Text("vs previous full cycle").font(KiraTheme.font("xs")).muted() }
                }
                if !breakdown.bar.isEmpty { bar }
                VStack(spacing: 0) {
                    ForEach(breakdown.roots, id: \.id) { root in rootRow(root) }
                }
            }
        }
    }

    private var bar: some View {
        VStack(spacing: space.md) {
            GeometryReader { g in
                HStack(spacing: 0) {
                    ForEach(breakdown.bar.filter { $0.share > 0 }, id: \.id) { s in
                        rootColor(s.type).frame(width: g.size.width * s.share / 100)
                    }
                }
            }
            .frame(height: 8)
            .background(KiraTheme.color("muted"))
            .clipShape(Capsule())
            HStack(spacing: space.lg) {
                ForEach(breakdown.bar, id: \.id) { s in
                    HStack(spacing: space.sm) {
                        Circle().fill(rootColor(s.type)).frame(width: 8, height: 8)
                        Text(s.label).font(KiraTheme.font("xs"))
                    }
                }
            }
            .frame(maxWidth: .infinity)
            Divider().overlay(KiraTheme.color("border")).padding(.top, space.xs)
        }
    }

    @ViewBuilder
    private func rootRow(_ root: SpendNode) -> some View {
        let color = rootColor(root.type)
        let expanded = open.contains(root.id)
        VStack(spacing: 0) {
            Button { if !root.children.isEmpty { withAnimation(KiraTheme.quick) { toggle(root.id) } } } label: {
                HStack(spacing: space.sm) {
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)).muted()
                        .rotationEffect(.degrees(expanded ? 0 : -90))
                        .opacity(root.children.isEmpty ? 0 : 1)
                    Circle().fill(color).frame(width: 10, height: 10)
                    Text(root.name).font(KiraTheme.font("sm", .semibold)).frame(maxWidth: .infinity, alignment: .leading)
                    Figure(node: root, hasPrev: hasPrev, step: "sm", ink: KiraTheme.color("card-foreground"))
                }
                .frame(minHeight: KiraTheme.touchTarget)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(root.children.isEmpty ? root.name : "\(expanded ? "Collapse" : "Expand") \(root.name)")

            if expanded && !root.children.isEmpty {
                VStack(spacing: space.sm) {
                    ForEach(root.children, id: \.id) { sub in subRow(sub) }
                }
                .padding(.leading, space.lg)
                .overlay(alignment: .leading) { color.opacity(0.4).frame(width: 2) }
                .padding(.leading, 6)
                .padding(.bottom, space.sm)
            }
        }
    }

    private func subRow(_ sub: SpendNode) -> some View {
        VStack(spacing: space.xs) {
            HStack {
                Text(sub.name).font(KiraTheme.font("xs")).muted().lineLimit(1)
                Spacer(minLength: space.sm)
                Figure(node: sub, hasPrev: hasPrev, step: "xs", ink: KiraTheme.color("muted-foreground"))
            }
            if !sub.children.isEmpty {
                let faint = KiraTheme.color("muted-foreground").opacity(0.7)
                VStack(spacing: space.xxs) {
                    ForEach(sub.children, id: \.id) { item in
                        HStack {
                            Text(item.name).font(KiraTheme.font("xs")).foregroundStyle(faint).lineLimit(1)
                            Spacer(minLength: space.sm)
                            Figure(node: item, hasPrev: hasPrev, step: "xs", ink: faint)
                        }
                    }
                }
                .padding(.leading, space.md)
                .overlay(alignment: .leading) { KiraTheme.color("border").opacity(0.4).frame(width: 1) }
            }
        }
    }
}

/// The amount, and under it the line against last cycle.
private struct Figure: View {
    let node: SpendNode
    let hasPrev: Bool
    let step: String
    let ink: Color

    var body: some View {
        VStack(alignment: .trailing, spacing: 0) {
            Text(summaryMoney(node.spent)).font(KiraTheme.font(step)).foregroundStyle(ink)
            if hasPrev { DeltaLine(view: node.delta) }
        }
    }
}

/// Soft ground, strong icon, by type: the web's colours for money out, in
/// and moved.
struct TypeStyle {
    let symbol: String
    let soft: Color
    let strong: Color
    let ink: Color

    init(_ type: TxType) {
        let role = switch type { case .expense: "danger"; case .income: "success"; case .transfer: "info" }
        symbol = switch type { case .expense: "arrow.up.right"; case .income: "arrow.down.left"; case .transfer: "arrow.left.arrow.right" }
        soft = KiraTheme.color("\(role)-soft")
        strong = KiraTheme.color("\(role)-strong")
        ink = KiraTheme.color(role)
    }
}

/// The web's "Recent Transactions": the five newest under day headings, each
/// worded by KiraCore as the Transactions tab words it.
struct RecentCard: View {
    let recent: [KiraCore.Transaction]
    let data: CycleData
    let onViewAll: () -> Void
    private let space = KiraTheme.spacing

    var body: some View {
        KiraCard {
            KiraCardTitle(text: "Recent transactions") {
                Button("View all", action: onViewAll)
                    .font(KiraTheme.font("xs")).muted().buttonStyle(.plain)
                    .padding(.horizontal, space.sm)
                    // 44pt to tap, however small the words (DESIGN.md, Touch).
                    .frame(minHeight: KiraTheme.touchTarget).contentShape(Rectangle())
            }
            if recent.isEmpty {
                Text("No transactions yet. Tap + to log one.").font(KiraTheme.font("sm")).muted()
            } else {
                let cats = Dictionary(data.categories.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
                let names = Dictionary(data.accounts.map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(groups.enumerated()), id: \.offset) { i, group in
                        Text(group.label).font(KiraTheme.font("xs", .medium)).muted()
                            .padding(.top, i == 0 ? 0 : space.md).padding(.bottom, space.sm)
                        ForEach(group.txs, id: \.id) { tx in
                            let style = TypeStyle(tx.type)
                            HStack(spacing: space.md) {
                                Image(systemName: style.symbol).font(.system(size: 13, weight: .semibold))
                                    .foregroundStyle(style.strong)
                                    .frame(width: 32, height: 32).background(style.soft, in: Circle())
                                VStack(alignment: .leading, spacing: 0) {
                                    Text(txRowTitle(tx, cats)).font(KiraTheme.font("sm", .medium)).lineLimit(1)
                                    Text(txRowSubtitle(tx) { names[$0] }).font(KiraTheme.font("xs")).muted().lineLimit(1)
                                }
                                Spacer(minLength: space.sm)
                                Text(txRowAmount(tx)).font(KiraTheme.font("sm", .semibold)).foregroundStyle(style.ink)
                            }
                            .padding(.vertical, space.sm)
                        }
                    }
                }
            }
        }
    }

    /// Consecutive rows under one heading, as the web groups them.
    private var groups: [(label: String, txs: [KiraCore.Transaction])] {
        let today = LocalDate.today()
        var out: [(label: String, txs: [KiraCore.Transaction])] = []
        for tx in recent {
            guard let day = LocalDate(iso: tx.date) else { continue }
            let label = day == today ? "Today" : day == today.plusDays(-1) ? "Yesterday" : day.formatted("EEEE, d MMM yyyy")
            if out.last?.label == label { out[out.count - 1].txs.append(tx) } else { out.append((label, [tx])) }
        }
        return out
    }
}
