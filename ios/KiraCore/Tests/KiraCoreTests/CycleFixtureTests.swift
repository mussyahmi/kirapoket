import XCTest
@testable import KiraCore

/// The Swift salary cycle, checked against the web client's own
/// `fixtures/cycle.json`, as `CycleFixtureTest.kt` checks the Kotlin one.
final class CycleFixtureTests: XCTestCase {
    struct Span: Decodable { let start: String; let end: String }
    struct Expect: Decodable {
        let start: String, end: String, autoKey: String, nextAutoKey: String
        let cycleIndex: Int
        let previous: Span
        let recent3: [Span]
    }
    struct Case: Decodable {
        let name: String, why: String
        let salaryDay: Int
        let reference: String
        let cycleStarts: [String: String]?
        let expect: Expect
    }

    lazy var cases: [Case] = Fixtures.decode([Case].self, "cycle", at: ["cases"])

    private func d(_ s: String) -> LocalDate { LocalDate(iso: s)! }

    func testTheFixtureFileWasActuallyLoaded() {
        XCTAssertGreaterThanOrEqual(cases.count, 13)
    }

    func testEveryFixtureCaseReproducesExactly() {
        var failures: [String] = []
        for c in cases {
            let ref = d(c.reference)
            func check(_ what: String, _ actual: Any, _ expected: Any) {
                if "\(actual)" != "\(expected)" { failures.append("[\(c.name)] \(what): got \(actual), fixture says \(expected)\n    why: \(c.why)") }
            }
            let range = salaryCycleRange(salaryDay: c.salaryDay, referenceDate: ref, cycleStarts: c.cycleStarts)
            check("start", range.start, c.expect.start)
            check("end", range.end, c.expect.end)
            let autoKey = cycleStartKey(salaryDay: c.salaryDay, referenceDate: ref)
            check("autoKey", autoKey, c.expect.autoKey)
            check("nextAutoKey", nextCycleStartKey(autoKey, salaryDay: c.salaryDay), c.expect.nextAutoKey)
            check("cycleIndex", cycleIndexOf(ref, salaryDay: c.salaryDay), c.expect.cycleIndex)
            let prev = previousCycleRange(salaryDay: c.salaryDay, referenceDate: ref, cycleStarts: c.cycleStarts)
            check("previous.start", prev.start, c.expect.previous.start)
            check("previous.end", prev.end, c.expect.previous.end)
            let recent = recentCycleRanges(salaryDay: c.salaryDay, count: 3, cycleStarts: c.cycleStarts, now: ref)
            check("recent3.size", recent.count, c.expect.recent3.count)
            for (i, (got, want)) in zip(recent, c.expect.recent3).enumerated() {
                check("recent3[\(i)].start", got.start, want.start)
                check("recent3[\(i)].end", got.end, want.end)
            }
        }
        XCTAssertTrue(failures.isEmpty, "the Swift port disagrees with the web client:\n\n" + failures.joined(separator: "\n\n"))
    }

    // Invariants, brute-forced as the Kotlin and web suites do.

    private func everyDayAndSalaryDay(_ fn: (Int, LocalDate) -> Void) {
        for salaryDay in 1...31 {
            for month in 1...12 {
                for day in [1, 14, 27, 28, 29, 30, 31] {
                    guard let ref = LocalDate(year: 2026, month: month, day: day) else { continue }
                    fn(salaryDay, ref)
                }
            }
        }
    }

    func testTheReferenceDateAlwaysFallsInsideItsOwnCycle() {
        everyDayAndSalaryDay { sd, ref in
            let r = salaryCycleRange(salaryDay: sd, referenceDate: ref)
            XCTAssertTrue(ref >= r.start && ref <= r.end, "\(ref) outside \(r.start)..\(r.end) for day \(sd)")
        }
    }

    func testThePreviousCycleEndsTheDayBeforeThisOneStarts() {
        everyDayAndSalaryDay { sd, ref in
            let start = salaryCycleRange(salaryDay: sd, referenceDate: ref).start
            XCTAssertEqual(previousCycleRange(salaryDay: sd, referenceDate: ref).end, start.plusDays(-1), "day \(sd) at \(ref)")
        }
    }

    func testRecentCyclesRunStrictlyBackwardsAndNeverOverlap() {
        everyDayAndSalaryDay { sd, ref in
            let rs = recentCycleRanges(salaryDay: sd, count: 4, cycleStarts: nil, now: ref)
            for i in 1..<rs.count {
                XCTAssertTrue(rs[i].start < rs[i - 1].start)
                XCTAssertTrue(rs[i].end < rs[i - 1].start)
            }
        }
    }

    func testASalaryDayPastTheEndOfAMonthFallsBackToTheLastDay() {
        func s(_ sd: Int, _ ref: String) -> String { salaryCycleRange(salaryDay: sd, referenceDate: d(ref)).start.description }
        XCTAssertEqual(s(31, "2026-02-10"), "2026-01-31")
        XCTAssertEqual(s(31, "2026-02-28"), "2026-02-28")
        XCTAssertEqual(s(31, "2026-03-30"), "2026-02-28")
        XCTAssertEqual(s(31, "2026-03-31"), "2026-03-31")
        XCTAssertEqual(s(31, "2026-04-30"), "2026-04-30")
        XCTAssertEqual(s(29, "2027-03-01"), "2027-02-28")
        XCTAssertEqual(s(29, "2028-03-01"), "2028-02-29")
    }

    func testTheBoundarySequenceStepsOneMonthAtATimeOnSalaryDay31() {
        let starts = recentCycleRanges(salaryDay: 31, count: 5, cycleStarts: nil, now: d("2026-05-15")).map(\.start.description).reversed()
        XCTAssertEqual(Array(starts), ["2025-12-31", "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"])
    }

    func testAManualStartIsAcceptedUpToTheToleranceAndRefusedPastIt() {
        let key = "2026-03-25"
        XCTAssertTrue(isValidManualStart(key, "2026-03-18"))
        XCTAssertTrue(isValidManualStart(key, "2026-04-01"))
        XCTAssertFalse(isValidManualStart(key, "2026-03-17"))
        XCTAssertFalse(isValidManualStart(key, "2026-04-02"))
        XCTAssertFalse(isValidManualStart(key, nil))
        XCTAssertEqual(MANUAL_START_TOLERANCE_DAYS, 7)
    }

    func testPagingBackACycleLandsInThePreviousCycle() {
        for sd in 1...31 {
            for month in 1...12 {
                let now = LocalDate(year: 2026, month: month, day: 15)!
                for offset in [-2, -1, 1, 2] {
                    let ref = cycleReferenceDate(salaryDay: sd, offset: offset, cycleStarts: nil, now: now)
                    let reached = salaryCycleRange(salaryDay: sd, referenceDate: ref)
                    XCTAssertTrue(ref >= reached.start && ref <= reached.end)
                    if offset < 0 {
                        let expected = recentCycleRanges(salaryDay: sd, count: -offset + 1, cycleStarts: nil, now: now)
                        XCTAssertEqual(expected[-offset].start, reached.start, "offset \(offset) day \(sd) from \(now)")
                    }
                }
            }
        }
    }

    func testConsecutiveCyclesHaveConsecutiveIndicesAcrossAYearBoundary() {
        XCTAssertEqual(cycleIndexOf(d("2026-01-28"), salaryDay: 25) - cycleIndexOf(d("2025-12-28"), salaryDay: 25), 1)
    }
}

final class CycleDayTests: XCTestCase {
    let range = CycleRange(start: LocalDate(iso: "2026-11-25")!, end: LocalDate(iso: "2026-12-24")!)

    func testTheFirstDayIsDayOneAndTheLengthCountsBothEnds() {
        XCTAssertEqual(range.dayNumber(of: LocalDate(iso: "2026-11-25")!), 1)
        XCTAssertEqual(range.dayNumber(of: LocalDate(iso: "2026-12-04")!), 10)
        XCTAssertEqual(range.length, 30)
    }
}
