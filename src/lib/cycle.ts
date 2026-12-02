/**
 * The salary cycle: where one begins, where it ends, and which one a date
 * falls in.
 *
 * This is the one calculation the whole app is built on. Every page that
 * shows a total, a budget or a due date is really showing "within this
 * cycle", so a disagreement about where the boundary sits is a disagreement
 * about every number on the screen.
 *
 * It lived in `firestore.ts` next to the network calls, and the pages grew
 * their own copies of the month arithmetic around it. That was fine while
 * there was one client. It stops being fine the moment a second one has to
 * agree with it, so it is pulled out here: no Firestore, no React, no `new
 * Date()` except as a default argument, and nothing that cannot be checked
 * against a fixture.
 */

import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  getDaysInMonth,
  endOfDay,
  format,
  isWithinInterval,
  parseISO,
  startOfDay,
} from "date-fns";

export type CycleRange = { start: Date; end: Date };

/**
 * The cycle used when the user has not picked a salary day.
 *
 * `salaryDay` is optional on the profile (it became optional in 0.12.0 so new
 * users are not blocked by a setup wall), and six call sites independently
 * wrote `?? 25`. One constant, so a change here cannot leave half the app on
 * the old assumption.
 */
export const DEFAULT_SALARY_DAY = 25;

/**
 * How far a recorded start may sit from its automatic boundary before it is
 * ignored. Salary lands a few days early or late; a date a fortnight out is a
 * typo, and trusting it would drag the cycle into another month.
 */
export const MANUAL_START_TOLERANCE_DAYS = 7;

/** `yyyy-MM-dd`, the key a manual start is stored under in `cycleStarts`. */
export type CycleKey = string;

export type CycleOptions = {
  /** `UserProfile.cycleStarts`: automatic boundary key to actual start date. */
  cycleStarts?: Record<CycleKey, string>;
};

/** The key a cycle beginning on `date` is recorded under. */
export function cycleKey(date: Date): CycleKey {
  return format(date, "yyyy-MM-dd");
}

/**
 * The boundary inside one specific month, with the salary day clamped to the
 * last day of a month too short to hold it.
 *
 * Salary days 29 to 31 do not exist in every month, and `new Date(2026, 1,
 * 30)` does not fail: it rolls forward to 2 March. That carried the boundary
 * into the following month, which then made the next step from it land a
 * month too far and skip a boundary entirely. The visible results were a
 * dashboard showing a cycle that had not started yet, so the day's spending
 * fell outside every cycle, and a pair of consecutive cycles that overlapped,
 * so one transaction counted twice.
 *
 * Clamping is also what the Settings screen has always told the user happens:
 * "Days 29-31 fall back to the last day of shorter months."
 */
function monthBoundary(year: number, month: number, salaryDay: number): Date {
  // Normalise first, so a month index of -1 or 12 resolves to the right year
  // before the length of that month is asked for.
  const anchor = new Date(year, month, 1);
  const day = Math.min(salaryDay, getDaysInMonth(anchor));
  return new Date(anchor.getFullYear(), anchor.getMonth(), day);
}

/**
 * Moves a cycle boundary `by` months, rebuilding it from `salaryDay` rather
 * than shifting the date, so a clamped boundary does not stay clamped: salary
 * day 31 goes 28 Feb, 31 Mar, 30 Apr, 31 May.
 */
export function stepCycleStart(start: Date, salaryDay: number, by: number) {
  return monthBoundary(start.getFullYear(), start.getMonth() + by, salaryDay);
}

/**
 * The calendar boundary for the cycle `referenceDate` falls in, ignoring
 * overrides.
 *
 * Compared against this month's clamped boundary rather than against
 * `salaryDay` itself. On salary day 31 in April the boundary is the 30th, so
 * the 30th opens the new cycle; comparing the raw 30 against 31 would have
 * put it in the old one and left the month's last day in no cycle at all.
 */
export function autoCycleStart(salaryDay: number, referenceDate: Date): Date {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const thisMonth = monthBoundary(year, month, salaryDay);
  return referenceDate.getDate() >= thisMonth.getDate()
    ? thisMonth
    : monthBoundary(year, month - 1, salaryDay);
}

/**
 * Whether a stored start is close enough to its key to be believed.
 *
 * Exported because the home banner printed the raw stored value while the
 * range function was quietly ignoring it, so an out-of-range date showed as
 * the cycle start of a cycle that was not using it. Both sides now ask the
 * same question.
 */
export function isValidManualStart(
  key: CycleKey,
  value: string | undefined,
): boolean {
  if (!value) return false;
  const away = differenceInCalendarDays(parseISO(value), parseISO(key));
  return Math.abs(away) <= MANUAL_START_TOLERANCE_DAYS;
}

/** The stored start for `key` if it is believable, else undefined. */
export function manualStartFor(
  key: CycleKey,
  cycleStarts: Record<CycleKey, string> | undefined,
): string | undefined {
  const value = cycleStarts?.[key];
  return isValidManualStart(key, value) ? value : undefined;
}

/**
 * What a cycle actually starts on: the recorded date when one is within
 * tolerance of the automatic boundary, otherwise the boundary itself.
 */
export function effectiveCycleStart(
  autoStart: Date,
  cycleStarts: Record<CycleKey, string> | undefined,
): Date {
  const manual = cycleStarts?.[cycleKey(autoStart)];
  if (!manual) return autoStart;
  const manualDate = parseISO(manual);
  return isWithinInterval(manualDate, {
    start: addDays(autoStart, -MANUAL_START_TOLERANCE_DAYS),
    end: addDays(autoStart, MANUAL_START_TOLERANCE_DAYS),
  })
    ? manualDate
    : autoStart;
}

/**
 * The cycle `referenceDate` falls in. Salary day 25 and a reference of 25
 * March gives 25 Mar to 24 Apr; a reference of 10 March gives 25 Feb to
 * 24 Mar.
 *
 * Start is the beginning of its day and end the end of its day, so the range
 * can be compared against a transaction timestamp directly.
 */
export function salaryCycleRange(
  salaryDay: number,
  referenceDate: Date = new Date(),
  options: CycleOptions = {},
): CycleRange {
  const { cycleStarts } = options;
  const today = startOfDay(referenceDate);
  const effective = (d: Date) => effectiveCycleStart(d, cycleStarts);

  let auto = autoCycleStart(salaryDay, referenceDate);

  /**
   * A manual start moves a boundary across the reference date, and the cycle
   * it belongs to moves with it. Salary landing on the 27th when payday is
   * the 28th starts the new cycle on the 27th, so the 27th is the new cycle's
   * first day, not the old cycle's last. Picking the boundary purely from the
   * calendar left that day in neither cycle: the old one ended on the 26th
   * and the new one had not begun. The same correction runs the other way for
   * a salary that arrives late.
   */
  if (effective(stepCycleStart(auto, salaryDay, 1)) <= today) {
    auto = stepCycleStart(auto, salaryDay, 1);
  } else if (effective(auto) > today) {
    auto = stepCycleStart(auto, salaryDay, -1);
  }

  return {
    start: startOfDay(effective(auto)),
    // The day before the next cycle actually starts, so the two never overlap
    // and never leave a day in neither.
    end: endOfDay(addDays(effective(stepCycleStart(auto, salaryDay, 1)), -1)),
  };
}

/**
 * The automatic boundary key for the cycle `referenceDate` falls in.
 *
 * Deliberately computed without overrides: it is the map key, and a key
 * derived from an overridden start would not be the key the override is
 * filed under.
 */
export function cycleStartKey(
  salaryDay: number,
  referenceDate: Date = new Date(),
): CycleKey {
  return cycleKey(salaryCycleRange(salaryDay, referenceDate).start);
}

/** The automatic boundary key of the cycle after the one starting at `key`. */
export function nextCycleStartKey(
  key: CycleKey,
  salaryDay: number,
): CycleKey {
  return cycleKey(stepCycleStart(parseISO(key), salaryDay, 1));
}

/**
 * A monotonic index for the cycle a date falls in, for counting distinct
 * cycles. Months since year zero of the cycle's start month, so consecutive
 * cycles differ by one across a year boundary.
 */
export function cycleIndexOf(date: Date, salaryDay: number): number {
  const start = autoCycleStart(salaryDay, date);
  return start.getFullYear() * 12 + start.getMonth();
}

/**
 * A reference date `offset` cycles away from today, for paging back and
 * forward through cycles.
 *
 * Lands mid-cycle rather than on a boundary (`salaryDay + 5`), so that
 * rounding or an override at the edge cannot tip it into a neighbouring
 * cycle.
 */
export function cycleReferenceDate(
  salaryDay: number,
  offset: number,
  options: CycleOptions = {},
  now: Date = new Date(),
): Date {
  if (offset === 0) return now;
  const { start } = salaryCycleRange(salaryDay, now, options);
  const shifted = addMonths(start, offset);
  // Five days past that month's boundary, computed as a date rather than as
  // `salaryDay + 5`: on salary day 31 that sum is the 36th, which rolls into
  // the month after and lands the arrows one cycle off.
  return addDays(
    monthBoundary(shifted.getFullYear(), shifted.getMonth(), salaryDay),
    5,
  );
}

/**
 * The most recent `count` cycles, newest first.
 *
 * Stepping back one day from a cycle's start is not enough to leave that
 * cycle: an override can push a start up to a week PAST the automatic
 * boundary, so start-1 still resolves to the same cycle and the walk stalls,
 * repeating one range forever. This keeps stepping back a day until the range
 * actually changes, and stops rather than return a duplicate.
 */
export function recentCycleRanges(
  salaryDay: number,
  count: number,
  options: CycleOptions = {},
  now: Date = new Date(),
): CycleRange[] {
  const out: CycleRange[] = [];
  let ref = now;
  for (let i = 0; i < count; i++) {
    const range = salaryCycleRange(salaryDay, ref, options);
    out.push(range);
    const from = cycleKey(range.start);
    // No cycle runs longer than about five weeks, so 45 days is a safe bound.
    let prev = addDays(range.start, -1);
    let guard = 0;
    while (
      guard < 45 &&
      cycleKey(salaryCycleRange(salaryDay, prev, options).start) === from
    ) {
      prev = addDays(prev, -1);
      guard++;
    }
    if (guard >= 45) break;
    ref = prev;
  }
  return out;
}

/**
 * The cycle before the one `referenceDate` falls in.
 *
 * Walks back through the boundary sequence rather than subtracting a month,
 * because a cycle is not reliably a month long and a month before a boundary
 * is not reliably the boundary before it. Both shipped call sites subtracted
 * a month, and both were wrong in a way that reached the dashboard's
 * "vs last cycle" figure and the PDF report:
 *
 * - On salary day 31 the boundaries run 31 Jan, 3 Mar, 31 Mar, 1 May.
 *   `addMonths(31 Mar, -1)` clamps to 28 Feb, which sits in the 31 Jan cycle,
 *   so "last cycle" skipped one entirely.
 * - With a late-salary override the subtraction landed back inside the
 *   current cycle, so "last cycle" and "this cycle" were the same range and
 *   the comparison read as no change.
 *
 * `recentCycleRanges` already solves the step correctly, so this is the
 * second entry of that walk and cannot drift from it.
 */
export function previousCycleRange(
  salaryDay: number,
  referenceDate: Date = new Date(),
  options: CycleOptions = {},
): CycleRange {
  const current = salaryCycleRange(salaryDay, referenceDate, options);
  const [, previous] = recentCycleRanges(salaryDay, 2, options, referenceDate);
  // Only when the walk cannot reach an earlier cycle at all, which needs 45
  // consecutive days inside one cycle. Returning the current range would
  // report a comparison against itself, so collapse to an empty one instead.
  if (!previous) return { start: current.start, end: addDays(current.start, -1) };
  // The previous cycle ends the day before this one starts, by definition.
  // Stated here rather than taken from the walk, so that an override moving
  // the current start cannot leave a gap or an overlap between the two ranges.
  // With the boundary clamped this is normally already true; it is the one
  // place a disagreement would turn into a transaction counted twice.
  const end = endOfDay(addDays(current.start, -1));
  return { start: previous.start, end: previous.end < end ? previous.end : end };
}

/**
 * Kept as a named export because the tests and the fixtures refer to the
 * boundary rule by name: a salary day past the end of a month falls back to
 * that month's last day, so the boundary sequence never leaves the month it
 * belongs to.
 */
export const BOUNDARY_CLAMP_NOTE =
  "Salary days 29-31 clamp to the last day of a shorter month." as const;
