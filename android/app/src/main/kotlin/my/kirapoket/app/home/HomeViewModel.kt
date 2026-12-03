package my.kirapoket.app.home

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.FirestoreRepository
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.CycleRange
import my.kirapoket.core.DueStatus
import my.kirapoket.core.Transaction
import my.kirapoket.core.balanceEffect
import my.kirapoket.core.cycleKey
import my.kirapoket.core.deleteBalanceEffect
import my.kirapoket.core.deletedActivity
import my.kirapoket.core.dueThisCycle
import my.kirapoket.core.editBalanceEffect
import my.kirapoket.core.isOwnExpense
import my.kirapoket.core.onlyKnownAccounts
import my.kirapoket.core.outstandingBeforePayday
import my.kirapoket.core.ownShare
import my.kirapoket.core.projectedBalance
import my.kirapoket.core.salaryCycleRange
import my.kirapoket.core.sumEarnedIncome
import java.time.LocalDate

/**
 * The dashboard: the user's real cycle, and the figures inside it.
 *
 * Every number here is computed by `:core`, the same module the web client's
 * fixtures pin. This class fetches and arranges; it does no arithmetic of its
 * own, which is the rule `:app` is held to.
 */

data class HomeState(
    val loading: Boolean = true,
    val error: String? = null,
    val cycle: CycleRange? = null,
    /** False when the user has never set a salary day, so the UI can say so. */
    val salaryDayIsReal: Boolean = true,
    val salaryDay: Int = 0,
    val income: Double = 0.0,
    val spent: Double = 0.0,
    val transactionCount: Int = 0,
    val due: List<DueStatus> = emptyList(),
    val outstanding: Double = 0.0,
    /** What the figures were computed from; the add-expense form starts from it. */
    val data: CycleData? = null,
)

class HomeViewModel(
    private val repository: FirestoreRepository = FirestoreRepository(),
) : ViewModel() {

    private val _state = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = _state.asStateFlow()

    private var loadedFor: String? = null

    /**
     * Loads once per uid unless [force] is set.
     *
     * Compose calls this from a `LaunchedEffect`, which re-runs on things
     * that are not a new user, and every extra call is a handful of document
     * reads against a daily quota that this project has already hit once.
     */
    fun load(uid: String, today: LocalDate = LocalDate.now(), force: Boolean = false) {
        if (!force && loadedFor == uid) return
        loadedFor = uid

        viewModelScope.launch {
            _state.value = HomeState(loading = true)
            try {
                // Two round trips, in this order and not collapsible: the
                // salary day decides the cycle, and the cycle decides which
                // transactions are worth asking for.
                val profile = repository.loadProfile(uid)
                val salaryDay = profile.effectiveSalaryDay
                val cycle = salaryCycleRange(
                    salaryDay = salaryDay,
                    referenceDate = today,
                    cycleStarts = profile.cycleStarts,
                )

                val data = repository.loadCycle(
                    uid = uid,
                    profile = profile,
                    startDate = cycleKey(cycle.start),
                    endDate = cycleKey(cycle.end),
                )

                _state.value = summarise(data, cycle, salaryDay, profile.hasSalaryDay, today)
            } catch (e: FirebaseFirestoreException) {
                Log.w(TAG, "Dashboard load failed: ${e.code}", e)
                loadedFor = null // let a retry actually retry
                _state.value = HomeState(loading = false, error = e.friendlyMessage())
            } catch (e: Exception) {
                Log.w(TAG, "Dashboard load failed", e)
                loadedFor = null
                _state.value = HomeState(
                    loading = false,
                    error = "Could not reach your data. Check your connection.",
                )
            }
        }
    }

    fun retry(uid: String) = load(uid, force = true)

    /**
     * Folds a write this phone just made into what is on screen, without
     * reading anything back. A re-fetch would cost every category again
     * (around a hundred reads on a seeded account) against a daily quota this
     * project has run out of, and after an offline save a server read would
     * fail outright and put an error where the dashboard was. The figures are
     * recomputed by `:core` from the same data plus the change, exactly as a
     * reload would, and balances move by the same effect the batch applied.
     */
    fun recordAdded(tx: Transaction) = fold(balanceEffect(tx), removeId = null, add = tx)

    fun recordEdited(before: Transaction, after: Transaction) =
        fold(editBalanceEffect(before, after), removeId = before.id, add = after)

    fun recordDeleted(tx: Transaction) = fold(deleteBalanceEffect(tx), removeId = tx.id, add = null)

    private fun fold(rawEffect: BalanceEffect, removeId: String?, add: Transaction?) {
        val current = _state.value
        val data = current.data ?: return
        val cycle = current.cycle ?: return
        val effect = onlyKnownAccounts(rawEffect, data.accounts.map { it.id })
        val accounts = data.accounts.map { it.copy(balance = projectedBalance(it.balance, effect, it.id)) }
        // Balances move whatever the date; the cycle's rows only change if
        // the transaction falls inside the cycle on screen.
        val inCycle = add != null && LocalDate.parse(add.date).let { !it.isBefore(cycle.start) && !it.isAfter(cycle.end) }
        val transactions = data.transactions.filter { it.id != removeId } + listOfNotNull(add.takeIf { inCycle })
        _state.value = summarise(
            data.copy(accounts = accounts, transactions = transactions),
            cycle,
            current.salaryDay,
            current.salaryDayIsReal,
            LocalDate.now(),
        )
    }

    /**
     * Deletes [tx] and its balance change in one batch, the web's
     * `removeTransaction`. Reports back so the screen can close its sheet and
     * say whether it reached the server or is waiting for signal.
     */
    fun delete(uid: String, tx: Transaction, onDone: (SaveOutcome?) -> Unit) {
        val data = _state.value.data ?: return
        viewModelScope.launch {
            val outcome = try {
                repository.deleteTransaction(
                    uid = uid,
                    id = tx.id,
                    effect = onlyKnownAccounts(deleteBalanceEffect(tx), data.accounts.map { it.id }),
                    activityDescription = deletedActivity(tx, data.categories),
                )
            } catch (e: Exception) {
                Log.w(TAG, "Delete failed", e)
                null
            }
            if (outcome != null) recordDeleted(tx)
            onDone(outcome)
        }
    }

    private fun summarise(
        data: CycleData,
        cycle: CycleRange,
        salaryDay: Int,
        salaryDayIsReal: Boolean,
        today: LocalDate,
    ): HomeState {
        val due = dueThisCycle(
            categories = data.activeCategories,
            cycleTransactions = data.transactions,
            start = cycle.start,
            end = cycle.end,
            today = today,
        )

        return HomeState(
            loading = false,
            cycle = cycle,
            salaryDayIsReal = salaryDayIsReal,
            salaryDay = salaryDay,
            income = sumEarnedIncome(data.transactions),
            // Own share, not the whole amount: an expense paid partly with
            // someone else's money is only partly yours. `:core` is the only
            // place that rule lives.
            spent = data.transactions.filter(::isOwnExpense).sumOf(::ownShare),
            transactionCount = data.transactions.size,
            due = due,
            outstanding = outstandingBeforePayday(due),
            data = data,
        )
    }
}

private const val TAG = "KiraHome"

/**
 * Firestore's own messages are for developers. These are the two cases a user
 * can actually act on, and anything else stays vague rather than alarming.
 */
private fun FirebaseFirestoreException.friendlyMessage(): String = when (code) {
    FirebaseFirestoreException.Code.PERMISSION_DENIED ->
        "This account cannot read that data. Try signing out and back in."
    FirebaseFirestoreException.Code.UNAVAILABLE ->
        "Can't reach your data right now. Check your connection."
    FirebaseFirestoreException.Code.RESOURCE_EXHAUSTED ->
        "KiraPoket has hit its daily limit. It resets at midnight US Pacific."
    // Not a user problem at all: a query is missing its composite index, and
    // no amount of retrying will build one. This fell through to the generic
    // message once and read as a network blip for an hour, so it says what it
    // is. The log line carries the console link that creates the index.
    FirebaseFirestoreException.Code.FAILED_PRECONDITION ->
        "This build is missing a database index. The developer has to add it; " +
            "retrying won't help."
    else -> "Could not load your data."
}
