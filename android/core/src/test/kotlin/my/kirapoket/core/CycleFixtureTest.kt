package my.kirapoket.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The Kotlin salary cycle, checked against the web client's own
 * `fixtures/cycle.json`.
 *
 * This is the file that makes a second client safe to ship. Two
 * implementations of the same money maths will drift, and the drift does not
 * announce itself: it shows up as Android saying RM2,285.92 where the web app
 * says RM2,340.18, which is not a bug in one of them so much as a reason
 * nobody should trust either. The fixture is generated from the web
 * implementation and replayed here, so a disagreement fails a build instead of
 * reaching someone's dashboard.
 *
 * Read straight from `../fixtures`, so there is no copy to keep in step.
 */
class CycleFixtureTest {

    @Serializable
    data class Expect(
        val start: String,
        val end: String,
        val autoKey: String,
        val nextAutoKey: String,
        val cycleIndex: Int,
        val previous: Span,
        val recent3: List<Span>,
    )

    @Serializable
    data class Span(val start: String, val end: String)

    @Serializable
    data class Case(
        val name: String,
        val why: String,
        val salaryDay: Int,
        val reference: String,
        val cycleStarts: Map<String, String>? = null,
        val expect: Expect,
    )

    @Serializable
    data class Fixture(
        @SerialName("generatedFrom") val generatedFrom: String = "",
        val version: Int = 0,
        val cases: List<Case>,
    )

    private val json = Json { ignoreUnknownKeys = true }

    private val fixture: Fixture = run {
        val text = javaClass.getResourceAsStream("/fixtures/cycle.json")
            ?.bufferedReader()?.readText()
            ?: error("fixtures/cycle.json is missing. It is read from ../fixtures in the web repo; run `npm run fixtures` there.")
        json.decodeFromString<Fixture>(text)
    }

    @Test
    fun `the fixture file was actually loaded`() {
        // A fixture set that silently reads as empty would make every test
        // below pass by doing nothing at all.
        assertTrue(fixture.cases.size >= 13, "expected the full case list, got ${fixture.cases.size}")
    }

    @Test
    fun `every fixture case reproduces exactly`() {
        val failures = mutableListOf<String>()

        for (c in fixture.cases) {
            val ref = LocalDate.parse(c.reference)
            val starts = c.cycleStarts

            fun check(what: String, actual: Any?, expected: Any?) {
                if (actual.toString() != expected.toString()) {
                    failures += "[${c.name}] $what: got $actual, fixture says $expected\n    why: ${c.why}"
                }
            }

            val range = salaryCycleRange(c.salaryDay, ref, starts)
            check("start", range.start, c.expect.start)
            check("end", range.end, c.expect.end)

            val autoKey = cycleStartKey(c.salaryDay, ref)
            check("autoKey", autoKey, c.expect.autoKey)
            check("nextAutoKey", nextCycleStartKey(autoKey, c.salaryDay), c.expect.nextAutoKey)
            check("cycleIndex", cycleIndexOf(ref, c.salaryDay), c.expect.cycleIndex)

            val prev = previousCycleRange(c.salaryDay, ref, starts)
            check("previous.start", prev.start, c.expect.previous.start)
            check("previous.end", prev.end, c.expect.previous.end)

            val recent = recentCycleRanges(c.salaryDay, 3, starts, ref)
            check("recent3.size", recent.size, c.expect.recent3.size)
            recent.zip(c.expect.recent3).forEachIndexed { i, (got, want) ->
                check("recent3[$i].start", got.start, want.start)
                check("recent3[$i].end", got.end, want.end)
            }
        }

        assertTrue(
            failures.isEmpty(),
            "the Kotlin port disagrees with the web client on ${failures.size} value(s):\n\n" +
                failures.joinToString("\n\n"),
        )
    }

    // ── Invariants ────────────────────────────────────────────────────────
    // The same rules the web client's test suite brute-forces. Stated here
    // rather than inherited, because a port that only replays a table can
    // still be wrong everywhere the table does not look.

    private inline fun everyDayAndSalaryDay(fn: (Int, LocalDate) -> Unit) {
        for (salaryDay in 1..31) {
            for (month in 1..12) {
                for (day in listOf(1, 14, 27, 28, 29, 30, 31)) {
                    val ym = java.time.YearMonth.of(2026, month)
                    if (day > ym.lengthOfMonth()) continue
                    fn(salaryDay, ym.atDay(day))
                }
            }
        }
    }

    @Test
    fun `the reference date always falls inside its own cycle`() {
        everyDayAndSalaryDay { salaryDay, ref ->
            val (start, end) = salaryCycleRange(salaryDay, ref)
            assertTrue(
                !ref.isBefore(start) && !ref.isAfter(end),
                "$ref is outside $start..$end for salary day $salaryDay",
            )
        }
    }

    @Test
    fun `the previous cycle ends the day before this one starts`() {
        everyDayAndSalaryDay { salaryDay, ref ->
            val start = salaryCycleRange(salaryDay, ref).start
            val prev = previousCycleRange(salaryDay, ref)
            assertEquals(
                start.minusDays(1),
                prev.end,
                "gap or overlap for salary day $salaryDay at $ref",
            )
        }
    }

    @Test
    fun `recent cycles run strictly backwards and never overlap`() {
        everyDayAndSalaryDay { salaryDay, ref ->
            val ranges = recentCycleRanges(salaryDay, 4, null, ref)
            for (i in 1 until ranges.size) {
                assertTrue(
                    ranges[i].start.isBefore(ranges[i - 1].start),
                    "cycle $i does not precede cycle ${i - 1} (day $salaryDay, $ref)",
                )
                assertTrue(
                    ranges[i].end.isBefore(ranges[i - 1].start),
                    "cycle $i overlaps cycle ${i - 1} (day $salaryDay, $ref)",
                )
            }
        }
    }

    @Test
    fun `a salary day past the end of a month falls back to the last day`() {
        assertEquals(LocalDate.parse("2026-01-31"), salaryCycleRange(31, LocalDate.parse("2026-02-10")).start)
        assertEquals(LocalDate.parse("2026-02-28"), salaryCycleRange(31, LocalDate.parse("2026-02-28")).start)
        assertEquals(LocalDate.parse("2026-02-28"), salaryCycleRange(31, LocalDate.parse("2026-03-30")).start)
        assertEquals(LocalDate.parse("2026-03-31"), salaryCycleRange(31, LocalDate.parse("2026-03-31")).start)
        assertEquals(LocalDate.parse("2026-04-30"), salaryCycleRange(31, LocalDate.parse("2026-04-30")).start)
        // 29 Feb 2027 does not exist; 2028 is a leap year and it does.
        assertEquals(LocalDate.parse("2027-02-28"), salaryCycleRange(29, LocalDate.parse("2027-03-01")).start)
        assertEquals(LocalDate.parse("2028-02-29"), salaryCycleRange(29, LocalDate.parse("2028-03-01")).start)
    }

    @Test
    fun `the boundary sequence steps one month at a time on salary day 31`() {
        val starts = recentCycleRanges(31, 5, null, LocalDate.parse("2026-05-15"))
            .map { it.start.toString() }
            .reversed()
        assertEquals(
            listOf("2025-12-31", "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"),
            starts,
        )
    }

    @Test
    fun `a manual start is accepted up to the tolerance and refused past it`() {
        val key = "2026-03-25"
        assertTrue(isValidManualStart(key, "2026-03-18"))
        assertTrue(isValidManualStart(key, "2026-04-01"))
        assertTrue(!isValidManualStart(key, "2026-03-17"))
        assertTrue(!isValidManualStart(key, "2026-04-02"))
        assertTrue(!isValidManualStart(key, null))
        assertEquals(7L, MANUAL_START_TOLERANCE_DAYS)
    }

    @Test
    fun `paging back a cycle lands in the previous cycle`() {
        for (salaryDay in 1..31) {
            for (month in 1..12) {
                val now = LocalDate.of(2026, month, 15)
                for (offset in listOf(-2, -1, 1, 2)) {
                    val ref = cycleReferenceDate(salaryDay, offset, null, now)
                    val reached = salaryCycleRange(salaryDay, ref)
                    assertTrue(
                        !ref.isBefore(reached.start) && !ref.isAfter(reached.end),
                        "paged reference $ref is outside ${reached.start}..${reached.end} (day $salaryDay, offset $offset)",
                    )
                    if (offset < 0) {
                        val expected = recentCycleRanges(salaryDay, -offset + 1, null, now)
                        assertEquals(
                            expected[-offset].start,
                            reached.start,
                            "offset $offset on day $salaryDay from $now",
                        )
                    }
                }
            }
        }
    }

    @Test
    fun `consecutive cycles have consecutive indices across a year boundary`() {
        val dec = cycleIndexOf(LocalDate.parse("2025-12-28"), 25)
        val jan = cycleIndexOf(LocalDate.parse("2026-01-28"), 25)
        assertEquals(1, jan - dec)
    }
}
