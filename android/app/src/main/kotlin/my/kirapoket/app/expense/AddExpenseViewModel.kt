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
import my.kirapoket.app.data.TransactionWriter
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.BudgetImpact
import my.kirapoket.core.Category
import my.kirapoket.core.CycleRange
import my.kirapoket.core.DEFAULT_INCOME_SOURCE
import my.kirapoket.core.IncomeSource
import my.kirapoket.core.Transaction
import my.kirapoket.core.TransactionDraft
import my.kirapoket.core.TxType
import my.kirapoket.core.Whose
import my.kirapoket.core.formatRinggit
import my.kirapoket.core.othersShare
import my.kirapoket.core.ownShare
import my.kirapoket.core.addedActivity
import my.kirapoket.core.balanceEffect
import my.kirapoket.core.categoryPath
import my.kirapoket.core.computeBudgetImpact
import my.kirapoket.core.editBalanceEffect
import my.kirapoket.core.editedActivity
import my.kirapoket.core.incomeSourceMeta
import my.kirapoket.core.projectedBalance
import my.kirapoket.core.repeatedNotes
import my.kirapoket.core.cycleKey
import my.kirapoket.core.isAmountInput
import my.kirapoket.core.onlyKnownAccounts
import my.kirapoket.core.validateTransactionDraft
import java.time.LocalDate
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/**
 * The transaction form, for an expense, income or a transfer: what has been
 * picked, and what saving it would do.
 *
 * Every rule comes from `:core`, ported from the web and held to
 * `fixtures/balance.json`: what the amount field accepts, what is refused
 * and with which words, which balances move, what the activity log says.
 * This class keeps the picks and asks; it decides nothing itself.
 */

data class ExpenseForm(
    val type: TxType = TxType.EXPENSE,
    val amount: String = "",
    val date: LocalDate,
    val time: LocalTime,
    val accountId: String = "",
    /** Transfer only: where the money goes. */
    val toAccountId: String = "",
    /** Income only: where the money came from, which decides if it counts as income. */
    val source: IncomeSource = DEFAULT_INCOME_SOURCE,
    /**
     * Expense only: whose money paid. Someone else's, or a split, still moves
     * the balance by the whole amount; only your part counts as spending.
     */
    val whose: Whose = Whose.MINE,
    /** With [Whose.BOTH]: how much was someone else's, as typed. */
    val othersPart: String = "",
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

/** One account's balance before and after the save. */
data class AccountImpact(val account: Account, val before: Double, val after: Double)

/** Everything the confirm sheet shows, worked out once when it opens. */
data class ExpensePreview(
    val type: TxType,
    val amount: Double,
    val date: LocalDate,
    val time: LocalTime,
    val accountName: String,
    /** Transfer only. */
    val toAccountName: String?,
    val categoryPath: String,
    /**
     * The web's "Source" row: an income's source, or for an expense whose
     * money it was when not all yours. Whether it stays out of the income
     * total applies to income only.
     */
    val sourceLabel: String?,
    val sourceExcluded: Boolean,
    val note: String,
    /** Every account the save moves; on an edit that changes nothing, the one picked. */
    val impacts: List<AccountImpact>,
    /** Null when the category has no budget, or the date is outside the loaded cycle. */
    val budget: BudgetImpact?,
)

class AddExpenseViewModel(
    private val uid: String,
    private val data: CycleData,
    private val cycle: CycleRange,
    /** The transaction being edited, or null to add a new one. */
    private val editing: Transaction? = null,
    /** Last cycle's rows, already loaded for Home: more notes to offer again. */
    private val noteHistory: List<Transaction> = emptyList(),
    private val repository: TransactionWriter = FirestoreRepository(),
    today: LocalDate = LocalDate.now(),
    now: LocalTime = LocalTime.now(),
) : ViewModel() {

    val isEdit: Boolean = editing != null

    private val _form = MutableStateFlow(
        editing?.let { formFor(it, now) } ?: ExpenseForm(date = today, time = now.withSecond(0).withNano(0)),
    )
    val form: StateFlow<ExpenseForm> = _form.asStateFlow()

    /**
     * Active accounts, plus either account of the row being edited if it has
     * since been archived: dropping it would silently move the money. The
     * web's rule.
     */
    val accounts: List<Account> = data.activeAccounts + data.accounts.filter { a ->
        a.archived && editing != null && (a.id == editing.accountId || a.id == editing.toAccountId)
    }

    /** A transfer's destinations: anywhere but where it comes from, as on the web. */
    fun toAccounts(form: ExpenseForm): List<Account> = accounts.filter { it.id != form.accountId }
    val confirmBeforeSaving: Boolean = data.profile.confirmBeforeSaving

    private val active = data.activeCategories

    /** The edit form starts from the saved row, walked up to its root for the pickers. */
    private fun formFor(tx: Transaction, now: LocalTime): ExpenseForm {
        val chain = generateSequence(data.categories.firstOrNull { it.id == tx.categoryId }) { c ->
            c.parentId?.let { p -> data.categories.firstOrNull { it.id == p } }
        }.toList().reversed()
        return ExpenseForm(
            type = tx.type,
            amount = amountText(tx.amount),
            date = LocalDate.parse(tx.date),
            time = tx.time?.let { runCatching { LocalTime.parse(it) }.getOrNull() } ?: now.withSecond(0).withNano(0),
            accountId = tx.accountId,
            toAccountId = tx.toAccountId.orEmpty(),
            source = tx.source ?: DEFAULT_INCOME_SOURCE,
            whose = when {
                tx.forOthers -> Whose.OTHERS
                (tx.othersAmount ?: 0.0) > 0 -> Whose.BOTH
                else -> Whose.MINE
            },
            othersPart = tx.othersAmount?.takeIf { it > 0 }?.let(::amountText).orEmpty(),
            l1Id = chain.getOrNull(0)?.id,
            l2Id = chain.getOrNull(1)?.id,
            l3Id = chain.getOrNull(2)?.id,
            note = tx.note.orEmpty(),
        )
    }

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
    /**
     * The web's type switch: the category picks go, since an income or a
     * transfer has none, and a source only belongs to income.
     */
    fun setType(type: TxType) = _form.update {
        if (it.type == type) {
            it
        } else {
            it.copy(
                type = type,
                l1Id = null,
                l2Id = null,
                l3Id = null,
                source = if (type == TxType.INCOME) it.source else DEFAULT_INCOME_SOURCE,
                whose = if (type == TxType.EXPENSE) it.whose else Whose.MINE,
                othersPart = if (type == TxType.EXPENSE) it.othersPart else "",
                error = null,
            )
        }
    }

    fun setSource(source: IncomeSource) = _form.update { it.copy(source = source, error = null) }

    fun setWhose(whose: Whose) = _form.update { it.copy(whose = whose, error = null) }

    /** Refused at the keystroke, like the amount. */
    fun setOthersPart(value: String) {
        if (isAmountInput(value)) _form.update { it.copy(othersPart = value, error = null) }
    }

    /**
     * Your part of a split, for the hint under the field while typing; null
     * until both amounts make sense. `:core`'s `ownShare`, the figure the
     * dashboard and budgets will count, so the hint cannot disagree with them.
     */
    fun ownPart(form: ExpenseForm): Double? {
        if (form.type != TxType.EXPENSE || form.whose != Whose.BOTH) return null
        val amount = form.amount.toDoubleOrNull() ?: return null
        val theirs = form.othersPart.toDoubleOrNull() ?: return null
        return ownShare(Transaction(type = TxType.EXPENSE, amount = amount, othersAmount = theirs))
            .takeIf { it > 0 }
    }

    /**
     * Picking as the source the account that was the destination clears the
     * destination: the web hides it from the list, which would leave a pick
     * that cannot be seen.
     */
    fun setAccount(id: String) = _form.update {
        it.copy(accountId = id, toAccountId = if (it.toAccountId == id) "" else it.toAccountId, error = null)
    }

    fun setToAccount(id: String) = _form.update { it.copy(toAccountId = id, error = null) }
    fun setNote(note: String) = _form.update { it.copy(note = note) }

    /**
     * Notes written twice or more, offered under the note field so a repeat
     * is one tap: in the picked item, narrowed by what is typed. Only once
     * everything else would save (amount, account, category down to its
     * item), so what is offered belongs to that item and not to whatever was
     * picked half way. `:core`'s `repeatedNotes`, the web's rule, over the
     * rows this screen already holds (this cycle); no extra read.
     */
    fun noteOptions(form: ExpenseForm): List<String> =
        if (validateTransactionDraft(form.toDraft()) != null) emptyList() else repeatedNotes(
        txs = data.transactions + noteHistory,
        type = form.type,
        categoryId = if (form.type == TxType.EXPENSE) form.l3Id ?: form.l2Id ?: form.l1Id else null,
        source = if (form.type == TxType.INCOME) form.source else null,
        typed = form.note,
    )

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
        type = type,
        amount = amount,
        date = date.toString(),
        accountId = accountId,
        toAccountId = toAccountId,
        l1Id = l1Id,
        l2Id = l2Id,
        l3Id = l3Id,
        l2Count = level2(this).size,
        l3Count = level3(this).size,
        whose = whose,
        othersPart = othersPart,
    )

    /**
     * The web's `doSave` payload: a destination only for a transfer, a source
     * only for income, and a category for anything but a transfer (an income
     * keeps one it was logged with before income stopped asking).
     */
    private fun ExpenseForm.toTransaction() = (editing ?: Transaction()).copy(
        type = type,
        amount = amount.toDouble(),
        date = date.toString(),
        time = time.format(HH_MM),
        accountId = accountId,
        toAccountId = toAccountId.takeIf { type == TxType.TRANSFER },
        categoryId = (l3Id ?: l2Id ?: l1Id).takeIf { type != TxType.TRANSFER },
        source = source.takeIf { type == TxType.INCOME },
        forOthers = type == TxType.EXPENSE && whose == Whose.OTHERS,
        othersAmount = othersPart.toDoubleOrNull().takeIf { type == TxType.EXPENSE && whose == Whose.BOTH },
        note = note.trim().ifEmpty { null },
    )

    /** What the confirm sheet shows for the current form. Only valid after [submit]. */
    fun preview(form: ExpenseForm): ExpensePreview? {
        if (validateTransactionDraft(form.toDraft()) != null) return null
        val tx = form.toTransaction()
        // An old row's account may since have been deleted on the web: it
        // still saves, named as the detail sheet names it, and moves nothing.
        val account = accounts.firstOrNull { it.id == form.accountId }
        val effect = effect(tx)
        val moved = data.accounts.filter { it.id in effect }
        val inLoadedCycle = !form.date.isBefore(cycle.start) && !form.date.isAfter(cycle.end)
        val sourceMeta = tx.source?.let(::incomeSourceMeta)
        return ExpensePreview(
            type = tx.type,
            amount = tx.amount,
            date = form.date,
            time = form.time,
            accountName = account?.name ?: "Unknown account",
            toAccountName = tx.toAccountId?.let { id -> accounts.firstOrNull { it.id == id }?.name },
            // The web shows a path for an expense only.
            categoryPath = if (tx.type == TxType.EXPENSE) categoryPath(tx.categoryId, data.categories) else "",
            sourceLabel = sourceMeta?.label ?: when {
                tx.type != TxType.EXPENSE -> null
                tx.forOthers -> "Someone else's money"
                othersShare(tx) > 0 ->
                    "${formatRinggit(othersShare(tx))} someone else's · ${formatRinggit(ownShare(tx))} yours"
                else -> null
            },
            sourceExcluded = sourceMeta != null && !sourceMeta.isIncome,
            note = form.note.trim(),
            impacts = moved.ifEmpty { listOfNotNull(account) }.map {
                AccountImpact(it, it.balance, projectedBalance(it.balance, effect, it.id))
            },
            // Only an item, as on the web, and only inside the cycle this
            // screen loaded: the phone holds one cycle's transactions, and a
            // budget figure for another cycle computed from them would be
            // wrong rather than missing.
            // Only your part reaches a budget, and none of it when it was all
            // someone else's money.
            budget = if (tx.type == TxType.EXPENSE && !tx.forOthers && form.l3Id != null && inLoadedCycle) {
                computeBudgetImpact(
                    categories = data.categories,
                    transactions = data.transactions,
                    categoryId = form.l3Id,
                    amount = ownShare(tx),
                    cycleStartStr = cycleKey(cycle.start),
                    cycleEndStr = cycleKey(cycle.end),
                    // On an edit, the row being changed is not spending twice.
                    excludeTransactionId = editing?.id,
                )
            } else {
                null
            },
        )
    }

    /** What saving moves: the whole amount for a new row, the difference for an edit. */
    private fun effect(tx: Transaction): BalanceEffect = onlyKnownAccounts(
        editing?.let { editBalanceEffect(it, tx) } ?: balanceEffect(tx),
        data.accounts.map { it.id },
    )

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
        // Once while in flight, and not again after it landed while the
        // form is still closing.
        if (form.saving || form.outcome != null) return
        val tx = form.toTransaction()
        _form.update { it.copy(saving = true, error = null) }

        viewModelScope.launch {
            try {
                val outcome = if (editing == null) {
                    repository.addTransaction(
                        uid = uid,
                        fields = buildMap {
                            put("type", tx.type.wire())
                            put("amount", tx.amount)
                            put("date", tx.date)
                            put("time", form.time.format(HH_MM))
                            put("accountId", tx.accountId)
                            tx.toAccountId?.let { put("toAccountId", it) }
                            tx.categoryId?.let { put("categoryId", it) }
                            tx.source?.let { put("source", it.wire()) }
                            // Absent rather than false, as the web writes it.
                            if (tx.forOthers) put("forOthers", true)
                            tx.othersAmount?.let { put("othersAmount", it) }
                            tx.note?.let { put("note", it) }
                        },
                        effect = effect(tx),
                        activityDescription = addedActivity(tx, data.categories),
                    )
                } else {
                    // Only what this form controls. A null deletes the field,
                    // so clearing the note clears it, and switching a
                    // transfer to income drops its destination, as on the web.
                    repository.updateTransaction(
                        uid = uid,
                        id = editing.id,
                        fields = mapOf(
                            "type" to tx.type.wire(),
                            "toAccountId" to tx.toAccountId,
                            "source" to tx.source?.wire(),
                            "forOthers" to (true.takeIf { tx.forOthers }),
                            "othersAmount" to tx.othersAmount,
                            "amount" to tx.amount,
                            "date" to tx.date,
                            "time" to form.time.format(HH_MM),
                            "accountId" to tx.accountId,
                            "categoryId" to tx.categoryId,
                            "note" to tx.note,
                        ),
                        effect = effect(tx),
                        activityDescription = editedActivity(editing, tx, data.categories),
                    )
                }
                _form.update {
                    it.copy(saving = false, confirming = false, outcome = outcome, saved = tx.copy(id = outcome.id))
                }
            } catch (e: Exception) {
                Log.w(TAG, "Save failed", e)
                _form.update {
                    it.copy(
                        saving = false,
                        confirming = false,
                        error = "Could not save this transaction. Nothing was changed; try again.",
                    )
                }
            }
        }
    }
}

/** An amount as the web's edit form shows it: `String(12.5)`, so "12.5", and "4500". */
private fun amountText(amount: Double): String =
    java.math.BigDecimal.valueOf(amount).stripTrailingZeros().toPlainString()

/** How Firestore spells a type or a source: the web's lowercase strings. */
private fun TxType.wire() = name.lowercase()
private fun IncomeSource.wire() = name.lowercase()

private val ROOT_ORDER = mapOf("needs" to 0, "wants" to 1, "savings" to 2)
private val HH_MM: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
private const val TAG = "KiraExpense"
