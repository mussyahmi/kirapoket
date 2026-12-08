package my.kirapoket.core

/**
 * The Budget page's sums: the Summary and the "Budgets by category" tree.
 * Port of `src/lib/budgetPage.ts`, held to `fixtures/money.json` (`budgetPage`).
 *
 * [categories] is every category, archived included, so spending on an
 * archived item still finds its group; [active] decides what is budgeted and
 * shown. [txs] are the cycle's.
 */
data class BudgetPlan(
    /** Earned income logged this cycle ("Received"). */
    val actualIncome: Double,
    /** The expected income lines added up ("Expected"). */
    val forecastIncome: Double,
    /** Your own share of every expense this cycle. */
    val totalSpent: Double,
    /** Every active item's budget for the cycle ("Set aside in budgets"). */
    val totalBudgeted: Double,
    /** Spent on items and groups with no budget, or no known category. */
    val unbudgeted: Double,
    /** How far items went past their budgets, added up. */
    val overBudget: Double,
)

data class BudgetLine(val id: String, val name: String, val budget: Double, val spent: Double)

data class BudgetGroup(
    val id: String,
    val name: String,
    val budget: Double,
    val spent: Double,
    /** Spent on this group's items that have a budget: what its bar measures. */
    val budgetedSpent: Double,
    /** Items with a budget or spending, in the user's order. */
    val items: List<BudgetLine>,
    /** Ids of the items spent to the last sen, folded away by default. */
    val usedUp: List<String>,
)

data class BudgetRoot(
    val id: String,
    val name: String,
    val type: String?,
    val budget: Double,
    val spent: Double,
    val groups: List<BudgetGroup>,
)

enum class IncomeMode(val wire: String) { ACTUAL("actual"), FORECAST("forecast") }

private class BudgetMaps(
    val byId: Map<String, Category>,
    val itemSpent: Map<String, Double>,
    val groupSpent: Map<String, Double>,
    /** Insertion-ordered, as the web's object. */
    val groupBudget: LinkedHashMap<String, Double>,
)

private fun budgetMaps(categories: List<Category>, active: List<Category>, txs: List<Transaction>, range: CycleRange): BudgetMaps {
    val byId = categories.associateBy { it.id }
    val itemSpent = HashMap<String, Double>()
    val groupSpent = HashMap<String, Double>()
    for (t in txs) {
        val catId = t.categoryId
        if (!isOwnExpense(t) || catId.isNullOrEmpty()) continue
        val own = ownShare(t)
        var c = byId[catId]
        if (c?.level == 3) itemSpent[c.id] = (itemSpent[c.id] ?: 0.0) + own
        while (c != null && c.level != 2 && c.parentId != null) c = byId[c.parentId]
        if (c?.level == 2) groupSpent[c.id] = (groupSpent[c.id] ?: 0.0) + own
    }
    // Archived items stop counting toward their group's budget.
    val groupBudget = LinkedHashMap<String, Double>()
    for (g in active) {
        if (g.level != 2) continue
        groupBudget[g.id] = active.filter { it.level == 3 && it.parentId == g.id }
            .fold(0.0) { s, c -> s + effectiveCatBudget(c, range) }
    }
    return BudgetMaps(byId, itemSpent, groupSpent, groupBudget)
}

fun budgetPlan(
    categories: List<Category>,
    active: List<Category>,
    txs: List<Transaction>,
    range: CycleRange,
    forecast: List<Double>,
): BudgetPlan {
    val m = budgetMaps(categories, active, txs, range)
    var unbudgeted = 0.0
    for (t in txs) {
        val catId = t.categoryId
        if (!isOwnExpense(t) || catId.isNullOrEmpty()) continue
        val c = m.byId[catId]
        when {
            c == null -> unbudgeted += ownShare(t)
            c.level == 3 && effectiveCatBudget(c, range) == 0.0 -> unbudgeted += ownShare(t)
            c.level == 2 && (m.groupBudget[c.id] ?: 0.0) == 0.0 -> unbudgeted += ownShare(t)
        }
    }
    var overBudget = 0.0
    for (c in active) {
        if (c.level != 3) continue
        val budget = effectiveCatBudget(c, range)
        val spent = m.itemSpent[c.id] ?: 0.0
        if (budget > 0 && spent > budget) overBudget += spent - budget
    }
    return BudgetPlan(
        actualIncome = sumEarnedIncome(txs),
        forecastIncome = forecast.fold(0.0) { s, a -> s + a },
        totalSpent = txs.fold(0.0) { s, t -> s + ownShare(t) },
        totalBudgeted = m.groupBudget.values.fold(0.0) { s, v -> s + v },
        unbudgeted = unbudgeted,
        overBudget = overBudget,
    )
}

/** "Left to budget": income with no plan yet. Negative means over-planned. */
fun leftToBudget(p: BudgetPlan, income: Double): Double =
    income - p.totalBudgeted - p.unbudgeted - p.overBudget

/** Received or Expected before the user has picked one. */
fun defaultIncomeMode(p: BudgetPlan, forecastCount: Int): IncomeMode =
    if (p.actualIncome == 0.0 && forecastCount > 0) IncomeMode.FORECAST else IncomeMode.ACTUAL

private val ROOT_ORDER = mapOf("needs" to 0, "wants" to 1, "savings" to 2)

fun budgetTree(categories: List<Category>, active: List<Category>, txs: List<Transaction>, range: CycleRange): List<BudgetRoot> {
    val m = budgetMaps(categories, active, txs, range)
    val roots = categories.filter { it.level == 1 }.sortedBy { ROOT_ORDER[it.type ?: ""] ?: 9 }
    val out = ArrayList<BudgetRoot>()
    for (r in roots) {
        val groups = ArrayList<BudgetGroup>()
        for (g in active.filter { it.level == 2 && it.parentId == r.id }.sortedBy { it.sortOrder ?: 0 }) {
            val budget = m.groupBudget[g.id] ?: 0.0
            val spent = m.groupSpent[g.id] ?: 0.0
            if (budget <= 0 && spent <= 0) continue
            val lines = active.filter { it.level == 3 && it.parentId == g.id }
                .sortedBy { it.sortOrder ?: 0 }
                .map { BudgetLine(it.id, it.name, effectiveCatBudget(it, range), m.itemSpent[it.id] ?: 0.0) }
            val items = lines.filter { it.budget > 0 || it.spent > 0 }
            groups += BudgetGroup(
                id = g.id,
                name = g.name,
                budget = budget,
                spent = spent,
                budgetedSpent = lines.fold(0.0) { s, l -> if (l.budget > 0) s + l.spent else s },
                items = items,
                usedUp = items.filter { it.budget > 0 && it.budget - it.spent == 0.0 }.map { it.id },
            )
        }
        if (groups.isEmpty()) continue
        out += BudgetRoot(
            id = r.id,
            name = r.name,
            type = r.type,
            budget = groups.fold(0.0) { s, g -> s + g.budget },
            spent = groups.fold(0.0) { s, g -> s + g.spent },
            groups = groups,
        )
    }
    return out
}

/** The root opened by default: the most spent, a tie to the earlier one. */
fun largestRoot(tree: List<BudgetRoot>): String? {
    var best: BudgetRoot? = null
    for (r in tree) if (r.spent > 0 && (best == null || r.spent > best.spent)) best = r
    return best?.id
}
