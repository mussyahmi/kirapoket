package my.kirapoket.core

import kotlin.math.floor
import kotlinx.serialization.Serializable

/**
 * The Accounts form and delete sheet, ported from the website's
 * `src/lib/accountRules.ts` and held to `fixtures/money.json`
 * (`accountRules`). iOS has the same in KiraCore.
 */

/** The web's types and labels, in its order. */
val ACCOUNT_TYPES: List<Pair<String, String>> = listOf(
    "bank" to "Bank",
    "cash" to "Cash",
    "ewallet" to "E-wallet",
    "credit" to "Credit card",
    "savings" to "Savings",
    "other" to "Other",
)

@Serializable
data class AccountForm(val name: String, val type: String, val balance: String, val earmarked: Boolean)

/** Strict, as the web's Number(): "1,200.50", "RM50" and "12d" are refused. */
private fun amountOf(s: String): Double? = s.trim().takeIf { it.isNotEmpty() }?.toBigDecimalOrNull()?.toDouble()

/** The first thing wrong with the form, in the website's words, or null. */
fun validateAccountForm(form: AccountForm): String? = when {
    form.name.isBlank() -> "Account name is required."
    amountOf(form.balance)?.isFinite() != true -> "Please enter a valid balance."
    else -> null
}

/** What a save writes: the name trimmed, the balance rounded to the sen as the web's Math.round(x*100)/100. */
fun accountWriteFields(form: AccountForm): Map<String, Any> = mapOf(
    "name" to form.name.trim(),
    "type" to form.type,
    "balance" to floor(amountOf(form.balance)!! * 100 + 0.5) / 100,
    "earmarked" to form.earmarked,
)

data class AccountDeleteState(val kind: String, val offerArchive: Boolean)

/**
 * "failed" when the count can't reach the server (offline, a queued delete
 * would land over transactions the loaded cycles miss), "checking" while it
 * loads, "blocked" when anything links, "free" otherwise.
 */
fun accountDeleteState(linkedTxCount: Int?, archived: Boolean, countFailed: Boolean = false): AccountDeleteState = when {
    countFailed -> AccountDeleteState("failed", false)
    linkedTxCount == null -> AccountDeleteState("checking", false)
    linkedTxCount > 0 -> AccountDeleteState("blocked", !archived)
    else -> AccountDeleteState("free", false)
}

/**
 * The edit form's balance, to the sen, as the web's toFixed(2): the exact
 * binary value, ties away from zero, so increment drift never shows.
 */
fun accountBalanceInput(balance: Double): String =
    java.math.BigDecimal(balance).setScale(2, java.math.RoundingMode.HALF_UP).toPlainString()
