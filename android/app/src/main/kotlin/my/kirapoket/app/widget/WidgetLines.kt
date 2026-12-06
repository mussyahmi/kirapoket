package my.kirapoket.app.widget

import java.time.LocalDate
import kotlin.math.abs
import my.kirapoket.core.CycleRange
import my.kirapoket.core.summaryMoney

/**
 * What Home last knew about the current cycle, kept for the home-screen
 * widget. [left] is the summary card's own figure (`CycleFigures.remaining`),
 * copied, never recomputed: the widget does no arithmetic of its own.
 */
data class WidgetSnapshot(
    val left: Double,
    val cycle: CycleRange,
    /** When Home wrote it, epoch millis. */
    val writtenAt: Long,
)

/**
 * The widget's three lines. [caption] and [amount] are null when there is
 * nothing to show, and [line] then carries the whole message.
 */
data class WidgetLines(
    val caption: String?,
    val amount: String?,
    val line: String,
    /** Spent more than came in: the amount takes the danger colour, as on Home. */
    val over: Boolean,
)

/**
 * The snapshot plus today, as words. The caption and amount are worded
 * exactly as Home's SummaryCard words them, the day line as Home's cycle
 * header does, and the day count is `:core`'s, the same one Home uses.
 *
 * Today outside the stored cycle means Home has not run since payday (or the
 * clock moved): the number stays, since it was true when written, and the
 * day line asks for the app to be opened instead of counting a cycle that
 * has ended.
 */
fun widgetLines(snapshot: WidgetSnapshot?, today: LocalDate): WidgetLines {
    if (snapshot == null) {
        return WidgetLines(caption = null, amount = null, line = "Open KiraPoket to see what's left", over = false)
    }
    val positive = snapshot.left >= 0
    val cycle = snapshot.cycle
    val current = !today.isBefore(cycle.start) && !today.isAfter(cycle.end)
    return WidgetLines(
        caption = if (positive) "LEFT THIS CYCLE" else "OVER THIS CYCLE",
        amount = summaryMoney(abs(snapshot.left)),
        line = if (current) "Day ${cycle.dayNumber(today)} of ${cycle.length}" else "Open KiraPoket to update",
        over = !positive,
    )
}
