import Foundation

// The Debts screen's answer and list, ported from android/core Debts.kt and
// held to fixtures/balance.json `debts`.

public struct DebtSide: Equatable, Sendable {
    public let direction: DebtDirection
    /// What is still outstanding, in RM.
    public let total: Double
    /// "to Aiman", "to Aiman and Bob", "by Hafiz and 2 others".
    public let people: String
}

/// What you owe leads; what you're owed supports it. Owing nothing, it leads.
public struct DebtSummary: Equatable, Sendable {
    public let lead: DebtSide
    public let other: DebtSide?
}

public func debtSummary(_ debts: [DueDebt]) -> DebtSummary? {
    func side(_ direction: DebtDirection) -> DebtSide? {
        // One person, however many debts, keyed as the list groups them; in
        // first-seen order, as the web's Map keeps it.
        var order: [String] = []
        var byPerson: [String: (name: String, total: Double)] = [:]
        for d in debts where !d.settled && d.direction == direction && d.amount > 0 {
            let key = personKey(d.personName)
            if byPerson[key] == nil {
                order.append(key)
                byPerson[key] = (d.personName.trimmingCharacters(in: .whitespacesAndNewlines), 0)
            }
            byPerson[key]!.total += d.amount
        }
        if order.isEmpty { return nil }
        let people = stableSorted(order.map { byPerson[$0]! }) { a, b in
            a.total != b.total ? a.total > b.total : a.name < b.name
        }
        var total = 0.0
        for p in people { total += p.total }
        let word = direction == .iOwe ? "to" : "by"
        let names = switch people.count {
        case 1: people[0].name
        case 2: "\(people[0].name) and \(people[1].name)"
        default: "\(people[0].name) and \(people.count - 1) others"
        }
        return DebtSide(direction: direction, total: total, people: "\(word) \(names)")
    }
    if let owe = side(.iOwe) { return DebtSummary(lead: owe, other: side(.theyOwe)) }
    if let owed = side(.theyOwe) { return DebtSummary(lead: owed, other: nil) }
    return nil
}

public struct DebtGroup: Sendable {
    /// The person, lowercased and trimmed: one group however it is typed.
    public let key: String
    /// As the newest of their debts spells it.
    public let displayName: String
    /// Newest first, by the date the debt was made.
    public let debts: [DueDebt]
}

/// One group per person. Open: each person's debts newest first, people by
/// their newest debt. Settled: people by the day they last settled. Ties keep
/// the order given, as the web's (stable) sort does.
public func groupDebts(_ debts: [DueDebt], settled: Bool) -> [DebtGroup] {
    let chosen = stableSorted(debts.filter { $0.settled == settled }) { $0.date > $1.date }
    var order: [String] = []
    var map: [String: [DueDebt]] = [:]
    for d in chosen {
        let key = personKey(d.personName)
        if map[key] == nil { order.append(key) }
        map[key, default: []].append(d)
    }
    let groups = order.map { key -> (DebtGroup, String) in
        let g = map[key]!
        let latest = settled ? g.map { $0.settledDate ?? $0.date }.max()! : g[0].date
        return (DebtGroup(key: key, displayName: g[0].personName, debts: g), latest)
    }
    return stableSorted(groups) { $0.1 > $1.1 }.map(\.0)
}

/// JavaScript's `trim().toLowerCase()`.
private func personKey(_ name: String) -> String {
    name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
}

/// Swift's sort is not stable; the web's is, and ties must land the same.
func stableSorted<T>(_ items: [T], by before: (T, T) -> Bool) -> [T] {
    items.enumerated().sorted { a, b in
        before(a.element, b.element) || (!before(b.element, a.element) && a.offset < b.offset)
    }.map(\.element)
}

/// Payments left on an instalment debt, derived from what is still owing so
/// it can never disagree with the balance: RM2,121 at RM707 a month reads 3.
/// The 0.005 keeps a sen of rounding from adding a payment. Nil without an
/// instalment.
public func paymentsLeft(amount: Double, installmentAmount: Double?) -> Int? {
    guard let i = installmentAmount, i > 0 else { return nil }
    return Int((amount / i - 0.005).rounded(.up))
}
