import Foundation

// What saving, editing or deleting a transaction does to account balances,
// and the activity-log line it writes. Ported from android/core Balance.kt,
// held to fixtures/balance.json.
//
// Effects are deltas, applied with Firestore's increment in the same batch as
// the transaction, never a new balance computed from a loaded one: with two
// devices open, that would overwrite the other's change.

/// Account id to signed change in ringgit, in first-touched order. Accounts
/// that do not move are absent; no account appears twice.
public typealias BalanceEffect = [(String, Double)]

private struct EffectBuilder {
    var order: [String] = []
    var sums: [String: Double] = [:]
    mutating func add(_ id: String, _ d: Double) {
        if sums[id] == nil { order.append(id) }
        sums[id, default: 0] += d
    }
    /// Drops zero entries (including -0.0) and rounds what is left.
    var tidy: BalanceEffect {
        order.compactMap { id in
            let v = roundToSen(sums[id]!)
            return v == 0 ? nil : (id, v)
        }
    }
}

public func balanceEffect(_ tx: Transaction) -> BalanceEffect {
    var b = EffectBuilder()
    switch tx.type {
    case .expense: b.add(tx.accountId, -tx.amount)
    case .income: b.add(tx.accountId, tx.amount)
    case .transfer:
        b.add(tx.accountId, -tx.amount)
        if let to = tx.toAccountId { b.add(to, tx.amount) }
    }
    return b.tidy
}

/// The exact reverse of saving.
public func deleteBalanceEffect(_ tx: Transaction) -> BalanceEffect {
    var b = EffectBuilder()
    for (id, d) in balanceEffect(tx) { b.add(id, -d) }
    return b.tidy
}

/// Undo the old, apply the new, net per account.
public func editBalanceEffect(_ before: Transaction, _ after: Transaction) -> BalanceEffect {
    var b = EffectBuilder()
    for (id, d) in deleteBalanceEffect(before) { b.add(id, d) }
    for (id, d) in balanceEffect(after) { b.add(id, d) }
    return b.tidy
}

/// What an account will read after the effect, to the sen. For the confirm
/// sheet only: the stored balance is moved by increment, never set to this.
public func projectedBalance(_ current: Double, _ effect: BalanceEffect, _ accountId: String) -> Double {
    roundToSen(current + (effect.first { $0.0 == accountId }?.1 ?? 0))
}

/// Keeps only accounts that exist: an update to a missing document fails the
/// whole batch, and the transaction with it.
public func onlyKnownAccounts(_ effect: BalanceEffect, _ knownIds: [String]) -> BalanceEffect {
    let known = Set(knownIds)
    return effect.filter { known.contains($0.0) }
}

// ── Activity log ──────────────────────────────────────────────────────────

/// "Needs > Food & Drinks > Groceries", or as much of it as exists.
public func categoryPath(_ categoryId: String?, _ categories: [Category]) -> String {
    guard let categoryId, let cat = categories.first(where: { $0.id == categoryId }) else { return "" }
    if cat.level == 1 { return cat.name }
    guard let parent = categories.first(where: { $0.id == cat.parentId }) else { return cat.name }
    if parent.level == 1 { return "\(parent.name) > \(cat.name)" }
    if let grandparent = categories.first(where: { $0.id == parent.parentId }) {
        return "\(grandparent.name) > \(parent.name) > \(cat.name)"
    }
    return "\(parent.name) > \(cat.name)"
}

/// JavaScript's toFixed(scale), as Java's `BigDecimal(n).setScale(scale,
/// HALF_UP)`: rounds the exact binary value half away from zero, no grouping.
/// printf's %.Nf would round an exact tie (0.125) to even.
func exactFixed(_ n: Double, _ scale: Int) -> String {
    // Exact digits of the binary value, then half up on the next decimal.
    let exact = String(format: "%.60f", abs(n))
    let parts = exact.split(separator: ".")
    let frac = Array(parts[1])
    var v = Decimal(string: String(parts[0]) + "." + String(frac[0..<scale]))!
    if frac[scale] >= "5" { v += Decimal(sign: .plus, exponent: -scale, significand: 1) }
    let unit = NSDecimalNumber(decimal: v).stringValue.split(separator: ".", omittingEmptySubsequences: false)
    var digits = String(unit[0])
    if scale > 0 {
        let f = unit.count > 1 ? String(unit[1]) : ""
        digits += "." + f + String(repeating: "0", count: scale - f.count)
    }
    return (n < 0 && v != 0 ? "-" : "") + digits
}

func toFixed2(_ n: Double) -> String { exactFixed(n, 2) }

private func rm(_ n: Double) -> String { "RM \(toFixed2(n))" }

private extension TxType {
    var word: String {
        switch self { case .expense: "expense"; case .income: "income"; case .transfer: "transfer" }
    }
}

private func withPath(_ path: String) -> String { path.isEmpty ? "" : " · \(path)" }

public func addedActivity(_ tx: Transaction, _ categories: [Category]) -> String {
    "Added \(tx.type.word) \(rm(tx.amount))\(withPath(categoryPath(tx.categoryId, categories)))"
}

public func editedActivity(_ before: Transaction, _ after: Transaction, _ categories: [Category]) -> String {
    let amount = before.amount != after.amount ? "\(rm(before.amount)) → \(rm(after.amount))" : rm(after.amount)
    return "Edited \(after.type.word) \(amount)\(withPath(categoryPath(after.categoryId, categories)))"
}

public func deletedActivity(_ tx: Transaction, _ categories: [Category]) -> String {
    "Deleted \(tx.type.word) \(rm(tx.amount))\(withPath(categoryPath(tx.categoryId, categories)))"
}

/// "Short by" only when this save pushes the account below zero.
public func leavesShort(_ current: Double, _ projected: Double) -> Bool {
    let after = roundToSen(projected)
    return after < 0 && after < roundToSen(current)
}

/// A balance to the sen. Stored balances move by increment, so decimal
/// amounts leave float drift (RM50 stored as 49.99999999999999). Every read
/// and every "short" check goes through this. Half a sen rounds up, as the
/// web's `roundToSen`, pinned by the fixture's `roundToSen`.
public func roundToSen(_ n: Double) -> Double { (n * 100 + 0.5).rounded(.down) / 100 + 0 }

/// Home's Accounts total. Summed in list order, as the web's reduce does.
public func accountsTotal(_ balances: [Double]) -> Double { balances.reduce(0, +) }

/// One account type's share of the money: a segment of the Accounts bar.
public struct TypeShare: Equatable, Sendable {
    public let type: String
    public let total: Double
}

/// The web's `accountTypeBreakdown`, pinned by the fixture's `typeBreakdown`:
/// each type's balances summed in list order, kept only when positive (a
/// credit card's debt has no width to draw), largest first, a tie keeping the
/// order the type first appears in. Pass the active accounts as
/// (type, balance), in list order.
public func accountTypeBreakdown(_ accounts: [(String, Double)]) -> [TypeShare] {
    var order: [String] = []
    var totals: [String: Double] = [:]
    for (type, balance) in accounts {
        if totals[type] == nil { order.append(type) }
        totals[type, default: 0] += balance
    }
    let shares = order.compactMap { t in totals[t].flatMap { $0 > 0 ? TypeShare(type: t, total: $0) : nil } }
    return stableSorted(shares, by: { $0.total > $1.total })
}
