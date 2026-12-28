package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import java.time.LocalDate
import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The Categories screen's rules against `fixtures/money.json` (`categoryRules`). */
class CategoryRulesFixtureTest {
    @Serializable data class Actions(val addItem: Boolean, val rename: Boolean, val archive: Boolean, val delete: Boolean)
    @Serializable data class ActionCase(val id: String, val expect: Actions)
    @Serializable data class BlockCase(val id: String, val linkedTxCount: Int, val expect: String? = null)
    @Serializable data class Ctx(val level: Int, val parentId: String? = null, val type: String? = null)
    @Serializable data class FormExpect(val error: String? = null, val edit: JsonObject? = null, val create: JsonObject? = null)
    @Serializable data class FormCase(val name: String, val form: CategoryForm, val ctx: Ctx, val expect: FormExpect)
    @Serializable data class Section(
        val categories: List<Category>, val actions: List<ActionCase>, val deleteBlock: List<BlockCase>,
        val subtotals: Map<String, Double>, val forms: List<FormCase>,
    )
    @Serializable data class Cycle(val start: String, val end: String)
    @Serializable data class Scenario(val cycle: Cycle)
    @Serializable data class Fixture(val scenario: Scenario, val categoryRules: Section)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }
    private val range = CycleRange(LocalDate.parse(fx.scenario.cycle.start), LocalDate.parse(fx.scenario.cycle.end))
    private val cs = fx.categoryRules.categories
    private fun by(id: String) = cs.first { it.id == id }

    @Test
    fun `actions match the web's`() {
        for (c in fx.categoryRules.actions) {
            val a = categoryActions(by(c.id))
            assertEquals(Actions(a.addItem, a.rename, a.archive, a.delete), c.expect, c.id)
        }
    }

    @Test
    fun `delete refusals match the web's`() {
        for (c in fx.categoryRules.deleteBlock)
            assertEquals(c.expect, deleteBlockReason(by(c.id), cs, c.linkedTxCount), "${c.id} ${c.linkedTxCount}")
    }

    @Test
    fun `subtotals match the web's`() {
        val got = categorySubtotals(cs, range)
        assertEquals(fx.categoryRules.subtotals.keys, got.keys)
        for ((k, v) in fx.categoryRules.subtotals) assertTrue(abs(v - got.getValue(k)) < 0.005, "$k: got ${got[k]}, fixture $v")
    }

    @Test
    fun `form checks and written fields match the web's`() {
        for (c in fx.categoryRules.forms) {
            assertEquals(c.expect.error, validateCategoryForm(c.form), "${c.name}: error")
            val edit = c.expect.edit ?: continue
            same(edit, categoryEditFields(c.form, range), "${c.name}: edit")
            same(c.expect.create!!, categoryCreateFields(c.form, c.ctx.level, c.ctx.parentId, c.ctx.type, range), "${c.name}: create")
        }
    }

    /** JSON from the web against a Kotlin map; numbers compared as numbers, null as "delete". */
    private fun same(want: JsonObject, got: Map<String, Any?>, what: String) {
        assertEquals(want.keys, got.keys, "$what: keys")
        for ((k, w) in want) same(w, got[k], "$what.$k")
    }

    private fun same(want: JsonElement, got: Any?, what: String) {
        when (want) {
            is JsonNull -> assertEquals(null, got, what)
            is JsonArray -> {
                val g = got as? List<*> ?: error("$what: got $got, fixture $want")
                assertEquals(want.size, g.size, what)
                want.forEachIndexed { i, e -> same(e, g[i], "$what[$i]") }
            }
            is JsonPrimitive -> if (want.isString) assertEquals(want.content, got, what)
                else if (want.doubleOrNull != null && got is Number) assertTrue(abs(want.doubleOrNull!! - got.toDouble()) < 1e-9, "$what: got $got, fixture $want")
                else assertEquals(want.content, got.toString(), what)
            is JsonObject -> error("$what: nested objects are not expected")
        }
    }
}
