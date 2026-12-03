package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The Kotlin money maths, checked against the web client's own
 * `fixtures/money.json`.
 *
 * These are the figures a user checks against their bank app, which is why
 * they are pinned rather than trusted. Read straight from `../fixtures`, so
 * there is no copy to keep in step.
 */
class MoneyFixtureTest {

    // ── The fixture file ──────────────────────────────────────────────────

    @Serializable data class Range(val start: String, val end: String)

    @Serializable
    data class Scenario(
        val cycle: Range,
        val today: String,
        val categories: List<Category>,
        val transactions: List<Transaction>,
    )

    @Serializable
    data class ShareExpect(
        val own: Double,
        val others: Double,
        val isOwnExpense: Boolean,
        val isSplit: Boolean,
    )

    @Serializable
    data class ShareCase(
        val name: String,
        val why: String,
        val tx: Transaction,
        val expect: ShareExpect,
    )

    @Serializable data class Breakdown(val borrowed: Double, val withdrawn: Double, val total: Double)
    @Serializable data class Held(val held: Double, val paid: Double, val left: Double)

    @Serializable
    data class IncomeExpect(
        val earned: Double,
        val gifts: Double,
        val nonIncomeInflow: Double,
        val breakdown: Breakdown,
        val heldForOthers: Held,
        val sourceOfUntagged: IncomeSource,
        val countedAsIncome: List<String>,
        val countedAsNonIncome: List<String>,
        val countedAsOwnSpending: List<String>,
        val totalOwnSpending: Double,
    )

    @Serializable data class IncomeTotals(val why: String, val expect: IncomeExpect)

    @Serializable
    data class WeekdayExpect(
        val everyDay: Int,
        val monToFri: Int,
        val weekendsOnly: Int,
        val none: Int,
    )

    @Serializable data class WeekdayCounts(val why: String, val expect: WeekdayExpect)

    @Serializable data class BudgetExpect(val effectiveBudget: Double, val dailyDays: Int)

    @Serializable
    data class BudgetCase(
        val name: String,
        val why: String,
        val categoryId: String,
        val range: Range? = null,
        val expect: BudgetExpect,
    )

    @Serializable
    data class SubtreeCase(val rootId: String, val why: String, val expect: List<String>)

    @Serializable
    data class ImpactExpect(
        val categoryName: String,
        val budget: Double,
        val spent: Double,
        val projected: Double,
    )

    @Serializable
    data class ImpactCase(
        val name: String,
        val why: String,
        val categoryId: String,
        val amount: Double,
        val excludeTransactionId: String? = null,
        val expect: ImpactExpect? = null,
    )

    @Serializable
    data class DueDateCase(
        val name: String,
        val why: String,
        val dueDay: Int,
        val range: Range,
        val expect: String? = null,
    )

    @Serializable
    data class BillExpect(
        val categoryId: String,
        val state: String,
        val paid: Double,
        val expected: Double? = null,
        val outstanding: Double? = null,
        val date: String,
        val daysAway: Long,
    )

    @Serializable
    data class DueThisCycle(
        val why: String,
        val expect: List<BillExpect>,
        val outstandingBeforePayday: Double,
    )

    @Serializable
    data class SplitBillExpect(
        val amount: Double,
        val yourShare: Double,
        val creditedToTheBill: Double?,
        val stillOutstanding: Double?,
        val billState: String?,
        val countedAgainstTheBudget: Double?,
    )

    @Serializable
    data class SplitBillNote(
        val why: String,
        val transactionId: String,
        val expect: SplitBillExpect,
    )

    @Serializable
    data class DebtCase(
        val name: String,
        val why: String,
        val debt: DebtDue,
        val expect: Double,
    )

    @Serializable
    data class Fixture(
        val scenario: Scenario,
        val shares: List<ShareCase>,
        val incomeTotals: IncomeTotals,
        val weekdayCounts: WeekdayCounts,
        val budgets: List<BudgetCase>,
        val subtrees: List<SubtreeCase>,
        val impacts: List<ImpactCase>,
        val dueDates: List<DueDateCase>,
        val dueThisCycle: DueThisCycle,
        val splitBillNote: SplitBillNote,
        val debts: List<DebtCase>,
    )

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing. It is read from ../fixtures in the web repo; run `npm run fixtures` there.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    private val categories get() = fx.scenario.categories
    private val transactions get() = fx.scenario.transactions
    private val cycle get() = CycleRange(
        LocalDate.parse(fx.scenario.cycle.start),
        LocalDate.parse(fx.scenario.cycle.end),
    )
    private val today get() = LocalDate.parse(fx.scenario.today)

    private fun Range.toCycleRange() = CycleRange(LocalDate.parse(start), LocalDate.parse(end))

    /** Money compares to the sen; a double that is off by 1e-13 is still the same ringgit. */
    private fun assertMoney(expected: Double, actual: Double, what: String) {
        assertTrue(
            kotlin.math.abs(expected - actual) < 0.005,
            "$what: got $actual, fixture says $expected",
        )
    }

    @Test
    fun `the fixture file was actually loaded`() {
        // A fixture set that silently reads as empty would make every test
        // below pass by doing nothing at all.
        assertTrue(fx.shares.size >= 11, "shares: ${fx.shares.size}")
        assertTrue(fx.impacts.size >= 6, "impacts: ${fx.impacts.size}")
        assertTrue(fx.scenario.transactions.size >= 14, "transactions: ${transactions.size}")
        assertTrue(fx.scenario.categories.size >= 9, "categories: ${categories.size}")
    }

    // ── Whose money was it ────────────────────────────────────────────────

    @Test
    fun `every share case reproduces exactly`() {
        for (c in fx.shares) {
            assertMoney(c.expect.own, ownShare(c.tx), "[${c.name}] own (${c.why})")
            assertMoney(c.expect.others, othersShare(c.tx), "[${c.name}] others (${c.why})")
            assertEquals(c.expect.isOwnExpense, isOwnExpense(c.tx), "[${c.name}] isOwnExpense")
            assertEquals(c.expect.isSplit, isSplitExpense(c.tx), "[${c.name}] isSplit")
        }
    }

    @Test
    fun `income totals reproduce exactly`() {
        val e = fx.incomeTotals.expect
        assertMoney(e.earned, sumEarnedIncome(transactions), "earned")
        assertMoney(e.gifts, sumGiftIncome(transactions), "gifts")
        assertMoney(e.nonIncomeInflow, sumNonIncomeInflow(transactions), "nonIncomeInflow")

        val b = nonIncomeInflowBreakdown(transactions)
        assertMoney(e.breakdown.borrowed, b.borrowed, "borrowed")
        assertMoney(e.breakdown.withdrawn, b.withdrawn, "withdrawn")
        assertMoney(e.breakdown.total, b.total, "breakdown total")

        val h = heldForOthersBalance(transactions)
        assertMoney(e.heldForOthers.held, h.held, "held")
        assertMoney(e.heldForOthers.paid, h.paid, "paid for others")
        assertMoney(e.heldForOthers.left, h.left, "still holding")

        assertEquals(
            e.sourceOfUntagged,
            incomeSourceOf(transactions.first { it.id == "i7" }),
            "a row logged before `source` existed must read as earned",
        )
        assertEquals(e.countedAsIncome, transactions.filter(::isEarnedIncome).map { it.id })
        assertEquals(e.countedAsNonIncome, transactions.filter(::isNonIncomeInflow).map { it.id })
        assertEquals(e.countedAsOwnSpending, transactions.filter(::isOwnExpense).map { it.id })
        assertMoney(
            e.totalOwnSpending,
            transactions.sumOf { ownShare(it) },
            "total own spending",
        )
    }

    // ── Budgets ───────────────────────────────────────────────────────────

    @Test
    fun `weekday counts reproduce exactly`() {
        val e = fx.weekdayCounts.expect
        assertEquals(e.everyDay, countWeekdays(listOf(0, 1, 2, 3, 4, 5, 6), cycle), "everyDay")
        assertEquals(e.monToFri, countWeekdays(listOf(1, 2, 3, 4, 5), cycle), "monToFri")
        assertEquals(e.weekendsOnly, countWeekdays(listOf(0, 6), cycle), "weekendsOnly")
        assertEquals(e.none, countWeekdays(emptyList(), cycle), "none")
    }

    @Test
    fun `every budget case reproduces exactly`() {
        for (c in fx.budgets) {
            val cat = categories.first { it.id == c.categoryId }
            val range = c.range?.toCycleRange()
            assertMoney(
                c.expect.effectiveBudget,
                effectiveCatBudget(cat, range),
                "[${c.name}] effectiveBudget (${c.why})",
            )
            assertEquals(
                c.expect.dailyDays,
                dailyBudgetDays(cat, range),
                "[${c.name}] dailyDays",
            )
        }
    }

    @Test
    fun `every subtree reproduces exactly`() {
        for (s in fx.subtrees) {
            assertEquals(
                s.expect,
                categorySubtreeIds(categories, s.rootId).sorted(),
                "subtree of ${s.rootId}",
            )
        }
    }

    @Test
    fun `every budget impact reproduces exactly`() {
        for (c in fx.impacts) {
            val got = computeBudgetImpact(
                categories = categories,
                transactions = transactions,
                categoryId = c.categoryId,
                amount = c.amount,
                cycleStartStr = fx.scenario.cycle.start,
                cycleEndStr = fx.scenario.cycle.end,
                excludeTransactionId = c.excludeTransactionId,
            )
            val want = c.expect
            if (want == null) {
                assertEquals(null, got, "[${c.name}] expected null (${c.why})")
                continue
            }
            assertTrue(got != null, "[${c.name}] expected an impact, got null (${c.why})")
            assertEquals(want.categoryName, got!!.categoryName, "[${c.name}] categoryName")
            assertMoney(want.budget, got.budget, "[${c.name}] budget")
            assertMoney(want.spent, got.spent, "[${c.name}] spent")
            assertMoney(want.projected, got.projected, "[${c.name}] projected")
        }
    }

    // ── Bills ─────────────────────────────────────────────────────────────

    @Test
    fun `every due date resolves exactly`() {
        for (c in fx.dueDates) {
            val r = c.range.toCycleRange()
            val got = dueDateInCycle(c.dueDay, r.start, r.end)
            assertEquals(c.expect, got?.toString(), "[${c.name}] (${c.why})")
        }
    }

    @Test
    fun `bills due this cycle reproduce exactly`() {
        val due = dueThisCycle(categories, transactions, cycle.start, cycle.end, today)
        assertEquals(
            fx.dueThisCycle.expect.size,
            due.size,
            "a different number of bills than the fixture lists",
        )
        for ((got, want) in due.zip(fx.dueThisCycle.expect)) {
            assertEquals(want.categoryId, got.category.id, "bill order or identity")
            assertEquals(want.state, got.state.name.lowercase(), "[${want.categoryId}] state")
            assertMoney(want.paid, got.paid, "[${want.categoryId}] paid")
            assertEquals(want.expected, got.expected, "[${want.categoryId}] expected")
            assertEquals(want.outstanding, got.outstanding, "[${want.categoryId}] outstanding")
            assertEquals(want.date, got.date.toString(), "[${want.categoryId}] date")
            assertEquals(want.daysAway, got.daysAway, "[${want.categoryId}] daysAway")
        }
        assertMoney(
            fx.dueThisCycle.outstandingBeforePayday,
            outstandingBeforePayday(due),
            "outstandingBeforePayday",
        )
    }

    @Test
    fun `all four due states are actually covered by the fixtures`() {
        // A fixture set that never produces `partial` would let this port drop
        // the state entirely and still pass.
        assertEquals(
            listOf("due", "overdue", "paid", "partial"),
            fx.dueThisCycle.expect.map { it.state }.distinct().sorted(),
            "the scenario must exercise every DueState",
        )
    }

    @Test
    fun `a bill settled with someone else's money counts only your share`() {
        val e = fx.splitBillNote.expect
        val due = dueThisCycle(categories, transactions, cycle.start, cycle.end, today)
        val bill = due.first { it.category.id == "insurance" }
        val tx = transactions.first { it.id == fx.splitBillNote.transactionId }

        assertMoney(e.amount, tx.amount, "amount")
        assertMoney(e.yourShare, ownShare(tx), "your share")
        assertMoney(e.creditedToTheBill!!, bill.paid, "credited to the bill")
        assertMoney(e.stillOutstanding!!, bill.outstanding!!, "still outstanding")
        assertEquals(e.billState, bill.state.name.lowercase(), "bill state")
        assertMoney(
            e.countedAgainstTheBudget!!,
            computeBudgetImpact(
                categories, transactions, "insurance", 0.0,
                fx.scenario.cycle.start, fx.scenario.cycle.end,
            )!!.spent,
            "counted against the budget",
        )
    }

    @Test
    fun `every debt instalment reproduces exactly`() {
        for (c in fx.debts) {
            assertMoney(c.expect, amountDueNow(c.debt), "[${c.name}] (${c.why})")
        }
    }

    // ── Invariants ────────────────────────────────────────────────────────
    // The rules the web suite brute-forces, restated so this port is not
    // merely replaying a table.

    private fun syntheticExpenses(): List<Transaction> {
        // A deterministic LCG, matching the web suite's approach, so a failure
        // here is reproducible rather than a story about one unlucky run.
        var s = 7L
        fun rand(): Double {
            s = (s * 1103515245 + 12345) % 2147483648
            return s.toDouble() / 2147483648.0
        }
        return (0 until 2000).map { i ->
            val amount = Math.round(rand() * 50000.0) / 100.0
            when (i % 4) {
                0 -> Transaction(id = "e$i", amount = amount)
                1 -> Transaction(id = "e$i", amount = amount, forOthers = true)
                2 -> Transaction(
                    id = "e$i",
                    amount = amount,
                    othersAmount = Math.round(rand() * amount * 100.0) / 100.0,
                )
                else -> Transaction(
                    id = "e$i",
                    amount = amount,
                    // Deliberately out of range: above the amount, and negative.
                    othersAmount = Math.round((rand() * 2 - 0.5) * amount * 1000.0) / 1000.0,
                )
            }
        }
    }

    @Test
    fun `your share and their share always add back to the amount`() {
        for (tx in syntheticExpenses()) {
            val own = ownShare(tx)
            val others = othersShare(tx)
            assertTrue(own >= 0, "negative own share $own on $tx")
            assertTrue(others >= 0, "negative others share $others on $tx")
            assertTrue(own <= tx.amount + 0.005, "own share $own exceeds ${tx.amount}")
            assertTrue(
                kotlin.math.abs(own + others - tx.amount) < 0.005,
                "$own + $others does not make ${tx.amount} ($tx)",
            )
        }
    }

    @Test
    fun `shares are whole sen, never fractions of one`() {
        for (tx in syntheticExpenses()) {
            for (v in listOf(ownShare(tx), othersShare(tx))) {
                assertTrue(
                    kotlin.math.abs(v * 100 - Math.round(v * 100)) < 1e-6,
                    "$v is a fraction of a sen",
                )
            }
        }
    }

    @Test
    fun `income and transfers contribute no share at all`() {
        for (type in listOf(TxType.INCOME, TxType.TRANSFER)) {
            val tx = Transaction(
                id = "z",
                type = type,
                amount = 123.45,
                othersAmount = 50.0,
                forOthers = true,
            )
            assertEquals(0.0, ownShare(tx))
            assertEquals(0.0, othersShare(tx))
            assertEquals(false, isOwnExpense(tx))
        }
    }

    @Test
    fun `a subtree contains its root and every descendant`() {
        for (c in categories) {
            val ids = categorySubtreeIds(categories, c.id)
            assertTrue(c.id in ids, "${c.id} is missing from its own subtree")
            for (other in categories) {
                if (other.parentId != null && other.parentId in ids) {
                    assertTrue(
                        other.id in ids,
                        "${other.id} has parent ${other.parentId} in the subtree but is not in it",
                    )
                }
            }
        }
    }

    @Test
    fun `weekday subsets partition the cycle's days`() {
        val total = countWeekdays(ALL_WEEKDAYS, cycle)
        val days = java.time.temporal.ChronoUnit.DAYS.between(cycle.start, cycle.end) + 1
        assertEquals(days.toInt(), total, "every-day count must equal the cycle's length")
        for ((a, b) in listOf(
            listOf(1, 2, 3, 4, 5) to listOf(0, 6),
            listOf(0) to listOf(1, 2, 3, 4, 5, 6),
            listOf(0, 1, 2) to listOf(3, 4, 5, 6),
        )) {
            assertEquals(
                total,
                countWeekdays(a, cycle) + countWeekdays(b, cycle),
                "$a and $b do not partition the cycle",
            )
        }
    }

    @Test
    fun `a resolved due date is inside its cycle, on the clamped day`() {
        val ranges = listOf(
            fx.scenario.cycle,
            Range("2026-04-01", "2026-04-30"),
            Range("2026-02-01", "2026-02-28"),
            Range("2026-01-29", "2026-02-27"),
            Range("2026-03-10", "2026-03-20"),
        )
        for (r in ranges) {
            val (start, end) = r.toCycleRange()
            for (dueDay in 1..31) {
                val date = dueDateInCycle(dueDay, start, end) ?: continue
                assertTrue(
                    !date.isBefore(start) && !date.isAfter(end),
                    "due day $dueDay resolved to $date, outside ${r.start}..${r.end}",
                )
                val lastOfItsMonth = YearMonthLength(date)
                assertEquals(
                    minOf(dueDay, lastOfItsMonth),
                    date.dayOfMonth,
                    "due day $dueDay should clamp to ${minOf(dueDay, lastOfItsMonth)} in that month",
                )
            }
        }
    }

    private fun YearMonthLength(d: LocalDate) = java.time.YearMonth.of(d.year, d.month).lengthOfMonth()

    @Test
    fun `outstanding before payday is the unpaid bills and nothing else`() {
        val due = dueThisCycle(categories, transactions, cycle.start, cycle.end, today)
        val total = outstandingBeforePayday(due)
        assertTrue(total >= 0, "a negative amount outstanding is not a thing")
        assertMoney(
            due.filter { it.state != DueState.PAID }.sumOf { it.outstanding ?: 0.0 },
            total,
            "outstandingBeforePayday",
        )
        for (s in due) {
            val expected = s.expected
            if (expected == null) {
                assertEquals(null, s.outstanding, "no bill amount means nothing to owe")
                continue
            }
            assertTrue(s.outstanding!! >= 0, "negative outstanding on ${s.category.id}")
            assertMoney(
                maxOf(expected - s.paid, 0.0),
                s.outstanding,
                "outstanding on ${s.category.id}",
            )
            if (s.state == DueState.PAID) assertMoney(0.0, s.outstanding, "a paid bill owes nothing")
        }
    }

    @Test
    fun `bills are inside the cycle and sorted soonest first`() {
        val due = dueThisCycle(categories, transactions, cycle.start, cycle.end, today)
        for (s in due) {
            assertTrue(
                !s.date.isBefore(cycle.start) && !s.date.isAfter(cycle.end),
                "${s.category.id} is due ${s.date}, outside the cycle",
            )
        }
        for (i in 1 until due.size) {
            assertTrue(!due[i - 1].date.isAfter(due[i].date), "bills are not sorted by date")
        }
    }

    @Test
    fun `budget impact never disagrees with itself`() {
        for (c in categories) {
            for (amount in listOf(0.0, 1.0, 999.99)) {
                val impact = computeBudgetImpact(
                    categories, transactions, c.id, amount,
                    fx.scenario.cycle.start, fx.scenario.cycle.end,
                ) ?: continue
                assertTrue(impact.budget > 0, "a null budget should have returned null")
                assertTrue(impact.spent >= 0, "negative spend on ${c.id}")
                assertMoney(impact.spent + amount, impact.projected, "projected on ${c.id}")
                assertEquals(c.name, impact.categoryName)
            }
        }
    }

    @Test
    fun `spending outside the cycle never counts towards it`() {
        val outside = listOf(
            Transaction(id = "before", amount = 500.0, date = "2026-03-24", categoryId = "celcom"),
            Transaction(id = "after", amount = 500.0, date = "2026-04-25", categoryId = "celcom"),
        )
        val base = computeBudgetImpact(
            categories, transactions, "celcom", 0.0,
            fx.scenario.cycle.start, fx.scenario.cycle.end,
        )!!.spent
        val widened = computeBudgetImpact(
            categories, transactions + outside, "celcom", 0.0,
            fx.scenario.cycle.start, fx.scenario.cycle.end,
        )!!.spent
        assertMoney(base, widened, "a transaction a day either side of the cycle changed the total")
    }

    @Test
    fun `a debt never asks for more than is left`() {
        for (amount in listOf(0.0, 0.5, 150.0, 400.0, 12000.0)) {
            for (instalment in listOf(null, 0.0, 1.0, 400.0, 99999.0)) {
                val asked = amountDueNow(DebtDue(amount, instalment))
                assertTrue(asked <= amount + 1e-9, "asked $asked on a balance of $amount")
                assertTrue(asked >= 0, "negative amount due on $amount")
            }
        }
    }
}
