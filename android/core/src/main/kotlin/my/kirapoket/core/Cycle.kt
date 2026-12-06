package my.kirapoket.core

import java.time.LocalDate
import java.time.YearMonth
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.min

/**
 * The salary cycle: where one begins, where it ends, and which one a date
 * falls in.
 *
 * A port of `src/lib/cycle.ts` in the web client, held to the same answers by
 * `fixtures/cycle.json`. Read that file, not this one, as the contract: if the
 * two disagree, this is what is wrong.
 *
 * `LocalDate` throughout rather than an instant. Every boundary in this
 * calculation is a calendar day, and the web client only ever compares
 * start-of-day to end-of-day, so a date with no time and no zone is the
 * honest representation of what a salary cycle actually is.
 */

/** Inclusive on both ends: `end` is the cycle's last day, not the next one's first. */
data class CycleRange(val start: LocalDate, val end: LocalDate) {
    /** "Day X": the start is day 1. iOS's `CycleRange.dayNumber(of:)`. */
    fun dayNumber(date: LocalDate): Int = ChronoUnit.DAYS.between(start, date).toInt() + 1

    /** Days in the cycle, both ends counted. iOS's `CycleRange.length`. */
    val length: Int get() = ChronoUnit.DAYS.between(start, end).toInt() + 1
}

/**
 * The cycle used when the user has not picked a salary day. Optional on the
 * profile since 0.12.0, so that a new user is not met with a setup wall.
 */
const val DEFAULT_SALARY_DAY: Int = 25

/**
 * How far a recorded start may sit from its automatic boundary before it is
 * ignored. Salary lands a few days early or late; a date a fortnight out is a
 * typo, and trusting it would drag the cycle into another month.
 */
const val MANUAL_START_TOLERANCE_DAYS: Long = 7

/** `yyyy-MM-dd`, the key a manual start is stored under in `cycleStarts`. */
typealias CycleKey = String

/** `UserProfile.cycleStarts`: automatic boundary key to actual start date. */
typealias CycleStarts = Map<CycleKey, String>

/** The key a cycle beginning on [date] is recorded under. */
fun cycleKey(date: LocalDate): CycleKey = date.toString()

/**
 * The boundary inside one specific month, with the salary day clamped to the
 * last day of a month too short to hold it.
 *
 * The web client had a bug here worth keeping in mind while reading this: in
 * JavaScript `new Date(2026, 1, 30)` does not fail, it rolls forward to 2
 * March, which carried the boundary into the next month and made the step
 * after it skip one. Kotlin would throw instead, which is the better failure,
 * but the right answer is neither: clamp to the month's last day, which is
 * what the Settings screen promises.
 */
private fun monthBoundary(year: Int, monthIndexZeroBased: Int, salaryDay: Int): LocalDate {
    // Normalised through YearMonth so a month index of -1 or 12 resolves to
    // the right year before the length of that month is asked for.
    val ym = YearMonth.of(year, 1).plusMonths(monthIndexZeroBased.toLong())
    return ym.atDay(min(salaryDay, ym.lengthOfMonth()))
}

/**
 * Moves a cycle boundary [by] months, rebuilding it from [salaryDay] rather
 * than shifting the date, so a clamped boundary does not stay clamped: salary
 * day 31 goes 28 Feb, 31 Mar, 30 Apr, 31 May.
 */
fun stepCycleStart(start: LocalDate, salaryDay: Int, by: Int): LocalDate =
    monthBoundary(start.year, start.monthValue - 1 + by, salaryDay)

/**
 * The calendar boundary for the cycle [referenceDate] falls in, ignoring
 * overrides.
 *
 * Compared against this month's clamped boundary rather than against
 * [salaryDay] itself. On salary day 31 in April the boundary is the 30th, so
 * the 30th opens the new cycle; comparing the raw 30 against 31 would have put
 * it in the old one and left the month's last day in no cycle at all.
 */
fun autoCycleStart(salaryDay: Int, referenceDate: LocalDate): LocalDate {
    val thisMonth = monthBoundary(referenceDate.year, referenceDate.monthValue - 1, salaryDay)
    return if (referenceDate.dayOfMonth >= thisMonth.dayOfMonth) {
        thisMonth
    } else {
        monthBoundary(referenceDate.year, referenceDate.monthValue - 2, salaryDay)
    }
}

/**
 * Whether a stored start is close enough to its key to be believed. Exported
 * because the home banner prints the stored value while the range function
 * decides whether to use it, and the two have to ask the same question.
 */
fun isValidManualStart(key: CycleKey, value: String?): Boolean {
    if (value.isNullOrEmpty()) return false
    val away = ChronoUnit.DAYS.between(LocalDate.parse(key), LocalDate.parse(value))
    return abs(away) <= MANUAL_START_TOLERANCE_DAYS
}

/** The stored start for [key] if it is believable, else null. */
fun manualStartFor(key: CycleKey, cycleStarts: CycleStarts?): String? {
    val value = cycleStarts?.get(key)
    return if (isValidManualStart(key, value)) value else null
}

/**
 * What a cycle actually starts on: the recorded date when one is within
 * tolerance of the automatic boundary, otherwise the boundary itself.
 */
fun effectiveCycleStart(autoStart: LocalDate, cycleStarts: CycleStarts?): LocalDate {
    val manual = cycleStarts?.get(cycleKey(autoStart)) ?: return autoStart
    val manualDate = LocalDate.parse(manual)
    val lo = autoStart.minusDays(MANUAL_START_TOLERANCE_DAYS)
    val hi = autoStart.plusDays(MANUAL_START_TOLERANCE_DAYS)
    return if (!manualDate.isBefore(lo) && !manualDate.isAfter(hi)) manualDate else autoStart
}

/**
 * The cycle [referenceDate] falls in. Salary day 25 and a reference of 25
 * March gives 25 Mar to 24 Apr; a reference of 10 March gives 25 Feb to
 * 24 Mar.
 */
fun salaryCycleRange(
    salaryDay: Int,
    referenceDate: LocalDate = LocalDate.now(),
    cycleStarts: CycleStarts? = null,
): CycleRange {
    fun effective(d: LocalDate) = effectiveCycleStart(d, cycleStarts)

    var auto = autoCycleStart(salaryDay, referenceDate)

    // A manual start moves a boundary across the reference date, and the cycle
    // it belongs to moves with it. Salary landing on the 27th when payday is
    // the 28th starts the new cycle on the 27th, so the 27th is the new
    // cycle's first day, not the old cycle's last. Picking the boundary purely
    // from the calendar left that day in neither cycle. The same correction
    // runs the other way for a salary that arrives late.
    if (!effective(stepCycleStart(auto, salaryDay, 1)).isAfter(referenceDate)) {
        auto = stepCycleStart(auto, salaryDay, 1)
    } else if (effective(auto).isAfter(referenceDate)) {
        auto = stepCycleStart(auto, salaryDay, -1)
    }

    return CycleRange(
        start = effective(auto),
        // The day before the next cycle actually starts, so the two never
        // overlap and never leave a day in neither.
        end = effective(stepCycleStart(auto, salaryDay, 1)).minusDays(1),
    )
}

/**
 * The automatic boundary key for the cycle [referenceDate] falls in.
 *
 * Deliberately computed without overrides: it is the map key, and a key
 * derived from an overridden start would not be the key the override is filed
 * under.
 */
fun cycleStartKey(salaryDay: Int, referenceDate: LocalDate = LocalDate.now()): CycleKey =
    cycleKey(salaryCycleRange(salaryDay, referenceDate).start)

/** The automatic boundary key of the cycle after the one starting at [key]. */
fun nextCycleStartKey(key: CycleKey, salaryDay: Int): CycleKey =
    cycleKey(stepCycleStart(LocalDate.parse(key), salaryDay, 1))

/**
 * A monotonic index for the cycle a date falls in, for counting distinct
 * cycles. Months since year zero of the cycle's start month, so consecutive
 * cycles differ by one across a year boundary.
 *
 * The month is zero-based, matching JavaScript's `getMonth()`, because the
 * fixtures pin the actual numbers this returns.
 */
fun cycleIndexOf(date: LocalDate, salaryDay: Int): Int {
    val start = autoCycleStart(salaryDay, date)
    return start.year * 12 + (start.monthValue - 1)
}

/**
 * A reference date [offset] cycles away from [now], for paging back and
 * forward through cycles. Lands five days past the boundary rather than on
 * it, so rounding or an override at the edge cannot tip it into a neighbour.
 */
fun cycleReferenceDate(
    salaryDay: Int,
    offset: Int,
    cycleStarts: CycleStarts? = null,
    now: LocalDate = LocalDate.now(),
): LocalDate {
    if (offset == 0) return now
    val start = salaryCycleRange(salaryDay, now, cycleStarts).start
    // `plusMonths` clamps, as date-fns `addMonths` does, which is what the web
    // client does here and what the fixtures pin.
    val shifted = start.plusMonths(offset.toLong())
    // Five days past that month's boundary, computed as a date rather than as
    // `salaryDay + 5`: on salary day 31 that sum is the 36th, which rolls into
    // the month after and lands the arrows one cycle off.
    return monthBoundary(shifted.year, shifted.monthValue - 1, salaryDay).plusDays(5)
}

/**
 * The most recent [count] cycles, newest first.
 *
 * Stepping back one day from a cycle's start is not enough to leave that
 * cycle: an override can push a start up to a week past the automatic
 * boundary, so start-minus-one still resolves to the same cycle and the walk
 * stalls, repeating one range forever. This keeps stepping back a day until
 * the range actually changes, and stops rather than return a duplicate.
 */
fun recentCycleRanges(
    salaryDay: Int,
    count: Int,
    cycleStarts: CycleStarts? = null,
    now: LocalDate = LocalDate.now(),
): List<CycleRange> {
    val out = mutableListOf<CycleRange>()
    var ref = now
    repeat(count) {
        val range = salaryCycleRange(salaryDay, ref, cycleStarts)
        out.add(range)
        val from = cycleKey(range.start)
        // No cycle runs longer than about five weeks, so 45 days is a safe bound.
        var prev = range.start.minusDays(1)
        var guard = 0
        while (guard < 45 &&
            cycleKey(salaryCycleRange(salaryDay, prev, cycleStarts).start) == from
        ) {
            prev = prev.minusDays(1)
            guard++
        }
        if (guard >= 45) return out
        ref = prev
    }
    return out
}

/**
 * The cycle before the one [referenceDate] falls in.
 *
 * Walks back through the boundary sequence rather than subtracting a month,
 * because a cycle is not reliably a month long and a month before a boundary
 * is not reliably the boundary before it. Both of the web client's original
 * call sites subtracted a month and both were wrong, in ways that reached the
 * dashboard's "vs last cycle" figure and the PDF report.
 */
fun previousCycleRange(
    salaryDay: Int,
    referenceDate: LocalDate = LocalDate.now(),
    cycleStarts: CycleStarts? = null,
): CycleRange {
    val current = salaryCycleRange(salaryDay, referenceDate, cycleStarts)
    val walk = recentCycleRanges(salaryDay, 2, cycleStarts, referenceDate)
    val previous = walk.getOrNull(1)
        // Only when the walk cannot reach an earlier cycle at all, which needs
        // 45 consecutive days inside one cycle. Returning the current range
        // would report a comparison against itself, so collapse it instead.
        ?: return CycleRange(current.start, current.start.minusDays(1))
    // The previous cycle ends the day before this one starts, by definition.
    val end = current.start.minusDays(1)
    return CycleRange(previous.start, if (previous.end.isBefore(end)) previous.end else end)
}
