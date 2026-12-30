package my.kirapoket.app.home

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import my.kirapoket.app.data.CycleData
import my.kirapoket.app.data.CycleSource
import my.kirapoket.app.data.FirestoreRepository
import my.kirapoket.app.data.SaveOutcome
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.BudgetHeadline
import my.kirapoket.core.budgetHeadline
import my.kirapoket.core.budgetItems
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.CycleFigures
import my.kirapoket.core.CycleRange
import my.kirapoket.core.DueBeforePayday
import my.kirapoket.core.SpendingBreakdown
import my.kirapoket.core.sortTransactions
import my.kirapoket.core.spendingBreakdown
import my.kirapoket.core.Transaction
import my.kirapoket.core.balanceEffect
import my.kirapoket.core.cycleFigures
import my.kirapoket.core.cycleKey
import my.kirapoket.core.cycleReferenceDate
import my.kirapoket.core.deleteBalanceEffect
import my.kirapoket.core.deletedActivity
import my.kirapoket.core.dueThisCycle
import my.kirapoket.core.editBalanceEffect
import my.kirapoket.core.onlyKnownAccounts
import my.kirapoket.core.dueBeforePayday
import my.kirapoket.core.projectedBalance
import my.kirapoket.core.previousCycleRange
import my.kirapoket.core.salaryCycleRange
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
    /** This cycle's figures: the summary card, from `:core`. */
    val figures: CycleFigures = cycleFigures(emptyList()),
    /** Last cycle's, for the card's comparisons; null when it had nothing. */
    val prevFigures: CycleFigures? = null,
    /** Last cycle's rows, kept so a local fold can recompute without a read. */
    val prevTransactions: List<Transaction> = emptyList(),
    /** The range [prevTransactions] were read for: Transactions' "Last cycle". */
    val prevCycle: CycleRange? = null,
    /** The five newest, as the web's Recent card takes them: this cycle and
     *  last together, so a cycle's first days are not an empty card. */
    val recent: List<Transaction> = emptyList(),
    /** "Spending by Category": the tree, bar and comparisons, from `:core`. */
    val spending: SpendingBreakdown = spendingBreakdown(emptyList(), null, emptyList()),
    /** The Budget card: the item to watch this cycle, null with no budgets. */
    val budget: BudgetHeadline? = null,
    /** "Due before payday": unpaid bills and debts, as the web lists them. */
    val dueSoon: DueBeforePayday = DueBeforePayday(emptyList(), 0.0, 0),
    /** What the figures were computed from; the add-expense form starts from it. */
    val data: CycleData? = null,
    /** A pull-to-refresh is reading; what is on screen stays until it lands. */
    val refreshing: Boolean = false,
    /** Cycles back from the current one: 0 is now, -1 last cycle. */
    val offset: Int = 0,
    /** Anything dated before this cycle, so the back arrow has somewhere to go. */
    val hasPrevCycle: Boolean = false,
)

class HomeViewModel(
    private val repository: CycleSource = FirestoreRepository(),
) : ViewModel() {

    private val _state = MutableStateFlow(HomeState())
    val state: StateFlow<HomeState> = _state.asStateFlow()

    private var loadedFor: String? = null

    /** Set when a refresh is asked for while one runs; that one reads again. */
    private var refreshAgain = false

    /** Counts [recordForecast], so a refresh can tell one landed while it read. */
    private var forecastWrites = 0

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
                _state.value = fetch(uid, today)
            } catch (e: Exception) {
                Log.w(TAG, "Dashboard load failed", e)
                loadedFor = null // let a retry actually retry
                _state.value = HomeState(loading = false, error = e.friendlyMessage())
            }
        }
    }

    /**
     * Reads everything again from the server, for a pull-to-refresh: the
     * way to see what the website or another phone changed, since this
     * screen otherwise only folds in its own writes.
     *
     * Unlike [load], what is on screen stays while it reads, and stays if the
     * read fails: a dashboard that was right a minute ago is better than an
     * error page. [onFailed] gets a sentence for the snackbar instead.
     * "Today" is taken afresh, so a phone left open past payday moves on to
     * the new cycle.
     */
    fun refresh(uid: String, onFailed: (String) -> Unit) {
        val current = _state.value
        if (current.data == null) return
        // A save during a running refresh (a reorder, then an edit): the
        // running read may predate the edit, so read once more after it
        // rather than drop the request. Dropping it left the old row on
        // screen, and the next edit could write the old value back.
        if (current.refreshing) {
            refreshAgain = true
            return
        }
        _state.value = current.copy(refreshing = true)
        viewModelScope.launch {
            try {
                do {
                    refreshAgain = false
                    val writes = forecastWrites
                    var next = fetch(uid, LocalDate.now(), _state.value.offset)
                    // The profile may have been read before that write.
                    val written = _state.value.data?.profile
                    val read = next.data
                    if (forecastWrites != writes && written != null && read != null) {
                        next = next.copy(data = read.copy(profile = read.profile.copy(forecastIncome = written.forecastIncome)))
                    }
                    _state.value = if (refreshAgain) next.copy(refreshing = true) else next
                } while (refreshAgain)
                loadedFor = uid
            } catch (e: Exception) {
                refreshAgain = false
                Log.w(TAG, "Refresh failed", e)
                _state.value = _state.value.copy(refreshing = false)
                onFailed("Couldn't refresh. ${e.friendlyMessage()}")
            }
        }
    }

    /**
     * Two round trips, in this order and not collapsible: the salary day
     * decides the cycle, and the cycle decides which transactions are worth
     * asking for.
     */
    private suspend fun fetch(uid: String, today: LocalDate, offset: Int = 0): HomeState {
        val profile = repository.loadProfile(uid)
        val salaryDay = profile.effectiveSalaryDay
        val reference = cycleReferenceDate(salaryDay, offset, profile.cycleStarts, today)
        val cycle = salaryCycleRange(
            salaryDay = salaryDay,
            referenceDate = reference,
            cycleStarts = profile.cycleStarts,
        )
        val prev = previousCycleRange(salaryDay, reference, profile.cycleStarts)
        return coroutineScope {
            // Last cycle's rows only, read alongside this cycle's: the same
            // range the web compares against, not a scan.
            val prevTxs = async { repository.loadTransactionsBetween(uid, cycleKey(prev.start), cycleKey(prev.end)) }
            val hasPrev = async { repository.hasTransactionBefore(uid, cycleKey(cycle.start)) }
            val data = repository.loadCycle(
                uid = uid,
                profile = profile,
                startDate = cycleKey(cycle.start),
                endDate = cycleKey(cycle.end),
            )
            summarise(data, prevTxs.await(), cycle, salaryDay, profile.hasSalaryDay, today, offset, hasPrev.await(), prev)
        }
    }

    /**
     * Pages to the cycle [by] steps away, as the web's arrows do. Accounts,
     * categories and debts are kept from the last load; only the two cycles'
     * transactions are read, so a tap costs a few reads, not a hundred.
     * What is on screen stays until the new cycle lands, and stays if it fails.
     */
    fun step(uid: String, by: Int, onFailed: (String) -> Unit) {
        val current = _state.value
        val data = current.data ?: return
        val offset = (current.offset + by).coerceAtMost(0)
        if (current.refreshing || offset == current.offset) return
        _state.value = current.copy(refreshing = true)
        viewModelScope.launch {
            try {
                val today = LocalDate.now()
                val starts = data.profile.cycleStarts
                val reference = cycleReferenceDate(current.salaryDay, offset, starts, today)
                val cycle = salaryCycleRange(current.salaryDay, reference, starts)
                val prev = previousCycleRange(current.salaryDay, reference, starts)
                coroutineScope {
                    val txs = async { repository.loadTransactionsBetween(uid, cycleKey(cycle.start), cycleKey(cycle.end)) }
                    val prevTxs = async { repository.loadTransactionsBetween(uid, cycleKey(prev.start), cycleKey(prev.end)) }
                    val hasPrev = async { repository.hasTransactionBefore(uid, cycleKey(cycle.start)) }
                    val rows = txs.await()
                    val prevRows = prevTxs.await()
                    val older = hasPrev.await()
                    // Taken after the reads, with no suspension before the
                    // state is set: the expected income may have been saved
                    // while they ran.
                    _state.value = summarise(
                        (_state.value.data ?: data).copy(transactions = rows),
                        prevRows,
                        cycle,
                        current.salaryDay,
                        current.salaryDayIsReal,
                        today,
                        offset,
                        older,
                        prev,
                    )
                }
            } catch (e: Exception) {
                Log.w(TAG, "Cycle step failed", e)
                _state.value = _state.value.copy(refreshing = false)
                onFailed("Couldn't load that cycle. ${e.friendlyMessage()}")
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
    fun recordAdded(tx: Transaction) =
        // The server stamps its own createdAt; until the next read, this
        // phone's clock stands in, so Transactions' "Last added" is the row
        // just saved rather than the one before it.
        fold(balanceEffect(tx), removeId = null, add = tx.copy(createdAt = tx.createdAt ?: System.currentTimeMillis()))

    fun recordEdited(before: Transaction, after: Transaction) =
        fold(editBalanceEffect(before, after), removeId = before.id, add = after)

    fun recordDeleted(tx: Transaction) = fold(deleteBalanceEffect(tx), removeId = tx.id, add = null)

    /** Folds in an expected income list this phone just saved, without reading it back. */
    fun recordForecast(items: List<ForecastItem>) {
        val current = _state.value
        val data = current.data ?: return
        // A running read may predate the save: read once more after it.
        if (current.refreshing) refreshAgain = true
        forecastWrites += 1
        _state.value = current.copy(data = data.copy(profile = data.profile.copy(forecastIncome = items)))
    }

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
        // Last cycle's rows too: Transactions lists them, and can edit or
        // delete one there.
        val prev = current.prevCycle
        val inPrev = add != null && prev != null &&
            LocalDate.parse(add.date).let { !it.isBefore(prev.start) && !it.isAfter(prev.end) }
        val prevTransactions = current.prevTransactions.filter { it.id != removeId } + listOfNotNull(add.takeIf { inPrev })
        _state.value = summarise(
            data.copy(accounts = accounts, transactions = transactions),
            prevTransactions,
            cycle,
            current.salaryDay,
            current.salaryDayIsReal,
            LocalDate.now(),
            current.offset,
            current.hasPrevCycle,
            current.prevCycle,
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
        prevTransactions: List<Transaction>,
        cycle: CycleRange,
        salaryDay: Int,
        salaryDayIsReal: Boolean,
        today: LocalDate,
        offset: Int,
        hasPrevCycle: Boolean,
        prevCycle: CycleRange?,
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
            // Own share of spending, earned income only: `:core` holds both
            // rules, to the same fixture as the web's card.
            figures = cycleFigures(data.transactions),
            prevFigures = prevTransactions.takeIf { it.isNotEmpty() }?.let(::cycleFigures),
            prevTransactions = prevTransactions,
            // Every category, archived included, as the web passes them:
            // last month's spending in an archived one still has a parent.
            recent = sortTransactions(data.transactions + prevTransactions).take(5),
            spending = spendingBreakdown(data.transactions, prevTransactions.takeIf { it.isNotEmpty() }, data.categories),
            budget = budgetHeadline(budgetItems(data.activeCategories, data.transactions, cycle)),
            // A past cycle has nothing still due: the web empties the card there.
            dueSoon = if (offset < 0) {
                DueBeforePayday(emptyList(), 0.0, 0)
            } else {
                dueBeforePayday(due, data.debts, today.toString(), cycle.end.toString())
            },
            data = data,
            offset = offset,
            hasPrevCycle = hasPrevCycle,
            prevCycle = prevCycle,
        )
    }
}

private const val TAG = "KiraHome"

/**
 * Firestore's own messages are for developers. These are the two cases a user
 * can actually act on, and anything else stays vague rather than alarming.
 */
private fun Exception.friendlyMessage(): String =
    (this as? FirebaseFirestoreException)?.friendlyMessage()
        ?: "Could not reach your data. Check your connection."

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
