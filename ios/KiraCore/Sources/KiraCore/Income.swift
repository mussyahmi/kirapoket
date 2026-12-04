import Foundation

// Where money came from and whose it was, ported from android/core Income.kt.

public struct IncomeSourceMeta: Sendable {
    public let value: IncomeSource
    public let label: String
    public let hint: String
    public let isIncome: Bool
}

public let INCOME_SOURCES: [IncomeSourceMeta] = [
    IncomeSourceMeta(value: .earned, label: "Earned", hint: "Salary, freelance, bonus, dividends.", isIncome: true),
    IncomeSourceMeta(value: .gift, label: "Gift", hint: "Duit raya, angpau, wedding money, government aid. Counts as income.", isIncome: true),
    IncomeSourceMeta(value: .returned, label: "Returned", hint: "Refunds, cashback, work claims, a friend paying you back. Excluded from your income total.", isIncome: false),
    IncomeSourceMeta(value: .borrowed, label: "Borrowed", hint: "Loans, BNPL, credit. Excluded from your income total.", isIncome: false),
    IncomeSourceMeta(value: .withdrawn, label: "Withdrawn", hint: "From your own savings: EPF, Tabung Haji, FD. Excluded from your income total.", isIncome: false),
    IncomeSourceMeta(value: .held, label: "Held for others", hint: "Money you're spending for someone else, like a group collection. Excluded from your income total.", isIncome: false),
]

public let DEFAULT_INCOME_SOURCE: IncomeSource = .earned

public func incomeSourceMeta(_ source: IncomeSource) -> IncomeSourceMeta {
    INCOME_SOURCES.first { $0.value == source } ?? INCOME_SOURCES[0]
}

public func incomeSourceOf(_ tx: Transaction) -> IncomeSource { tx.source ?? DEFAULT_INCOME_SOURCE }

public func isEarnedIncome(_ tx: Transaction) -> Bool {
    tx.type == .income && incomeSourceMeta(incomeSourceOf(tx)).isIncome
}

/// Java's `Math.round`: halves toward positive infinity. Swift's `rounded()`
/// takes halves away from zero, which differs below zero.
func javaRound(_ x: Double) -> Double { (x + 0.5).rounded(.down) }

func cents(_ n: Double) -> Double { javaRound(n * 100.0) / 100.0 }

public func othersShare(_ tx: Transaction) -> Double {
    guard tx.type == .expense else { return 0 }
    if tx.forOthers { return tx.amount }
    let part = tx.othersAmount ?? 0
    return cents(min(max(part, 0), tx.amount))
}

public func ownShare(_ tx: Transaction) -> Double {
    guard tx.type == .expense else { return 0 }
    return cents(tx.amount - othersShare(tx))
}

public func isOwnExpense(_ tx: Transaction) -> Bool { tx.type == .expense && ownShare(tx) > 0 }

public func isSplitExpense(_ tx: Transaction) -> Bool {
    tx.type == .expense && othersShare(tx) > 0 && ownShare(tx) > 0
}

public func whoseMoneyLabel(_ tx: Transaction, money: (Double) -> String) -> String? {
    guard tx.type == .expense else { return nil }
    if tx.forOthers { return "Someone else's money" }
    let theirs = othersShare(tx)
    return theirs > 0 ? "\(money(theirs)) someone else's" : nil
}

public func isNonIncomeInflow(_ tx: Transaction) -> Bool {
    guard tx.type == .income else { return false }
    let source = incomeSourceOf(tx)
    return source == .borrowed || source == .withdrawn
}

private func sum(_ txs: [Transaction]) -> Double { txs.reduce(0) { $0 + $1.amount } }

private func sumOfSource(_ txs: [Transaction], _ source: IncomeSource) -> Double {
    sum(txs.filter { $0.type == .income && incomeSourceOf($0) == source })
}

public func sumEarnedIncome(_ txs: [Transaction]) -> Double { sum(txs.filter(isEarnedIncome)) }
public func sumNonIncomeInflow(_ txs: [Transaction]) -> Double { sum(txs.filter(isNonIncomeInflow)) }

public struct NonIncomeInflow: Equatable, Sendable {
    public let borrowed: Double, withdrawn: Double, total: Double
}

public func nonIncomeInflowBreakdown(_ txs: [Transaction]) -> NonIncomeInflow {
    let b = sumOfSource(txs, .borrowed), w = sumOfSource(txs, .withdrawn)
    return NonIncomeInflow(borrowed: b, withdrawn: w, total: b + w)
}

public func sumGiftIncome(_ txs: [Transaction]) -> Double { sumOfSource(txs, .gift) }

public struct HeldForOthers: Equatable, Sendable {
    public let held: Double, paid: Double, left: Double
}

public func heldForOthersBalance(_ txs: [Transaction]) -> HeldForOthers {
    let held = sumOfSource(txs, .held)
    let paid = cents(txs.reduce(0) { $0 + othersShare($1) })
    return HeldForOthers(held: held, paid: paid, left: held - paid)
}
