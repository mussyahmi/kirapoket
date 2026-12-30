import Foundation
#if DEBUG
import KiraCore

/// Made-up data for screenshots and layout checks, never real figures.
/// Launch with -KiraDemo to skip sign-in and read from this instead.
struct DemoSource: CycleSource, TransactionWriter, CategoryStore, AccountStore, ProfileStore {
    static var enabled: Bool { CommandLine.arguments.contains("-KiraDemo") }

    private func tx(_ id: String, _ type: TxType, _ amount: Double, _ date: String, _ account: String, cat: String? = nil,
                    source: IncomeSource? = nil, note: String? = nil, time: String = "12:00",
                    created: Int64? = nil) -> KiraCore.Transaction {
        KiraCore.Transaction(id: id, type: type, amount: amount, date: date, accountId: account, categoryId: cat,
                             source: source, time: time, note: note, createdAt: created)
    }

    func loadProfile(uid: String) async throws -> Profile {
        Profile(salaryDay: 25, cycleStarts: [:], forecastIncome: [
            ForecastItem(id: "1", label: "Salary", amount: 3200),
            ForecastItem(id: "2", label: "Side income", amount: 300),
        ])
    }

    func loadCycle(uid: String, profile: Profile, range: CycleRange) async throws -> CycleData {
        let cats: [KiraCore.Category] = [
            .init(id: "needs", name: "Needs", level: 1, type: "needs"),
            .init(id: "wants", name: "Wants", level: 1, type: "wants"),
            .init(id: "savings", name: "Savings", level: 1, type: "savings"),
            .init(id: "food", name: "Food & Drinks", level: 2, parentId: "needs", sortOrder: 1),
            .init(id: "groceries", name: "Groceries", level: 3, parentId: "food", budget: 400, budgetType: .cycle),
            .init(id: "bills", name: "Bills", level: 2, parentId: "needs", sortOrder: 2),
            .init(id: "internet", name: "Internet", level: 3, parentId: "bills", budget: 99, budgetType: .cycle, dueDay: 10),
            .init(id: "fun", name: "Fun", level: 2, parentId: "wants"),
            .init(id: "movies", name: "Movies", level: 3, parentId: "fun"),
            .init(id: "goals", name: "Goals", level: 2, parentId: "savings"),
            .init(id: "trip", name: "Trip fund", level: 3, parentId: "goals"),
        ]
        let s = range.start
        func d(_ n: Int) -> String { cycleKey(s.plusDays(n)) }
        let txs = [
            // created: the order they were entered, so Last added has one
            // that is not simply the newest date.
            tx("i1", .income, 3200, d(0), "bank", source: .earned, note: "salary", created: 1),
            tx("e1", .expense, 86.4, d(1), "bank", cat: "groceries", note: "Weekly shop", created: 2),
            tx("e2", .expense, 32, d(3), "cash", cat: "movies", created: 3),
            tx("e3", .expense, 150, d(4), "bank", cat: "trip", created: 6),
            tx("e4", .expense, 54.9, d(6), "ewallet", cat: "groceries", time: "18:30", created: 4),
            tx("t1", .transfer, 100, d(7), "bank", note: "Top up", created: 5),
        ].map { t -> KiraCore.Transaction in var t = t; if t.type == .transfer { t.toAccountId = "ewallet" }; return t }
        // -KiraNoBudgets: Budget before the first budget exists.
        let noBudgets = CommandLine.arguments.contains("-KiraNoBudgets")
        return CycleData(
            profile: profile,
            accounts: [
                Account(id: "bank", name: "Bank account", type: "bank", balance: 2713.6, archived: false, earmarked: false, sortOrder: 0),
                Account(id: "cash", name: "Cash", type: "cash", balance: 48, archived: false, earmarked: false, sortOrder: 1),
                Account(id: "ewallet", name: "E-wallet", type: "ewallet", balance: 45.1, archived: false, earmarked: false, sortOrder: 2),
                // Archived, so Accounts has its folded section to show.
                Account(id: "old-savings", name: "Old savings", type: "savings", balance: 0, archived: true, earmarked: false, sortOrder: 3),
            ],
            categories: noBudgets ? cats.map { c in var c = c; c.budget = nil; return c } : cats,
            transactions: txs,
            debts: [DueDebt(id: "d1", personName: "Ali", amount: 200, installmentAmount: 50, note: "Phone",
                            direction: .iOwe, dueDate: d(20))])
    }

    func loadTransactionsBetween(uid: String, start: String, end: String) async throws -> [KiraCore.Transaction] {
        [tx("p1", .income, 3200, start, "bank", source: .earned), tx("p2", .expense, 310, start, "bank", cat: "groceries"),
         tx("p3", .expense, 95.5, end, "ewallet", cat: "groceries", time: "09:15")]
    }

    func hasTransactionBefore(uid: String, date: String) async throws -> Bool { true }
    /// Writes nothing: the demo has no server.
    func addTransaction(uid: String, fields: [String: Any], effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
        .saved(id: UUID().uuidString)
    }
    func updateTransaction(uid: String, id: String, fields: [String: Any?], effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
        .saved(id: id)
    }
    func deleteTransaction(uid: String, id: String, effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
        .saved(id: id)
    }
    func saveForecastIncome(uid: String, items: [ForecastItem]) async throws -> SaveOutcome { .saved(id: uid) }
    // Categories: the demo's own rows, and writes that go nowhere.
    func loadCategoryTransactions(uid: String, categoryId: String) async throws -> [KiraCore.Transaction] {
        let all = try await loadTransactionsBetween(uid: uid, start: "2026-10-25", end: "2026-11-24")
        return all.filter { $0.categoryId == categoryId }
    }
    func countCategoryTransactions(uid: String, categoryId: String) async throws -> Int {
        try await loadCategoryTransactions(uid: uid, categoryId: categoryId).count
    }
    func addCategory(uid: String, fields: [String: Any?]) async throws -> SaveOutcome { .saved(id: UUID().uuidString) }
    func updateCategory(id: String, fields: [String: Any?]) async throws -> SaveOutcome { .saved(id: id) }
    func deleteCategory(id: String) async throws -> SaveOutcome { .saved(id: id) }
    func reorderCategories(_ ids: [String]) async throws -> SaveOutcome { .saved(id: ids.first ?? "") }
    func setCategoryArchived(uid: String, id: String, name: String, archived: Bool) async throws -> SaveOutcome { .saved(id: id) }
    // Accounts: the demo's own rows, and writes that go nowhere.
    func addAccount(uid: String, fields: [String: Any]) async throws -> SaveOutcome { .saved(id: UUID().uuidString) }
    func updateAccount(id: String, fields: [String: Any]) async throws -> SaveOutcome { .saved(id: id) }
    func deleteAccount(uid: String, id: String, name: String) async throws -> SaveOutcome { .saved(id: id) }
    func setAccountArchived(uid: String, id: String, name: String, archived: Bool) async throws -> SaveOutcome { .saved(id: id) }
    func reorderAccounts(_ ids: [String]) async throws -> SaveOutcome { .saved(id: ids.first ?? "") }
    func loadAccountTransactions(uid: String, accountId: String) async throws -> [KiraCore.Transaction] {
        let all = try await loadTransactionsBetween(uid: uid, start: "2026-10-25", end: "2026-11-24")
        return all.filter { $0.accountId == accountId || $0.toAccountId == accountId }
    }
    func countAccountTransactions(uid: String, accountId: String) async throws -> Int {
        try await loadAccountTransactions(uid: uid, accountId: accountId).count
    }
}
#endif
