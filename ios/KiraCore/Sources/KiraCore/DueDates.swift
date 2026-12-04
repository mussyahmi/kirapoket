import Foundation

// Recurring bills in a cycle, ported from android/core DueDates.kt.

public enum DueState: String, Sendable { case paid, partial, due, overdue }

public struct DueStatus: Sendable {
    public let category: Category
    public let state: DueState
    public let paid: Double
    public let expected: Double?
    public let outstanding: Double?
    public let date: LocalDate
    public let daysAway: Int
}

public func dueDateInCycle(_ dueDay: Int, start: LocalDate, end: LocalDate) -> LocalDate? {
    if dueDay < 1 { return nil }
    for base in [start, end] {
        let d = LocalDate(year: base.year, month: base.month, day: min(dueDay, base.lengthOfMonth))!
        if d >= start && d <= end { return d }
    }
    return nil
}

public func dueThisCycle(_ categories: [Category], cycleTransactions: [Transaction], start: LocalDate, end: LocalDate,
                         today: LocalDate = .today()) -> [DueStatus] {
    var spentBy: [String: Double] = [:]
    for t in cycleTransactions where isOwnExpense(t) {
        guard let id = t.categoryId else { continue }
        spentBy[id, default: 0] += ownShare(t)
    }
    var out: [DueStatus] = []
    for c in categories {
        guard let dueDay = c.dueDay, let date = dueDateInCycle(dueDay, start: start, end: end) else { continue }
        let paid = spentBy[c.id] ?? 0
        let expected: Double? = (c.budget.map { $0 > 0 } == true && c.budgetType != .daily) ? c.budget : nil
        let settled = expected.map { paid >= $0 - 0.005 } ?? (paid > 0)
        let daysAway = today.daysUntil(date)
        let state: DueState = settled ? .paid : daysAway < 0 ? .overdue : paid > 0 ? .partial : .due
        out.append(DueStatus(category: c, state: state, paid: paid, expected: expected,
                             outstanding: expected.map { max($0 - paid, 0) }, date: date, daysAway: daysAway))
    }
    // Stable by date, as Kotlin's sortedBy.
    return out.enumerated().sorted { a, b in a.element.date == b.element.date ? a.offset < b.offset : a.element.date < b.element.date }.map(\.element)
}

public func outstandingBeforePayday(_ due: [DueStatus]) -> Double {
    due.filter { $0.state != .paid }.reduce(0) { $0 + ($1.outstanding ?? 0) }
}

public func amountDueNow(_ d: DebtDue) -> Double {
    if let i = d.installmentAmount, i > 0 { return min(i, d.amount) }
    return d.amount
}
