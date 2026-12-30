package my.kirapoket.core

/**
 * The expected income lines behind `forecastIncomeItems` on the user document.
 * Every change writes the whole list, and lines are matched by id, never label.
 */
data class ForecastItem(val id: String, val label: String, val amount: Double)

private val PLAIN_DECIMAL = Regex("""[0-9]+(\.[0-9]*)?|\.[0-9]+""")

/** A comma is refused rather than guessed at, and so are signs and exponents. */
fun parseForecastAmount(text: String): Double? =
    text.trim()
        .takeIf(PLAIN_DECIMAL::matches)
        ?.toDouble()
        ?.takeIf { it > 0 && it.isFinite() }

/** Lines written by older clients may have no id. */
fun withIds(items: List<ForecastItem>, newId: () -> String): List<ForecastItem> =
    items.map { if (it.id.isBlank()) it.copy(id = newId()) else it }

fun addForecast(items: List<ForecastItem>, label: String, amount: Double, id: String): List<ForecastItem> =
    items + ForecastItem(id, label.trim(), amount)

fun updateForecast(items: List<ForecastItem>, id: String, label: String, amount: Double): List<ForecastItem> =
    items.map { if (it.id == id) ForecastItem(id, label.trim(), amount) else it }

fun deleteForecast(items: List<ForecastItem>, id: String): List<ForecastItem> =
    items.filterNot { it.id == id }

/** An index outside the list changes nothing. */
fun moveForecast(items: List<ForecastItem>, from: Int, to: Int): List<ForecastItem> {
    if (from !in items.indices || to !in items.indices) return items
    return items.toMutableList().apply { add(to, removeAt(from)) }
}

fun forecastWire(items: List<ForecastItem>): List<Map<String, Any>> =
    items.map { mapOf("id" to it.id, "label" to it.label, "amount" to it.amount) }
