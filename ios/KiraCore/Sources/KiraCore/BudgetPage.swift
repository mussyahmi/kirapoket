/// The Budget page's sums: the Summary and the "Budgets by category" tree.
/// Port of `BudgetPage.kt` (`src/lib/budgetPage.ts`), held to
/// `fixtures/money.json` (`budgetPage`).
///
/// `categories` is every category, archived included, so spending on an
/// archived item still finds its group; `active` decides what is budgeted and
/// shown. `txs` are the cycle's.
public struct BudgetPlan: Equatable, Sendable {
    /// Earned income logged this cycle ("Received").
    public let actualIncome: Double
    /// The expected income lines added up ("Expected").
    public let forecastIncome: Double
    /// Your own share of every expense this cycle.
    public let totalSpent: Double
    /// Every active item's budget for the cycle ("Set aside in budgets").
    public let totalBudgeted: Double
    /// Spent on items and groups with no budget, or no known category.
    public let unbudgeted: Double
    /// How far items went past their budgets, added up.
    public let overBudget: Double
}

public struct BudgetLine: Equatable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let budget: Double
    public let spent: Double
}

public struct BudgetGroup: Equatable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let budget: Double
    public let spent: Double
    /// Spent on this group's items that have a budget: what its bar measures.
    public let budgetedSpent: Double
    /// Items with a budget or spending, in the user's order.
    public let items: [BudgetLine]
    /// Ids of the items spent to the last sen, folded away by default.
    public let usedUp: [String]
}

public struct BudgetRoot: Equatable, Sendable, Identifiable {
    public let id: String
    public let name: String
    public let type: String?
    public let budget: Double
    public let spent: Double
    public let groups: [BudgetGroup]
}

public enum IncomeMode: String, Sendable { case actual, forecast }

private struct BudgetMaps {
    let byId: [String: Category]
    let itemSpent: [String: Double]
    let groupSpent: [String: Double]
    /// In the order the groups were given, as the web's object.
    let groupBudget: [(id: String, budget: Double)]
    func budget(ofGroup id: String) -> Double { groupBudget.first { $0.id == id }?.budget ?? 0 }
}

private func budgetMaps(_ categories: [Category], _ active: [Category], _ txs: [Transaction], _ range: CycleRange) -> BudgetMaps {
    var byId: [String: Category] = [:]
    for c in categories where byId[c.id] == nil { byId[c.id] = c }
    var itemSpent: [String: Double] = [:]
    var groupSpent: [String: Double] = [:]
    for t in txs {
        guard isOwnExpense(t), let catId = t.categoryId, !catId.isEmpty else { continue }
        let own = ownShare(t)
        var c = byId[catId]
        if let item = c, item.level == 3 { itemSpent[item.id, default: 0] += own }
        while let cur = c, cur.level != 2, let parent = cur.parentId { c = byId[parent] }
        if let group = c, group.level == 2 { groupSpent[group.id, default: 0] += own }
    }
    // Archived items stop counting toward their group's budget.
    let groupBudget = active.filter { $0.level == 2 }.map { g in
        (id: g.id, budget: active.filter { $0.level == 3 && $0.parentId == g.id }
            .reduce(0.0) { $0 + effectiveCatBudget($1, range) })
    }
    return BudgetMaps(byId: byId, itemSpent: itemSpent, groupSpent: groupSpent, groupBudget: groupBudget)
}

public func budgetPlan(_ categories: [Category], _ active: [Category], _ txs: [Transaction],
                       _ range: CycleRange, forecast: [Double]) -> BudgetPlan {
    let m = budgetMaps(categories, active, txs, range)
    var unbudgeted = 0.0
    for t in txs {
        guard isOwnExpense(t), let catId = t.categoryId, !catId.isEmpty else { continue }
        if let c = m.byId[catId] {
            if c.level == 3 && effectiveCatBudget(c, range) == 0 { unbudgeted += ownShare(t) }
            else if c.level == 2 && m.budget(ofGroup: c.id) == 0 { unbudgeted += ownShare(t) }
        } else {
            unbudgeted += ownShare(t)
        }
    }
    var overBudget = 0.0
    for c in active where c.level == 3 {
        let budget = effectiveCatBudget(c, range)
        let spent = m.itemSpent[c.id] ?? 0
        if budget > 0 && spent > budget { overBudget += spent - budget }
    }
    return BudgetPlan(
        actualIncome: sumEarnedIncome(txs),
        forecastIncome: forecast.reduce(0, +),
        totalSpent: txs.reduce(0.0) { $0 + ownShare($1) },
        totalBudgeted: m.groupBudget.reduce(0.0) { $0 + $1.budget },
        unbudgeted: unbudgeted,
        overBudget: overBudget
    )
}

/// "Left to budget": income with no plan yet. Negative means over-planned.
public func leftToBudget(_ p: BudgetPlan, income: Double) -> Double {
    income - p.totalBudgeted - p.unbudgeted - p.overBudget
}

/// Received or Expected before the user has picked one.
public func defaultIncomeMode(_ p: BudgetPlan, forecastCount: Int) -> IncomeMode {
    p.actualIncome == 0 && forecastCount > 0 ? .forecast : .actual
}

private let rootOrder = ["needs": 0, "wants": 1, "savings": 2]

public func budgetTree(_ categories: [Category], _ active: [Category], _ txs: [Transaction],
                       _ range: CycleRange) -> [BudgetRoot] {
    let m = budgetMaps(categories, active, txs, range)
    let order = { (c: Category) in c.sortOrder ?? 0 }
    let roots = stableSorted(categories.filter { $0.level == 1 }) {
        (rootOrder[$0.type ?? ""] ?? 9) < (rootOrder[$1.type ?? ""] ?? 9)
    }
    var out: [BudgetRoot] = []
    for r in roots {
        var groups: [BudgetGroup] = []
        let rootGroups = stableSorted(active.filter { $0.level == 2 && $0.parentId == r.id }) { order($0) < order($1) }
        for g in rootGroups {
            let budget = m.budget(ofGroup: g.id)
            let spent = m.groupSpent[g.id] ?? 0
            if budget <= 0 && spent <= 0 { continue }
            let lines = stableSorted(active.filter { $0.level == 3 && $0.parentId == g.id }) { order($0) < order($1) }
                .map { BudgetLine(id: $0.id, name: $0.name, budget: effectiveCatBudget($0, range), spent: m.itemSpent[$0.id] ?? 0) }
            let items = lines.filter { $0.budget > 0 || $0.spent > 0 }
            groups.append(BudgetGroup(
                id: g.id, name: g.name, budget: budget, spent: spent,
                budgetedSpent: lines.reduce(0.0) { $1.budget > 0 ? $0 + $1.spent : $0 },
                items: items,
                usedUp: items.filter { $0.budget > 0 && $0.budget - $0.spent == 0 }.map(\.id)
            ))
        }
        if groups.isEmpty { continue }
        out.append(BudgetRoot(
            id: r.id, name: r.name, type: r.type,
            budget: groups.reduce(0.0) { $0 + $1.budget },
            spent: groups.reduce(0.0) { $0 + $1.spent },
            groups: groups
        ))
    }
    return out
}

/// The root opened by default: the most spent, a tie to the earlier one.
public func largestRoot(_ tree: [BudgetRoot]) -> String? {
    var best: BudgetRoot?
    for r in tree where r.spent > 0 && (best == nil || r.spent > best!.spent) { best = r }
    return best?.id
}
