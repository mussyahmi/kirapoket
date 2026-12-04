package my.kirapoket.core

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Home's cycle summary card, ported from `src/lib/cycleSummary.ts` and held
 * to `fixtures/money.json` (`summary`): the hero, its meter, the pill
 * against last cycle, the line under Income and Expenses, the footer lines.
 */

/**
 * Ringgit as the card prints them. Unlike [formatRinggit], the web rounds
 * here with `toFixed(2)` first, which rounds the double's exact value: 2.675
 * is stored as 2.67499..., so it prints "RM 2.67" here and "RM 2.68" there.
 * `BigDecimal(n)` is that exact value; `BigDecimal.valueOf` would not be.
 */
fun summaryMoney(n: Double): String {
    val v = BigDecimal(n).setScale(2, RoundingMode.HALF_UP).toDouble()
    return formatRinggit(if (v == 0.0) 0.0 else v)
}

/** One cycle's figures, from its transactions. */
data class CycleFigures(
    /** Earned income and gifts; loans and withdrawals are not income. */
    val income: Double,
    /** Your own share of what was spent. */
    val expenses: Double,
    val remaining: Double,
    /** Loans taken and savings withdrawn: money in that isn't income. */
    val borrowed: Double,
    val borrowedLabel: String,
    val gifts: Double,
    val held: HeldForOthers,
)

/** Summed in list order, as the web's reduce does, so the doubles agree. */
fun cycleFigures(txs: List<Transaction>): CycleFigures {
    val income = sumEarnedIncome(txs)
    val expenses = txs.fold(0.0) { s, t -> s + ownShare(t) }
    val nonIncome = nonIncomeInflowBreakdown(txs)
    return CycleFigures(
        income = income,
        expenses = expenses,
        remaining = income - expenses,
        borrowed = nonIncome.total,
        borrowedLabel = when {
            nonIncome.borrowed > 0 && nonIncome.withdrawn > 0 -> "Borrowed or withdrawn this cycle"
            nonIncome.borrowed > 0 -> "Borrowed this cycle"
            else -> "Withdrawn from savings this cycle"
        },
        gifts = sumGiftIncome(txs),
        held = heldForOthersBalance(txs),
    )
}

/** The meter under the hero. [fill] runs 0 to 100. */
data class SpendMeterView(
    val fill: Double,
    val spentLabel: String,
    val leftLabel: String,
    val over: Boolean,
)

/**
 * Null when there is nothing to measure against. Never rounds a non-zero
 * remainder away, and going over says so. `Math.round` is JavaScript's:
 * halves go up.
 */
fun spendMeterView(spent: Double, total: Double, remaining: Double): SpendMeterView? {
    if (!(total > 0)) return null
    val pct = spent / total * 100
    val leftPct = 100 - pct
    val over = remaining < 0
    return SpendMeterView(
        fill = pct.coerceIn(0.0, 100.0),
        spentLabel = "${if (pct >= 99.5 && pct < 100) "~100" else Math.round(pct).toString()}% spent",
        leftLabel = when {
            over -> "over budget"
            remaining > 0 && leftPct < 0.5 -> "<1% left"
            else -> "${maxOf(0L, Math.round(leftPct))}% left"
        },
        over = over,
    )
}

data class HeroDelta(val up: Boolean, val label: String)

/** The pill under the hero: "RM 120.00 vs last cycle", or null for none. */
fun heroDelta(remaining: Double, prevRemaining: Double?, hasPrev: Boolean): HeroDelta? {
    val diff = if (prevRemaining == null) 0.0 else remaining - prevRemaining
    if (!hasPrev || kotlin.math.abs(diff) < 0.01) return null
    return HeroDelta(up = diff > 0, label = "${summaryMoney(kotlin.math.abs(diff))} vs last cycle")
}

/** The line under Income or Expenses. */
sealed interface DeltaView {
    /** Last cycle had none of it. */
    data object New : DeltaView
    /** Within a sen of last cycle. */
    data object Same : DeltaView
    /** Good when spending fell or income rose. */
    data class Change(val up: Boolean, val good: Boolean, val amount: String) : DeltaView
}

enum class DeltaDirection { EXPENSE, INCOME }

fun deltaView(
    current: Double,
    prev: Double?,
    direction: DeltaDirection = DeltaDirection.EXPENSE,
    showZero: Boolean = false,
    /** Prints the difference: the summary card's rounding by default, plain
     *  [formatRinggit] for the category list, as on the web. */
    money: (Double) -> String = ::summaryMoney,
): DeltaView? {
    if ((prev == null || prev == 0.0) && current > 0) return DeltaView.New
    if (prev == null) return null
    val diff = current - prev
    if (kotlin.math.abs(diff) < 0.01) return if (showZero) DeltaView.Same else null
    val up = diff > 0
    return DeltaView.Change(
        up = up,
        good = if (direction == DeltaDirection.EXPENSE) !up else up,
        amount = money(kotlin.math.abs(diff)),
    )
}

data class HeldLine(val label: String, val amount: String, val overpaid: Boolean)

/**
 * The held-for-others footer line, shown whenever anything was held,
 * including once it is all spent: a balance that vanishes at zero looks
 * like a bug.
 */
fun heldLine(held: Double, left: Double): HeldLine? {
    if (!(held > 0)) return null
    val overpaid = left < -0.005
    return HeldLine(
        label = when {
            left > 0.005 -> "Still holding for others"
            overpaid -> "Paid for others beyond what you held"
            else -> "All of what you held has been paid out"
        },
        amount = summaryMoney(kotlin.math.abs(left)),
        overpaid = overpaid,
    )
}
