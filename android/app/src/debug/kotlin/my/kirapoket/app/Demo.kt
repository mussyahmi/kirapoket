package my.kirapoket.app

import android.content.Intent
import my.kirapoket.app.data.Account
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.KiraData
import my.kirapoket.app.data.Profile
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.BudgetType
import my.kirapoket.core.Category
import my.kirapoket.core.DebtDirection
import my.kirapoket.core.DueDebt
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.IncomeSource
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType
import java.time.LocalDate
import java.util.UUID

/** `--ez KiraDemo true` on the launching intent turns the demo on. */
internal fun demoData(intent: Intent): KiraData? =
    if (intent.getBooleanExtra("KiraDemo", false)) DemoSource() else null

/**
 * Made-up data for screenshots and layout checks, never real figures. The
 * same rows as iOS's DemoSource.swift; change the two together. Writes
 * succeed and change nothing: the demo has no server.
 */
private class DemoSource : KiraData {
    private fun tx(
        id: String, type: TxType, amount: Double, date: String, account: String, cat: String? = null,
        source: IncomeSource? = null, note: String? = null, time: String = "12:00", created: Long? = null,
        to: String? = null,
    ) = Transaction(
        id = id, type = type, amount = amount, date = date, accountId = account, toAccountId = to,
        categoryId = cat, source = source, time = time, note = note, createdAt = created,
    )

    override suspend fun loadProfile(uid: String) = Profile(
        salaryDay = 25,
        cycleStarts = emptyMap(),
        forecastIncome = listOf(ForecastItem("1", "Salary", 3200.0), ForecastItem("2", "Side income", 300.0)),
    )

    override suspend fun saveForecastIncome(uid: String, items: List<ForecastItem>) = saved(uid)

    override suspend fun loadCycle(uid: String, profile: Profile, startDate: String, endDate: String): CycleData {
        val cats = listOf(
            Category(id = "needs", name = "Needs", level = 1, type = "needs"),
            Category(id = "wants", name = "Wants", level = 1, type = "wants"),
            Category(id = "savings", name = "Savings", level = 1, type = "savings"),
            Category(id = "food", name = "Food & Drinks", level = 2, parentId = "needs", sortOrder = 1),
            Category(id = "groceries", name = "Groceries", level = 3, parentId = "food", budget = 400.0, budgetType = BudgetType.CYCLE),
            Category(id = "bills", name = "Bills", level = 2, parentId = "needs", sortOrder = 2),
            Category(id = "internet", name = "Internet", level = 3, parentId = "bills", budget = 99.0, budgetType = BudgetType.CYCLE, dueDay = 10),
            Category(id = "fun", name = "Fun", level = 2, parentId = "wants"),
            Category(id = "movies", name = "Movies", level = 3, parentId = "fun"),
            Category(id = "goals", name = "Goals", level = 2, parentId = "savings"),
            Category(id = "trip", name = "Trip fund", level = 3, parentId = "goals"),
        )
        val start = LocalDate.parse(startDate)
        fun d(n: Long) = start.plusDays(n).toString()
        // created: the order they were entered, so Last added has one that is
        // not simply the newest date.
        val txs = listOf(
            tx("i1", TxType.INCOME, 3200.0, d(0), "bank", source = IncomeSource.EARNED, note = "salary", created = 1),
            tx("e1", TxType.EXPENSE, 86.4, d(1), "bank", cat = "groceries", note = "Weekly shop", created = 2),
            tx("e2", TxType.EXPENSE, 32.0, d(3), "cash", cat = "movies", created = 3),
            tx("e3", TxType.EXPENSE, 150.0, d(4), "bank", cat = "trip", created = 6),
            tx("e4", TxType.EXPENSE, 54.9, d(6), "ewallet", cat = "groceries", time = "18:30", created = 4),
            tx("t1", TxType.TRANSFER, 100.0, d(7), "bank", note = "Top up", created = 5, to = "ewallet"),
        )
        return CycleData(
            profile = profile,
            accounts = listOf(
                Account(id = "bank", name = "Bank account", type = "bank", balance = 2713.6, archived = false, earmarked = false, sortOrder = 0),
                Account(id = "cash", name = "Cash", type = "cash", balance = 48.0, archived = false, earmarked = false, sortOrder = 1),
                Account(id = "ewallet", name = "E-wallet", type = "ewallet", balance = 45.1, archived = false, earmarked = false, sortOrder = 2),
                // Archived, so Accounts has its folded section to show.
                Account(id = "old-savings", name = "Old savings", type = "savings", balance = 0.0, archived = true, earmarked = false, sortOrder = 3),
            ),
            categories = cats,
            transactions = txs,
            debts = listOf(
                DueDebt(
                    id = "d1", personName = "Ali", amount = 200.0, installmentAmount = 50.0, note = "Phone",
                    direction = DebtDirection.I_OWE, dueDate = d(20),
                ),
            ),
        )
    }

    override suspend fun loadTransactionsBetween(uid: String, startDate: String, endDate: String) = listOf(
        tx("p1", TxType.INCOME, 3200.0, startDate, "bank", source = IncomeSource.EARNED),
        tx("p2", TxType.EXPENSE, 310.0, startDate, "bank", cat = "groceries"),
        tx("p3", TxType.EXPENSE, 95.5, endDate, "ewallet", cat = "groceries", time = "09:15"),
    )

    override suspend fun hasTransactionBefore(uid: String, date: String) = true

    private fun saved(id: String = UUID.randomUUID().toString()): SaveOutcome = SaveOutcome.Saved(id)

    override suspend fun addTransaction(uid: String, fields: Map<String, Any>, effect: BalanceEffect, activityDescription: String) = saved()
    override suspend fun updateTransaction(uid: String, id: String, fields: Map<String, Any?>, effect: BalanceEffect, activityDescription: String) = saved(id)
    override suspend fun deleteTransaction(uid: String, id: String, effect: BalanceEffect, activityDescription: String) = saved(id)

    // All-time lists: iOS's fixed window, filtered to the row asked for.
    private suspend fun allTime(uid: String) = loadTransactionsBetween(uid, "2026-10-25", "2026-11-24")

    override suspend fun loadCategoryTransactions(uid: String, categoryId: String) =
        allTime(uid).filter { it.categoryId == categoryId }
    override suspend fun countCategoryTransactions(uid: String, categoryId: String) =
        loadCategoryTransactions(uid, categoryId).size
    override suspend fun addCategory(uid: String, fields: Map<String, Any?>) = saved()
    override suspend fun updateCategory(id: String, fields: Map<String, Any?>) = saved(id)
    override suspend fun deleteCategory(id: String) = saved(id)
    override suspend fun reorderCategories(ids: List<String>) = saved(ids.firstOrNull().orEmpty())
    override suspend fun setCategoryArchived(uid: String, id: String, name: String, archived: Boolean) = saved(id)

    override suspend fun loadAccountTransactions(uid: String, accountId: String) =
        allTime(uid).filter { it.accountId == accountId || it.toAccountId == accountId }
    override suspend fun countAccountTransactions(uid: String, accountId: String) =
        loadAccountTransactions(uid, accountId).size
    override suspend fun addAccount(uid: String, fields: Map<String, Any>) = saved()
    override suspend fun updateAccount(id: String, fields: Map<String, Any>) = saved(id)
    override suspend fun deleteAccount(uid: String, id: String, name: String) = saved(id)
    override suspend fun setAccountArchived(uid: String, id: String, name: String, archived: Boolean) = saved(id)
    override suspend fun reorderAccounts(ids: List<String>) = saved(ids.firstOrNull().orEmpty())
}
