package my.kirapoket.core

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * What saving, editing or deleting a transaction does to account balances,
 * and the activity-log line it writes. Ported from `src/lib/balance.ts` and
 * held to `fixtures/balance.json`.
 *
 * Effects are deltas, applied with Firestore's `increment` in the same batch
 * as the transaction. Never a new balance computed from a loaded one: with a
 * phone and a browser open at once, that overwrites the other device's change
 * and the money disappears from the balance without a trace.
 */

/** Account id to signed change in ringgit. Accounts that do not move are absent. */
typealias BalanceEffect = Map<String, Double>

/**
 * To the sen with `java.lang.Math.round`, which is floor(x + 0.5) exactly as
 * JavaScript's `Math.round` is. Kotlin's `round` goes half away from zero and
 * would disagree with the web client on a negative tie.
 */
private fun roundSen(n: Double): Double = Math.round(n * 100.0) / 100.0

private fun MutableMap<String, Double>.add(accountId: String, delta: Double) {
    this[accountId] = (this[accountId] ?: 0.0) + delta
}

/** Drops zero entries (including -0.0) and rounds what is left. */
private fun Map<String, Double>.tidy(): BalanceEffect =
    mapValues { roundSen(it.value) }.filterValues { it != 0.0 }

/** What saving [tx] does to balances. */
fun balanceEffect(tx: Transaction): BalanceEffect {
    val out = linkedMapOf<String, Double>()
    when (tx.type) {
        TxType.EXPENSE -> out.add(tx.accountId, -tx.amount)
        TxType.INCOME -> out.add(tx.accountId, tx.amount)
        TxType.TRANSFER -> {
            out.add(tx.accountId, -tx.amount)
            tx.toAccountId?.let { out.add(it, tx.amount) }
        }
    }
    return out.tidy()
}

/** What deleting [tx] does: the exact reverse of saving it. */
fun deleteBalanceEffect(tx: Transaction): BalanceEffect =
    balanceEffect(tx).mapValues { -it.value }.tidy()

/** Editing [before] into [after]: undo the old, apply the new, net per account. */
fun editBalanceEffect(before: Transaction, after: Transaction): BalanceEffect {
    val out = linkedMapOf<String, Double>()
    deleteBalanceEffect(before).forEach { (id, d) -> out.add(id, d) }
    balanceEffect(after).forEach { (id, d) -> out.add(id, d) }
    return out.tidy()
}

/**
 * What [accountId]'s balance will read after [effect], to the sen. For the
 * confirm sheet only: the stored balance is moved by `increment`, never set
 * to this.
 */
fun projectedBalance(current: Double, effect: BalanceEffect, accountId: String): Double =
    roundSen(current + (effect[accountId] ?: 0.0))

/**
 * Keeps only accounts that exist. An update to a missing document fails a
 * whole batch, and the transaction with it.
 */
fun onlyKnownAccounts(effect: BalanceEffect, knownIds: Collection<String>): BalanceEffect {
    val known = knownIds.toSet()
    return effect.filterKeys { it in known }
}

// ── Activity log ──────────────────────────────────────────────────────────

/** "Needs > Food & Drinks > Groceries", or as much of it as exists. */
fun categoryPath(categoryId: String?, categories: List<Category>): String {
    if (categoryId == null) return ""
    val cat = categories.find { it.id == categoryId } ?: return ""
    if (cat.level == 1) return cat.name
    val parent = categories.find { it.id == cat.parentId } ?: return cat.name
    if (parent.level == 1) return "${parent.name} > ${cat.name}"
    val grandparent = categories.find { it.id == parent.parentId }
    return if (grandparent != null) {
        "${grandparent.name} > ${parent.name} > ${cat.name}"
    } else {
        "${parent.name} > ${cat.name}"
    }
}

/**
 * JavaScript's `toFixed(2)`: no grouping, no locale, and rounding on the
 * exact binary value. `String.format("%.2f")` rounds the decimal string
 * instead and would print 1.005 as 1.01 where the web prints 1.00.
 */
private fun toFixed2(n: Double): String =
    BigDecimal(n).setScale(2, RoundingMode.HALF_UP).toPlainString()

private fun rm(n: Double) = "RM ${toFixed2(n)}"

private fun TxType.word() = when (this) {
    TxType.EXPENSE -> "expense"
    TxType.INCOME -> "income"
    TxType.TRANSFER -> "transfer"
}

private fun withPath(path: String) = if (path.isEmpty()) "" else " · $path"

fun addedActivity(tx: Transaction, categories: List<Category>): String =
    "Added ${tx.type.word()} ${rm(tx.amount)}${withPath(categoryPath(tx.categoryId, categories))}"

fun editedActivity(before: Transaction, after: Transaction, categories: List<Category>): String {
    val amount = if (before.amount != after.amount) {
        "${rm(before.amount)} → ${rm(after.amount)}"
    } else {
        rm(after.amount)
    }
    return "Edited ${after.type.word()} $amount${withPath(categoryPath(after.categoryId, categories))}"
}

fun deletedActivity(tx: Transaction, categories: List<Category>): String =
    "Deleted ${tx.type.word()} ${rm(tx.amount)}${withPath(categoryPath(tx.categoryId, categories))}"

/**
 * Whether an account going from [current] to [projected] deserves the "Short
 * by" warning: it ends below zero, and this save is what pushed it down.
 * Money arriving in an account that is already overdrawn makes it less
 * short, not more. The web's `leavesShort`, pinned by the fixture's `short`.
 */
fun leavesShort(current: Double, projected: Double): Boolean = projected < 0 && projected < current

/**
 * What every account holds together: the Total under Home's Accounts card.
 * Pass the active accounts. Summed in list order, as the web's reduce does,
 * so the double is the same one.
 */
fun accountsTotal(balances: List<Double>): Double = balances.fold(0.0) { s, b -> s + b }

/** One account type's share of the money: a segment of the Accounts bar. */
data class TypeShare(val type: String, val total: Double)

/**
 * The web's `accountTypeBreakdown`, pinned by the fixture's `typeBreakdown`:
 * each type's balances summed in list order, kept only when positive (a
 * credit card's debt has no width to draw), largest first, a tie keeping the
 * order the type first appears in. Pass the active accounts as
 * (type, balance), in list order.
 */
fun accountTypeBreakdown(accounts: List<Pair<String, Double>>): List<TypeShare> {
    val totals = LinkedHashMap<String, Double>()
    for ((type, balance) in accounts) totals[type] = (totals[type] ?: 0.0) + balance
    // sortedByDescending is stable, as the web's sort is.
    return totals.filter { it.value > 0 }.map { TypeShare(it.key, it.value) }.sortedByDescending { it.total }
}
