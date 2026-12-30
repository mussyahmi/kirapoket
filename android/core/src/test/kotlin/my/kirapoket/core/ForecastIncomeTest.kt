package my.kirapoket.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ForecastIncomeTest {
    private val a = ForecastItem("a", "A", 1.0)
    private val b = ForecastItem("b", "B", 2.0)
    private val c = ForecastItem("c", "C", 3.0)
    private val twins = listOf(ForecastItem("a", "Side", 200.0), ForecastItem("b", "Side", 200.0))

    @Test
    fun parsesPlainPositiveDecimals() {
        assertEquals(50.0, parseForecastAmount("50"))
        assertEquals(50.5, parseForecastAmount(" 50.5 "))
        assertEquals(0.5, parseForecastAmount(".5"))
        assertEquals(50.0, parseForecastAmount("50."))
    }

    @Test
    fun refusesEverythingElse() {
        for (text in listOf("0", "-5", "", "abc", "1,200", "+5", "1e3", "NaN", "Infinity", "50d", ".", "1.2.3")) {
            assertNull(parseForecastAmount(text), text)
        }
        assertNull(parseForecastAmount("9".repeat(400)), "overflows to infinity")
    }

    @Test
    fun blankIdsGetAFreshOne() {
        val items = listOf(ForecastItem("", "Salary", 3000.0), ForecastItem("a", "Side", 200.0))
        assertEquals(
            listOf(ForecastItem("new", "Salary", 3000.0), ForecastItem("a", "Side", 200.0)),
            withIds(items) { "new" },
        )
    }

    @Test
    fun addAppendsATrimmedLine() {
        assertEquals(
            listOf(ForecastItem("9", "Bonus", 100.0)),
            addForecast(emptyList(), "  Bonus ", 100.0, "9"),
        )
    }

    @Test
    fun nonBreakingSpacesAreTrimmedAsOnTheWeb() {
        assertEquals("Salary", addForecast(emptyList(), "\u00A0Salary\u00A0", 1.0, "9").single().label)
        assertEquals("Salary", updateForecast(listOf(a), "a", "\u00A0Salary\u00A0", 1.0).single().label)
        assertEquals(50.0, parseForecastAmount("\u00A050\u00A0"))
    }

    @Test
    fun updateMatchesByIdNotLabel() {
        assertEquals(
            listOf(ForecastItem("a", "Side", 200.0), ForecastItem("b", "Side job", 250.0)),
            updateForecast(twins, "b", " Side job ", 250.0),
        )
    }

    @Test
    fun deleteMatchesByIdNotLabel() {
        assertEquals(listOf(ForecastItem("b", "Side", 200.0)), deleteForecast(twins, "a"))
    }

    @Test
    fun moveReorders() {
        assertEquals(listOf(b, c, a), moveForecast(listOf(a, b, c), 0, 2))
        assertEquals(listOf(c, a, b), moveForecast(listOf(a, b, c), 2, 0))
    }

    @Test
    fun moveOutOfRangeChangesNothing() {
        assertEquals(listOf(a, b), moveForecast(listOf(a, b), 2, 0))
        assertEquals(listOf(a, b), moveForecast(listOf(a, b), 0, -1))
    }

    @Test
    fun wireShapeIsTheWebs() {
        assertEquals(
            listOf(mapOf("id" to "a", "label" to "Salary", "amount" to 3000.0)),
            forecastWire(listOf(ForecastItem("a", "Salary", 3000.0))),
        )
    }
}
