package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Home's "Spending by Category" card against `fixtures/money.json`
 * (`spendingBreakdown`), written by `src/lib/spendingBreakdown.ts`.
 */
class SpendingBreakdownFixtureTest {

    @Serializable
    data class Delta(val kind: String, val up: Boolean? = null, val good: Boolean? = null, val amount: String? = null)
    @Serializable
    data class Node(
        val id: String,
        val name: String,
        val spent: Double,
        val delta: Delta? = null,
        val children: List<Node>,
        val type: String? = null,
    )
    @Serializable data class Slice(val id: String, val name: String, val type: String, val share: Double, val label: String)
    @Serializable data class Expect(val show: Boolean, val bar: List<Slice>, val roots: List<Node>, val openByDefault: String? = null)
    @Serializable
    data class Case(val name: String, val transactions: List<Transaction>, val prev: List<Transaction>? = null, val expect: Expect)
    @Serializable data class Scenario(val categories: List<Category>)
    @Serializable data class Section(val cases: List<Case>)
    @Serializable data class Fixture(val scenario: Scenario, val spendingBreakdown: Section)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    private fun DeltaView?.wire(): Delta? = when (this) {
        null -> null
        DeltaView.New -> Delta("new")
        DeltaView.Same -> Delta("same")
        is DeltaView.Change -> Delta("change", up, good, amount)
    }

    private fun assertNode(want: Node, got: SpendNode, path: String) {
        val here = "$path/${want.id}"
        assertEquals(want.id, got.id, here)
        assertEquals(want.name, got.name, here)
        assertTrue(kotlin.math.abs(want.spent - got.spent) < 0.005, "$here spent: got ${got.spent}, fixture says ${want.spent}")
        assertEquals(want.delta, got.delta.wire(), "$here delta")
        if (want.type != null) assertEquals(want.type, got.type, "$here type")
        assertEquals(want.children.map { it.id }, got.children.map { it.id }, "$here children")
        for ((w, g) in want.children.zip(got.children)) assertNode(w, g, here)
    }

    @Test
    fun `the card draws the web's tree, bar and comparisons`() {
        for (c in fx.spendingBreakdown.cases) {
            val got = spendingBreakdown(c.transactions, c.prev, fx.scenario.categories)
            val want = c.expect
            assertEquals(want.show, got.show, "${c.name}: show")
            assertEquals(want.openByDefault, got.openByDefault, "${c.name}: open")
            assertEquals(want.bar.map { it.label }, got.bar.map { it.label }, "${c.name}: legend")
            for ((w, g) in want.bar.zip(got.bar)) {
                assertEquals(w.type, g.type, "${c.name}: ${w.id} type")
                assertTrue(kotlin.math.abs(w.share - g.share) < 1e-9, "${c.name}: ${w.id} share")
            }
            assertEquals(want.roots.map { it.id }, got.roots.map { it.id }, "${c.name}: roots")
            for ((w, g) in want.roots.zip(got.roots)) assertNode(w, g, c.name)
        }
    }
}
