import XCTest
@testable import KiraCore

/// Budget's and Home's headline against fixtures/money.json `budgetHeadline`
/// (port of BudgetHeadlineFixtureTest.kt).
final class BudgetHeadlineFixtureTests: XCTestCase {
    struct Item: Decodable { let id: String; let budget: Double; let spent: Double }
    struct Expect: Decodable, Equatable { let state: String; let lead: String; let others: Int; let rest: [String] }
    struct Case: Decodable { let name: String; let items: [Item]; let expect: Expect? }
    struct Section: Decodable { let items: [Item]; let expect: Expect?; let cases: [Case] }
    struct Cycle: Decodable { let start: String; let end: String }
    struct Scenario: Decodable { let cycle: Cycle; let categories: [KiraCore.Category]; let transactions: [Transaction] }

    func wire(_ h: BudgetHeadline?) -> Expect? { h.map { Expect(state: $0.state.rawValue, lead: $0.lead.id, others: $0.others, rest: $0.rest.map(\.id)) } }

    func testItemsAreTheScenariosBudgetsAgainstOwnSpending() {
        let s = Fixtures.decode(Scenario.self, "money", at: ["scenario"])
        let section = Fixtures.decode(Section.self, "money", at: ["budgetHeadline"])
        let range = CycleRange(start: LocalDate(iso: s.cycle.start)!, end: LocalDate(iso: s.cycle.end)!)
        let got = budgetItems(s.categories, s.transactions, range)
        XCTAssertEqual(got.map(\.id), section.items.map(\.id))
        for (w, g) in zip(section.items, got) {
            XCTAssertLessThan(abs(w.budget - g.budget), 0.005, "\(w.id) budget")
            XCTAssertLessThan(abs(w.spent - g.spent), 0.005, "\(w.id) spent")
        }
        XCTAssertEqual(wire(budgetHeadline(got)), section.expect)
    }

    func testTheHeadlinePicksTheWebsLead() {
        for c in Fixtures.decode(Section.self, "money", at: ["budgetHeadline"]).cases {
            let got = budgetHeadline(c.items.map { BudgetItem(id: $0.id, name: $0.id, budget: $0.budget, spent: $0.spent) })
            XCTAssertEqual(wire(got), c.expect, c.name)
        }
    }
}
