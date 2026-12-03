package my.kirapoket.core

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.min

/**
 * Recurring bills, worked out rather than recorded.
 *
 * A port of `src/lib/dueDates.ts`, held to `fixtures/money.json`.
 *
 * A category with a [Category.dueDay] is a commitment that comes round every
 * month. Nothing stores whether it has been paid: that is derived from this
 * cycle's spending against the category's budget, so there is no flag to reset
 * at the turn of a cycle and no way for a status to disagree with the
 * transactions it claims to describe.
 *
 * The budget doubles as the expected amount because, for a bill, it already is
 * one: Home Loan budgets RM2,079.00 and costs RM2,079.00. That matters for a
 * category like CelcomDigi, where small top-ups sit alongside the monthly bill
 * and "has anything been spent here" would call it settled after RM5.
 */

enum class DueState { PAID, PARTIAL, DUE, OVERDUE }

data class DueStatus(
    val category: Category,
    val state: DueState,
    /** Your own share of what has been spent in this category this cycle. */
    val paid: Double,
    /** The bill itself, when a budget gives us one. */
    val expected: Double? = null,
    /** Still owing, when there is an expected amount to measure against. */
    val outstanding: Double? = null,
    /** The due day resolved into a real date inside this cycle. */
    val date: LocalDate,
    /** Whole days from today; negative once the date has passed. */
    val daysAway: Long,
)

/**
 * The cycle spans two calendar months, so a due day of 29 could fall in
 * either. Take whichever occurrence lands inside the cycle, and clamp to the
 * month's length so day 31 still resolves in a 30-day month.
 *
 * Null when the day is in neither month of the cycle, which an override that
 * shortens a cycle to less than a month can cause. The bill is then simply not
 * listed, rather than listed on a date outside the cycle.
 */
fun dueDateInCycle(dueDay: Int, start: LocalDate, end: LocalDate): LocalDate? {
    // The UI offers 1 to 31. Anything else is not a day of a month, and
    // guessing what it meant is how a bill ends up on the wrong date.
    if (dueDay < 1) return null
    for (base in listOf(start, end)) {
        val ym = YearMonth.of(base.year, base.month)
        val d = ym.atDay(min(dueDay, ym.lengthOfMonth()))
        if (!d.isBefore(start) && !d.isAfter(end)) return d
    }
    return null
}

/**
 * Every bill due in this cycle, soonest first, with what is still owing.
 * Categories without a due day are ordinary spending and never appear.
 */
fun dueThisCycle(
    categories: List<Category>,
    cycleTransactions: List<Transaction>,
    start: LocalDate,
    end: LocalDate,
    today: LocalDate = LocalDate.now(),
): List<DueStatus> {
    val spentBy = mutableMapOf<String, Double>()
    for (t in cycleTransactions) {
        if (!isOwnExpense(t)) continue
        val categoryId = t.categoryId ?: continue
        // Your own share, not the whole amount. A RM100 bill settled with RM60
        // of someone else's money has cost you RM40, and RM60 of it is money
        // you are holding for them rather than a commitment you have met.
        // Counting the full amount called the bill paid while the budget still
        // showed RM40 against it: one transaction, two answers.
        spentBy[categoryId] = (spentBy[categoryId] ?: 0.0) + ownShare(t)
    }

    val out = mutableListOf<DueStatus>()

    for (c in categories) {
        val dueDay = c.dueDay ?: continue
        val date = dueDateInCycle(dueDay, start, end) ?: continue

        val paid = spentBy[c.id] ?: 0.0
        // A per-day budget is a spending allowance, not a bill, so it never
        // stands in as the expected amount.
        val budget = c.budget
        val expected =
            if (budget != null && budget > 0 && c.budgetType != BudgetType.DAILY) budget else null
        val settled = if (expected != null) paid >= expected - 0.005 else paid > 0
        val daysAway = ChronoUnit.DAYS.between(today, date)

        val state = when {
            settled -> DueState.PAID
            daysAway < 0 -> DueState.OVERDUE
            paid > 0 -> DueState.PARTIAL
            else -> DueState.DUE
        }

        out.add(
            DueStatus(
                category = c,
                state = state,
                paid = paid,
                expected = expected,
                outstanding = expected?.let { maxOf(it - paid, 0.0) },
                date = date,
                daysAway = daysAway,
            ),
        )
    }

    return out.sortedBy { it.date }
}

/** What is still owed before payday: the figure free-to-spend must respect. */
fun outstandingBeforePayday(due: List<DueStatus>): Double =
    due.filter { it.state != DueState.PAID }.sumOf { it.outstanding ?: 0.0 }

/**
 * What a debt asks for at its next due date. On a debt repaid in fixed monthly
 * amounts that is one instalment, not the whole balance: a car loan of
 * RM12,000 does not fall due before payday, RM400 of it does. The final
 * instalment is capped at whatever is actually left.
 */
fun amountDueNow(d: DebtDue): Double {
    val instalment = d.installmentAmount
    if (instalment != null && instalment > 0) return min(instalment, d.amount)
    return d.amount
}
