package my.kirapoket.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Home's "Due before payday" card, ported from `src/lib/dueBeforePayday.ts`
 * and held to `fixtures/money.json` (`dueBeforePayday`): unpaid category
 * bills and debts you owe by payday, as rows, in order, worded, with their
 * total. A row says what it is ([DueRow.categoryId] or [DueRow.debtIds]);
 * where tapping it goes is the screen's business.
 */

/**
 * A debt: the fields of the web's `Debt` that Home's card and the Debts
 * screen read. [amount] is what is still outstanding; [originalAmount] what
 * it started at, when payments have brought it down.
 */
@Serializable
data class DueDebt(
    val id: String,
    val personName: String,
    val amount: Double,
    val installmentAmount: Double? = null,
    val note: String? = null,
    val direction: DebtDirection,
    val dueDate: String? = null,
    val settled: Boolean = false,
    /** yyyy-MM-dd, the day it was made; "" on a row without one. */
    val date: String = "",
    val originalAmount: Double? = null,
    val settledDate: String? = null,
)

@Serializable
enum class DebtDirection {
    @SerialName("i_owe") I_OWE,
    @SerialName("they_owe") THEY_OWE,
}

data class DueRow(
    val key: String,
    val categoryId: String? = null,
    val debtIds: List<String>? = null,
    val name: String,
    /** Null when a bill has no budget, so there is no honest figure. */
    val amount: Double?,
    /** yyyy-MM-dd */
    val date: String,
    val daysAway: Long,
    val overdue: Boolean,
    /** The line under the name: "Mak · 2 days overdue". */
    val detail: String,
)

data class DueBeforePayday(
    val rows: List<DueRow>,
    val total: Double,
    /** Rows with no amount, which the total therefore leaves out. */
    val noAmountCount: Int,
)

private fun whenDue(daysAway: Long, overdue: Boolean): String = when {
    overdue -> {
        val n = kotlin.math.abs(daysAway)
        "$n day${if (n == 1L) "" else "s"} overdue"
    }
    daysAway == 0L -> "Due today"
    daysAway == 1L -> "Due tomorrow"
    else -> "Due in $daysAway days"
}

/**
 * [bills] is [dueThisCycle] for the cycle on screen; [today] and [cycleEnd]
 * are yyyy-MM-dd. Debts group by person *and* due date, never person alone,
 * and a lone debt with a note is titled by it.
 */
fun dueBeforePayday(
    bills: List<DueStatus>,
    debts: List<DueDebt>,
    today: String,
    cycleEnd: String,
): DueBeforePayday {
    val billRows = bills.filter { it.state != DueState.PAID }.map { b ->
        val overdue = b.state == DueState.OVERDUE
        val progress = if (b.state == DueState.PARTIAL && b.expected != null && b.expected != 0.0) {
            "${summaryMoney(b.paid)} of ${summaryMoney(b.expected)} paid"
        } else {
            null
        }
        DueRow(
            key = b.category.id,
            categoryId = b.category.id,
            name = b.category.name,
            amount = b.outstanding,
            date = b.date.toString(),
            daysAway = b.daysAway,
            overdue = overdue,
            detail = whenDue(b.daysAway, overdue) + (progress?.let { " · $it" } ?: ""),
        )
    }

    class Group(val person: String, var total: Double, var balance: Double, var count: Int, val note: String?, val date: String, val ids: MutableList<String>)
    // Insertion order kept, as the web's Map keeps it: it numbers the keys.
    val byDue = LinkedHashMap<String, Group>()
    for (d in debts) {
        val dueDate = d.dueDate
        if (d.settled || d.direction != DebtDirection.I_OWE || dueDate.isNullOrEmpty() || dueDate > cycleEnd) continue
        val key = "${d.personName}|$dueDate"
        val due = amountDueNow(DebtDue(amount = d.amount, installmentAmount = d.installmentAmount))
        val seen = byDue[key]
        if (seen != null) {
            seen.total += due
            seen.balance += d.amount
            seen.count += 1
            seen.ids += d.id
        } else {
            byDue[key] = Group(d.personName, due, d.amount, 1, d.note, dueDate, mutableListOf(d.id))
        }
    }
    val todayDate = LocalDate.parse(today)
    val debtRows = byDue.entries.mapIndexed { i, (key, v) ->
        val alone = v.count == 1 && !v.note.isNullOrEmpty()
        val daysAway = ChronoUnit.DAYS.between(todayDate, LocalDate.parse(v.date))
        val overdue = daysAway < 0
        val progress = when {
            v.count > 1 -> "${v.count} items"
            v.balance > v.total + 0.005 -> "${summaryMoney(v.balance)} left in total"
            else -> null
        }
        DueRow(
            key = "debt:$key:$i",
            debtIds = v.ids.toList(),
            name = if (alone) v.note!! else v.person,
            amount = v.total,
            date = v.date,
            daysAway = daysAway,
            overdue = overdue,
            detail = (if (alone) "${v.person} · " else "") + whenDue(daysAway, overdue) + (progress?.let { " · $it" } ?: ""),
        )
    }

    // Soonest first, then biggest; no amount sits last within a day.
    val rows = (billRows + debtRows).sortedWith(
        compareBy<DueRow> { it.date }.thenByDescending { it.amount ?: -1.0 },
    )
    return DueBeforePayday(
        rows = rows,
        total = rows.fold(0.0) { sum, r -> sum + (r.amount ?: 0.0) },
        noAmountCount = rows.count { it.amount == null },
    )
}
