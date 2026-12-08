import XCTest
@testable import KiraCore

/// The Budget page's Summary and tree against fixtures/money.json `budgetPage`
/// (port of BudgetPageFixtureTest.kt).
final class BudgetPageFixtureTests: XCTestCase {
    struct Forecast: Decodable { let amount: Double }
    struct Plan: Decodable {
        let actualIncome, forecastIncome, totalSpent, totalBudgeted, unbudgeted, overBudget: Double
    }
    struct Left: Decodable { let actual: Double; let forecast: Double }
    struct Modes: Decodable { let withIncome, noIncome, noIncomeNoForecast: String }
    struct Line: Decodable { let id: String; let budget: Double; let spent: Double }
    struct Group: Decodable {
        let id: String; let budget: Double; let spent: Double; let budgetedSpent: Double
        let items: [Line]; let usedUp: [String]
    }
    struct Root: Decodable { let id: String; let budget: Double; let spent: Double; let groups: [Group] }
    struct Expect: Decodable {
        let plan: Plan; let leftToBudget: Left; let defaultMode: Modes; let tree: [Root]; let largestRoot: String?
    }
    struct Section: Decodable {
        let categories: [KiraCore.Category]; let activeIds: [String]; let transactions: [Transaction]
        let forecast: [Forecast]; let expect: Expect
    }
    struct Cycle: Decodable { let start: String; let end: String }
    struct Scenario: Decodable { let cycle: Cycle; let categories: [KiraCore.Category]; let transactions: [Transaction] }

    let s = Fixtures.decode(Scenario.self, "money", at: ["scenario"])
    let fx = Fixtures.decode(Section.self, "money", at: ["budgetPage"])
    var range: CycleRange { CycleRange(start: LocalDate(iso: s.cycle.start)!, end: LocalDate(iso: s.cycle.end)!) }
    var all: [KiraCore.Category] { s.categories + fx.categories }
    var active: [KiraCore.Category] { all.filter { fx.activeIds.contains($0.id) } }
    var txs: [Transaction] { s.transactions + fx.transactions }
    var forecast: [Double] { fx.forecast.map(\.amount) }

    func near(_ want: Double, _ got: Double, _ what: String) {
        XCTAssertLessThan(abs(want - got), 0.005, "\(what): got \(got), fixture \(want)")
    }

    func testActiveCategoriesMatchTheFixtures() {
        XCTAssertEqual(active.map(\.id), fx.activeIds)
    }

    func testTheSummaryAddsUpAsTheWebs() {
        let p = budgetPlan(all, active, txs, range, forecast: forecast)
        let w = fx.expect.plan
        near(w.actualIncome, p.actualIncome, "actualIncome")
        near(w.forecastIncome, p.forecastIncome, "forecastIncome")
        near(w.totalSpent, p.totalSpent, "totalSpent")
        near(w.totalBudgeted, p.totalBudgeted, "totalBudgeted")
        near(w.unbudgeted, p.unbudgeted, "unbudgeted")
        near(w.overBudget, p.overBudget, "overBudget")
        near(fx.expect.leftToBudget.actual, leftToBudget(p, income: p.actualIncome), "left (actual)")
        near(fx.expect.leftToBudget.forecast, leftToBudget(p, income: p.forecastIncome), "left (forecast)")
    }

    func testTheIncomeModeDefaultsAsTheWebs() {
        let m = fx.expect.defaultMode
        let noIncome = txs.filter { $0.type != .income }
        XCTAssertEqual(defaultIncomeMode(budgetPlan(all, active, txs, range, forecast: forecast), forecastCount: forecast.count).rawValue, m.withIncome)
        XCTAssertEqual(defaultIncomeMode(budgetPlan(all, active, noIncome, range, forecast: forecast), forecastCount: forecast.count).rawValue, m.noIncome)
        XCTAssertEqual(defaultIncomeMode(budgetPlan(all, active, noIncome, range, forecast: []), forecastCount: 0).rawValue, m.noIncomeNoForecast)
    }

    func testTheTreeIsTheWebsRowForRow() {
        let got = budgetTree(all, active, txs, range)
        let want = fx.expect.tree
        XCTAssertEqual(got.map(\.id), want.map(\.id))
        for (w, g) in zip(want, got) {
            near(w.budget, g.budget, "\(w.id) budget"); near(w.spent, g.spent, "\(w.id) spent")
            XCTAssertEqual(g.groups.map(\.id), w.groups.map(\.id), w.id)
            for (wg, gg) in zip(w.groups, g.groups) {
                near(wg.budget, gg.budget, "\(wg.id) budget"); near(wg.spent, gg.spent, "\(wg.id) spent")
                near(wg.budgetedSpent, gg.budgetedSpent, "\(wg.id) budgetedSpent")
                XCTAssertEqual(gg.items.map(\.id), wg.items.map(\.id), wg.id)
                XCTAssertEqual(gg.usedUp, wg.usedUp, wg.id)
                for (wi, gi) in zip(wg.items, gg.items) {
                    near(wi.budget, gi.budget, "\(wi.id) budget"); near(wi.spent, gi.spent, "\(wi.id) spent")
                }
            }
        }
        XCTAssertEqual(largestRoot(got), fx.expect.largestRoot)
    }
}
