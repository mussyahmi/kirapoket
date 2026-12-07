package my.kirapoket.core

import java.util.Locale

/**
 * The Debts screen's answer and list, ported from `src/lib/debtSummary.ts`
 * and held to `fixtures/balance.json` (`debts`).
 */

data class DebtSide(
    val direction: DebtDirection,
    /** What is still outstanding, in RM. */
    val total: Double,
    /** "to Aiman", "to Aiman and Bob", "by Hafiz and 2 others". */
    val people: String,
)

/** What you owe leads; what you're owed supports it. Owing nothing, it leads. */
data class DebtSummary(val lead: DebtSide, val other: DebtSide?)

fun debtSummary(debts: List<DueDebt>): DebtSummary? {
    fun side(direction: DebtDirection): DebtSide? {
        // One person, however many debts, keyed as the list groups them.
        val byPerson = LinkedHashMap<String, Pair<String, Double>>()
        for (d in debts) {
            if (d.settled || d.direction != direction || d.amount <= 0) continue
            val key = personKey(d.personName)
            val (name, total) = byPerson[key] ?: (d.personName.trim() to 0.0)
            byPerson[key] = name to total + d.amount
        }
        if (byPerson.isEmpty()) return null
        val people = byPerson.values.sortedWith(
            compareByDescending<Pair<String, Double>> { it.second }.thenBy { it.first },
        )
        var total = 0.0
        for (p in people) total += p.second
        val word = if (direction == DebtDirection.I_OWE) "to" else "by"
        val names = when (people.size) {
            1 -> people[0].first
            2 -> "${people[0].first} and ${people[1].first}"
            else -> "${people[0].first} and ${people.size - 1} others"
        }
        return DebtSide(direction, total, "$word $names")
    }
    val owe = side(DebtDirection.I_OWE)
    val owed = side(DebtDirection.THEY_OWE)
    return when {
        owe != null -> DebtSummary(owe, owed)
        owed != null -> DebtSummary(owed, null)
        else -> null
    }
}

data class DebtGroup(
    /** The person, lowercased and trimmed: one group however it is typed. */
    val key: String,
    /** As the newest of their debts spells it. */
    val displayName: String,
    /** Newest first, by the date the debt was made. */
    val debts: List<DueDebt>,
)

/**
 * One group per person. Open: each person's debts newest first, people by
 * their newest debt. Settled: people by the day they last settled. Ties keep
 * the order given (Kotlin's sorts are stable, as JavaScript's).
 */
fun groupDebts(debts: List<DueDebt>, settled: Boolean): List<DebtGroup> {
    val chosen = debts.filter { it.settled == settled }.sortedByDescending { it.date }
    val map = LinkedHashMap<String, MutableList<DueDebt>>()
    for (d in chosen) map.getOrPut(personKey(d.personName)) { mutableListOf() }.add(d)
    fun latest(g: List<DueDebt>): String =
        if (settled) g.maxOf { it.settledDate ?: it.date } else g[0].date
    return map.entries
        .map { (key, g) -> Triple(key, g, latest(g)) }
        .sortedByDescending { it.third }
        .map { (key, g, _) -> DebtGroup(key, g[0].personName, g) }
}

/** JavaScript's `trim().toLowerCase()`, without the device's locale. */
private fun personKey(name: String): String = name.trim().lowercase(Locale.ROOT)

/**
 * Payments left on an instalment debt, derived from what is still owing so it
 * can never disagree with the balance: RM2,121 at RM707 a month reads 3. The
 * 0.005 keeps a sen of rounding from adding a payment. Null without an
 * instalment.
 */
fun paymentsLeft(amount: Double, installmentAmount: Double?): Int? =
    if (installmentAmount != null && installmentAmount > 0) {
        kotlin.math.ceil(amount / installmentAmount - 0.005).toInt()
    } else {
        null
    }
