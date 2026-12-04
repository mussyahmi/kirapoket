import Foundation

// Budgets per category, ported from android/core Budget.kt.

public let ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6]

public func countWeekdays(_ weekdays: [Int], _ range: CycleRange) -> Int {
    let wanted = Set(weekdays)
    var day = range.start, n = 0
    while day <= range.end {
        if wanted.contains(day.dayOfWeek) { n += 1 }
        day = day.plusDays(1)
    }
    return n
}

public func initialWeekdays(_ c: Category) -> [Int] {
    if let w = c.budgetWeekdays, !w.isEmpty { return w }
    if let dates = c.budgetSelectedDates, !dates.isEmpty {
        var seen: [Int] = []
        for s in dates { if let d = LocalDate(iso: s), !seen.contains(d.dayOfWeek) { seen.append(d.dayOfWeek) } }
        return seen.sorted()
    }
    return ALL_WEEKDAYS
}

public func dailyBudgetDays(_ c: Category, _ range: CycleRange? = nil) -> Int {
    if let w = c.budgetWeekdays, !w.isEmpty, let range { return countWeekdays(w, range) }
    return c.budgetDays ?? 30
}

public func effectiveCatBudget(_ c: Category, _ range: CycleRange? = nil) -> Double {
    guard let budget = c.budget else { return 0 }
    if c.budgetType == .daily { return budget * Double(dailyBudgetDays(c, range)) }
    return budget
}

/// The root and every descendant, in discovery order.
public func categorySubtreeIds(_ categories: [Category], rootId: String) -> [String] {
    var ids = [rootId]
    var frontier = [rootId]
    while !frontier.isEmpty {
        let next = categories.filter { c in c.parentId.map { frontier.contains($0) } ?? false }.map(\.id)
        for id in next where !ids.contains(id) { ids.append(id) }
        frontier = next
    }
    return ids
}

public struct BudgetImpact: Equatable, Sendable {
    public let categoryName: String
    public let budget: Double
    public let spent: Double
    public let projected: Double
    public var isOver: Bool { projected > budget }
    public var leftOrOver: Double { abs(budget - projected) }
    public var usedFraction: Double { min(max(projected / budget, 0), 1) }
}

public func computeBudgetImpact(categories: [Category], transactions: [Transaction], categoryId: String, amount: Double,
                                cycleStartStr: String, cycleEndStr: String, excludeTransactionId: String? = nil) -> BudgetImpact? {
    guard let cat = categories.first(where: { $0.id == categoryId }) else { return nil }
    let subtree = Set(categorySubtreeIds(categories, rootId: categoryId))
    let cycle = CycleRange(start: LocalDate(iso: cycleStartStr)!, end: LocalDate(iso: cycleEndStr)!)
    let budget = categories.filter { subtree.contains($0.id) }.reduce(0) { $0 + effectiveCatBudget($1, cycle) }
    if budget <= 0 { return nil }
    let spent = transactions.filter { t in
        isOwnExpense(t) && t.id != excludeTransactionId && t.categoryId.map { subtree.contains($0) } == true
            && t.date >= cycleStartStr && t.date <= cycleEndStr
    }.reduce(0) { $0 + ownShare($1) }
    return BudgetImpact(categoryName: cat.name, budget: budget, spent: spent, projected: spent + amount)
}
