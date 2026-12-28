import Foundation

// The shapes the money maths works on, ported from android/core Models.kt
// (itself from src/lib/types.ts). Only the fields the arithmetic reads. Every
// field defaults when absent, as on the web: absent, not invalid.

public enum TxType: String, Codable, Sendable { case expense, income, transfer }

/// Where an inflow came from: not every ringgit that lands is income.
public enum IncomeSource: String, Codable, Sendable { case earned, gift, returned, borrowed, withdrawn, held }

public enum BudgetType: String, Codable, Sendable { case cycle, daily }

public struct Transaction: Codable, Equatable, Sendable, Identifiable {
    public var id: String = ""
    public var type: TxType = .expense
    public var amount: Double = 0
    /// `yyyy-MM-dd`. Compared as text, which sorts chronologically.
    public var date: String = ""
    public var accountId: String = ""
    public var toAccountId: String? = nil
    public var categoryId: String? = nil
    /// Income only. Absent means earned.
    public var source: IncomeSource? = nil
    public var forOthers: Bool = false
    public var othersAmount: Double? = nil
    public var time: String? = nil
    public var note: String? = nil
    public var settledDebtIds: [String]? = nil
    /// When it was saved, in milliseconds; nil on older rows. Read only, for
    /// "Last added": never written back (the repository stamps new rows), and
    /// not decoded from fixtures, as Android's @Transient field.
    public var createdAt: Int64? = nil

    public init(id: String = "", type: TxType = .expense, amount: Double = 0, date: String = "",
                accountId: String = "", toAccountId: String? = nil, categoryId: String? = nil,
                source: IncomeSource? = nil, forOthers: Bool = false, othersAmount: Double? = nil,
                time: String? = nil, note: String? = nil, settledDebtIds: [String]? = nil, createdAt: Int64? = nil) {
        self.id = id; self.type = type; self.amount = amount; self.date = date
        self.accountId = accountId; self.toAccountId = toAccountId; self.categoryId = categoryId
        self.source = source; self.forOthers = forOthers; self.othersAmount = othersAmount
        self.time = time; self.note = note; self.settledDebtIds = settledDebtIds; self.createdAt = createdAt
    }

    enum CodingKeys: String, CodingKey {
        case id, type, amount, date, accountId, toAccountId, categoryId, source, forOthers, othersAmount, time, note, settledDebtIds
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? ""
        type = try c.decodeIfPresent(TxType.self, forKey: .type) ?? .expense
        amount = try c.decodeIfPresent(Double.self, forKey: .amount) ?? 0
        date = try c.decodeIfPresent(String.self, forKey: .date) ?? ""
        accountId = try c.decodeIfPresent(String.self, forKey: .accountId) ?? ""
        toAccountId = try c.decodeIfPresent(String.self, forKey: .toAccountId)
        categoryId = try c.decodeIfPresent(String.self, forKey: .categoryId)
        source = try c.decodeIfPresent(IncomeSource.self, forKey: .source)
        forOthers = try c.decodeIfPresent(Bool.self, forKey: .forOthers) ?? false
        othersAmount = try c.decodeIfPresent(Double.self, forKey: .othersAmount)
        time = try c.decodeIfPresent(String.self, forKey: .time)
        note = try c.decodeIfPresent(String.self, forKey: .note)
        settledDebtIds = try c.decodeIfPresent([String].self, forKey: .settledDebtIds)
    }
}

public struct Category: Codable, Equatable, Sendable, Identifiable {
    public var id: String = ""
    public var name: String = ""
    public var level: Int = 2
    public var parentId: String? = nil
    /// "needs", "wants" or "savings".
    public var type: String? = nil
    public var sortOrder: Int? = nil
    public var budget: Double? = nil
    public var budgetType: BudgetType? = nil
    public var budgetDays: Int? = nil
    /// 0 = Sunday.
    public var budgetWeekdays: [Int]? = nil
    public var budgetSelectedDates: [String]? = nil
    /// Day of the month a recurring bill falls due, 1 to 31.
    public var dueDay: Int? = nil
    public var note: String? = nil
    public var links: [String]? = nil
    /// Carried, never edited on any client yet.
    public var color: String? = nil
    /// Out of the picker and the budgets; past transactions keep pointing at it.
    public var archived: Bool = false

    public init(id: String = "", name: String = "", level: Int = 2, parentId: String? = nil, type: String? = nil,
                sortOrder: Int? = nil, budget: Double? = nil, budgetType: BudgetType? = nil, budgetDays: Int? = nil,
                budgetWeekdays: [Int]? = nil, budgetSelectedDates: [String]? = nil, dueDay: Int? = nil,
                note: String? = nil, links: [String]? = nil, color: String? = nil, archived: Bool = false) {
        self.id = id; self.name = name; self.level = level; self.parentId = parentId; self.type = type
        self.sortOrder = sortOrder; self.budget = budget; self.budgetType = budgetType; self.budgetDays = budgetDays
        self.budgetWeekdays = budgetWeekdays; self.budgetSelectedDates = budgetSelectedDates; self.dueDay = dueDay
        self.note = note; self.links = links; self.color = color; self.archived = archived
    }

    enum CodingKeys: String, CodingKey {
        case id, name, level, parentId, type, sortOrder, budget, budgetType, budgetDays, budgetWeekdays, budgetSelectedDates, dueDay
        case note, links, color, archived
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decodeIfPresent(String.self, forKey: .id) ?? ""
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        level = try c.decodeIfPresent(Int.self, forKey: .level) ?? 2
        parentId = try c.decodeIfPresent(String.self, forKey: .parentId)
        type = try c.decodeIfPresent(String.self, forKey: .type)
        sortOrder = try c.decodeIfPresent(Int.self, forKey: .sortOrder)
        budget = try c.decodeIfPresent(Double.self, forKey: .budget)
        budgetType = try c.decodeIfPresent(BudgetType.self, forKey: .budgetType)
        budgetDays = try c.decodeIfPresent(Int.self, forKey: .budgetDays)
        budgetWeekdays = try c.decodeIfPresent([Int].self, forKey: .budgetWeekdays)
        budgetSelectedDates = try c.decodeIfPresent([String].self, forKey: .budgetSelectedDates)
        dueDay = try c.decodeIfPresent(Int.self, forKey: .dueDay)
        note = try c.decodeIfPresent(String.self, forKey: .note)
        links = try c.decodeIfPresent([String].self, forKey: .links)
        color = try c.decodeIfPresent(String.self, forKey: .color)
        archived = try c.decodeIfPresent(Bool.self, forKey: .archived) ?? false
    }
}

/// Only the part of a debt that `amountDueNow` needs.
public struct DebtDue: Codable, Equatable, Sendable {
    public var amount: Double = 0
    public var installmentAmount: Double? = nil
    public init(amount: Double = 0, installmentAmount: Double? = nil) {
        self.amount = amount; self.installmentAmount = installmentAmount
    }
    enum CodingKeys: String, CodingKey { case amount, installmentAmount }
    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        amount = try c.decodeIfPresent(Double.self, forKey: .amount) ?? 0
        installmentAmount = try c.decodeIfPresent(Double.self, forKey: .installmentAmount)
    }
}
