package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Home's "Due before payday" card against `fixtures/money.json`
 * (`dueBeforePayday`), written by `src/lib/dueBeforePayday.ts`: the same
 * rows, in the same order, worded the same, with the same total.
 */
class DueBeforePaydayFixtureTest {

    @Serializable data class Range(val start: String, val end: String)
    @Serializable
    data class Scenario(val cycle: Range, val today: String, val categories: List<Category>, val transactions: List<Transaction>)

    @Serializable
    data class Row(
        val key: String,
        val categoryId: String? = null,
        val debtIds: List<String>? = null,
        val name: String,
        val amount: Double? = null,
        val date: String,
        val daysAway: Long,
        val overdue: Boolean,
        val detail: String,
    )
    @Serializable data class Expect(val rows: List<Row>, val total: Double, val noAmountCount: Int)
    @Serializable data class Section(val debts: List<DueDebt>, val expect: Expect)
    @Serializable data class Fixture(val scenario: Scenario, val dueBeforePayday: Section)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    @Test
    fun `the card lists the web's rows, in its order, worded as it words them`() {
        val sc = fx.scenario
        val bills = dueThisCycle(
            sc.categories,
            sc.transactions,
            LocalDate.parse(sc.cycle.start),
            LocalDate.parse(sc.cycle.end),
            LocalDate.parse(sc.today),
        )
        val got = dueBeforePayday(bills, fx.dueBeforePayday.debts, sc.today, sc.cycle.end)
        val want = fx.dueBeforePayday.expect

        assertEquals(want.rows.map { it.key }, got.rows.map { it.key }, "row order")
        for ((w, g) in want.rows.zip(got.rows)) {
            assertEquals(w.name, g.name, w.key)
            assertEquals(w.detail, g.detail, w.key)
            assertEquals(w.date, g.date, w.key)
            assertEquals(w.daysAway, g.daysAway, w.key)
            assertEquals(w.overdue, g.overdue, w.key)
            assertEquals(w.categoryId, g.categoryId, w.key)
            assertEquals(w.debtIds, g.debtIds, w.key)
            assertEquals(w.amount == null, g.amount == null, "${w.key}: amount present")
            if (w.amount != null) assertMoney(w.amount, g.amount!!, w.key)
        }
        assertMoney(want.total, got.total, "total")
        assertEquals(want.noAmountCount, got.noAmountCount)
    }

    private fun assertMoney(expected: Double, actual: Double, what: String) =
        assertTrue(kotlin.math.abs(expected - actual) < 0.005, "$what: got $actual, fixture says $expected")
}
