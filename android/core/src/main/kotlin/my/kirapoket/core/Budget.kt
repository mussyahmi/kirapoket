package my.kirapoket.core

import java.time.LocalDate

/**
 * Budgets: what one resolves to for a given cycle, and what adding a
 * transaction would do to it.
 *
 * A port of `src/lib/budget.ts`, held to `fixtures/money.json`.
 */

/** 0 = Sunday, matching JavaScript's `getDay()` and what is stored. */
val ALL_WEEKDAYS: List<Int> = listOf(0, 1, 2, 3, 4, 5, 6)

/**
 * `LocalDate.dayOfWeek` is ISO (Monday = 1 … Sunday = 7). The stored weekday
 * numbers are JavaScript's (Sunday = 0 … Saturday = 6). Mod 7 converts, and
 * doing it in one named place is the difference between a calendar that is
 * right and one that is right six days a week.
 */
private fun LocalDate.jsWeekday(): Int = dayOfWeek.value % 7

/**
 * How many calendar days in the cycle (inclusive) fall on one of [weekdays].
 * A cycle is at most about five weeks, so a day-by-day walk is fine.
 */
fun countWeekdays(weekdays: List<Int>, range: CycleRange): Int {
    val wanted = weekdays.toSet()
    var day = range.start
    var n = 0
    while (!day.isAfter(range.end)) {
        if (day.jsWeekday() in wanted) n++
        day = day.plusDays(1)
    }
    return n
}

/**
 * Weekdays to pre-select when editing a budget saved before weekdays existed:
 * the weekdays of its old picked dates, or every day if it had none.
 */
fun initialWeekdays(c: Category): List<Int> {
    c.budgetWeekdays?.takeIf { it.isNotEmpty() }?.let { return it.toList() }
    c.budgetSelectedDates?.takeIf { it.isNotEmpty() }?.let { dates ->
        return dates.map { LocalDate.parse(it).jsWeekday() }.distinct().sorted()
    }
    return ALL_WEEKDAYS.toList()
}

/**
 * Days a per-day budget covers in the given cycle. Weekday budgets are counted
 * from the cycle's own dates, so they stay right as cycles change length;
 * older budgets keep the count they were saved with (30 if none).
 */
fun dailyBudgetDays(c: Category, range: CycleRange? = null): Int {
    val weekdays = c.budgetWeekdays
    if (!weekdays.isNullOrEmpty() && range != null) return countWeekdays(weekdays, range)
    return c.budgetDays ?: 30
}

/**
 * Resolves a category's budget for a full salary cycle. A daily budget is
 * multiplied out by the days it covers in [range]; a cycle budget is taken as
 * it stands. Returns 0 when the category has no budget set, so it can be
 * summed over a subtree without a guard at every call.
 */
fun effectiveCatBudget(c: Category, range: CycleRange? = null): Double {
    val budget = c.budget ?: return 0.0
    if (c.budgetType == BudgetType.DAILY) return budget * dailyBudgetDays(c, range)
    return budget
}

/** All category ids in the subtree rooted at [rootId], including the root. */
fun categorySubtreeIds(categories: List<Category>, rootId: String): Set<String> {
    val ids = linkedSetOf(rootId)
    var frontier = listOf(rootId)
    while (frontier.isNotEmpty()) {
        val next = categories.filter { it.parentId != null && it.parentId in frontier }.map { it.id }
        ids.addAll(next)
        frontier = next
    }
    return ids
}

data class BudgetImpact(
    val categoryName: String,
    val budget: Double,
    val spent: Double,
    val projected: Double,
) {
    /** Past the budget once this is saved. The web's confirm dialog rule. */
    val isOver: Boolean get() = projected > budget

    /** What is left after this, or by how much it is over: always positive. */
    val leftOrOver: Double get() = kotlin.math.abs(budget - projected)

    /** How full the bar is, 0 to 1. Capped: an overspent bar is full, not wider. */
    val usedFraction: Double get() = (projected / budget).coerceIn(0.0, 1.0)
}

/**
 * Budget impact of adding [amount] to [categoryId] within the given cycle.
 * Sums budget and spend across the category's whole subtree, so it works
 * whether the transaction is tagged at a leaf or at a parent. Null when the
 * category has no budget to compare against, so the caller shows nothing
 * rather than showing everything as overspent.
 *
 * [excludeTransactionId] drops one transaction from the spent total, used when
 * editing so the row being changed is not counted twice.
 *
 * Dates are compared as text. `yyyy-MM-dd` sorts chronologically, and the
 * stored value is already a string, so parsing it only to compare it would
 * introduce a timezone where there is none.
 */
fun computeBudgetImpact(
    categories: List<Category>,
    transactions: List<Transaction>,
    categoryId: String,
    amount: Double,
    cycleStartStr: String,
    cycleEndStr: String,
    excludeTransactionId: String? = null,
): BudgetImpact? {
    val cat = categories.firstOrNull { it.id == categoryId } ?: return null
    val subtree = categorySubtreeIds(categories, categoryId)

    val cycle = CycleRange(LocalDate.parse(cycleStartStr), LocalDate.parse(cycleEndStr))
    val budget = categories
        .filter { it.id in subtree }
        .sumOf { effectiveCatBudget(it, cycle) }

    if (budget <= 0) return null

    val spent = transactions
        .filter { t ->
            isOwnExpense(t) &&
                t.id != excludeTransactionId &&
                t.categoryId != null &&
                t.categoryId in subtree &&
                t.date >= cycleStartStr &&
                t.date <= cycleEndStr
        }
        .sumOf { ownShare(it) }

    return BudgetImpact(
        categoryName = cat.name,
        budget = budget,
        spent = spent,
        projected = spent + amount,
    )
}
