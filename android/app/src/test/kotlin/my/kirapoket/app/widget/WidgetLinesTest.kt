package my.kirapoket.app.widget

import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import my.kirapoket.core.CycleRange

/**
 * What the home-screen widget says, from the snapshot Home last wrote and
 * today's date. The widget itself only lays these strings out.
 */
class WidgetLinesTest {
    // 28 Nov to 27 Dec: 30 days, both ends counted.
    private val cycle = CycleRange(LocalDate.parse("2026-11-28"), LocalDate.parse("2026-12-27"))

    // `formatRinggit` joins RM to the number with a no-break space, so a
    // narrow widget never wraps between them.

    private fun snapshot(left: Double) = WidgetSnapshot(left = left, cycle = cycle, writtenAt = 0L)

    @Test
    fun leftThisCycle() {
        val lines = widgetLines(snapshot(2285.92), LocalDate.parse("2026-12-19"))
        assertEquals("LEFT THIS CYCLE", lines.caption)
        assertEquals("RM\u00A02,285.92", lines.amount)
        assertEquals("Day 22 of 30", lines.line)
        assertFalse(lines.over)
    }

    @Test
    fun overThisCycleShowsTheAbsoluteAmount() {
        val lines = widgetLines(snapshot(-40.5), LocalDate.parse("2026-12-19"))
        assertEquals("OVER THIS CYCLE", lines.caption)
        assertEquals("RM\u00A040.50", lines.amount)
        assertEquals("Day 22 of 30", lines.line)
        assertTrue(lines.over)
    }

    @Test
    fun zeroLeftIsStillLeft() {
        // Home's card: `remaining >= 0` reads as left.
        val lines = widgetLines(snapshot(0.0), cycle.start)
        assertEquals("LEFT THIS CYCLE", lines.caption)
        assertEquals("RM\u00A00.00", lines.amount)
        assertEquals("Day 1 of 30", lines.line)
    }

    @Test
    fun lastDayOfTheCycleIsStillCurrent() {
        assertEquals("Day 30 of 30", widgetLines(snapshot(10.0), cycle.end).line)
    }

    @Test
    fun pastTheCycleEndKeepsTheNumberAndAsksForAnUpdate() {
        val lines = widgetLines(snapshot(2285.92), LocalDate.parse("2026-12-28"))
        assertEquals("LEFT THIS CYCLE", lines.caption)
        assertEquals("RM\u00A02,285.92", lines.amount)
        assertEquals("Open KiraPoket to update", lines.line)
    }

    @Test
    fun beforeTheCycleStartAlsoAsksForAnUpdate() {
        // A clock set back: "Day 0 of 30" would be nonsense.
        val lines = widgetLines(snapshot(2285.92), LocalDate.parse("2026-11-27"))
        assertEquals("RM\u00A02,285.92", lines.amount)
        assertEquals("Open KiraPoket to update", lines.line)
    }

    @Test
    fun noSnapshotShowsNoFigures() {
        val lines = widgetLines(null, LocalDate.parse("2026-12-19"))
        assertNull(lines.caption)
        assertNull(lines.amount)
        assertEquals("Open KiraPoket to see what's left", lines.line)
        assertFalse(lines.over)
    }
}
