import Foundation

// Firestore documents to KiraCore types and back, as Android's
// FirestoreRepository.kt reads them and AddExpenseViewModel.kt writes them.
// Pure: values arrive as the iOS SDK hands them over (NSNumber for numbers),
// with Timestamps already converted to Date by the app.

/// The parts of the user's profile the money maths needs.
public struct Profile: Equatable, Sendable {
    /// Nil when the user never set one: a salary day is optional, so this
    /// must not be defaulted silently into a wrong cycle.
    public var salaryDay: Int?
    /// Per-cycle manual boundary overrides, keyed by the automatic start.
    public var cycleStarts: [String: String]
    /// Show the confirm sheet before saving. On unless turned off.
    public var confirmBeforeSaving: Bool
    /// The expected income lines set on the website's Budget page, in order.
    public var forecastIncome: [ForecastLine]
    /// The name set on the website's Settings, over Google's.
    public var displayName: String?
    /// A photo uploaded on the website's Settings, over Google's.
    public var customPhotoURL: String?

    public init(salaryDay: Int?, cycleStarts: [String: String], confirmBeforeSaving: Bool = true,
                forecastIncome: [ForecastLine] = [], displayName: String? = nil, customPhotoURL: String? = nil) {
        self.salaryDay = salaryDay; self.cycleStarts = cycleStarts; self.confirmBeforeSaving = confirmBeforeSaving
        self.forecastIncome = forecastIncome; self.displayName = displayName; self.customPhotoURL = customPhotoURL
    }

    public var effectiveSalaryDay: Int { salaryDay ?? DEFAULT_SALARY_DAY }
    public var hasSalaryDay: Bool { salaryDay != nil }
}

/// One expected income line (`ForecastIncomeItem` on the web).
public struct ForecastLine: Equatable, Sendable {
    public var label: String
    public var amount: Double
    public init(label: String, amount: Double) { self.label = label; self.amount = amount }
}

public struct Account: Equatable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var type: String
    public var balance: Double
    public var archived: Bool
    /// Money already committed to an envelope: real, but not free to spend.
    public var earmarked: Bool
    public var sortOrder: Int?
    /// Milliseconds, for ordering only; absent sorts last.
    public var createdAt: Int64?

    public init(id: String, name: String, type: String, balance: Double, archived: Bool, earmarked: Bool,
                sortOrder: Int? = nil, createdAt: Int64? = nil) {
        self.id = id; self.name = name; self.type = type; self.balance = balance; self.archived = archived
        self.earmarked = earmarked; self.sortOrder = sortOrder; self.createdAt = createdAt
    }
}

/// Everything one cycle's dashboard needs, fetched together.
public struct CycleData: Sendable {
    public var profile: Profile
    /// Every account, archived included.
    public var accounts: [Account]
    /// Every category, archived included, so an old transaction can be named.
    public var categories: [Category]
    public var transactions: [Transaction]
    public var archivedCategoryIds: Set<String>
    /// Every debt, settled ones included: KiraCore decides what is due.
    public var debts: [DueDebt]

    public init(profile: Profile, accounts: [Account], categories: [Category], transactions: [Transaction],
                archivedCategoryIds: Set<String> = [], debts: [DueDebt] = []) {
        self.profile = profile; self.accounts = accounts; self.categories = categories
        self.transactions = transactions; self.archivedCategoryIds = archivedCategoryIds; self.debts = debts
    }

    /// Unarchived, in the web's order: by the user's sortOrder (unset last),
    /// then oldest first (undated last). Two stable sorts, as Kotlin's.
    public var activeAccounts: [Account] {
        let live = accounts.filter { !$0.archived }
        func stable(_ xs: [Account], _ key: (Account) -> Int64) -> [Account] {
            xs.enumerated().sorted { a, b in
                let x = key(a.element), y = key(b.element)
                return x != y ? x < y : a.offset < b.offset
            }.map(\.element)
        }
        let byAge = stable(live) { $0.createdAt ?? .max }
        return stable(byAge) { $0.sortOrder.map(Int64.init) ?? .max }
    }

    /// Minus archived ones and the children of an archived group, looking one
    /// level up only, as the web's activeCategories does.
    public var activeCategories: [Category] {
        categories.filter { c in
            !archivedCategoryIds.contains(c.id) && (c.parentId.map { !archivedCategoryIds.contains($0) } ?? true)
        }
    }
}

// ── Reading ────────────────────────────────────────────────────────────────

private func double(_ v: Any?) -> Double? { (v as? NSNumber)?.doubleValue }
/// Firestore's getLong: any number, truncated.
private func int(_ v: Any?) -> Int? { (v as? NSNumber).map { Int(truncating: $0) } }
private func bool(_ v: Any?) -> Bool? { v as? Bool }
private func string(_ v: Any?) -> String? { v as? String }
private func strings(_ v: Any?) -> [String]? { (v as? [Any])?.compactMap { $0 as? String } }
/// A Timestamp (already a Date) as milliseconds since the epoch.
private func millis(_ v: Any?) -> Int64? { (v as? Date).map { Int64(($0.timeIntervalSince1970 * 1000).rounded()) } }

public func transaction(from d: [String: Any], id: String) -> Transaction {
    Transaction(
        id: id,
        type: TxType(rawValue: string(d["type"]) ?? "") ?? .expense,
        amount: double(d["amount"]) ?? 0,
        date: string(d["date"]) ?? "",
        accountId: string(d["accountId"]) ?? "",
        toAccountId: string(d["toAccountId"]),
        categoryId: string(d["categoryId"]),
        // Absent means earned (rows from before sources existed), which
        // incomeSourceOf supplies; an unknown string stays nil, as on Android.
        source: string(d["source"]).flatMap(IncomeSource.init(rawValue:)),
        forOthers: bool(d["forOthers"]) ?? false,
        othersAmount: double(d["othersAmount"]),
        time: string(d["time"]),
        note: string(d["note"]),
        settledDebtIds: strings(d["settledDebtIds"]),
        createdAt: millis(d["createdAt"]))
}

public func category(from d: [String: Any], id: String) -> Category {
    Category(
        id: id,
        name: string(d["name"]) ?? "",
        level: int(d["level"]) ?? 2,
        parentId: string(d["parentId"]),
        type: string(d["type"]),
        sortOrder: int(d["sortOrder"]),
        budget: double(d["budget"]),
        budgetType: string(d["budgetType"]).flatMap(BudgetType.init(rawValue:)),
        budgetDays: int(d["budgetDays"]),
        budgetWeekdays: (d["budgetWeekdays"] as? [Any])?.compactMap(int),
        budgetSelectedDates: strings(d["budgetSelectedDates"]),
        dueDay: int(d["dueDay"]),
        note: string(d["note"]),
        links: strings(d["links"]),
        color: string(d["color"]),
        archived: bool(d["archived"]) ?? false)
}

public func account(from d: [String: Any], id: String) -> Account {
    Account(id: id, name: string(d["name"]) ?? "", type: string(d["type"]) ?? "other", balance: roundToSen(double(d["balance"]) ?? 0),
            archived: bool(d["archived"]) ?? false, earmarked: bool(d["earmarked"]) ?? false, sortOrder: int(d["sortOrder"]),
            createdAt: millis(d["createdAt"]))
}

public func profile(from d: [String: Any]) -> Profile {
    var starts: [String: String] = [:]
    for (k, v) in (d["cycleStarts"] as? [String: Any]) ?? [:] { if let s = v as? String { starts[k] = s } }
    let forecast = ((d["forecastIncomeItems"] as? [Any]) ?? []).compactMap { item -> ForecastLine? in
        guard let m = item as? [String: Any], let amount = double(m["amount"]) else { return nil }
        return ForecastLine(label: string(m["label"]) ?? "", amount: amount)
    }
    return Profile(salaryDay: int(d["salaryDay"]), cycleStarts: starts, confirmBeforeSaving: bool(d["confirmBeforeSaving"]) ?? true,
                   forecastIncome: forecast, displayName: string(d["displayName"]), customPhotoURL: string(d["customPhotoURL"]))
}

/// Nil without an amount. Anything but "i_owe" is skipped by the card, as on the web.
public func debt(from d: [String: Any], id: String) -> DueDebt? {
    guard let amount = double(d["amount"]) else { return nil }
    return DueDebt(id: id, personName: string(d["personName"]) ?? "", amount: amount,
                   installmentAmount: double(d["installmentAmount"]), note: string(d["note"]),
                   direction: string(d["direction"]) == "i_owe" ? .iOwe : .theyOwe,
                   dueDate: string(d["dueDate"]), settled: bool(d["settled"]) ?? false,
                   date: string(d["date"]) ?? "", originalAmount: double(d["originalAmount"]),
                   settledDate: string(d["settledDate"]))
}

// ── Writing ────────────────────────────────────────────────────────────────

/// A new transaction's fields, without userId and createdAt (the repository
/// adds those). Absent fields are left out, never written as null or false.
public func addFields(for t: Transaction) -> [String: Any] {
    var f: [String: Any] = ["type": t.type.rawValue, "amount": t.amount, "date": t.date, "accountId": t.accountId]
    if let v = t.time { f["time"] = v }
    if let v = t.toAccountId { f["toAccountId"] = v }
    if let v = t.categoryId { f["categoryId"] = v }
    if let v = t.source { f["source"] = v.rawValue }
    if t.forOthers { f["forOthers"] = true }
    if let v = t.othersAmount { f["othersAmount"] = v }
    if let v = t.note { f["note"] = v }
    return f
}

/// An edit: every field the form controls, nil meaning delete the field, so
/// clearing the note clears it and a transfer switched to income drops its
/// destination, as on the web.
public func updateFields(for t: Transaction) -> [String: Any?] {
    [
        "type": t.type.rawValue,
        "toAccountId": t.toAccountId,
        "source": t.source?.rawValue,
        "forOthers": t.forOthers ? true : nil,
        "othersAmount": t.othersAmount,
        "amount": t.amount,
        "date": t.date,
        "time": t.time,
        "accountId": t.accountId,
        "categoryId": t.categoryId,
        "note": t.note,
    ]
}
