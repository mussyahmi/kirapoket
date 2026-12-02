/**
 * The salary cycle, checked against `fixtures/cycle.json`.
 *
 *   npm test
 *
 * Two kinds of check here. The fixture cases lock the exact answers this
 * implementation gives, so a refactor cannot move a boundary without the
 * diff saying so. The invariants state what must be true of any answer, so a
 * second implementation in another language has something to aim at beyond
 * copying thirteen rows.
 *
 * Run by Node's own test runner, which strips the types itself: a money
 * calculation should not need a bundler to be testable.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { format, parseISO } from "date-fns";
import {
  cycleIndexOf,
  cycleStartKey,
  nextCycleStartKey,
  previousCycleRange,
  recentCycleRanges,
  salaryCycleRange,
  isValidManualStart,
  cycleReferenceDate,
  MANUAL_START_TOLERANCE_DAYS,
  type CycleKey,
} from "./cycle.ts";

type Expect = {
  start: string;
  end: string;
  autoKey: string;
  nextAutoKey: string;
  cycleIndex: number;
  previous: { start: string; end: string };
  recent3: { start: string; end: string }[];
};
type Case = {
  name: string;
  why: string;
  salaryDay: number;
  reference: string;
  cycleStarts?: Record<CycleKey, string>;
  expect: Expect;
};

const fixtures = JSON.parse(
  readFileSync(new URL("../../fixtures/cycle.json", import.meta.url), "utf8"),
) as { cases: Case[] };

const iso = (d: Date) => format(d, "yyyy-MM-dd");

for (const c of fixtures.cases) {
  test(`cycle: ${c.name}`, () => {
    const ref = parseISO(c.reference);
    const opts = { cycleStarts: c.cycleStarts };
    const range = salaryCycleRange(c.salaryDay, ref, opts);
    const autoKey = cycleStartKey(c.salaryDay, ref);
    const prev = previousCycleRange(c.salaryDay, ref, opts);

    assert.equal(iso(range.start), c.expect.start, c.why);
    assert.equal(iso(range.end), c.expect.end, c.why);
    assert.equal(autoKey, c.expect.autoKey);
    assert.equal(
      nextCycleStartKey(autoKey, c.salaryDay),
      c.expect.nextAutoKey,
    );
    assert.equal(cycleIndexOf(ref, c.salaryDay), c.expect.cycleIndex);
    assert.deepEqual(
      { start: iso(prev.start), end: iso(prev.end) },
      c.expect.previous,
    );
    assert.deepEqual(
      recentCycleRanges(c.salaryDay, 3, opts, ref).map((r) => ({
        start: iso(r.start),
        end: iso(r.end),
      })),
      c.expect.recent3,
    );
  });
}

// ── Invariants ────────────────────────────────────────────────────────────
// What has to hold for every salary day and every reference date, fixtures or
// not. These are the rules a Kotlin or Swift port has to satisfy.

/**
 * Every salary day the Settings screen offers. 29 to 31 are included because
 * the boundary now clamps to the last day of a shorter month, so the sequence
 * is well defined for all of them.
 */
const ALL_SALARY_DAYS = 31;

/** Every day of 2026 against every salary day, which is cheap enough to brute force. */
function everyDayAndSalaryDay(
  fn: (salaryDay: number, ref: Date) => void,
  maxSalaryDay = ALL_SALARY_DAYS,
) {
  for (let salaryDay = 1; salaryDay <= maxSalaryDay; salaryDay++) {
    for (let month = 0; month < 12; month++) {
      for (const day of [1, 14, 27, 28, 29, 30, 31]) {
        const ref = new Date(2026, month, day);
        // Skip the dates the constructor rolled into the next month.
        if (ref.getMonth() !== month) continue;
        fn(salaryDay, ref);
      }
    }
  }
}

test("the reference date always falls inside its own cycle", () => {
  everyDayAndSalaryDay((salaryDay, ref) => {
    const { start, end } = salaryCycleRange(salaryDay, ref);
    assert.ok(
      start <= ref && ref <= end,
      `${iso(ref)} is outside ${iso(start)}..${iso(end)} for salary day ${salaryDay}`,
    );
  });
});

test("the previous cycle ends the day before this one starts", () => {
  everyDayAndSalaryDay((salaryDay, ref) => {
    const { start } = salaryCycleRange(salaryDay, ref);
    const prev = previousCycleRange(salaryDay, ref);
    assert.ok(
      prev.end < start,
      `previous ends ${iso(prev.end)} but current starts ${iso(start)} (day ${salaryDay})`,
    );
    assert.equal(
      format(prev.end, "yyyy-MM-dd"),
      format(new Date(start.getTime() - 86_400_000), "yyyy-MM-dd"),
      `gap or overlap between cycles for salary day ${salaryDay} at ${iso(ref)}`,
    );
  });
});

test("the previous cycle is never the current one", () => {
  everyDayAndSalaryDay((salaryDay, ref) => {
    const cur = salaryCycleRange(salaryDay, ref);
    const prev = previousCycleRange(salaryDay, ref);
    assert.ok(
      !(iso(prev.start) === iso(cur.start) && iso(prev.end) === iso(cur.end)),
      `previous equals current for salary day ${salaryDay} at ${iso(ref)}`,
    );
  });
});

test("recent cycles run strictly backwards and never overlap", () => {
  everyDayAndSalaryDay((salaryDay, ref) => {
    const ranges = recentCycleRanges(salaryDay, 4, {}, ref);
    for (let i = 1; i < ranges.length; i++) {
      assert.ok(
        ranges[i].start < ranges[i - 1].start,
        `cycle ${i} does not precede cycle ${i - 1} (day ${salaryDay}, ${iso(ref)})`,
      );
      assert.ok(
        ranges[i].end < ranges[i - 1].start,
        `cycle ${i} overlaps cycle ${i - 1} (day ${salaryDay}, ${iso(ref)})`,
      );
    }
  });
});

test("a manual start is accepted up to the tolerance and refused past it", () => {
  const key = "2026-03-25";
  assert.ok(isValidManualStart(key, "2026-03-18")); // 7 early
  assert.ok(isValidManualStart(key, "2026-04-01")); // 7 late
  assert.ok(!isValidManualStart(key, "2026-03-17")); // 8 early
  assert.ok(!isValidManualStart(key, "2026-04-02")); // 8 late
  assert.ok(!isValidManualStart(key, undefined));
  assert.equal(MANUAL_START_TOLERANCE_DAYS, 7);
});

test("an out-of-tolerance override changes nothing", () => {
  const ref = parseISO("2026-03-10");
  const plain = salaryCycleRange(25, ref);
  const withJunk = salaryCycleRange(25, ref, {
    cycleStarts: { "2026-02-25": "2026-06-01" },
  });
  assert.deepEqual(
    { start: iso(withJunk.start), end: iso(withJunk.end) },
    { start: iso(plain.start), end: iso(plain.end) },
  );
});

test("consecutive cycles have consecutive indices across a year boundary", () => {
  const dec = cycleIndexOf(parseISO("2025-12-28"), 25);
  const jan = cycleIndexOf(parseISO("2026-01-28"), 25);
  assert.equal(jan - dec, 1);
});

test("a salary day past the end of a month falls back to the last day", () => {
  // February 2026 has 28 days, April has 30. The boundary is the month's last
  // day, never the first of the month after.
  assert.equal(iso(salaryCycleRange(31, parseISO("2026-02-10")).start), "2026-01-31");
  assert.equal(iso(salaryCycleRange(31, parseISO("2026-02-28")).start), "2026-02-28");
  assert.equal(iso(salaryCycleRange(31, parseISO("2026-03-30")).start), "2026-02-28");
  assert.equal(iso(salaryCycleRange(31, parseISO("2026-03-31")).start), "2026-03-31");
  assert.equal(iso(salaryCycleRange(31, parseISO("2026-04-30")).start), "2026-04-30");
  // 29 Feb 2027 does not exist; 2028 is a leap year and it does.
  assert.equal(iso(salaryCycleRange(29, parseISO("2027-03-01")).start), "2027-02-28");
  assert.equal(iso(salaryCycleRange(29, parseISO("2028-03-01")).start), "2028-02-29");
});

test("the boundary sequence steps one month at a time on salary day 31", () => {
  // The old overflow carried 30 Feb forward to 2 Mar, which sat in March, so
  // the next step from it reached April and skipped 31 Mar entirely.
  // On 15 May the current cycle opened on 30 April, because 31 May has not
  // arrived yet, so the newest of the five is 30 April.
  const starts = recentCycleRanges(31, 5, {}, parseISO("2026-05-15"))
    .map((r) => iso(r.start))
    .reverse();
  assert.deepEqual(starts, [
    "2025-12-31",
    "2026-01-31",
    "2026-02-28",
    "2026-03-31",
    "2026-04-30",
  ]);
});

test("paging back a cycle lands in the previous cycle, not past it", () => {
  // `salaryDay + 5` was the 36th on day 31, which rolled into the next month.
  for (let salaryDay = 1; salaryDay <= ALL_SALARY_DAYS; salaryDay++) {
    for (let month = 0; month < 12; month++) {
      const now = new Date(2026, month, 15);
      for (const offset of [-2, -1, 1, 2]) {
        const ref = cycleReferenceDate(salaryDay, offset, {}, now);
        const reached = salaryCycleRange(salaryDay, ref);
        const expected = recentCycleRanges(
          salaryDay,
          Math.abs(offset) + 1,
          {},
          now,
        );
        if (offset < 0) {
          assert.equal(
            iso(reached.start),
            iso(expected[Math.abs(offset)].start),
            `offset ${offset} on day ${salaryDay} from ${iso(now)}`,
          );
        }
        assert.ok(
          reached.start <= ref && ref <= reached.end,
          `paged reference ${iso(ref)} is outside ${iso(reached.start)}..${iso(reached.end)} (day ${salaryDay}, offset ${offset})`,
        );
      }
    }
  }
});
