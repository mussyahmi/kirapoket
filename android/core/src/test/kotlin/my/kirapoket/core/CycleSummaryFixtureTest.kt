package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Home's cycle summary card against `fixtures/money.json` (`summary`),
 * written by `src/lib/cycleSummary.ts`. Strings compare exactly; figures to
 * the sen, as [MoneyFixtureTest] does.
 */
class CycleSummaryFixtureTest {

    @Serializable data class Held(val held: Double, val paid: Double, val left: Double)

    @Serializable
    data class Figures(
        val income: Double,
        val expenses: Double,
        val remaining: Double,
        val borrowed: Double,
        val borrowedLabel: String,
        val gifts: Double,
        val held: Held,
    )

    @Serializable data class LabelCase(val name: String, val sources: List<IncomeSource>, val expect: String)
    @Serializable data class MoneyCase(val n: Double, val expect: String)

    @Serializable data class Meter(val fill: Double, val spentLabel: String, val leftLabel: String, val over: Boolean)
    @Serializable
    data class MeterCase(val why: String, val spent: Double, val total: Double, val remaining: Double, val expect: Meter?)

    @Serializable data class Hero(val up: Boolean, val label: String)
    @Serializable data class HeroCase(val remaining: Double, val prev: Double?, val hasPrev: Boolean, val expect: Hero?)

    @Serializable
    data class Delta(val kind: String, val up: Boolean? = null, val good: Boolean? = null, val amount: String? = null)
    @Serializable
    data class DeltaCase(val current: Double, val prev: Double?, val direction: String, val showZero: Boolean, val expect: Delta?)

    @Serializable data class Line(val label: String, val amount: String, val overpaid: Boolean)
    @Serializable data class HeldCase(val held: Double, val left: Double, val expect: Line?)

    @Serializable
    data class Summary(
        val figures: Figures,
        val borrowedLabels: List<LabelCase>,
        val money: List<MoneyCase>,
        val meters: List<MeterCase>,
        val heroes: List<HeroCase>,
        val deltas: List<DeltaCase>,
        val held: List<HeldCase>,
    )

    @Serializable data class Scenario(val transactions: List<Transaction>)
    @Serializable data class Fixture(val scenario: Scenario, val summary: Summary)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }
    private val s get() = fx.summary

    private fun assertMoney(expected: Double, actual: Double, what: String) =
        kotlin.test.assertTrue(kotlin.math.abs(expected - actual) < 0.005, "$what: got $actual, fixture says $expected")

    @Test
    fun `the scenario's figures match the web's`() {
        val f = cycleFigures(fx.scenario.transactions)
        val e = s.figures
        assertMoney(e.income, f.income, "income")
        assertMoney(e.expenses, f.expenses, "expenses")
        assertMoney(e.remaining, f.remaining, "remaining")
        assertMoney(e.borrowed, f.borrowed, "borrowed")
        assertEquals(e.borrowedLabel, f.borrowedLabel)
        assertMoney(e.gifts, f.gifts, "gifts")
        assertMoney(e.held.held, f.held.held, "held")
        assertMoney(e.held.paid, f.held.paid, "paid")
        assertMoney(e.held.left, f.held.left, "left")
    }

    @Test
    fun `the borrowed line is labelled as the web labels it`() {
        for (c in s.borrowedLabels) {
            val txs = c.sources.mapIndexed { i, src ->
                Transaction(id = "b$i", type = TxType.INCOME, amount = 100.0, date = "2026-03-25", accountId = "a", source = src)
            }
            assertEquals(c.expect, cycleFigures(txs).borrowedLabel, c.name)
        }
    }

    @Test
    fun `the card's ringgit round the exact double, as toFixed does`() {
        for (c in s.money) assertEquals(c.expect, summaryMoney(c.n), "${c.n}")
    }

    @Test
    fun `the meter reads as the web's`() {
        for (c in s.meters) {
            val v = spendMeterView(c.spent, c.total, c.remaining)
            assertEquals(c.expect, v?.let { Meter(it.fill, it.spentLabel, it.leftLabel, it.over) }, c.why)
        }
    }

    @Test
    fun `the pill against last cycle reads as the web's`() {
        for (c in s.heroes) {
            assertEquals(c.expect, heroDelta(c.remaining, c.prev, c.hasPrev)?.let { Hero(it.up, it.label) }, "$c")
        }
    }

    @Test
    fun `the line under Income and Expenses reads as the web's`() {
        for (c in s.deltas) {
            val dir = if (c.direction == "income") DeltaDirection.INCOME else DeltaDirection.EXPENSE
            val got = when (val d = deltaView(c.current, c.prev, dir, c.showZero)) {
                null -> null
                DeltaView.New -> Delta("new")
                DeltaView.Same -> Delta("same")
                is DeltaView.Change -> Delta("change", d.up, d.good, d.amount)
            }
            assertEquals(c.expect, got, "$c")
        }
    }

    @Test
    fun `the held-for-others line reads as the web's`() {
        for (c in s.held) {
            assertEquals(c.expect, heldLine(c.held, c.left)?.let { Line(it.label, it.amount, it.overpaid) }, "$c")
        }
    }
}
