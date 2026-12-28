import Foundation

// What the Categories screen allows, and what it writes. A port of
// `src/lib/categoryRules.ts` (via CategoryRules.kt), held to
// fixtures/money.json `categoryRules`, so a phone save writes the same
// document as the website's and all three clients refuse the same deletes.

/// Made and used by the Debts flow, so they cannot be renamed, archived or deleted.
public let protectedGroups = ["Debt Repayment", "Money Lent"]
/// Their items are created by the Debts flow, so manual Add item is not offered.
public let autoItemGroups = ["Money Lent"]

public struct CategoryActions: Equatable, Sendable {
    public let addItem, rename, archive, delete: Bool
}

public func categoryActions(_ c: Category) -> CategoryActions {
    switch c.level {
    case 1: return CategoryActions(addItem: false, rename: false, archive: false, delete: false)
    case 2:
        let open = !protectedGroups.contains(c.name)
        return CategoryActions(addItem: !autoItemGroups.contains(c.name), rename: open, archive: open, delete: open)
    default: return CategoryActions(addItem: false, rename: true, archive: true, delete: true)
    }
}

/// Why `target` cannot be deleted, in the delete sheet's words, or nil.
/// `linkedTxCount` is every transaction on the item, all time, counted on the server.
public func deleteBlockReason(_ target: Category, _ categories: [Category], linkedTxCount: Int) -> String? {
    if target.level == 2 && protectedGroups.contains(target.name) {
        return "This is a system category and cannot be deleted."
    }
    if target.level == 2 {
        let n = categories.filter { $0.level == 3 && $0.parentId == target.id }.count
        if n > 0 { return "This subcategory has \(n) item\(n > 1 ? "s" : "") inside it. Delete all items first." }
    }
    if target.level == 3 && linkedTxCount > 0 {
        return "\(linkedTxCount) transaction\(linkedTxCount > 1 ? "s are" : " is") linked to this item. Reassign or delete them first."
    }
    return nil
}

/// Budget subtotals by group and root id: non-archived items, then non-archived groups.
public func categorySubtotals(_ categories: [Category], _ range: CycleRange) -> [String: Double] {
    var out: [String: Double] = [:]
    for g in categories where g.level == 2 {
        out[g.id] = categories.filter { $0.level == 3 && $0.parentId == g.id && !$0.archived }
            .reduce(0) { $0 + effectiveCatBudget($1, range) }
    }
    for r in categories where r.level == 1 {
        out[r.id] = categories.filter { $0.level == 2 && $0.parentId == r.id && !$0.archived }
            .reduce(0) { $0 + (out[$1.id] ?? 0) }
    }
    return out
}

/// The add/edit form as typed. `budgetType` is "cycle" or "daily".
public struct CategoryForm: Equatable, Sendable {
    public var name = ""
    public var budgetType = "cycle"
    public var budget = ""
    public var budgetWeekdays = [0, 1, 2, 3, 4, 5, 6]
    public var dueDay = ""
    public var note = ""
    public var links: [String] = []
    public var color = ""
    public init(name: String = "", budgetType: String = "cycle", budget: String = "",
                budgetWeekdays: [Int] = [0, 1, 2, 3, 4, 5, 6], dueDay: String = "", note: String = "",
                links: [String] = [], color: String = "") {
        self.name = name; self.budgetType = budgetType; self.budget = budget; self.budgetWeekdays = budgetWeekdays
        self.dueDay = dueDay; self.note = note; self.links = links; self.color = color
    }
}

private func trimmed(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
/// Strict, as JavaScript's `Number()`: "12,50" is refused, not read as 12.
private func amountOf(_ s: String) -> Double? { let t = trimmed(s); return t.isEmpty ? nil : Double(t) }
private func wholeDay(_ s: String) -> Int? {
    guard let d = amountOf(s), d.isFinite, d.rounded() == d, abs(d) < 1e9 else { return nil }
    return Int(d)
}

public func validateCategoryForm(_ form: CategoryForm) -> String? {
    if trimmed(form.name).isEmpty { return "Category name is required." }
    if !trimmed(form.budget).isEmpty {
        guard let b = amountOf(form.budget), b.isFinite, b >= 0 else { return "Please enter a valid budget amount." }
    }
    if !trimmed(form.dueDay).isEmpty {
        guard let d = wholeDay(form.dueDay), (1...31).contains(d) else { return "Due day must be a day of the month, 1 to 31." }
    }
    if !trimmed(form.budget).isEmpty && form.budgetType == "daily" && form.budgetWeekdays.isEmpty {
        return "Pick at least one day for this budget."
    }
    return nil
}

/// The fields an edit writes. A nil value means delete the field.
public func categoryEditFields(_ form: CategoryForm, _ range: CycleRange) -> [String: Any?] {
    let hasBudget = !trimmed(form.budget).isEmpty
    let weekdays: [Int]? = hasBudget && form.budgetType == "daily" ? form.budgetWeekdays.sorted() : nil
    let links = form.links.map(trimmed).filter { !$0.isEmpty }
    let note = trimmed(form.note), color = trimmed(form.color)
    return [
        "name": trimmed(form.name),
        "budget": hasBudget ? amountOf(form.budget) : nil,
        "budgetType": hasBudget ? form.budgetType : nil,
        "budgetDays": weekdays.map { countWeekdays($0, range) },
        "budgetWeekdays": weekdays,
        "budgetSelectedDates": nil,
        "dueDay": trimmed(form.dueDay).isEmpty ? nil : wholeDay(form.dueDay),
        "note": note.isEmpty ? nil : note,
        "links": links.isEmpty ? nil : links,
        "color": color.isEmpty ? nil : color,
    ]
}

/// The document a new category is created with: no empty fields.
public func categoryCreateFields(_ form: CategoryForm, level: Int, parentId: String?, type: String?,
                                 _ range: CycleRange) -> [String: Any?] {
    var out: [String: Any?] = ["name": trimmed(form.name), "level": level, "parentId": parentId]
    if let type { out["type"] = type }
    for (k, v) in categoryEditFields(form, range) where k != "name" { if let v { out[k] = v } }
    return out
}
