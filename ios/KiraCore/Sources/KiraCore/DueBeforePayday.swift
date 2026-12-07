import Foundation

// Home's "Due before payday" card, ported from android/core
// DueBeforePayday.kt and held to fixtures/money.json `dueBeforePayday`.

public enum DebtDirection: String, Codable, Sendable {
    case iOwe = "i_owe"
    case theyOwe = "they_owe"
}

/// A debt: the fields of the web's Debt that Home's card and the Debts screen
/// read. `amount` is what is still outstanding; `originalAmount` what it
/// started at, when payments have brought it down.
public struct DueDebt: Decodable, Sendable {
    public var id: String
    public var personName: String
    public var amount: Double
    public var installmentAmount: Double?
    public var note: String?
    public var direction: DebtDirection
    public var dueDate: String?
    public var settled: Bool
    /// yyyy-MM-dd, the day it was made; "" on a row without one.
    public var date: String
    public var originalAmount: Double?
    public var settledDate: String?

    public init(id: String, personName: String, amount: Double, installmentAmount: Double? = nil, note: String? = nil,
                direction: DebtDirection, dueDate: String? = nil, settled: Bool = false,
                date: String = "", originalAmount: Double? = nil, settledDate: String? = nil) {
        self.id = id; self.personName = personName; self.amount = amount; self.installmentAmount = installmentAmount
        self.note = note; self.direction = direction; self.dueDate = dueDate; self.settled = settled
        self.date = date; self.originalAmount = originalAmount; self.settledDate = settledDate
    }

    enum CodingKeys: String, CodingKey {
        case id, personName, amount, installmentAmount, note, direction, dueDate, settled, date, originalAmount, settledDate
    }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        personName = try c.decodeIfPresent(String.self, forKey: .personName) ?? ""
        amount = try c.decodeIfPresent(Double.self, forKey: .amount) ?? 0
        installmentAmount = try c.decodeIfPresent(Double.self, forKey: .installmentAmount)
        note = try c.decodeIfPresent(String.self, forKey: .note)
        direction = try c.decode(DebtDirection.self, forKey: .direction)
        dueDate = try c.decodeIfPresent(String.self, forKey: .dueDate)
        settled = try c.decodeIfPresent(Bool.self, forKey: .settled) ?? false
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        originalAmount = try c.decodeIfPresent(Double.self, forKey: .originalAmount)
        settledDate = try c.decodeIfPresent(String.self, forKey: .settledDate)
    }
}

public struct DueRow: Sendable {
    public let key: String
    public let categoryId: String?
    public let debtIds: [String]?
    public let name: String
    /// Nil when a bill has no budget, so there is no honest figure.
    public let amount: Double?
    /// yyyy-MM-dd
    public let date: String
    public let daysAway: Int
    public let overdue: Bool
    /// The line under the name: "Mak · 2 days overdue".
    public let detail: String
}

public struct DueBeforePayday: Sendable {
    public let rows: [DueRow]
    public let total: Double
    /// Rows with no amount, which the total therefore leaves out.
    public let noAmountCount: Int

    public init(rows: [DueRow], total: Double, noAmountCount: Int) {
        self.rows = rows; self.total = total; self.noAmountCount = noAmountCount
    }
}

private func whenDue(_ daysAway: Int, _ overdue: Bool) -> String {
    if overdue {
        let n = abs(daysAway)
        return "\(n) day\(n == 1 ? "" : "s") overdue"
    }
    return daysAway == 0 ? "Due today" : daysAway == 1 ? "Due tomorrow" : "Due in \(daysAway) days"
}

/// bills is dueThisCycle for the cycle on screen; today and cycleEnd are
/// yyyy-MM-dd. Debts group by person and due date, never person alone, and a
/// lone debt with a note is titled by it.
public func dueBeforePayday(bills: [DueStatus], debts: [DueDebt], today: String, cycleEnd: String) -> DueBeforePayday {
    let billRows: [DueRow] = bills.filter { $0.state != .paid }.map { b in
        let overdue = b.state == .overdue
        let progress: String? = if b.state == .partial, let e = b.expected, e != 0 {
            "\(summaryMoney(b.paid)) of \(summaryMoney(e)) paid"
        } else { nil }
        return DueRow(key: b.category.id, categoryId: b.category.id, debtIds: nil, name: b.category.name,
                      amount: b.outstanding, date: b.date.description, daysAway: b.daysAway, overdue: overdue,
                      detail: whenDue(b.daysAway, overdue) + (progress.map { " · \($0)" } ?? ""))
    }

    struct Group { let person: String; var total: Double; var balance: Double; var count: Int; let note: String?; let date: String; var ids: [String] }
    // Insertion order kept, as the web's Map keeps it: it numbers the keys.
    var keys: [String] = [], byDue: [String: Group] = [:]
    for d in debts {
        guard !d.settled, d.direction == .iOwe, let dueDate = d.dueDate, !dueDate.isEmpty, dueDate <= cycleEnd else { continue }
        let key = "\(d.personName)|\(dueDate)"
        let due = amountDueNow(DebtDue(amount: d.amount, installmentAmount: d.installmentAmount))
        if var seen = byDue[key] {
            seen.total += due; seen.balance += d.amount; seen.count += 1; seen.ids.append(d.id)
            byDue[key] = seen
        } else {
            keys.append(key)
            byDue[key] = Group(person: d.personName, total: due, balance: d.amount, count: 1, note: d.note, date: dueDate, ids: [d.id])
        }
    }
    let todayDate = LocalDate(iso: today)!
    let debtRows: [DueRow] = keys.enumerated().map { i, key in
        let v = byDue[key]!
        let alone = v.count == 1 && !(v.note ?? "").isEmpty
        let daysAway = todayDate.daysUntil(LocalDate(iso: v.date)!)
        let overdue = daysAway < 0
        let progress: String? = v.count > 1 ? "\(v.count) items"
            : v.balance > v.total + 0.005 ? "\(summaryMoney(v.balance)) left in total" : nil
        return DueRow(key: "debt:\(key):\(i)", categoryId: nil, debtIds: v.ids, name: alone ? v.note! : v.person,
                      amount: v.total, date: v.date, daysAway: daysAway, overdue: overdue,
                      detail: (alone ? "\(v.person) · " : "") + whenDue(daysAway, overdue) + (progress.map { " · \($0)" } ?? ""))
    }

    // Soonest first, then biggest; no amount sits last within a day. Stable.
    let rows = (billRows + debtRows).enumerated().sorted { a, b in
        if a.element.date != b.element.date { return a.element.date < b.element.date }
        let x = a.element.amount ?? -1, y = b.element.amount ?? -1
        if x != y { return x > y }
        return a.offset < b.offset
    }.map(\.element)
    return DueBeforePayday(rows: rows, total: rows.reduce(0.0) { $0 + ($1.amount ?? 0) },
                           noAmountCount: rows.filter { $0.amount == nil }.count)
}
