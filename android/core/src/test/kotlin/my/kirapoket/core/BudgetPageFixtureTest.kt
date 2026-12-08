package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The Budget page's Summary and tree against `fixtures/money.json` (`budgetPage`). */
class BudgetPageFixtureTest {
    @Serializable data class Forecast(val id: String, val label: String, val amount: Double)
    @Serializable data class Plan(
        val actualIncome: Double, val forecastIncome: Double, val totalSpent: Double,
        val totalBudgeted: Double, val unbudgeted: Double, val overBudget: Double,
    )
    @Serializable data class Left(val actual: Double, val forecast: Double)
    @Serializable data class Modes(val withIncome: String, val noIncome: String, val noIncomeNoForecast: String)
    @Serializable data class Line(val id: String, val name: String, val budget: Double, val spent: Double)
    @Serializable data class Group(
        val id: String, val name: String, val budget: Double, val spent: Double,
        val budgetedSpent: Double, val items: List<Line>, val usedUp: List<String>,
    )
    @Serializable data class Root(
        val id: String, val name: String, val type: String? = null,
        val budget: Double, val spent: Double, val groups: List<Group>,
    )
    @Serializable data class Expect(
        val plan: Plan, val leftToBudget: Left, val defaultMode: Modes,
        val tree: List<Root>, val largestRoot: String? = null,
    )
    @Serializable data class Section(
        val categories: List<Category>, val activeIds: List<String>,
        val transactions: List<Transaction>, val forecast: List<Forecast>, val expect: Expect,
    )
    @Serializable data class Cycle(val start: String, val end: String)
    @Serializable
    data class Scenario(val cycle: Cycle, val categories: List<Category>, val transactions: List<Transaction>)
    @Serializable data class Fixture(val scenario: Scenario, val budgetPage: Section)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    private val range = CycleRange(LocalDate.parse(fx.scenario.cycle.start), LocalDate.parse(fx.scenario.cycle.end))
    private val all = fx.scenario.categories + fx.budgetPage.categories
    private val active = all.filter { it.id in fx.budgetPage.activeIds }
    private val txs = fx.scenario.transactions + fx.budgetPage.transactions
    private val forecast = fx.budgetPage.forecast.map { it.amount }

    private fun near(want: Double, got: Double, what: String) =
        assertTrue(abs(want - got) < 0.005, "$what: got $got, fixture $want")

    @Test
    fun `active categories match the fixture's`() {
        assertEquals(fx.budgetPage.activeIds, active.map { it.id })
    }

    @Test
    fun `the Summary adds up as the web's`() {
        val p = budgetPlan(all, active, txs, range, forecast)
        val w = fx.budgetPage.expect.plan
        near(w.actualIncome, p.actualIncome, "actualIncome")
        near(w.forecastIncome, p.forecastIncome, "forecastIncome")
        near(w.totalSpent, p.totalSpent, "totalSpent")
        near(w.totalBudgeted, p.totalBudgeted, "totalBudgeted")
        near(w.unbudgeted, p.unbudgeted, "unbudgeted")
        near(w.overBudget, p.overBudget, "overBudget")
        near(fx.budgetPage.expect.leftToBudget.actual, leftToBudget(p, p.actualIncome), "left (actual)")
        near(fx.budgetPage.expect.leftToBudget.forecast, leftToBudget(p, p.forecastIncome), "left (forecast)")
    }

    @Test
    fun `the income mode defaults as the web's`() {
        val m = fx.budgetPage.expect.defaultMode
        val noIncome = txs.filter { it.type != TxType.INCOME }
        assertEquals(m.withIncome, defaultIncomeMode(budgetPlan(all, active, txs, range, forecast), forecast.size).wire)
        assertEquals(m.noIncome, defaultIncomeMode(budgetPlan(all, active, noIncome, range, forecast), forecast.size).wire)
        assertEquals(m.noIncomeNoForecast, defaultIncomeMode(budgetPlan(all, active, noIncome, range, emptyList()), 0).wire)
    }

    @Test
    fun `the tree is the web's, row for row`() {
        val got = budgetTree(all, active, txs, range)
        val want = fx.budgetPage.expect.tree
        assertEquals(want.map { it.id }, got.map { it.id })
        for ((w, g) in want.zip(got)) {
            near(w.budget, g.budget, "${w.id} budget"); near(w.spent, g.spent, "${w.id} spent")
            assertEquals(w.groups.map { it.id }, g.groups.map { it.id }, w.id)
            for ((wg, gg) in w.groups.zip(g.groups)) {
                near(wg.budget, gg.budget, "${wg.id} budget"); near(wg.spent, gg.spent, "${wg.id} spent")
                near(wg.budgetedSpent, gg.budgetedSpent, "${wg.id} budgetedSpent")
                assertEquals(wg.items.map { it.id }, gg.items.map { it.id }, wg.id)
                assertEquals(wg.usedUp, gg.usedUp, wg.id)
                for ((wi, gi) in wg.items.zip(gg.items)) {
                    near(wi.budget, gi.budget, "${wi.id} budget"); near(wi.spent, gi.spent, "${wi.id} spent")
                }
            }
        }
        assertEquals(fx.budgetPage.expect.largestRoot, largestRoot(got))
    }
}
