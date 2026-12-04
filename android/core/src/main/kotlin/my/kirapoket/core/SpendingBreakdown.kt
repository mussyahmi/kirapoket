package my.kirapoket.core

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Home's "Spending by Category" card, ported from
 * `src/lib/spendingBreakdown.ts` and held to `fixtures/money.json`
 * (`spendingBreakdown`): own spending rolled up root → subcategory → item,
 * the bar, each line against last cycle, and which root opens by default.
 */

data class SpendNode(
    val id: String,
    val name: String,
    val spent: Double,
    /** Against last cycle; null when there is none or nothing to say. */
    val delta: DeltaView?,
    val children: List<SpendNode>,
    /** needs, wants or savings on a root; empty below it. */
    val type: String = "",
)

data class SpendSlice(val id: String, val name: String, val type: String, val share: Double, val label: String)

data class SpendingBreakdown(
    /** The card shows only with level-1 roots and something spent. */
    val show: Boolean,
    val bar: List<SpendSlice>,
    val roots: List<SpendNode>,
    /** The biggest root, open until the user picks their own. */
    val openByDefault: String?,
)

private val ROOT_ORDER = mapOf("needs" to 0, "wants" to 1, "savings" to 2)

/**
 * Own spending per category at one [level], each transaction rolled up to
 * it. Insertion-ordered, as a JavaScript object's string keys are: the
 * default-open root is the first biggest in that order.
 */
private fun spendingAt(txs: List<Transaction>, byId: Map<String, Category>, level: Int): LinkedHashMap<String, Double> {
    val result = LinkedHashMap<String, Double>()
    for (t in txs) {
        val id = t.categoryId
        if (!isOwnExpense(t) || id.isNullOrEmpty()) continue
        var cat = byId[id]
        if (level < 3) {
            while (cat != null && cat.level != level && cat.parentId != null) cat = byId[cat.parentId]
        }
        if (cat != null && cat.level == level) result[cat.id] = (result[cat.id] ?: 0.0) + ownShare(t)
    }
    return result
}

/** [prevTxs] is last cycle's transactions, or null when it had none. */
fun spendingBreakdown(txs: List<Transaction>, prevTxs: List<Transaction>?, categories: List<Category>): SpendingBreakdown {
    val byId = categories.associateBy { it.id }
    val roots = categories.filter { it.level == 1 }.sortedBy { ROOT_ORDER[it.type ?: ""] ?: 9 }
    val bySortOrder = compareBy<Category> { it.sortOrder ?: 0 }

    val now = (1..3).associateWith { spendingAt(txs, byId, it) }
    val prev = prevTxs?.let { p -> (1..3).associateWith { spendingAt(p, byId, it) } }
    fun delta(level: Int, id: String, spent: Double): DeltaView? =
        prev?.let { deltaView(spent, it.getValue(level)[id], DeltaDirection.EXPENSE, showZero = false, money = ::formatRinggit) }
    fun spentAt(level: Int, id: String) = now.getValue(level)[id] ?: 0.0

    fun node(c: Category, level: Int): SpendNode {
        val spent = spentAt(level, c.id)
        return SpendNode(
            id = c.id,
            name = c.name,
            spent = spent,
            delta = delta(level, c.id, spent),
            children = if (level == 2) {
                categories.filter { it.level == 3 && it.parentId == c.id }
                    .sortedWith(bySortOrder)
                    .filter { spentAt(3, it.id) > 0 }
                    .map { node(it, 3) }
            } else {
                emptyList()
            },
        )
    }

    val shown = roots.filter { spentAt(1, it.id) != 0.0 }.map { r ->
        val spent = spentAt(1, r.id)
        SpendNode(
            id = r.id,
            name = r.name,
            spent = spent,
            delta = delta(1, r.id, spent),
            children = categories.filter { it.level == 2 && it.parentId == r.id }
                .sortedWith(bySortOrder)
                .filter { spentAt(2, it.id) > 0 }
                .map { node(it, 2) },
            type = r.type ?: "",
        )
    }

    val slices = roots.map { Triple(it, it.type ?: "", spentAt(1, it.id)) }.filter { it.third > 0 }
    val total = slices.fold(0.0) { s, sl -> s + sl.third }

    var openByDefault: String? = null
    var max = -1.0
    for ((id, v) in now.getValue(1)) {
        if (v > max) {
            max = v
            openByDefault = id
        }
    }

    return SpendingBreakdown(
        show = roots.isNotEmpty() && txs.fold(0.0) { s, t -> s + ownShare(t) } > 0,
        bar = slices.map { (c, type, value) ->
            val share = if (total > 0) value / total * 100 else 0.0
            // toFixed(0): the exact double, halves up.
            val pct = if (total > 0) BigDecimal(share).setScale(0, RoundingMode.HALF_UP).toPlainString() else "0"
            SpendSlice(c.id, c.name, type, share, "${c.name} $pct%")
        },
        roots = shown,
        openByDefault = openByDefault,
    )
}
