package my.kirapoket.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/**
 * The shapes the money maths works on, ported from `src/lib/types.ts`.
 *
 * Only the fields the arithmetic actually reads are here. A Firestore
 * document carries more (userId, createdAt, notes, archival flags), and the
 * app layer is welcome to model those; `:core` deliberately does not, because
 * a field this module cannot see is a field it cannot accidentally depend on.
 *
 * `@Serializable` with defaults throughout, so the same classes parse the
 * golden fixtures and an absent field means what it means on the web: absent,
 * not invalid.
 */

@Serializable
enum class TxType {
    @SerialName("expense") EXPENSE,
    @SerialName("income") INCOME,
    @SerialName("transfer") TRANSFER,
}

/**
 * Where an inflow came from. Not every ringgit that lands in an account is
 * income: a loan disbursement, an EPF withdrawal and a refund all arrive the
 * same way a salary does, and counting them together makes a cycle you
 * borrowed your way through look like a cycle you earned your way through.
 */
@Serializable
enum class IncomeSource {
    @SerialName("earned") EARNED,
    @SerialName("gift") GIFT,
    @SerialName("returned") RETURNED,
    @SerialName("borrowed") BORROWED,
    @SerialName("withdrawn") WITHDRAWN,
    @SerialName("held") HELD,
}

@Serializable
enum class BudgetType {
    @SerialName("cycle") CYCLE,
    @SerialName("daily") DAILY,
}

@Serializable
data class Transaction(
    val id: String = "",
    val type: TxType = TxType.EXPENSE,
    val amount: Double = 0.0,
    /** `yyyy-MM-dd`. Compared as text, which sorts chronologically. */
    val date: String = "",
    /** The account the money leaves (expense, transfer) or lands in (income). */
    val accountId: String = "",
    /** Transfers only: where the money goes. */
    val toAccountId: String? = null,
    val categoryId: String? = null,
    /** Income only. Absent means earned, for rows logged before this existed. */
    val source: IncomeSource? = null,
    /** Expense only: paid entirely with someone else's money. */
    val forOthers: Boolean = false,
    /** Expense only: how much of [amount] was theirs. */
    val othersAmount: Double? = null,
    /** `HH:mm`, or absent on rows logged before times existed. */
    val time: String? = null,
    val note: String? = null,
    /** Expense only: the debts a "Pay all" settled with this one payment. */
    val settledDebtIds: List<String>? = null,
    /**
     * When it was saved, in ms since the epoch, or null on rows from before
     * the app wrote one. Read from Firestore's Timestamp by the app layer;
     * not parsed from fixtures, which carry it as text.
     */
    @Transient val createdAt: Long? = null,
)

@Serializable
data class Category(
    val id: String = "",
    val name: String = "",
    val level: Int = 2,
    val parentId: String? = null,
    /** "needs", "wants" or "savings": which root the category sits under. */
    val type: String? = null,
    /** Position among its siblings; absent sorts as 0, as on the web. */
    val sortOrder: Int? = null,
    val budget: Double? = null,
    val budgetType: BudgetType? = null,
    /** The day count a per-day budget was saved with, before weekdays existed. */
    val budgetDays: Int? = null,
    /** 0 = Sunday, matching JavaScript's `getDay()`. */
    val budgetWeekdays: List<Int>? = null,
    /** Legacy: one cycle's picked dates, read only to pre-select weekdays. */
    val budgetSelectedDates: List<String>? = null,
    /** Day of the month a recurring bill falls due, 1 to 31. */
    val dueDay: Int? = null,
    val note: String? = null,
    val links: List<String>? = null,
    /** Carried, never edited on any client yet. */
    val color: String? = null,
    /** Out of the picker and the budgets; past transactions keep pointing at it. */
    val archived: Boolean = false,
)

/** Only the part of a debt that `amountDueNow` needs. */
@Serializable
data class DebtDue(
    val amount: Double = 0.0,
    val installmentAmount: Double? = null,
)
