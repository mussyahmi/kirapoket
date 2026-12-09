package my.kirapoket.core

import java.math.BigDecimal
import java.math.RoundingMode
import java.util.Locale

/**
 * How the transaction list orders, groups and words its rows. Ported from
 * `src/lib/txList.ts`; held to the `money` and `list` cases in
 * `fixtures/balance.json`.
 */

/**
 * Ringgit exactly as the web prints them with `Intl.NumberFormat("ms-MY")`:
 * "RM 1,234.50" and "-RM 12.00", where the space is U+00A0, a non-breaking
 * space, as Intl writes it.
 *
 * Rounded half up on the shortest decimal form of the number
 * (`BigDecimal.valueOf`), which is what Intl does: 1.005 prints as 1.01.
 * Not `toFixed`, which rounds the exact binary value and prints 1.00.
 */
fun formatRinggit(n: Double): String {
    val digits = String.format(
        Locale.US,
        "%,.2f",
        BigDecimal.valueOf(kotlin.math.abs(n)).setScale(2, RoundingMode.HALF_UP),
    )
    return if (n < 0) "-RM $digits" else "RM $digits"
}

/** Newest first: by date, then by time, a missing time counting as midnight. */
fun sortTransactions(txs: List<Transaction>): List<Transaction> =
    txs.sortedWith(
        compareByDescending<Transaction> { it.date }.thenByDescending { it.time ?: "00:00" },
    )

/** Rows grouped by day, newest day first, each keeping the order it came in. */
fun groupByDate(txs: List<Transaction>): List<Pair<String, List<Transaction>>> =
    txs.groupBy { it.date }.toList().sortedByDescending { it.first }

/**
 * A day's net as its heading shows it: income in, expenses out, transfers
 * neither. Whole amounts, not your share: money that moved, not spending.
 * Summed left to right, as the web's reduce does, so the floating-point
 * result is the same double.
 */
fun dayNet(txs: List<Transaction>): Double = txs.fold(0.0) { sum, t ->
    when (t.type) {
        TxType.INCOME -> sum + t.amount
        TxType.EXPENSE -> sum - t.amount
        TxType.TRANSFER -> sum
    }
}

/** A day heading's figure: "+RM 50.00", "-RM 12.50", or "RM 0.00". */
fun dayNetLabel(net: Double): String {
    val formatted = formatRinggit(kotlin.math.abs(net))
    return when {
        net > 0 -> "+$formatted"
        net < 0 -> "-$formatted"
        else -> formatted
    }
}

/**
 * The line over the list: "14 transactions · RM 1,909.10 out · RM 4,500.00 in".
 * Whole amounts, transfers in neither total, an empty side left out. Summed
 * in list order, as the web's loop does, so the doubles agree.
 */
fun listSummary(txs: List<Transaction>): String {
    var out = 0.0
    var inn = 0.0
    for (t in txs) {
        when (t.type) {
            TxType.EXPENSE -> out += t.amount
            TxType.INCOME -> inn += t.amount
            TxType.TRANSFER -> Unit
        }
    }
    return "${txs.size} transaction${if (txs.size == 1) "" else "s"}" +
        (if (out > 0) " · ${formatRinggit(out)} out" else "") +
        (if (inn > 0) " · ${formatRinggit(inn)} in" else "")
}

/** The row's first line. */
fun txRowTitle(tx: Transaction, categories: Map<String, Category>): String = when (tx.type) {
    TxType.EXPENSE -> tx.categoryId?.let { categories[it]?.name } ?: "Expense"
    TxType.INCOME -> tx.note?.takeIf { it.isNotEmpty() }
        ?.let { it.substring(0, 1).uppercase() + it.substring(1) }
        ?: "Income"
    TxType.TRANSFER -> "Transfer"
}

/** Shown where an account id no longer matches an account, usually one that was deleted. */
const val UNKNOWN_ACCOUNT = "Unknown account"

/** The row's second line. [accountName] answers null for an unknown id. */
fun txRowSubtitle(tx: Transaction, accountName: (String) -> String?): String {
    val from = accountName(tx.accountId)
    val note = tx.note?.takeIf { it.isNotEmpty() }
    return when (tx.type) {
        TxType.TRANSFER -> {
            val to = tx.toAccountId?.let(accountName)
            "${from ?: UNKNOWN_ACCOUNT} → ${to ?: UNKNOWN_ACCOUNT}${note?.let { " · $it" } ?: ""}"
        }
        TxType.INCOME -> from.orEmpty()
        TxType.EXPENSE -> listOfNotNull(
            from?.takeIf { it.isNotEmpty() },
            whoseMoneyLabel(tx, ::formatRinggit),
            note,
        ).joinToString(" · ")
    }
}

/** The row's amount: signed for money in or out, bare for a transfer. */
fun txRowAmount(tx: Transaction): String {
    val formatted = formatRinggit(tx.amount)
    return when (tx.type) {
        TxType.INCOME -> "+$formatted"
        TxType.EXPENSE -> "-$formatted"
        TxType.TRANSFER -> formatted
    }
}

/**
 * "Today" or "Yesterday" for a day heading, or null so the list keeps its
 * own date wording for older days. Dates are the list's own `yyyy-MM-dd`;
 * [today] is passed in, so the answer never depends on a clock here.
 */
fun relativeDay(date: String, today: String): String? {
    if (date == today) return "Today"
    val yesterday = java.time.LocalDate.parse(today).minusDays(1).toString()
    return if (date == yesterday) "Yesterday" else null
}

/** The headline when the list is narrowed to one thing: what it cost you, how often. */
data class ItemSummary(
    /** Expenses that cost you something. */
    val count: Int,
    /** Your share, as budgets count it: someone else's part left out. */
    val total: Double,
    val average: Double,
    /** "6 times · RM 57.50 on average", or "Once". */
    val label: String,
)

/** `Math.round(n * 100) / 100` as JavaScript does it: half rounds up, toward +∞. */
private fun roundCents(n: Double): Double = Math.round(n * 100) / 100.0

/**
 * What a filtered list cost you. Your share, so it agrees with the budget for
 * the same item; an expense paid entirely with someone else's money is left
 * out of the count too. Income and transfers are not spending. Null when
 * nothing counts. Summed in list order, as the web's loop does.
 */
fun itemSummary(txs: List<Transaction>): ItemSummary? {
    var count = 0
    var total = 0.0
    for (t in txs) {
        if (t.type != TxType.EXPENSE || t.forOthers) continue
        val share = t.amount - (t.othersAmount ?: 0.0)
        if (share <= 0) continue
        count += 1
        total += share
    }
    if (count == 0) return null
    total = roundCents(total)
    val average = roundCents(total / count)
    val label = if (count == 1) "Once" else "$count times · ${formatRinggit(average)} on average"
    return ItemSummary(count, total, average, label)
}

/**
 * The transaction entered most recently, whatever date it was for, so you can
 * see where you left off. [createdMs] is when it was saved; rows without one
 * (older data) are skipped. The first wins a tie. Null when none has a time.
 */
fun <T> lastAdded(txs: List<T>, createdMs: (T) -> Long?): T? {
    var best: T? = null
    var bestMs = Long.MIN_VALUE
    for (t in txs) {
        val ms = createdMs(t) ?: continue
        if (best != null && ms <= bestMs) continue
        best = t
        bestMs = ms
    }
    return best
}

/** A note as compared: trimmed, whitespace runs collapsed, lower-cased. */
/**
 * Trimmed, lower case, each run of whitespace as one space. Unicode-aware, as
 * JavaScript's `\s` is (a no-break space counts), and done by hand: Android's
 * regex engine rejects `(?U)`, which crashed the app at launch, and plain
 * `\s` there would miss the no-break space.
 */
private fun noteKey(note: String): String = buildString {
    var gap = false
    for (c in note.trim()) {
        if (c.isWhitespace() || c == '\u00A0') {
            gap = true
        } else {
            if (gap && isNotEmpty()) append(' ')
            gap = false
            append(c.lowercaseChar())
        }
    }
}

/**
 * Notes worth offering again under the note field: written twice or more,
 * on the same [type] of transaction, in [categoryId] (any category when
 * null) and for income from the same [source] (missing is earned), so a
 * salary is never offered the mamak. Narrowed to those containing what is
 * [typed] and not already equal to it. Most used first, then most recent,
 * then alphabetical; each shown as last written. Ported from
 * `repeatedNotes` in `src/lib/txList.ts`; held to `list.repeatedNotes`.
 */
fun repeatedNotes(
    txs: List<Transaction>,
    type: TxType,
    categoryId: String?,
    source: IncomeSource?,
    typed: String,
    limit: Int = 4,
): List<String> {
    val wantSource = source ?: DEFAULT_INCOME_SOURCE
    class Group(var count: Int, var last: String, var text: String)
    val groups = LinkedHashMap<String, Group>()
    for (tx in txs) {
        if (tx.type != type) continue
        if (categoryId != null && tx.categoryId != categoryId) continue
        if (type == TxType.INCOME && (tx.source ?: DEFAULT_INCOME_SOURCE) != wantSource) continue
        val note = tx.note ?: ""
        val key = noteKey(note)
        if (key.isEmpty()) continue
        val whenAt = "${tx.date}T${tx.time ?: "00:00"}"
        val g = groups[key]
        if (g == null) {
            groups[key] = Group(1, whenAt, note.trim())
        } else {
            g.count += 1
            if (whenAt > g.last) {
                g.last = whenAt
                g.text = note.trim()
            }
        }
    }
    val want = noteKey(typed)
    return groups.entries
        .filter { (key, g) -> g.count >= 2 && key != want && key.contains(want) }
        .sortedWith(
            compareByDescending<Map.Entry<String, Group>> { it.value.count }
                .thenByDescending { it.value.last }
                .thenBy { it.key },
        )
        .take(limit)
        .map { it.value.text }
}

/**
 * The category and every descendant, at any depth: what "See all" narrows
 * the list to. Ported from `categoryWithDescendants` in `src/lib/txFilters.ts`.
 */
fun categoryWithDescendants(categories: List<Category>, id: String): Set<String> {
    val ids = mutableSetOf(id)
    var added = true
    while (added) {
        added = false
        for (c in categories) {
            val parent = c.parentId ?: continue
            if (parent in ids && c.id !in ids) {
                ids += c.id
                added = true
            }
        }
    }
    return ids
}

/**
 * Whether the phone's form can edit [tx] without losing anything. Its form
 * now knows every field the web's does except the debts a payment settled,
 * so: anything that did not settle debts. Those stay on the web, whose
 * edit keeps the link between the payment and what it paid off. Android-only,
 * so not in the fixture.
 */
fun canEditOnPhone(tx: Transaction): Boolean = tx.settledDebtIds.isNullOrEmpty()
