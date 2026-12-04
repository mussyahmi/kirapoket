import Foundation

// Home's cycle summary card, ported from android/core CycleSummary.kt and
// held to fixtures/money.json `summary`.

/// Ringgit as the card prints them: toFixed(2) on the exact double first
/// (2.675 is 2.67499..., so "RM 2.67" here and "RM 2.68" in formatRinggit).
public func summaryMoney(_ n: Double) -> String {
    let v = Double(exactFixed(n, 2))!
    return formatRinggit(v == 0 ? 0 : v)
}

public struct CycleFigures: Sendable {
    /// Earned income and gifts; loans and withdrawals are not income.
    public let income: Double
    /// Your own share of what was spent.
    public let expenses: Double
    public let remaining: Double
    /// Loans taken and savings withdrawn: money in that isn't income.
    public let borrowed: Double
    public let borrowedLabel: String
    public let gifts: Double
    public let held: HeldForOthers
}

/// Summed in list order, as the web's reduce does, so the doubles agree.
public func cycleFigures(_ txs: [Transaction]) -> CycleFigures {
    let income = sumEarnedIncome(txs)
    let expenses = txs.reduce(0.0) { $0 + ownShare($1) }
    let n = nonIncomeInflowBreakdown(txs)
    let label = n.borrowed > 0 && n.withdrawn > 0 ? "Borrowed or withdrawn this cycle"
        : n.borrowed > 0 ? "Borrowed this cycle" : "Withdrawn from savings this cycle"
    return CycleFigures(income: income, expenses: expenses, remaining: income - expenses, borrowed: n.total,
                        borrowedLabel: label, gifts: sumGiftIncome(txs), held: heldForOthersBalance(txs))
}

/// The meter under the hero. fill runs 0 to 100.
public struct SpendMeterView: Equatable, Sendable {
    public let fill: Double
    public let spentLabel: String
    public let leftLabel: String
    public let over: Bool
}

/// Nil when there is nothing to measure against. Halves go up, as JS's Math.round.
public func spendMeterView(spent: Double, total: Double, remaining: Double) -> SpendMeterView? {
    guard total > 0 else { return nil }
    let pct = spent / total * 100
    let leftPct = 100 - pct
    let over = remaining < 0
    let spentLabel = (pct >= 99.5 && pct < 100 ? "~100" : String(Int64(javaRound(pct)))) + "% spent"
    let leftLabel = over ? "over budget"
        : remaining > 0 && leftPct < 0.5 ? "<1% left"
        : "\(max(0, Int64(javaRound(leftPct))))% left"
    return SpendMeterView(fill: min(max(pct, 0), 100), spentLabel: spentLabel, leftLabel: leftLabel, over: over)
}

public struct HeroDelta: Equatable, Sendable {
    public let up: Bool
    public let label: String
}

/// The pill under the hero: "RM 120.00 vs last cycle", or nil for none.
public func heroDelta(remaining: Double, prevRemaining: Double?, hasPrev: Bool) -> HeroDelta? {
    let diff = prevRemaining.map { remaining - $0 } ?? 0
    if !hasPrev || abs(diff) < 0.01 { return nil }
    return HeroDelta(up: diff > 0, label: "\(summaryMoney(abs(diff))) vs last cycle")
}

/// The line under Income or Expenses.
public enum DeltaView: Equatable, Sendable {
    /// Last cycle had none of it.
    case new
    /// Within a sen of last cycle.
    case same
    /// good when spending fell or income rose.
    case change(up: Bool, good: Bool, amount: String)
}

public enum DeltaDirection: Sendable { case expense, income }

public func deltaView(_ current: Double, prev: Double?, direction: DeltaDirection = .expense, showZero: Bool = false,
                      money: (Double) -> String = summaryMoney) -> DeltaView? {
    if (prev == nil || prev == 0) && current > 0 { return .new }
    guard let prev else { return nil }
    let diff = current - prev
    if abs(diff) < 0.01 { return showZero ? .same : nil }
    let up = diff > 0
    return .change(up: up, good: direction == .expense ? !up : up, amount: money(abs(diff)))
}

public struct HeldLine: Equatable, Sendable {
    public let label: String
    public let amount: String
    public let overpaid: Bool
}

/// Shown whenever anything was held, including once it is all spent.
public func heldLine(held: Double, left: Double) -> HeldLine? {
    guard held > 0 else { return nil }
    let overpaid = left < -0.005
    let label = left > 0.005 ? "Still holding for others"
        : overpaid ? "Paid for others beyond what you held" : "All of what you held has been paid out"
    return HeldLine(label: label, amount: summaryMoney(abs(left)), overpaid: overpaid)
}
