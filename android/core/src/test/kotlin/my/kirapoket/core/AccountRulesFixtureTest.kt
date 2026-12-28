package my.kirapoket.core

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.test.Test
import kotlin.test.assertEquals

/** The Accounts screen's rules against `fixtures/money.json` (`accountRules`). */
class AccountRulesFixtureTest {
    @Serializable data class Fields(val name: String, val type: String, val balance: Double, val earmarked: Boolean)
    @Serializable data class FormExpect(val error: String? = null, val fields: Fields? = null)
    @Serializable data class FormCase(val name: String, val form: AccountForm, val expect: FormExpect)
    @Serializable data class StateExpect(val kind: String, val offerArchive: Boolean)
    @Serializable data class StateCase(val linkedTxCount: Int? = null, val archived: Boolean, val countFailed: Boolean = false, val expect: StateExpect)
    @Serializable data class InputCase(val balance: Double, val expect: String)
    @Serializable data class Section(val forms: List<FormCase>, val deleteState: List<StateCase>, val balanceInput: List<InputCase>)
    @Serializable data class Fixture(val accountRules: Section)

    private val fx: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/money.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/money.json is missing; run `npm run fixtures` in the web repo.")
        Json { ignoreUnknownKeys = true }.decodeFromString<Fixture>(text)
    }

    @Test
    fun `form checks and saved fields match the web's`() {
        for (c in fx.accountRules.forms) {
            assertEquals(c.expect.error, validateAccountForm(c.form), c.name)
            val want = c.expect.fields ?: continue
            val got = accountWriteFields(c.form)
            assertEquals(mapOf("name" to want.name, "type" to want.type, "balance" to want.balance, "earmarked" to want.earmarked), got, c.name)
        }
    }

    @Test
    fun `delete sheet states match the web's`() {
        for (c in fx.accountRules.deleteState) {
            val s = accountDeleteState(c.linkedTxCount, c.archived, c.countFailed)
            assertEquals(StateExpect(s.kind, s.offerArchive), c.expect, "${c.linkedTxCount} ${c.archived} ${c.countFailed}")
        }
    }

    @Test
    fun `the edit form's balance prefill matches the web's toFixed(2)`() {
        for (c in fx.accountRules.balanceInput) assertEquals(c.expect, accountBalanceInput(c.balance), "${c.balance}")
    }
}
