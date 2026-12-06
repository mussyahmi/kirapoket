import XCTest
@testable import KiraCore

/// What the home-screen widget says, from the snapshot Home last wrote and
/// today's date. The widget itself only lays these strings out. Ported from
/// Android's WidgetLinesTest, case for case.
final class WidgetLinesTests: XCTestCase {
    // 28 Nov to 27 Dec: 30 days, both ends counted.
    private let cycle = CycleRange(start: LocalDate(iso: "2026-11-28")!, end: LocalDate(iso: "2026-12-27")!)

    // `formatRinggit` joins RM to the number with a no-break space, so a
    // narrow widget never wraps between them.

    private func snapshot(_ left: Double) -> WidgetSnapshot { WidgetSnapshot(left: left, cycle: cycle, writtenAt: Date(timeIntervalSince1970: 0)) }

    private func day(_ iso: String) -> LocalDate { LocalDate(iso: iso)! }

    func testLeftThisCycle() {
        let lines = widgetLines(snapshot: snapshot(2285.92), today: day("2026-12-19"))
        XCTAssertEqual(lines.caption, "LEFT THIS CYCLE")
        XCTAssertEqual(lines.amount, "RM\u{00A0}2,285.92")
        XCTAssertEqual(lines.line, "Day 22 of 30")
        XCTAssertFalse(lines.over)
    }

    func testOverThisCycleShowsTheAbsoluteAmount() {
        let lines = widgetLines(snapshot: snapshot(-40.5), today: day("2026-12-19"))
        XCTAssertEqual(lines.caption, "OVER THIS CYCLE")
        XCTAssertEqual(lines.amount, "RM\u{00A0}40.50")
        XCTAssertEqual(lines.line, "Day 22 of 30")
        XCTAssertTrue(lines.over)
    }

    func testZeroLeftIsStillLeft() {
        // Home's card: `remaining >= 0` reads as left.
        let lines = widgetLines(snapshot: snapshot(0), today: cycle.start)
        XCTAssertEqual(lines.caption, "LEFT THIS CYCLE")
        XCTAssertEqual(lines.amount, "RM\u{00A0}0.00")
        XCTAssertEqual(lines.line, "Day 1 of 30")
    }

    func testLastDayOfTheCycleIsStillCurrent() {
        XCTAssertEqual(widgetLines(snapshot: snapshot(10), today: cycle.end).line, "Day 30 of 30")
    }

    func testPastTheCycleEndKeepsTheNumberAndAsksForAnUpdate() {
        let lines = widgetLines(snapshot: snapshot(2285.92), today: day("2026-12-28"))
        XCTAssertEqual(lines.caption, "LEFT THIS CYCLE")
        XCTAssertEqual(lines.amount, "RM\u{00A0}2,285.92")
        XCTAssertEqual(lines.line, "Open KiraPoket to update")
    }

    func testBeforeTheCycleStartAlsoAsksForAnUpdate() {
        // A clock set back: "Day 0 of 30" would be nonsense.
        let lines = widgetLines(snapshot: snapshot(2285.92), today: day("2026-11-27"))
        XCTAssertEqual(lines.amount, "RM\u{00A0}2,285.92")
        XCTAssertEqual(lines.line, "Open KiraPoket to update")
    }

    func testNoSnapshotShowsNoFigures() {
        let lines = widgetLines(snapshot: nil, today: day("2026-12-19"))
        XCTAssertNil(lines.caption)
        XCTAssertNil(lines.amount)
        XCTAssertEqual(lines.line, "Open KiraPoket to see what's left")
        XCTAssertFalse(lines.over)
    }
}
