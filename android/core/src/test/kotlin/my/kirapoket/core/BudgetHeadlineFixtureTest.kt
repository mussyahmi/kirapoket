package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Budget's and Home's headline against `fixtures/money.json` (`budgetHeadline`). */
class BudgetHeadlineFixtureTest {
    @Serializable data class Item(val id: String, val budget: Double, val spent: Double)
    @Serializable data class Expect(val state: String, val lead: String, val others: Int, val rest: List<String>)
    @Serializable data class Case(val name: String, val items: List<Item>, val expect: Expect? = null)
    @Serializable data class Section(val items: List<Item>, val expect: Expect? = null, val cases: List<Case>)
    @Serializable data class Cycle(val start: String, val end: String)
    @Serializable
    data class Scenario(val cycle: Cycle, val categories: List<Category>, val transactions: List<Transaction>)
    @Serializable data class Fixture(val scenario: Scenario, val budgetHeadline: Section)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    private fun BudgetHeadline?.wire() = this?.let { Expect(it.state.wire, it.lead.id, it.others, it.rest.map { r -> r.id }) }

    @Test
    fun `items are the scenario's budgets against own spending`() {
        val s = fx.scenario
        val range = CycleRange(LocalDate.parse(s.cycle.start), LocalDate.parse(s.cycle.end))
        val got = budgetItems(s.categories, s.transactions, range)
        assertEquals(fx.budgetHeadline.items.map { it.id }, got.map { it.id })
        for ((w, g) in fx.budgetHeadline.items.zip(got)) {
            assertTrue(kotlin.math.abs(w.budget - g.budget) < 0.005, "${w.id} budget: got ${g.budget}, fixture ${w.budget}")
            assertTrue(kotlin.math.abs(w.spent - g.spent) < 0.005, "${w.id} spent: got ${g.spent}, fixture ${w.spent}")
        }
        assertEquals(fx.budgetHeadline.expect, budgetHeadline(got).wire())
    }

    @Test
    fun `the headline picks the web's lead`() {
        for (c in fx.budgetHeadline.cases) {
            val got = budgetHeadline(c.items.map { BudgetItem(it.id, it.id, it.budget, it.spent) })
            assertEquals(c.expect, got.wire(), c.name)
        }
    }
}
