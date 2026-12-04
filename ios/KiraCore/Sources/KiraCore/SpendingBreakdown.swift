import Foundation

// Home's "Spending by Category" card, ported from android/core
// SpendingBreakdown.kt and held to fixtures/money.json `spendingBreakdown`.

public struct SpendNode: Sendable {
    public let id: String
    public let name: String
    public let spent: Double
    /// Against last cycle; nil when there is none or nothing to say.
    public let delta: DeltaView?
    public let children: [SpendNode]
    /// needs, wants or savings on a root; empty below it.
    public let type: String
}

public struct SpendSlice: Sendable {
    public let id: String
    public let name: String
    public let type: String
    public let share: Double
    public let label: String
}

public struct SpendingBreakdown: Sendable {
    /// The card shows only with level-1 roots and something spent.
    public let show: Bool
    public let bar: [SpendSlice]
    public let roots: [SpendNode]
    /// The biggest root, open until the user picks their own.
    public let openByDefault: String?
}

private let ROOT_ORDER = ["needs": 0, "wants": 1, "savings": 2]

/// Insertion-ordered sums, as a JavaScript object's string keys are.
private struct OrderedSums {
    var keys: [String] = []
    var values: [String: Double] = [:]
    subscript(_ id: String) -> Double? { values[id] }
    mutating func add(_ id: String, _ d: Double) {
        if values[id] == nil { keys.append(id) }
        values[id, default: 0] += d
    }
}

/// Own spending per category at one level, each transaction rolled up to it.
private func spendingAt(_ txs: [Transaction], _ byId: [String: Category], _ level: Int) -> OrderedSums {
    var result = OrderedSums()
    for t in txs {
        guard isOwnExpense(t), let id = t.categoryId, !id.isEmpty else { continue }
        var cat = byId[id]
        if level < 3 {
            while let c = cat, c.level != level, let p = c.parentId { cat = byId[p] }
        }
        if let c = cat, c.level == level { result.add(c.id, ownShare(t)) }
    }
    return result
}

/// Stable sort by key, as Kotlin's sortedBy.
private func stableSorted(_ cs: [Category], by key: (Category) -> Int) -> [Category] {
    cs.enumerated().sorted { a, b in
        let x = key(a.element), y = key(b.element)
        return x != y ? x < y : a.offset < b.offset
    }.map(\.element)
}

/// prev is last cycle's transactions, or nil when it had none.
public func spendingBreakdown(_ txs: [Transaction], prev prevTxs: [Transaction]?, categories: [Category]) -> SpendingBreakdown {
    var byId: [String: Category] = [:]
    for c in categories { byId[c.id] = c }
    let roots = stableSorted(categories.filter { $0.level == 1 }) { ROOT_ORDER[$0.type ?? ""] ?? 9 }

    let now = Dictionary(uniqueKeysWithValues: (1...3).map { ($0, spendingAt(txs, byId, $0)) })
    let prev = prevTxs.map { p in Dictionary(uniqueKeysWithValues: (1...3).map { ($0, spendingAt(p, byId, $0)) }) }
    func delta(_ level: Int, _ id: String, _ spent: Double) -> DeltaView? {
        guard let prev else { return nil }
        return deltaView(spent, prev: prev[level]![id], direction: .expense, showZero: false, money: formatRinggit)
    }
    func spentAt(_ level: Int, _ id: String) -> Double { now[level]![id] ?? 0 }
    func childrenOf(_ id: String, level: Int) -> [Category] {
        stableSorted(categories.filter { $0.level == level && $0.parentId == id }) { $0.sortOrder ?? 0 }
            .filter { spentAt(level, $0.id) > 0 }
    }
    func node(_ c: Category, _ level: Int) -> SpendNode {
        let spent = spentAt(level, c.id)
        return SpendNode(id: c.id, name: c.name, spent: spent, delta: delta(level, c.id, spent),
                         children: level == 2 ? childrenOf(c.id, level: 3).map { node($0, 3) } : [], type: "")
    }

    let shown = roots.filter { spentAt(1, $0.id) != 0 }.map { r in
        let spent = spentAt(1, r.id)
        return SpendNode(id: r.id, name: r.name, spent: spent, delta: delta(1, r.id, spent),
                         children: childrenOf(r.id, level: 2).map { node($0, 2) }, type: r.type ?? "")
    }

    let slices = roots.map { ($0, $0.type ?? "", spentAt(1, $0.id)) }.filter { $0.2 > 0 }
    let total = slices.reduce(0.0) { $0 + $1.2 }

    var openByDefault: String? = nil
    var maxSpent = -1.0
    let level1 = now[1]!
    for id in level1.keys where level1[id]! > maxSpent {
        maxSpent = level1[id]!
        openByDefault = id
    }

    return SpendingBreakdown(
        show: !roots.isEmpty && txs.reduce(0.0) { $0 + ownShare($1) } > 0,
        bar: slices.map { c, type, value in
            let share = total > 0 ? value / total * 100 : 0
            // toFixed(0): the exact double, halves up.
            let pct = total > 0 ? exactFixed(share, 0) : "0"
            return SpendSlice(id: c.id, name: c.name, type: type, share: share, label: "\(c.name) \(pct)%")
        },
        roots: shown,
        openByDefault: openByDefault)
}
