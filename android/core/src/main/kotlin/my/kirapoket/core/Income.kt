package my.kirapoket.core

/**
 * Whose money was it, and what counts as income.
 *
 * A port of `src/lib/income.ts`, held to `fixtures/money.json`.
 */

data class IncomeSourceMeta(
    val value: IncomeSource,
    val label: String,
    val hint: String,
    /** Counts towards the income total. */
    val isIncome: Boolean,
)

val INCOME_SOURCES: List<IncomeSourceMeta> = listOf(
    IncomeSourceMeta(
        IncomeSource.EARNED,
        "Earned",
        "Salary, freelance, bonus, dividends.",
        isIncome = true,
    ),
    IncomeSourceMeta(
        IncomeSource.GIFT,
        "Gift",
        "Duit raya, angpau, wedding money, government aid. Counts as income.",
        isIncome = true,
    ),
    IncomeSourceMeta(
        IncomeSource.RETURNED,
        "Returned",
        "Refunds, cashback, work claims, a friend paying you back. Excluded from your income total.",
        isIncome = false,
    ),
    IncomeSourceMeta(
        IncomeSource.BORROWED,
        "Borrowed",
        "Loans, BNPL, credit. Excluded from your income total.",
        isIncome = false,
    ),
    IncomeSourceMeta(
        IncomeSource.WITHDRAWN,
        "Withdrawn",
        "From your own savings: EPF, Tabung Haji, FD. Excluded from your income total.",
        isIncome = false,
    ),
    IncomeSourceMeta(
        IncomeSource.HELD,
        "Held for others",
        "Money you're spending for someone else, like a group collection. Excluded from your income total.",
        isIncome = false,
    ),
)

val DEFAULT_INCOME_SOURCE: IncomeSource = IncomeSource.EARNED

fun incomeSourceMeta(source: IncomeSource): IncomeSourceMeta =
    INCOME_SOURCES.firstOrNull { it.value == source } ?: INCOME_SOURCES[0]

/** Transactions logged before `source` existed are treated as earned income. */
fun incomeSourceOf(tx: Transaction): IncomeSource = tx.source ?: DEFAULT_INCOME_SOURCE

/** True for income that should count towards the income total. */
fun isEarnedIncome(tx: Transaction): Boolean =
    tx.type == TxType.INCOME && incomeSourceMeta(incomeSourceOf(tx)).isIncome

/**
 * Rounds to the sen.
 *
 * `java.lang.Math.round` rather than `kotlin.math.round`, deliberately: the
 * former is floor(x + 0.5), which is exactly what JavaScript's `Math.round`
 * does, while Kotlin's rounds half away from zero and so disagrees on
 * negatives. The inputs here are clamped non-negative, but a rounding rule
 * that only matches by luck is not a rule two clients can share.
 */
private fun cents(n: Double): Double = Math.round(n * 100.0) / 100.0

/**
 * Expense only: how much of it was someone else's money. All of it when
 * [Transaction.forOthers], the stated part when split, otherwise none.
 */
fun othersShare(tx: Transaction): Double {
    if (tx.type != TxType.EXPENSE) return 0.0
    if (tx.forOthers) return tx.amount
    val part = tx.othersAmount ?: 0.0
    return cents(part.coerceIn(0.0, tx.amount))
}

/**
 * Expense only: your own part, the amount spending totals and budgets count.
 * 0 for anything that is not an expense, so it can be summed over any list.
 *
 * Always sum this rather than `amount` behind [isOwnExpense]: a split expense
 * is "own" but only partly.
 */
fun ownShare(tx: Transaction): Double {
    if (tx.type != TxType.EXPENSE) return 0.0
    return cents(tx.amount - othersShare(tx))
}

/**
 * True for spending that is actually yours. Expenses paid for others still
 * move the account balance but stay out of spending totals and budgets.
 */
fun isOwnExpense(tx: Transaction): Boolean =
    tx.type == TxType.EXPENSE && ownShare(tx) > 0

/** Paid partly with your money and partly with someone else's. */
fun isSplitExpense(tx: Transaction): Boolean =
    tx.type == TxType.EXPENSE && othersShare(tx) > 0 && ownShare(tx) > 0

/**
 * The "Whose money?" tag for an expense, worded like the form's choice. Null
 * when it was all yours, which is the default and needs no tag. [money]
 * formats an amount, so each surface keeps its own currency style.
 */
fun whoseMoneyLabel(tx: Transaction, money: (Double) -> String): String? {
    if (tx.type != TxType.EXPENSE) return null
    if (tx.forOthers) return "Someone else's money"
    val theirs = othersShare(tx)
    return if (theirs > 0) "${money(theirs)} someone else's" else null
}

/**
 * Income that is not income: borrowed, or withdrawn from savings. Refunds are
 * excluded here too, being money back rather than money in; surfacing them
 * alongside borrowing would overstate the warning.
 */
fun isNonIncomeInflow(tx: Transaction): Boolean {
    if (tx.type != TxType.INCOME) return false
    val source = incomeSourceOf(tx)
    return source == IncomeSource.BORROWED || source == IncomeSource.WITHDRAWN
}

private fun sum(txs: List<Transaction>): Double = txs.sumOf { it.amount }

private fun sumOfSource(txs: List<Transaction>, source: IncomeSource): Double =
    sum(txs.filter { it.type == TxType.INCOME && incomeSourceOf(it) == source })

/** The income total: earned income and gifts. */
fun sumEarnedIncome(txs: List<Transaction>): Double = sum(txs.filter(::isEarnedIncome))

/** Borrowed plus withdrawn, for the dashboard's separate line. */
fun sumNonIncomeInflow(txs: List<Transaction>): Double = sum(txs.filter(::isNonIncomeInflow))

data class NonIncomeInflow(
    val borrowed: Double,
    val withdrawn: Double,
    val total: Double,
)

/** Borrowed and withdrawn split out, for labelling that line precisely. */
fun nonIncomeInflowBreakdown(txs: List<Transaction>): NonIncomeInflow {
    val borrowed = sumOfSource(txs, IncomeSource.BORROWED)
    val withdrawn = sumOfSource(txs, IncomeSource.WITHDRAWN)
    return NonIncomeInflow(borrowed, withdrawn, borrowed + withdrawn)
}

/** Gifts this cycle, so the dashboard can say how much of income was given. */
fun sumGiftIncome(txs: List<Transaction>): Double = sumOfSource(txs, IncomeSource.GIFT)

data class HeldForOthers(
    val held: Double,
    val paid: Double,
    val left: Double,
)

/**
 * Money held for others minus what was paid for them. Positive means you are
 * still holding someone's money; negative means you have topped it up
 * yourself.
 */
fun heldForOthersBalance(txs: List<Transaction>): HeldForOthers {
    val held = sumOfSource(txs, IncomeSource.HELD)
    val paid = cents(txs.sumOf { othersShare(it) })
    return HeldForOthers(held, paid, held - paid)
}
