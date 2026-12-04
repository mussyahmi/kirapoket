import XCTest
@testable import KiraCore

/// Home's "Due before payday" against fixtures/money.json `dueBeforePayday`
/// (port of DueBeforePaydayFixtureTest.kt).
final class DueBeforePaydayFixtureTests: XCTestCase {
    struct Range: Decodable { let start: String; let end: String }
    struct Scenario: Decodable { let cycle: Range; let today: String; let categories: [KiraCore.Category]; let transactions: [Transaction] }
    struct Row: Decodable {
        let key: String; let categoryId: String?; let debtIds: [String]?; let name: String; let amount: Double?
        let date: String; let daysAway: Int; let overdue: Bool; let detail: String
    }
    struct Expect: Decodable { let rows: [Row]; let total: Double; let noAmountCount: Int }
    struct Section: Decodable { let debts: [DueDebt]; let expect: Expect }

    func testTheCardListsTheWebsRowsInItsOrderWordedAsItWordsThem() {
        let sc = Fixtures.decode(Scenario.self, "money", at: ["scenario"])
        let section = Fixtures.decode(Section.self, "money", at: ["dueBeforePayday"])
        let bills = dueThisCycle(sc.categories, cycleTransactions: sc.transactions,
                                 start: LocalDate(iso: sc.cycle.start)!, end: LocalDate(iso: sc.cycle.end)!,
                                 today: LocalDate(iso: sc.today)!)
        let got = dueBeforePayday(bills: bills, debts: section.debts, today: sc.today, cycleEnd: sc.cycle.end)
        let want = section.expect

        XCTAssertEqual(got.rows.map(\.key), want.rows.map(\.key), "row order")
        for (w, g) in zip(want.rows, got.rows) {
            XCTAssertEqual(g.name, w.name, w.key)
            XCTAssertEqual(g.detail, w.detail, w.key)
            XCTAssertEqual(g.date, w.date, w.key)
            XCTAssertEqual(g.daysAway, w.daysAway, w.key)
            XCTAssertEqual(g.overdue, w.overdue, w.key)
            XCTAssertEqual(g.categoryId, w.categoryId, w.key)
            XCTAssertEqual(g.debtIds, w.debtIds, w.key)
            XCTAssertEqual(g.amount == nil, w.amount == nil, "\(w.key): amount present")
            if let wa = w.amount, let ga = g.amount { XCTAssertLessThan(abs(wa - ga), 0.005, w.key) }
        }
        XCTAssertLessThan(abs(want.total - got.total), 0.005, "total")
        XCTAssertEqual(got.noAmountCount, want.noAmountCount)
    }
}
