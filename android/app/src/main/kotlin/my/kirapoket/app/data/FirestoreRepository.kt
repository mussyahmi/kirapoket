package my.kirapoket.app.data

import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import my.kirapoket.core.BudgetType
import my.kirapoket.core.Category
import my.kirapoket.core.DEFAULT_SALARY_DAY
import my.kirapoket.core.IncomeSource
import my.kirapoket.core.Transaction
import my.kirapoket.core.TxType

/**
 * Reading the user's data, and turning Firestore documents into `:core` types.
 *
 * This is the whole mapping layer, deliberately in one file. `:core` models
 * only the fields the arithmetic reads, and knows nothing about Firestore;
 * everything that is a document rather than a number stops here.
 *
 * The collections are top level, not per-user subcollections, so every query
 * is scoped by `userId`. That is the web client's layout and the security
 * rules are written against it; a subcollection read would simply be denied.
 */

/** The parts of the user's profile the money maths needs. */
data class Profile(
    /**
     * Null when the user has never set one. Since the v0.12.0 onboarding
     * rework a salary day is optional, so this really can be absent on a
     * live account and must not be defaulted silently into a wrong cycle.
     */
    val salaryDay: Int?,
    /** Per-cycle manual boundary overrides, keyed by the automatic start. */
    val cycleStarts: Map<String, String>,
) {
    /**
     * The salary day to compute with, and whether it is real.
     *
     * [DEFAULT_SALARY_DAY] is a placeholder for someone who has not set one,
     * and the UI has to say so rather than presenting a made-up cycle as
     * though it were theirs.
     */
    val effectiveSalaryDay: Int get() = salaryDay ?: DEFAULT_SALARY_DAY
    val hasSalaryDay: Boolean get() = salaryDay != null
}

data class Account(
    val id: String,
    val name: String,
    val type: String,
    val balance: Double,
    val archived: Boolean,
    /** Money already committed to an envelope: real, but not free to spend. */
    val earmarked: Boolean,
)

/** Everything one cycle's dashboard needs, fetched together. */
data class CycleData(
    val profile: Profile,
    val accounts: List<Account>,
    /** Every category, archived included, so an old transaction can be named. */
    val categories: List<Category>,
    val transactions: List<Transaction>,
    /** Which category ids carry the archived flag, kept out of [categories]
     *  because `:core`'s Category does not model it. */
    val archivedCategoryIds: Set<String> = emptySet(),
) {
    /** Accounts minus archived ones: for totals and pickers. */
    val activeAccounts: List<Account> get() = accounts.filter { !it.archived }

    /**
     * Categories minus archived ones, and minus the children of an archived
     * group. Mirrors `activeCategories` in the web's AppContext, including
     * the fact that it looks only one level up: a level-3 whose level-2
     * parent is active but whose level-1 grandparent is archived still counts
     * here. That is the shipped behaviour and the two clients have to agree
     * before either of them changes it.
     */
    val activeCategories: List<Category>
        get() = categories.filter {
            it.id !in archivedCategoryIds &&
                (it.parentId == null || it.parentId !in archivedCategoryIds)
        }
}

class FirestoreRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) {

    /**
     * Everything for one cycle, in as few reads as the layout allows.
     *
     * The four fetches run together rather than in sequence: they do not
     * depend on each other, and on a phone the round trips dominate.
     * Transactions are range-queried on `date` so a long-standing account
     * does not pull its whole history down to show one month.
     *
     * Every read in this class is `Source.SERVER`. The default source falls
     * back to the on-device cache when the server cannot be reached, and a
     * query against an empty cache succeeds with no documents: offline, or
     * over the daily quota, the dashboard then showed RM0 and "no salary
     * day" as though that were the user's data. Server-only turns that into
     * an error the screen can name. Revisit once there are writes worth
     * showing offline; then read the cache on purpose and say it is stale.
     */
    suspend fun loadCycle(
        uid: String,
        profile: Profile,
        startDate: String,
        endDate: String,
    ): CycleData = withContext(Dispatchers.IO) {
        coroutineScope {
            // The profile is passed in, not re-read: the caller already needed
            // it to work out which dates to ask for, and a second read of the
            // same document is a wasted one against a daily quota.
            val accounts = async { loadAccounts(uid) }
            val categories = async { loadCategories(uid) }
            val transactions = async { loadTransactions(uid, startDate, endDate) }

            val (cats, archived) = categories.await()
            CycleData(
                profile = profile,
                accounts = accounts.await(),
                categories = cats,
                transactions = transactions.await(),
                archivedCategoryIds = archived,
            )
        }
    }

    /**
     * The profile alone, which is all the cycle boundary needs.
     *
     * Fetched first and on its own, because the caller cannot know which
     * dates to ask for until it has this: the salary day decides the range,
     * and the range decides which transactions to read. Hand the result back
     * to [loadCycle] rather than letting it read the document again.
     */
    suspend fun loadProfile(uid: String): Profile = withContext(Dispatchers.IO) {
        val doc = db.collection("users").document(uid).get(Source.SERVER).await()

        @Suppress("UNCHECKED_CAST")
        val starts = (doc.get("cycleStarts") as? Map<String, Any?>)
            ?.mapNotNull { (k, v) -> (v as? String)?.let { k to it } }
            ?.toMap()
            .orEmpty()

        Profile(
            // getLong, not getInt: Firestore stores every number as a long or
            // a double, and asking for the wrong one returns null rather than
            // throwing, which would look like "no salary day set".
            salaryDay = doc.getLong("salaryDay")?.toInt(),
            cycleStarts = starts,
        )
    }

    private suspend fun loadAccounts(uid: String): List<Account> =
        db.collection("accounts")
            .whereEqualTo("userId", uid)
            .get(Source.SERVER)
            .await()
            .documents
            .map { d ->
                Account(
                    id = d.id,
                    name = d.getString("name").orEmpty(),
                    type = d.getString("type") ?: "other",
                    balance = d.getDouble("balance") ?: 0.0,
                    archived = d.getBoolean("archived") ?: false,
                    earmarked = d.getBoolean("earmarked") ?: false,
                )
            }

    /** Returns the categories and, separately, which of them are archived. */
    private suspend fun loadCategories(uid: String): Pair<List<Category>, Set<String>> {
        val docs = db.collection("categories")
            .whereEqualTo("userId", uid)
            .get(Source.SERVER)
            .await()
            .documents

        val archived = docs.filter { it.getBoolean("archived") == true }
            .map { it.id }
            .toSet()

        return docs.map { it.toCategory() } to archived
    }

    private suspend fun loadTransactions(
        uid: String,
        startDate: String,
        endDate: String,
    ): List<Transaction> =
        db.collection("transactions")
            .whereEqualTo("userId", uid)
            // `date` is `yyyy-MM-dd`, which sorts chronologically as text, so
            // a string range is a date range. No timezone enters into it.
            .whereGreaterThanOrEqualTo("date", startDate)
            .whereLessThanOrEqualTo("date", endDate)
            .orderBy("date", Query.Direction.DESCENDING)
            .get(Source.SERVER)
            .await()
            .documents
            .map { it.toTransaction() }
}

private fun DocumentSnapshot.toCategory(): Category = Category(
    id = id,
    name = getString("name").orEmpty(),
    level = getLong("level")?.toInt() ?: 2,
    parentId = getString("parentId"),
    budget = getDouble("budget"),
    budgetType = when (getString("budgetType")) {
        "daily" -> BudgetType.DAILY
        "cycle" -> BudgetType.CYCLE
        else -> null
    },
    budgetDays = getLong("budgetDays")?.toInt(),
    // Firestore hands back a List<Long>; :core counts weekdays as Int.
    budgetWeekdays = (get("budgetWeekdays") as? List<*>)
        ?.mapNotNull { (it as? Number)?.toInt() },
    budgetSelectedDates = (get("budgetSelectedDates") as? List<*>)
        ?.mapNotNull { it as? String },
    dueDay = getLong("dueDay")?.toInt(),
)

private fun DocumentSnapshot.toTransaction(): Transaction = Transaction(
    id = id,
    type = when (getString("type")) {
        "income" -> TxType.INCOME
        "transfer" -> TxType.TRANSFER
        else -> TxType.EXPENSE
    },
    amount = getDouble("amount") ?: 0.0,
    date = getString("date").orEmpty(),
    categoryId = getString("categoryId"),
    // Absent means "earned", for rows logged before sources existed. Mapping
    // an unknown string to null rather than to EARNED would be a lie of a
    // different kind, but there is no such value: the web writes these six.
    source = when (getString("source")) {
        "earned" -> IncomeSource.EARNED
        "gift" -> IncomeSource.GIFT
        "returned" -> IncomeSource.RETURNED
        "borrowed" -> IncomeSource.BORROWED
        "withdrawn" -> IncomeSource.WITHDRAWN
        "held" -> IncomeSource.HELD
        else -> null
    },
    forOthers = getBoolean("forOthers") ?: false,
    othersAmount = getDouble("othersAmount"),
)
