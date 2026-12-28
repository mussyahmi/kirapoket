package my.kirapoket.core

import kotlinx.serialization.Serializable

/**
 * What the Categories screen allows, and what it writes. A port of
 * `src/lib/categoryRules.ts`, held to `fixtures/money.json` (`categoryRules`),
 * so a phone save writes the same document as the website's and all three
 * clients refuse the same deletes.
 */

/** Made and used by the Debts flow, so they cannot be renamed, archived or deleted. */
val PROTECTED_GROUPS = listOf("Debt Repayment", "Money Lent")

/** Their items are created by the Debts flow, so manual Add item is not offered. */
val AUTO_ITEM_GROUPS = listOf("Money Lent")

data class CategoryActions(val addItem: Boolean, val rename: Boolean, val archive: Boolean, val delete: Boolean)

fun categoryActions(c: Category): CategoryActions = when (c.level) {
    1 -> CategoryActions(addItem = false, rename = false, archive = false, delete = false)
    2 -> {
        val open = c.name !in PROTECTED_GROUPS
        CategoryActions(addItem = c.name !in AUTO_ITEM_GROUPS, rename = open, archive = open, delete = open)
    }
    else -> CategoryActions(addItem = false, rename = true, archive = true, delete = true)
}

/**
 * Why [target] cannot be deleted, in the delete sheet's words, or null.
 * [linkedTxCount] is every transaction on the item, all time, counted on the server.
 */
fun deleteBlockReason(target: Category, categories: List<Category>, linkedTxCount: Int): String? {
    if (target.level == 2 && target.name in PROTECTED_GROUPS)
        return "This is a system category and cannot be deleted."
    if (target.level == 2) {
        val n = categories.count { it.level == 3 && it.parentId == target.id }
        if (n > 0) return "This subcategory has $n item${if (n > 1) "s" else ""} inside it. Delete all items first."
    }
    if (target.level == 3 && linkedTxCount > 0)
        return "$linkedTxCount transaction${if (linkedTxCount > 1) "s are" else " is"} linked to this item. Reassign or delete them first."
    return null
}

/** Budget subtotals by group and root id: non-archived items, then non-archived groups. */
fun categorySubtotals(categories: List<Category>, range: CycleRange): Map<String, Double> {
    val out = linkedMapOf<String, Double>()
    for (g in categories.filter { it.level == 2 })
        out[g.id] = categories.filter { it.level == 3 && it.parentId == g.id && !it.archived }
            .sumOf { effectiveCatBudget(it, range) }
    for (r in categories.filter { it.level == 1 })
        out[r.id] = categories.filter { it.level == 2 && it.parentId == r.id && !it.archived }
            .sumOf { out[it.id] ?: 0.0 }
    return out
}

/** The add/edit form as typed. [budgetType] is "cycle" or "daily". */
@Serializable
data class CategoryForm(
    val name: String = "",
    val budgetType: String = "cycle",
    val budget: String = "",
    val budgetWeekdays: List<Int> = listOf(0, 1, 2, 3, 4, 5, 6),
    val dueDay: String = "",
    val note: String = "",
    val links: List<String> = emptyList(),
    val color: String = "",
)

/** Strict, as JavaScript's `Number()`: "12,50" is refused, not read as 12. */
private fun amountOf(s: String): Double? = s.trim().takeIf { it.isNotEmpty() }?.toDoubleOrNull()

private fun wholeDay(s: String): Int? {
    val d = amountOf(s) ?: return null
    return if (d.isFinite() && d % 1.0 == 0.0) d.toInt() else null
}

fun validateCategoryForm(form: CategoryForm): String? {
    if (form.name.isBlank()) return "Category name is required."
    if (form.budget.isNotBlank()) {
        val b = amountOf(form.budget)
        if (b == null || !b.isFinite() || b < 0) return "Please enter a valid budget amount."
    }
    if (form.dueDay.isNotBlank()) {
        val d = wholeDay(form.dueDay)
        if (d == null || d < 1 || d > 31) return "Due day must be a day of the month, 1 to 31."
    }
    if (form.budget.isNotBlank() && form.budgetType == "daily" && form.budgetWeekdays.isEmpty())
        return "Pick at least one day for this budget."
    return null
}

/** The fields an edit writes, in the web's key order. A null value means delete the field. */
fun categoryEditFields(form: CategoryForm, range: CycleRange): Map<String, Any?> {
    val hasBudget = form.budget.isNotBlank()
    val weekdays = if (hasBudget && form.budgetType == "daily") form.budgetWeekdays.sorted() else null
    val links = form.links.map { it.trim() }.filter { it.isNotEmpty() }
    return linkedMapOf(
        "name" to form.name.trim(),
        "budget" to if (hasBudget) amountOf(form.budget) else null,
        "budgetType" to if (hasBudget) form.budgetType else null,
        "budgetDays" to weekdays?.let { countWeekdays(it, range) },
        "budgetWeekdays" to weekdays,
        "budgetSelectedDates" to null,
        "dueDay" to if (form.dueDay.isNotBlank()) wholeDay(form.dueDay) else null,
        "note" to form.note.trim().ifEmpty { null },
        "links" to links.ifEmpty { null },
        "color" to form.color.trim().ifEmpty { null },
    )
}

/** The document a new category is created with: no empty fields. */
fun categoryCreateFields(form: CategoryForm, level: Int, parentId: String?, type: String?, range: CycleRange): Map<String, Any?> {
    val edit = categoryEditFields(form, range)
    val out = linkedMapOf<String, Any?>("name" to edit["name"], "level" to level, "parentId" to parentId)
    if (type != null) out["type"] = type
    for ((k, v) in edit) if (k != "name" && v != null) out[k] = v
    return out
}
