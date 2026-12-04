import XCTest
@testable import KiraCore

final class LocalDateTests: XCTestCase {
    func testPlusMonthsClampsToMonthEnd() {
        XCTAssertEqual(LocalDate(iso: "2026-01-31")!.plusMonths(1).description, "2026-02-28")
        XCTAssertEqual(LocalDate(iso: "2026-03-31")!.plusMonths(-1).description, "2026-02-28")
        XCTAssertEqual(LocalDate(iso: "2028-01-30")!.plusMonths(1).description, "2028-02-29")
    }

    func testPlusDaysCrossesYear() {
        XCTAssertEqual(LocalDate(iso: "2026-12-31")!.plusDays(1).description, "2027-01-01")
        XCTAssertEqual(LocalDate(iso: "2026-03-01")!.plusDays(-1).description, "2026-02-28")
    }

    func testDayOfWeekIsZeroForSunday() {
        XCTAssertEqual(LocalDate(iso: "2026-12-04")!.dayOfWeek, 5)
        XCTAssertEqual(LocalDate(iso: "2026-12-06")!.dayOfWeek, 0)
    }

    func testTodayFollowsTheGivenZoneAcrossMidnight() {
        let now = ISO8601DateFormatter().date(from: "2026-12-03T16:30:00Z")!
        let kl = TimeZone(identifier: "Asia/Kuala_Lumpur")!
        XCTAssertEqual(LocalDate.today(in: kl, now: now).description, "2026-12-04")
        XCTAssertEqual(LocalDate.today(in: TimeZone(identifier: "UTC")!, now: now).description, "2026-12-03")
    }

    func testRejectsImpossibleDates() {
        XCTAssertNil(LocalDate(iso: "2026-02-30"))
        XCTAssertNil(LocalDate(iso: "2026-13-01"))
        XCTAssertNil(LocalDate(iso: "not a date"))
    }

    func testDaysUntilAndOrdering() {
        let a = LocalDate(iso: "2026-11-25")!, b = LocalDate(iso: "2026-12-24")!
        XCTAssertEqual(a.daysUntil(b), 29)
        XCTAssertTrue(a < b)
        XCTAssertEqual(b.lengthOfMonth, 31)
    }

    func testFixturesAreReadInPlace() {
        XCTAssertNotNil(Fixtures.load("cycle")["version"] as? Int)
    }
}
