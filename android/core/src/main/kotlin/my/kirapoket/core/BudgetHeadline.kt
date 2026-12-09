package my.kirapoket.core

/**
 * The top of Budget, and Home's Budget card: "which item is running out?"
 * Port of `src/lib/budgetHeadline.ts`, held to `fixtures/money.json`.
 *
 * - [BudgetState.OVER]: some item has spent past its budget; the furthest over leads.
 * - [BudgetState.LOW]: none over, but one has used 80% or more; the most used leads.
 * - [BudgetState.OK]: everything under 80%; the closest still leads.
 *
 * [BudgetHeadline.others] counts the rest in the lead's state, for "and 2 more".
 */
data class BudgetItem(val id: String, val name: String, val budget: Double, val spent: Double)

enum class BudgetState(val wire: String) { OVER("over"), LOW("low"), OK("ok") }

/** [rest] is the others in the lead's state, most urgent first; [others] is how many. */
data class BudgetHeadline(val state: BudgetState, val lead: BudgetItem, val others: Int, val rest: List<BudgetItem>)

/** Used from here on counts as running low. */
const val RUNNING_LOW = 0.8

/**
 * The web's `isUsedUp`: spent to the last sen of its budget, so done (rent
 * paid in full), not running low. Rounded as JS `Math.round` does (floor of
 * x + 0.5), so binary noise still counts and a sen past is over.
 */
fun isUsedUp(budget: Double, spent: Double): Boolean =
    budget > 0 && kotlin.math.floor((budget - spent) * 100 + 0.5) == 0.0

/**
 * Every item (level 3) with its budget for the cycle and your own share spent
 * on it, in the order given. [categories] are the active ones, [txs] the cycle's.
 */
fun budgetItems(categories: List<Category>, txs: List<Transaction>, range: CycleRange): List<BudgetItem> {
    val spent = HashMap<String, Double>()
    for (t in txs) {
        val id = t.categoryId
        if (!isOwnExpense(t) || id.isNullOrEmpty()) continue
        spent[id] = (spent[id] ?: 0.0) + ownShare(t)
    }
    return categories.filter { it.level == 3 }
        .map { BudgetItem(it.id, it.name, effectiveCatBudget(it, range), spent[it.id] ?: 0.0) }
}

fun budgetHeadline(items: List<BudgetItem>): BudgetHeadline? {
    val budgeted = items.filter { it.budget > 0 && !isUsedUp(it.budget, it.spent) }
    if (budgeted.isEmpty()) return null
    fun used(i: BudgetItem) = i.spent / i.budget
    fun stateOf(i: BudgetItem) = when {
        i.spent > i.budget -> BudgetState.OVER
        used(i) >= RUNNING_LOW -> BudgetState.LOW
        else -> BudgetState.OK
    }
    // Most used first; a tie to the bigger amount past the budget, then the
    // order given (sortedWith is stable, as the web's sort).
    val ranked = budgeted.sortedWith { a, b ->
        val byUsed = used(b).compareTo(used(a))
        if (byUsed != 0) byUsed else ((b.spent - b.budget).compareTo(a.spent - a.budget))
    }
    val lead = ranked.first()
    val state = stateOf(lead)
    val rest = if (state == BudgetState.OK) emptyList() else ranked.drop(1).filter { stateOf(it) == state }
    return BudgetHeadline(state, lead, rest.size, rest)
}
