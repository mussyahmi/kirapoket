/// The top of Budget, and Home's Budget card: "which item is running out?"
/// Port of `BudgetHeadline.kt`, held to `fixtures/money.json`.
///
/// - over: some item has spent past its budget; the furthest over leads.
/// - low: none over, but one has used 80% or more; the most used leads.
/// - ok: everything under 80%; the closest still leads.
///
/// `others` counts the rest in the lead's state, for "and 2 more".
public struct BudgetItem: Equatable, Sendable {
    public let id: String
    public let name: String
    public let budget: Double
    public let spent: Double
    public init(id: String, name: String, budget: Double, spent: Double) {
        self.id = id; self.name = name; self.budget = budget; self.spent = spent
    }
}

public enum BudgetState: String, Sendable { case over, low, ok }

public struct BudgetHeadline: Equatable, Sendable {
    public let state: BudgetState
    public let lead: BudgetItem
    public let others: Int
    /// The others in the lead's state, most urgent first.
    public let rest: [BudgetItem]
}

/// Used from here on counts as running low.
public let runningLow = 0.8

/// The web's `isUsedUp`: spent to the last sen of its budget, so done (rent
/// paid in full), not running low. Rounded as JS `Math.round` does (floor of
/// x + 0.5), so binary noise still counts and a sen past is over.
public func isUsedUp(_ budget: Double, _ spent: Double) -> Bool {
    budget > 0 && ((budget - spent) * 100 + 0.5).rounded(.down) == 0
}

/// Every item (level 3) with its budget for the cycle and your own share spent
/// on it, in the order given. `categories` are the active ones, `txs` the cycle's.
public func budgetItems(_ categories: [Category], _ txs: [Transaction], _ range: CycleRange) -> [BudgetItem] {
    var spent: [String: Double] = [:]
    for t in txs {
        guard isOwnExpense(t), let id = t.categoryId, !id.isEmpty else { continue }
        spent[id, default: 0] += ownShare(t)
    }
    return categories.filter { $0.level == 3 }
        .map { BudgetItem(id: $0.id, name: $0.name, budget: effectiveCatBudget($0, range), spent: spent[$0.id] ?? 0) }
}

public func budgetHeadline(_ items: [BudgetItem]) -> BudgetHeadline? {
    let budgeted = items.filter { $0.budget > 0 && !isUsedUp($0.budget, $0.spent) }
    guard !budgeted.isEmpty else { return nil }
    func used(_ i: BudgetItem) -> Double { i.spent / i.budget }
    func stateOf(_ i: BudgetItem) -> BudgetState {
        i.spent > i.budget ? .over : used(i) >= runningLow ? .low : .ok
    }
    // Most used first; a tie to the bigger amount past the budget, then the
    // order given (stableSorted: Swift's own sort is not stable).
    let ranked = stableSorted(budgeted) { a, b in
        used(a) != used(b) ? used(a) > used(b) : (a.spent - a.budget) > (b.spent - b.budget)
    }
    let lead = ranked[0]
    let state = stateOf(lead)
    let rest = state == .ok ? [] : Array(ranked.dropFirst().filter { stateOf($0) == state })
    return BudgetHeadline(state: state, lead: lead, others: rest.count, rest: rest)
}
