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

/** The row's first line. */
fun txRowTitle(tx: Transaction, categories: Map<String, Category>): String = when (tx.type) {
    TxType.EXPENSE -> tx.categoryId?.let { categories[it]?.name } ?: "Expense"
    TxType.INCOME -> tx.note?.takeIf { it.isNotEmpty() }
        ?.let { it.substring(0, 1).uppercase() + it.substring(1) }
        ?: "Income"
    TxType.TRANSFER -> "Transfer"
}

/** The row's second line. [accountName] answers null for an unknown id. */
fun txRowSubtitle(tx: Transaction, accountName: (String) -> String?): String {
    val from = accountName(tx.accountId)
    val note = tx.note?.takeIf { it.isNotEmpty() }
    return when (tx.type) {
        TxType.TRANSFER -> {
            val to = tx.toAccountId?.let(accountName)
            "${from ?: "—"} → ${to ?: "—"}${note?.let { " · $it" } ?: ""}"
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
 * Whether the phone's form can edit [tx] without losing anything. Its form
 * knows type, amount, date, time, account, destination, source, category and
 * note, but not whose money an expense was, nor debts a payment settled. So:
 * any income or transfer, and an expense that was all yours, as long as it
 * settled no debts. Anything else is edited on the web, where the form shows
 * every field. Android-only, so not in the fixture.
 */
fun canEditOnPhone(tx: Transaction): Boolean =
    tx.settledDebtIds.isNullOrEmpty() &&
        (tx.type != TxType.EXPENSE || (!tx.forOthers && (tx.othersAmount ?: 0.0) <= 0.0))
