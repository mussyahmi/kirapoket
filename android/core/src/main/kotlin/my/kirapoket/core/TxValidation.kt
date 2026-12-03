package my.kirapoket.core

/**
 * What the transaction form refuses to save, and the message it says.
 * Ported from `src/lib/txValidation.ts`; held to the `validation` and
 * `amountInput` cases in `fixtures/balance.json`.
 */

enum class Whose { MINE, OTHERS, BOTH }

private val AMOUNT_INPUT = Regex("""^\d+(\.\d{0,2})?$""")

/** Digits, then at most two decimals. Refused at the keystroke otherwise. */
fun isAmountInput(value: String): Boolean = value.isEmpty() || AMOUNT_INPUT.matches(value)

/**
 * JavaScript's `parseFloat`: the longest leading number, or NaN. Not
 * `toDoubleOrNull`, which rejects "12abc" outright where the web reads 12.
 * The amount field never lets such a string through, but a rule that takes
 * strings should agree on every string.
 */
private val LEADING_NUMBER = Regex("""^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?""")

internal fun jsParseFloat(s: String): Double =
    LEADING_NUMBER.find(s)?.value?.trim()?.toDouble() ?: Double.NaN

data class TransactionDraft(
    val type: TxType,
    val amount: String,
    val date: String,
    val accountId: String,
    val toAccountId: String = "",
    val l1Id: String? = null,
    val l2Id: String? = null,
    val l3Id: String? = null,
    /** How many choices the next level down offers under the current pick. */
    val l2Count: Int = 0,
    val l3Count: Int = 0,
    val whose: Whose = Whose.MINE,
    val othersPart: String = "",
)

/** The first thing wrong with [d], or null if it can be saved. */
fun validateTransactionDraft(d: TransactionDraft): String? {
    val amount = jsParseFloat(d.amount)
    if (d.amount.isEmpty() || amount.isNaN() || amount <= 0) return "Please enter a valid amount."
    if (d.date.isEmpty()) return "Please select a date."
    if (d.accountId.isEmpty()) return "Please select an account."
    if (d.type == TxType.TRANSFER && d.toAccountId.isEmpty()) return "Please select a destination account."
    if (d.type == TxType.TRANSFER && d.accountId == d.toAccountId) {
        return "Source and destination accounts must differ."
    }
    if (d.type == TxType.EXPENSE) {
        if (d.l1Id == null) return "Please select a category."
        if (d.l2Count > 0 && d.l2Id == null) return "Please select a subcategory."
        if (d.l2Id != null && d.l3Count == 0) return "This subcategory has no items. Please add items first."
        if (d.l2Id != null && d.l3Id == null) return "Please select an item."
        if (d.whose == Whose.BOTH) {
            val o = jsParseFloat(d.othersPart)
            if (d.othersPart.isEmpty() || !o.isFinite() || o <= 0) return "Enter how much was someone else's money."
            if (o >= amount) {
                return "Someone else's part must be less than the amount. If it was all theirs, pick \"Someone else's\"."
            }
        }
    }
    return null
}
