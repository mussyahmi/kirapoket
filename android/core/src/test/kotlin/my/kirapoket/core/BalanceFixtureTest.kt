package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.roundToLong
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Balance effects and activity lines, held to `fixtures/balance.json`, which
 * the web client generates from `src/lib/balance.ts`. If these fail, the two
 * clients would write different balances for the same save.
 */
class BalanceFixtureTest {

    @Serializable data class SaveExpect(val save: Map<String, Double>, val delete: Map<String, Double>)
    @Serializable data class SaveCase(val name: String, val tx: Transaction, val expect: SaveExpect)
    @Serializable data class EditCase(
        val name: String,
        val before: Transaction,
        val after: Transaction,
        val expect: Map<String, Double>,
    )
    @Serializable data class KnownCase(
        val effect: Map<String, Double>,
        val known: List<String>,
        val expect: Map<String, Double>,
    )
    @Serializable data class PathCase(val categoryId: String?, val expect: String)
    @Serializable data class One(val tx: Transaction, val expect: String)
    @Serializable data class Two(val before: Transaction, val after: Transaction, val expect: String)
    @Serializable data class Activity(
        val added: One,
        val addedWithoutCategory: One,
        val editedAmount: Two,
        val editedSameAmount: Two,
        val deleted: One,
    )
    @Serializable data class Draft(
        val type: TxType,
        val amount: String,
        val date: String,
        val accountId: String,
        val toAccountId: String,
        val l1Id: String?,
        val l2Id: String?,
        val l3Id: String?,
        val l2Count: Int,
        val l3Count: Int,
        val whose: String,
        val othersPart: String,
    ) {
        fun toDraft() = TransactionDraft(
            type, amount, date, accountId, toAccountId, l1Id, l2Id, l3Id, l2Count, l3Count,
            Whose.valueOf(whose.uppercase()), othersPart,
        )
    }
    @Serializable data class ValidationCase(val name: String, val draft: Draft, val expect: String?)
    @Serializable data class AmountCase(val value: String, val accepted: Boolean)
    @Serializable data class MoneyCase(val n: Double, val expect: String)
    @Serializable data class ShortCase(val current: Double, val projected: Double, val short: Boolean)
    @Serializable data class Short(val cases: List<ShortCase>)
    @Serializable data class Group(val date: String, val ids: List<String>, val net: Double, val netLabel: String)
    @Serializable data class Row(val id: String, val title: String, val subtitle: String, val amount: String)
    @Serializable data class ListCase(
        val accounts: Map<String, String>,
        val transactions: List<Transaction>,
        val sortedIds: List<String>,
        val groups: List<Group>,
        val rows: List<Row>,
        val summary: String,
        val summaries: List<SummaryCase>,
        val relativeDays: List<RelativeDayCase>,
        val itemSummaries: List<ItemSummaryCase>,
        val lastAdded: List<LastAddedCase>,
        val repeatedNotes: List<RepeatedNotesCase>,
    )
    @Serializable data class RelativeDayCase(val date: String, val today: String, val expect: String?)
    @Serializable data class ItemTx(
        val type: TxType,
        val amount: Double,
        val forOthers: Boolean = false,
        val othersAmount: Double? = null,
    )
    @Serializable data class ItemExpect(val count: Int, val total: Double, val average: Double, val label: String)
    @Serializable data class ItemSummaryCase(val transactions: List<ItemTx>, val expect: ItemExpect?)
    @Serializable data class Created(val id: String, val createdMs: Long? = null)
    /** Rows decode as [Transaction] itself: every field has a default, and `note` may be absent. */
    @Serializable data class RepeatedNotesCase(
        val transactions: List<Transaction>,
        val type: TxType,
        val categoryId: String?,
        val source: IncomeSource? = null,
        val typed: String,
        val expect: List<String>,
    )
    @Serializable data class LastAddedCase(val transactions: List<Created>, val expect: String?)
    @Serializable data class TotalCase(val balances: List<Double>, val expect: Double)
    @Serializable data class AccountsTotal(val cases: List<TotalCase>)
    @Serializable data class TypedBalance(val type: String, val balance: Double)
    @Serializable data class Share(val type: String, val total: Double)
    @Serializable data class BreakdownCase(val accounts: List<TypedBalance>, val expect: List<Share>)
    @Serializable data class TypeBreakdown(val cases: List<BreakdownCase>)
    @Serializable data class SummaryCase(val transactions: List<SummaryTx>, val expect: String)
    @Serializable data class SummaryTx(val type: TxType, val amount: Double)
    @Serializable data class SideCase(val direction: DebtDirection, val total: Double, val people: String)
    @Serializable data class DebtSummaryCase(val lead: SideCase, val other: SideCase?)
    @Serializable data class GroupCase(val key: String, val displayName: String, val ids: List<String>)
    @Serializable data class DebtCase(
        val debts: List<DueDebt>,
        val summary: DebtSummaryCase?,
        val open: List<GroupCase>,
        val settled: List<GroupCase>,
    )
    @Serializable data class PaymentsLeftCase(val amount: Double, val installmentAmount: Double?, val expect: Int?)
    @Serializable data class DebtsFixture(val cases: List<DebtCase>, val paymentsLeft: List<PaymentsLeftCase>)

    @Serializable data class SenCase(val n: Double, val expect: Double)

    @Serializable data class Fixture(
        val save: List<SaveCase>,
        val edit: List<EditCase>,
        val onlyKnownAccounts: KnownCase,
        val validation: List<ValidationCase>,
        val amountInput: List<AmountCase>,
        val short: Short,
        val roundToSen: List<SenCase>,
        val money: List<MoneyCase>,
        val list: ListCase,
        val debts: DebtsFixture,
        val accountsTotal: AccountsTotal,
        val typeBreakdown: TypeBreakdown,
        val categories: List<Category>,
        val categoryPath: List<PathCase>,
        val activity: Activity,
    )

    private val fixture: Fixture by lazy {
        val text = javaClass.getResourceAsStream("/fixtures/balance.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/balance.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    @Test
    fun `save and delete effects match the web`() {
        for (c in fixture.save) {
            assertEquals(c.expect.save, balanceEffect(c.tx), c.name)
            assertEquals(c.expect.delete, deleteBalanceEffect(c.tx), c.name)
        }
    }

    @Test
    fun `edit effects match the web`() {
        for (c in fixture.edit) assertEquals(c.expect, editBalanceEffect(c.before, c.after), c.name)
    }

    @Test
    fun `effects on unknown accounts are dropped`() {
        val c = fixture.onlyKnownAccounts
        assertEquals(c.expect, onlyKnownAccounts(c.effect, c.known))
    }

    @Test
    fun `category paths match the web`() {
        for (c in fixture.categoryPath) {
            assertEquals(c.expect, categoryPath(c.categoryId, fixture.categories), "${c.categoryId}")
        }
    }

    @Test
    fun `activity lines match the web`() {
        val a = fixture.activity
        val cats = fixture.categories
        assertEquals(a.added.expect, addedActivity(a.added.tx, cats))
        assertEquals(a.addedWithoutCategory.expect, addedActivity(a.addedWithoutCategory.tx, cats))
        assertEquals(a.editedAmount.expect, editedActivity(a.editedAmount.before, a.editedAmount.after, cats))
        assertEquals(
            a.editedSameAmount.expect,
            editedActivity(a.editedSameAmount.before, a.editedSameAmount.after, cats),
        )
        assertEquals(a.deleted.expect, deletedActivity(a.deleted.tx, cats))
    }

    @Test
    fun `form validation matches the web`() {
        for (c in fixture.validation) assertEquals(c.expect, validateTransactionDraft(c.draft.toDraft()), c.name)
    }

    @Test
    fun `the amount field accepts what the web accepts`() {
        for (c in fixture.amountInput) assertEquals(c.accepted, isAmountInput(c.value), "\"${c.value}\"")
    }

    @Test
    fun `a stored balance is read to the sen`() {
        for (c in fixture.roundToSen) assertEquals(c.expect, roundToSen(c.n), "${c.n}")
    }

    @Test
    fun `an account is short only when this save pushes it below zero`() {
        for (c in fixture.short.cases) {
            assertEquals(c.short, leavesShort(c.current, c.projected), "${c.current} -> ${c.projected}")
        }
    }

    @Test
    fun `ringgit print exactly as the web prints them`() {
        for (c in fixture.money) assertEquals(c.expect, formatRinggit(c.n), "${c.n}")
    }

    @Test
    fun `the list sorts, groups and words rows as the web does`() {
        val l = fixture.list
        val sorted = sortTransactions(l.transactions)
        assertEquals(l.sortedIds, sorted.map { it.id })
        assertEquals(
            l.groups,
            groupByDate(sorted).map { (date, g) -> Group(date, g.map { it.id }, dayNet(g), dayNetLabel(dayNet(g))) },
        )
        val cats = fixture.categories.associateBy { it.id }
        assertEquals(
            l.rows,
            sorted.map { Row(it.id, txRowTitle(it, cats), txRowSubtitle(it) { id -> l.accounts[id] }, txRowAmount(it)) },
        )
    }

    @Test
    fun `the split by account type is the web's`() {
        for (c in fixture.typeBreakdown.cases) {
            val got = accountTypeBreakdown(c.accounts.map { it.type to it.balance })
            assertEquals(c.expect.map { it.type to it.total }, got.map { it.type to it.total }, "${c.accounts}")
        }
    }

    @Test
    fun `the accounts total is the web's double`() {
        for (c in fixture.accountsTotal.cases) assertEquals(c.expect, accountsTotal(c.balances), "${c.balances}")
    }

    @Test
    fun `the line over the list reads as the web's`() {
        val l = fixture.list
        assertEquals(l.summary, listSummary(sortTransactions(l.transactions)))
        for (c in l.summaries) {
            val txs = c.transactions.map { Transaction(type = it.type, amount = it.amount, date = "2026-12-03", accountId = "a") }
            assertEquals(c.expect, listSummary(txs))
        }
    }

    @Test
    fun `today and yesterday are named as the web names them`() {
        for (c in fixture.list.relativeDays) {
            assertEquals(c.expect, relativeDay(c.date, c.today), "${c.date} on ${c.today}")
        }
    }

    @Test
    fun `what a filtered list cost you matches the web`() {
        for (c in fixture.list.itemSummaries) {
            val txs = c.transactions.map {
                Transaction(
                    type = it.type,
                    amount = it.amount,
                    forOthers = it.forOthers,
                    othersAmount = it.othersAmount,
                    date = "2026-12-03",
                    accountId = "a",
                )
            }
            val got = itemSummary(txs)?.let { ItemExpect(it.count, it.total, it.average, it.label) }
            assertEquals(c.expect, got, "${c.transactions}")
        }
    }

    @Test
    fun `the last added row is the one the web picks`() {
        for (c in fixture.list.lastAdded) {
            assertEquals(c.expect, lastAdded(c.transactions) { it.createdMs }?.id, "${c.transactions}")
        }
    }

    @Test
    fun `repeated notes are offered as the web offers them`() {
        for (c in fixture.list.repeatedNotes) {
            assertEquals(
                c.expect,
                repeatedNotes(c.transactions, c.type, c.categoryId, c.source, c.typed),
                "type=${c.type} categoryId=${c.categoryId} source=${c.source} typed=\"${c.typed}\"",
            )
        }
    }

    @Test
    fun `debts lead with what you owe and group by person as the web does`() {
        assertEquals(7, fixture.debts.cases.size)
        for (c in fixture.debts.cases) {
            val got = debtSummary(c.debts)?.let { s ->
                DebtSummaryCase(
                    SideCase(s.lead.direction, s.lead.total, s.lead.people),
                    s.other?.let { SideCase(it.direction, it.total, it.people) },
                )
            }
            assertEquals(c.summary, got, "${c.debts}")
            fun groups(settled: Boolean) =
                groupDebts(c.debts, settled).map { g -> GroupCase(g.key, g.displayName, g.debts.map { it.id }) }
            assertEquals(c.open, groups(false), "open ${c.debts}")
            assertEquals(c.settled, groups(true), "settled ${c.debts}")
        }
    }

    @Test
    fun `payments left come from what is still owing, as the web counts them`() {
        assertEquals(9, fixture.debts.paymentsLeft.size)
        for (c in fixture.debts.paymentsLeft) {
            assertEquals(c.expect, paymentsLeft(c.amount, c.installmentAmount), "$c")
        }
    }

    // ── Invariants ────────────────────────────────────────────────────────

    private val allTxs by lazy {
        fixture.save.map { it.tx } + fixture.edit.flatMap { listOf(it.before, it.after) }
    }

    @Test
    fun `a transfer with both ends creates or destroys no money`() {
        allTxs.filter { it.type == TxType.TRANSFER && it.toAccountId != null }.forEach {
            assertEquals(0L, (balanceEffect(it).values.sum() * 100).roundToLong())
        }
    }

    @Test
    fun `deleting is the exact reverse of saving`() {
        allTxs.forEach { t ->
            assertEquals(balanceEffect(t).mapValues { -it.value }, deleteBalanceEffect(t))
        }
    }

    @Test
    fun `an edit to itself moves nothing`() {
        allTxs.forEach { assertEquals(emptyMap(), editBalanceEffect(it, it)) }
    }
}
