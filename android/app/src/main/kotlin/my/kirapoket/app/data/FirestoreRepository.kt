package my.kirapoket.app.data

import android.util.Log
import com.google.firebase.Timestamp
import com.google.firebase.firestore.AggregateSource
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.SetOptions
import com.google.firebase.firestore.Source
import com.google.firebase.firestore.WriteBatch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import my.kirapoket.core.roundToSen
import my.kirapoket.core.BalanceEffect
import my.kirapoket.core.BudgetType
import my.kirapoket.core.Category
import my.kirapoket.core.DEFAULT_SALARY_DAY
import my.kirapoket.core.IncomeSource
import my.kirapoket.core.DebtDirection
import my.kirapoket.core.DueDebt
import my.kirapoket.core.ForecastItem
import my.kirapoket.core.forecastWire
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
    /** Show the confirm sheet before saving. On unless the user turned it off. */
    val confirmBeforeSaving: Boolean = true,
    /** The expected income lines on the Budget page, in order. */
    val forecastIncome: List<ForecastItem> = emptyList(),
    /** The name set on the website's Settings, over Google's. */
    val displayName: String? = null,
    /** A photo uploaded on the website's Settings, over Google's. */
    val customPhotoUrl: String? = null,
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
    val sortOrder: Int? = null,
    /** Milliseconds, for ordering only; absent sorts last. */
    val createdAt: Long? = null,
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
    /** Every debt, settled ones included: `:core` decides what is due. */
    val debts: List<DueDebt> = emptyList(),
) {
    /**
     * Accounts minus archived ones: for totals and pickers. In the web's
     * order: oldest first, then by the user's own `sortOrder`, unset last.
     */
    val activeAccounts: List<Account>
        get() = accounts
            .filter { !it.archived }
            .sortedBy { it.createdAt ?: Long.MAX_VALUE }
            .sortedBy { it.sortOrder ?: Int.MAX_VALUE }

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

/** What the transaction form writes: [FirestoreRepository] adopts it; tests pass a fake. */
interface TransactionWriter {
    suspend fun addTransaction(uid: String, fields: Map<String, Any>, effect: BalanceEffect, activityDescription: String): SaveOutcome
    suspend fun updateTransaction(
        uid: String,
        id: String,
        fields: Map<String, Any?>,
        effect: BalanceEffect,
        activityDescription: String,
    ): SaveOutcome
}

/**
 * One activity-log entry, as the website writes it, plus which client wrote
 * it so the admin page can split active users by platform.
 */
internal fun activityFields(uid: String, type: String, description: String, timestamp: Any): Map<String, Any> = mapOf(
    "userId" to uid,
    "type" to type,
    "description" to description,
    "platform" to "android",
    "timestamp" to timestamp,
)

/**
 * An account's rows from its two queries (money out of it, transfers into
 * it): a transfer from the account to itself would be in both, so it is
 * kept once. Newest first, then by id so the order is stable.
 */
internal fun mergeAccountRows(from: List<Transaction>, to: List<Transaction>): List<Transaction> =
    (from + to).distinctBy { it.id }.sortedWith(compareByDescending<Transaction> { it.date }.thenBy { it.id })

/** What Home reads and deletes, so its model can be tested without a server (iOS's CycleSource). */
interface CycleSource {
    suspend fun loadProfile(uid: String): Profile
    suspend fun loadCycle(uid: String, profile: Profile, startDate: String, endDate: String): CycleData
    suspend fun loadTransactionsBetween(uid: String, startDate: String, endDate: String): List<Transaction>
    suspend fun hasTransactionBefore(uid: String, date: String): Boolean
    suspend fun deleteTransaction(uid: String, id: String, effect: BalanceEffect, activityDescription: String): SaveOutcome
}

/** What the Categories screen reads and writes (iOS's CategoryStore). */
interface CategoryStore {
    suspend fun loadCategoryTransactions(uid: String, categoryId: String): List<Transaction>
    suspend fun countCategoryTransactions(uid: String, categoryId: String): Int
    suspend fun addCategory(uid: String, fields: Map<String, Any?>): SaveOutcome
    suspend fun updateCategory(id: String, fields: Map<String, Any?>): SaveOutcome
    suspend fun deleteCategory(id: String): SaveOutcome
    suspend fun reorderCategories(ids: List<String>): SaveOutcome
    suspend fun setCategoryArchived(uid: String, id: String, name: String, archived: Boolean): SaveOutcome
}

/** What the Accounts screen reads and writes (iOS's AccountStore). */
interface AccountStore {
    suspend fun loadAccountTransactions(uid: String, accountId: String): List<Transaction>
    suspend fun countAccountTransactions(uid: String, accountId: String): Int
    suspend fun addAccount(uid: String, fields: Map<String, Any>): SaveOutcome
    suspend fun updateAccount(id: String, fields: Map<String, Any>): SaveOutcome
    suspend fun deleteAccount(uid: String, id: String, name: String): SaveOutcome
    suspend fun setAccountArchived(uid: String, id: String, name: String, archived: Boolean): SaveOutcome
    suspend fun reorderAccounts(ids: List<String>): SaveOutcome
}

/** What the Budget screen writes to the user's own document. */
interface ProfileStore {
    /** The whole list every time, as the website's `saveUserProfile`; no activity entry, as there. */
    suspend fun saveForecastIncome(uid: String, items: List<ForecastItem>): SaveOutcome
}

/** Everything the signed-in app asks for: Firestore, or a debug build's demo data. */
interface KiraData : CycleSource, TransactionWriter, CategoryStore, AccountStore, ProfileStore

class FirestoreRepository(
    private val db: FirebaseFirestore = FirebaseFirestore.getInstance(),
) : KiraData {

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
    override suspend fun loadCycle(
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
            val debts = async { loadDebts(uid) }

            val (cats, archived) = categories.await()
            CycleData(
                profile = profile,
                accounts = accounts.await(),
                categories = cats,
                transactions = transactions.await(),
                archivedCategoryIds = archived,
                debts = debts.await(),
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
    override suspend fun loadProfile(uid: String): Profile = withContext(Dispatchers.IO) {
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
            confirmBeforeSaving = doc.getBoolean("confirmBeforeSaving") ?: true,
            displayName = doc.getString("displayName"),
            customPhotoUrl = doc.getString("customPhotoURL"),
            forecastIncome = (doc.get("forecastIncomeItems") as? List<*>).orEmpty().mapNotNull { item ->
                val m = item as? Map<*, *> ?: return@mapNotNull null
                val amount = (m["amount"] as? Number)?.toDouble() ?: return@mapNotNull null
                ForecastItem(id = m["id"] as? String ?: "", label = m["label"] as? String ?: "", amount = amount)
            },
        )
    }

    override suspend fun saveForecastIncome(uid: String, items: List<ForecastItem>): SaveOutcome {
        val batch = db.batch()
        // set with merge, not update: only the website creates the user document.
        batch.set(
            db.collection("users").document(uid),
            mapOf("uid" to uid, "forecastIncomeItems" to forecastWire(items)),
            SetOptions.merge(),
        )
        return commit(batch, uid)
    }

    /**
     * Saves a new transaction, its balance change and its activity entry in
     * one batch, exactly as the web client does (`addTransaction` in
     * `src/lib/firestore.ts`). The balance is an `increment`, never a value
     * computed from what was loaded: the web may have moved it since. See
     * [commit] for what happens with no signal.
     */
    override suspend fun addTransaction(
        uid: String,
        fields: Map<String, Any>,
        effect: BalanceEffect,
        activityDescription: String,
    ): SaveOutcome {
        val batch = db.batch()
        val txRef = db.collection("transactions").document()
        batch.set(txRef, fields + mapOf("userId" to uid, "createdAt" to Timestamp.now()))
        addSideEffects(batch, uid, effect, "transaction_add", activityDescription)
        return commit(batch, txRef.id)
    }

    /**
     * Edits a transaction: the changed fields, the net balance change and the
     * activity entry, in one batch, as the web's `updateTransaction` does. A
     * null value in [fields] deletes that field, as `undefined` does there.
     */
    override suspend fun updateTransaction(
        uid: String,
        id: String,
        fields: Map<String, Any?>,
        effect: BalanceEffect,
        activityDescription: String,
    ): SaveOutcome {
        val batch = db.batch()
        batch.update(
            db.collection("transactions").document(id),
            fields.mapValues { (_, v) -> v ?: FieldValue.delete() },
        )
        addSideEffects(batch, uid, effect, "transaction_edit", activityDescription)
        return commit(batch, id)
    }

    /** Deletes a transaction and reverses its balance change, in one batch. */
    override suspend fun deleteTransaction(
        uid: String,
        id: String,
        effect: BalanceEffect,
        activityDescription: String,
    ): SaveOutcome {
        val batch = db.batch()
        batch.delete(db.collection("transactions").document(id))
        addSideEffects(batch, uid, effect, "transaction_delete", activityDescription)
        return commit(batch, id)
    }

    // ── Categories ───────────────────────────────────────────────────────
    // The fields come from :core's categoryCreateFields / categoryEditFields,
    // the same rules the website saves with, so both write one document.

    /** Creates a category from [fields] (no nulls) and returns how the save went. */
    override suspend fun addCategory(uid: String, fields: Map<String, Any?>): SaveOutcome {
        val ref = db.collection("categories").document()
        val batch = db.batch()
        batch.set(ref, fields.filterValues { it != null } + ("userId" to uid))
        return commit(batch, ref.id)
    }

    /** Edits a category. A null value deletes that field, as the website's updateCategory. */
    override suspend fun updateCategory(id: String, fields: Map<String, Any?>): SaveOutcome {
        val batch = db.batch()
        batch.update(db.collection("categories").document(id), fields.mapValues { it.value ?: FieldValue.delete() })
        return commit(batch, id)
    }

    override suspend fun deleteCategory(id: String): SaveOutcome {
        val batch = db.batch()
        batch.delete(db.collection("categories").document(id))
        return commit(batch, id)
    }

    /** Saves the order of one set of siblings: `sortOrder` is each one's index. */
    override suspend fun reorderCategories(ids: List<String>): SaveOutcome {
        val batch = db.batch()
        ids.forEachIndexed { i, id -> batch.update(db.collection("categories").document(id), "sortOrder", i) }
        return commit(batch, ids.firstOrNull().orEmpty())
    }

    /** Archives or brings back a category, with the activity entry the website writes. */
    override suspend fun setCategoryArchived(uid: String, id: String, name: String, archived: Boolean): SaveOutcome {
        val batch = db.batch()
        batch.update(db.collection("categories").document(id), "archived", archived)
        batch.set(
            db.collection("activities").document(),
            activityFields(
                uid = uid,
                type = "category_archive",
                description = "${if (archived) "Archived" else "Unarchived"} category \"$name\"",
                timestamp = Timestamp.now(),
            ),
        )
        return commit(batch, id)
    }

    /**
     * Every transaction on one category, all time, counted on the server.
     * The delete check needs this: the loaded cycles miss older ones.
     */
    override suspend fun countCategoryTransactions(uid: String, categoryId: String): Int = withContext(Dispatchers.IO) {
        db.collection("transactions")
            .whereEqualTo("userId", uid)
            .whereEqualTo("categoryId", categoryId)
            .count()
            .get(com.google.firebase.firestore.AggregateSource.SERVER)
            .await()
            .count
            .toInt()
    }

    /** One category's transactions from all time, newest first, as the website's category filter. */
    override suspend fun loadCategoryTransactions(uid: String, categoryId: String): List<Transaction> = withContext(Dispatchers.IO) {
        db.collection("transactions")
            .whereEqualTo("userId", uid)
            .whereEqualTo("categoryId", categoryId)
            .orderBy("date", Query.Direction.DESCENDING)
            .get(Source.SERVER)
            .await()
            .documents
            .map { it.toTransaction() }
    }

    // ── Accounts ─────────────────────────────────────────────────────────
    // The fields come from :core's accountWriteFields, the rule the website
    // saves with. Add, delete and archive carry the website's activity entry
    // in the same batch; edit and reorder log nothing, as on the website.

    /** Creates an account, as the website's addAccount: the fields plus userId and createdAt. */
    override suspend fun addAccount(uid: String, fields: Map<String, Any>): SaveOutcome {
        val ref = db.collection("accounts").document()
        val batch = db.batch()
        batch.set(ref, fields + mapOf("userId" to uid, "createdAt" to Timestamp.now()))
        batch.set(
            db.collection("activities").document(),
            activityFields(uid, "account_add", "Added account \"${fields["name"]}\"", Timestamp.now()),
        )
        return commit(batch, ref.id)
    }

    /** Edits an account's name, type, balance and set-aside flag. */
    override suspend fun updateAccount(id: String, fields: Map<String, Any>): SaveOutcome {
        val batch = db.batch()
        batch.update(db.collection("accounts").document(id), fields)
        return commit(batch, id)
    }

    /** Deletes an account; the caller has already checked nothing links to it. */
    override suspend fun deleteAccount(uid: String, id: String, name: String): SaveOutcome {
        val batch = db.batch()
        batch.delete(db.collection("accounts").document(id))
        batch.set(db.collection("activities").document(), activityFields(uid, "account_delete", "Deleted account \"$name\"", Timestamp.now()))
        return commit(batch, id)
    }

    /** Archives or brings back an account, with the activity entry the website writes. */
    override suspend fun setAccountArchived(uid: String, id: String, name: String, archived: Boolean): SaveOutcome {
        val batch = db.batch()
        batch.update(db.collection("accounts").document(id), "archived", archived)
        batch.set(
            db.collection("activities").document(),
            activityFields(uid, "account_archive", "${if (archived) "Archived" else "Unarchived"} account \"$name\"", Timestamp.now()),
        )
        return commit(batch, id)
    }

    /** The active accounts' order, 0..n-1, as the website's reorderAccounts. */
    override suspend fun reorderAccounts(ids: List<String>): SaveOutcome {
        val batch = db.batch()
        ids.forEachIndexed { i, id -> batch.update(db.collection("accounts").document(id), "sortOrder", i) }
        return commit(batch, ids.firstOrNull().orEmpty())
    }

    /** Every transaction on an account, all time, counted on the server: money out of it and transfers into it. */
    override suspend fun countAccountTransactions(uid: String, accountId: String): Int = withContext(Dispatchers.IO) {
        val base = db.collection("transactions").whereEqualTo("userId", uid)
        val from = base.whereEqualTo("accountId", accountId).count().get(AggregateSource.SERVER).await().count
        val to = base.whereEqualTo("toAccountId", accountId).count().get(AggregateSource.SERVER).await().count
        (from + to).toInt()
    }

    /** One account's transactions from all time, newest first. */
    override suspend fun loadAccountTransactions(uid: String, accountId: String): List<Transaction> = withContext(Dispatchers.IO) {
        val base = db.collection("transactions").whereEqualTo("userId", uid)
        fun read(field: String) = base.whereEqualTo(field, accountId)
            .orderBy("date", Query.Direction.DESCENDING)
            .get(Source.SERVER)
        val from = read("accountId")
        val to = read("toAccountId")
        mergeAccountRows(from.await().documents.map { it.toTransaction() }, to.await().documents.map { it.toTransaction() })
    }

    /**
     * The balance change and activity entry every transaction write carries.
     * `increment`, never a value computed from what was loaded: the web may
     * have moved the balance since. The effect must already be filtered to
     * accounts that exist; an update to a missing document fails the batch.
     */
    private fun addSideEffects(
        batch: WriteBatch,
        uid: String,
        effect: BalanceEffect,
        activityType: String,
        description: String,
    ) {
        for ((accountId, delta) in effect) {
            batch.update(db.collection("accounts").document(accountId), "balance", FieldValue.increment(delta))
        }
        batch.set(
            db.collection("activities").document(),
            activityFields(uid = uid, type = activityType, description = description, timestamp = Timestamp.now()),
        )
    }

    /**
     * Firestore applies a batch to its local cache at once and sends it when
     * it can; the commit only completes on the server's answer. So this waits
     * a few seconds for that answer and, failing it, reports
     * [SaveOutcome.Queued] rather than an error. The write is not lost: the
     * SDK retries it when the phone is back online.
     */
    private suspend fun commit(batch: WriteBatch, id: String): SaveOutcome {
        val pending = batch.commit()
        // `await()` on a Task<Void> returns null even on success, so the
        // block returns true to tell "answered" apart from "timed out". A
        // rejection before the timeout throws, which the caller reports.
        val answered = withTimeoutOrNull(SERVER_WAIT_MS) { pending.await(); true } ?: false
        return if (answered) {
            SaveOutcome.Saved(id)
        } else {
            // Still pending. Log a later rejection (rules, a deleted account)
            // rather than dropping it: the user was told it is waiting, so a
            // refusal must at least leave a trace.
            pending.addOnFailureListener { Log.w(TAG, "Queued write was rejected", it) }
            SaveOutcome.Queued(id)
        }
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
                    balance = roundToSen(d.getDouble("balance") ?: 0.0),
                    archived = d.getBoolean("archived") ?: false,
                    earmarked = d.getBoolean("earmarked") ?: false,
                    sortOrder = d.getLong("sortOrder")?.toInt(),
                    createdAt = d.getTimestamp("createdAt")?.toDate()?.time,
                )
            }

    /**
     * The user's debts, for Home's "Due before payday" and the Debts tab. All of them, as the
     * web reads them: a `settled == false` filter would miss a debt saved
     * before that field was always written. `:core` drops the settled ones.
     */
    private suspend fun loadDebts(uid: String): List<DueDebt> =
        db.collection("debts")
            .whereEqualTo("userId", uid)
            .get(Source.SERVER)
            .await()
            .documents
            .mapNotNull { d ->
                DueDebt(
                    id = d.id,
                    personName = d.getString("personName").orEmpty(),
                    amount = d.getDouble("amount") ?: return@mapNotNull null,
                    installmentAmount = d.getDouble("installmentAmount"),
                    note = d.getString("note"),
                    // Anything but "i_owe" is skipped by the card, as on the web.
                    direction = if (d.getString("direction") == "i_owe") DebtDirection.I_OWE else DebtDirection.THEY_OWE,
                    dueDate = d.getString("dueDate"),
                    settled = d.getBoolean("settled") ?: false,
                    date = d.getString("date").orEmpty(),
                    originalAmount = d.getDouble("originalAmount"),
                    settledDate = d.getString("settledDate"),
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

    /**
     * One date range of transactions on its own: Home's comparison with last
     * cycle needs that cycle's rows and nothing else of it.
     */
    override suspend fun loadTransactionsBetween(uid: String, startDate: String, endDate: String): List<Transaction> =
        withContext(Dispatchers.IO) { loadTransactions(uid, startDate, endDate) }

    /**
     * Whether anything is dated before [date]: Home's back arrow shows only
     * when there is an earlier cycle to page to. One document at most, and
     * the same shape as [loadTransactions], so it rides the same index.
     */
    override suspend fun hasTransactionBefore(uid: String, date: String): Boolean = withContext(Dispatchers.IO) {
        !db.collection("transactions")
            .whereEqualTo("userId", uid)
            .whereLessThan("date", date)
            .orderBy("date", Query.Direction.DESCENDING)
            .limit(1)
            .get(Source.SERVER)
            .await()
            .isEmpty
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
    type = getString("type"),
    sortOrder = getLong("sortOrder")?.toInt(),
    note = getString("note"),
    links = (get("links") as? List<*>)?.mapNotNull { it as? String },
    color = getString("color"),
    archived = getBoolean("archived") == true,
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
    accountId = getString("accountId").orEmpty(),
    toAccountId = getString("toAccountId"),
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
    time = getString("time"),
    note = getString("note"),
    settledDebtIds = (get("settledDebtIds") as? List<*>)?.mapNotNull { it as? String },
    // A Timestamp from either client; rows from before it existed have none.
    createdAt = getTimestamp("createdAt")?.toDate()?.time,
)

/** What became of a save. */
sealed interface SaveOutcome {
    val id: String

    /** The server has it. */
    data class Saved(override val id: String) : SaveOutcome

    /** On this phone and on its way; Firestore sends it when it can. */
    data class Queued(override val id: String) : SaveOutcome
}

private const val SERVER_WAIT_MS = 4_000L
private const val TAG = "KiraData"
