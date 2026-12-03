package my.kirapoket.app.expense

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import my.kirapoket.app.data.Account
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.FirestoreRepository
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.BudgetImpact
import my.kirapoket.core.Category
import my.kirapoket.core.CycleRange
import my.kirapoket.core.Transaction
import my.kirapoket.core.TransactionDraft
import my.kirapoket.core.TxType
import my.kirapoket.core.addedActivity
import my.kirapoket.core.balanceEffect
import my.kirapoket.core.categoryPath
import my.kirapoket.core.computeBudgetImpact
import my.kirapoket.core.cycleKey
import my.kirapoket.core.isAmountInput
import my.kirapoket.core.onlyKnownAccounts
import my.kirapoket.core.validateTransactionDraft
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/**
 * The add-expense form: what has been picked, and what saving it would do.
 *
 * Every rule comes from `:core`, ported from the web and held to
 * `fixtures/balance.json`: what the amount field accepts, what is refused
 * and with which words, which balances move, what the activity log says.
 * This class keeps the picks and asks; it decides nothing itself.
 */

data class ExpenseForm(
    val amount: String = "",
    val date: LocalDate,
    val time: LocalTime,
    val accountId: String = "",
    val l1Id: String? = null,
    val l2Id: String? = null,
    val l3Id: String? = null,
    val note: String = "",
    /** The validation message to show, if the last attempt was refused. */
    val error: String? = null,
    /** The confirm sheet is open. */
    val confirming: Boolean = false,
    val saving: Boolean = false,
    /** Set once saved; the screen closes on it. */
    val outcome: SaveOutcome? = null,
    /** What was saved, with its new id, so the dashboard can count it without a re-read. */
    val saved: Transaction? = null,
)

/** Everything the confirm sheet shows, worked out once when it opens. */
data class ExpensePreview(
    val amount: Double,
    val date: LocalDate,
    val time: LocalTime,
    val account: Account,
    val categoryPath: String,
    val note: String,
    val effect: BalanceEffect,
    /** Null when the category has no budget, or the date is outside the loaded cycle. */
    val budget: BudgetImpact?,
)

class AddExpenseViewModel(
    private val uid: String,
    private val data: CycleData,
    private val cycle: CycleRange,
    private val repository: FirestoreRepository = FirestoreRepository(),
    today: LocalDate = LocalDate.now(),
    now: LocalTime = LocalTime.now(),
) : ViewModel() {

    private val _form = MutableStateFlow(ExpenseForm(date = today, time = now.withSecond(0).withNano(0)))
    val form: StateFlow<ExpenseForm> = _form.asStateFlow()

    val accounts: List<Account> = data.activeAccounts
    val confirmBeforeSaving: Boolean = data.profile.confirmBeforeSaving

    private val active = data.activeCategories

    /**
     * Roots that have something under them, Needs then Wants then Savings.
     * The web's picker rule: a root with no active subcategory is not offered.
     */
    val level1: List<Category> = active
        .filter { c -> c.level == 1 && active.any { it.level == 2 && it.parentId == c.id } }
        .sortedBy { ROOT_ORDER[it.type] ?: 9 }

    fun level2(form: ExpenseForm): List<Category> = children(form.l1Id, level = 2)
    fun level3(form: ExpenseForm): List<Category> = children(form.l2Id, level = 3)

    private fun children(parentId: String?, level: Int): List<Category> =
        if (parentId == null) {
            emptyList()
        } else {
            active.filter { it.level == level && it.parentId == parentId }.sortedBy { it.sortOrder ?: 0 }
        }

    // ── Edits ─────────────────────────────────────────────────────────────

    /** Refused at the keystroke, as on the web, so the field never holds junk. */
    fun setAmount(value: String) {
        if (isAmountInput(value)) _form.update { it.copy(amount = value, error = null) }
    }

    fun setDate(date: LocalDate) = _form.update { it.copy(date = date, error = null) }
    fun setTime(time: LocalTime) = _form.update { it.copy(time = time) }
    fun setAccount(id: String) = _form.update { it.copy(accountId = id, error = null) }
    fun setNote(note: String) = _form.update { it.copy(note = note) }

    /** Tapping the picked root again keeps it: there is no "no category" for an expense. */
    fun pickL1(id: String) = _form.update {
        if (it.l1Id == id) it else it.copy(l1Id = id, l2Id = null, l3Id = null, error = null)
    }

    fun pickL2(id: String) = _form.update {
        if (it.l2Id == id) it else it.copy(l2Id = id, l3Id = null, error = null)
    }

    /** The web lets the item be tapped off again; so does this. */
    fun pickL3(id: String) = _form.update {
        it.copy(l3Id = if (it.l3Id == id) null else id, error = null)
    }

    // ── Saving ────────────────────────────────────────────────────────────

    private fun ExpenseForm.toDraft() = TransactionDraft(
        type = TxType.EXPENSE,
        amount = amount,
        date = date.toString(),
        accountId = accountId,
        l1Id = l1Id,
        l2Id = l2Id,
        l3Id = l3Id,
        l2Count = level2(this).size,
        l3Count = level3(this).size,
    )

    private fun ExpenseForm.toTransaction() = Transaction(
        type = TxType.EXPENSE,
        amount = amount.toDouble(),
        date = date.toString(),
        accountId = accountId,
        categoryId = l3Id ?: l2Id ?: l1Id,
    )

    /** What the confirm sheet shows for the current form. Only valid after [submit]. */
    fun preview(form: ExpenseForm): ExpensePreview? {
        if (validateTransactionDraft(form.toDraft()) != null) return null
        val tx = form.toTransaction()
        val account = accounts.firstOrNull { it.id == form.accountId } ?: return null
        val inLoadedCycle = !form.date.isBefore(cycle.start) && !form.date.isAfter(cycle.end)
        return ExpensePreview(
            amount = tx.amount,
            date = form.date,
            time = form.time,
            account = account,
            categoryPath = categoryPath(tx.categoryId, data.categories),
            note = form.note.trim(),
            effect = effect(tx),
            // Only an item, as on the web, and only inside the cycle this
            // screen loaded: the phone holds one cycle's transactions, and a
            // budget figure for another cycle computed from them would be
            // wrong rather than missing.
            budget = if (form.l3Id != null && inLoadedCycle) {
                computeBudgetImpact(
                    categories = data.categories,
                    transactions = data.transactions,
                    categoryId = form.l3Id,
                    amount = tx.amount,
                    cycleStartStr = cycleKey(cycle.start),
                    cycleEndStr = cycleKey(cycle.end),
                )
            } else {
                null
            },
        )
    }

    private fun effect(tx: Transaction): BalanceEffect =
        onlyKnownAccounts(balanceEffect(tx), data.accounts.map { it.id })

    /** Validates; then opens the confirm sheet, or saves straight away if the user turned it off. */
    fun submit() {
        val form = _form.value
        val problem = validateTransactionDraft(form.toDraft())
        if (problem != null) {
            _form.update { it.copy(error = problem) }
            return
        }
        if (confirmBeforeSaving) _form.update { it.copy(confirming = true) } else save()
    }

    fun dismissConfirm() = _form.update { it.copy(confirming = false) }

    fun save() {
        val form = _form.value
        if (form.saving) return
        val tx = form.toTransaction()
        _form.update { it.copy(saving = true, error = null) }

        val fields = buildMap<String, Any> {
            put("type", "expense")
            put("amount", tx.amount)
            put("date", tx.date)
            put("time", form.time.format(HH_MM))
            put("accountId", tx.accountId)
            tx.categoryId?.let { put("categoryId", it) }
            form.note.trim().takeIf { it.isNotEmpty() }?.let { put("note", it) }
        }

        viewModelScope.launch {
            try {
                val outcome = repository.addTransaction(
                    uid = uid,
                    fields = fields,
                    effect = effect(tx),
                    activityDescription = addedActivity(tx, data.categories),
                )
                _form.update {
                    it.copy(saving = false, confirming = false, outcome = outcome, saved = tx.copy(id = outcome.id))
                }
            } catch (e: Exception) {
                Log.w(TAG, "Save failed", e)
                _form.update {
                    it.copy(
                        saving = false,
                        confirming = false,
                        error = "Could not save this expense. Nothing was changed; try again.",
                    )
                }
            }
        }
    }
}

private val ROOT_ORDER = mapOf("needs" to 0, "wants" to 1, "savings" to 2)
private val HH_MM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
private const val TAG = "KiraExpense"
