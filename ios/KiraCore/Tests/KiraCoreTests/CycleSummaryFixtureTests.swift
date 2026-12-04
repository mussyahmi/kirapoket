import XCTest
@testable import KiraCore

/// Home's cycle summary card against fixtures/money.json `summary`
/// (port of CycleSummaryFixtureTest.kt). Strings exact, figures to the sen.
final class CycleSummaryFixtureTests: XCTestCase {
    struct Held: Decodable { let held: Double; let paid: Double; let left: Double }
    struct Figures: Decodable {
        let income: Double; let expenses: Double; let remaining: Double; let borrowed: Double
        let borrowedLabel: String; let gifts: Double; let held: Held
    }
    struct LabelCase: Decodable { let name: String; let sources: [IncomeSource]; let expect: String }
    struct MoneyCase: Decodable { let n: Double; let expect: String }
    struct Meter: Decodable, Equatable { let fill: Double; let spentLabel: String; let leftLabel: String; let over: Bool }
    struct MeterCase: Decodable { let why: String; let spent: Double; let total: Double; let remaining: Double; let expect: Meter? }
    struct Hero: Decodable, Equatable { let up: Bool; let label: String }
    struct HeroCase: Decodable { let remaining: Double; let prev: Double?; let hasPrev: Bool; let expect: Hero? }
    struct DeltaCase: Decodable { let current: Double; let prev: Double?; let direction: String; let showZero: Bool; let expect: WireDelta? }
    struct Line: Decodable, Equatable { let label: String; let amount: String; let overpaid: Bool }
    struct HeldCase: Decodable { let held: Double; let left: Double; let expect: Line? }
    struct Summary: Decodable {
        let figures: Figures; let borrowedLabels: [LabelCase]; let money: [MoneyCase]; let meters: [MeterCase]
        let heroes: [HeroCase]; let deltas: [DeltaCase]; let held: [HeldCase]
    }
    struct Scenario: Decodable { let transactions: [Transaction] }

    lazy var scenario = Fixtures.decode(Scenario.self, "money", at: ["scenario"])
    lazy var s = Fixtures.decode(Summary.self, "money", at: ["summary"])

    func assertMoney(_ expected: Double, _ actual: Double, _ what: String, line: UInt = #line) {
        XCTAssertLessThan(abs(expected - actual), 0.005, "\(what): got \(actual), fixture says \(expected)", line: line)
    }

    func testTheScenariosFiguresMatchTheWebs() {
        let f = cycleFigures(scenario.transactions), e = s.figures
        assertMoney(e.income, f.income, "income")
        assertMoney(e.expenses, f.expenses, "expenses")
        assertMoney(e.remaining, f.remaining, "remaining")
        assertMoney(e.borrowed, f.borrowed, "borrowed")
        XCTAssertEqual(f.borrowedLabel, e.borrowedLabel)
        assertMoney(e.gifts, f.gifts, "gifts")
        assertMoney(e.held.held, f.held.held, "held")
        assertMoney(e.held.paid, f.held.paid, "paid")
        assertMoney(e.held.left, f.held.left, "left")
    }

    func testTheBorrowedLineIsLabelledAsTheWebLabelsIt() {
        for c in s.borrowedLabels {
            let txs = c.sources.enumerated().map { i, src in
                Transaction(id: "b\(i)", type: .income, amount: 100, date: "2026-03-25", accountId: "a", source: src)
            }
            XCTAssertEqual(cycleFigures(txs).borrowedLabel, c.expect, c.name)
        }
    }

    func testTheCardsRinggitRoundTheExactDoubleAsToFixedDoes() {
        for c in s.money { XCTAssertEqual(summaryMoney(c.n), c.expect, "\(c.n)") }
    }

    func testTheMeterReadsAsTheWebs() {
        for c in s.meters {
            let v = spendMeterView(spent: c.spent, total: c.total, remaining: c.remaining)
            XCTAssertEqual(v.map { Meter(fill: $0.fill, spentLabel: $0.spentLabel, leftLabel: $0.leftLabel, over: $0.over) }, c.expect, c.why)
        }
    }

    func testThePillAgainstLastCycleReadsAsTheWebs() {
        for c in s.heroes {
            XCTAssertEqual(heroDelta(remaining: c.remaining, prevRemaining: c.prev, hasPrev: c.hasPrev).map { Hero(up: $0.up, label: $0.label) },
                           c.expect, "\(c)")
        }
    }

    func testTheLineUnderIncomeAndExpensesReadsAsTheWebs() {
        for c in s.deltas {
            let dir: DeltaDirection = c.direction == "income" ? .income : .expense
            XCTAssertEqual(WireDelta(deltaView(c.current, prev: c.prev, direction: dir, showZero: c.showZero)), c.expect, "\(c)")
        }
    }

    func testTheHeldForOthersLineReadsAsTheWebs() {
        for c in s.held {
            XCTAssertEqual(heldLine(held: c.held, left: c.left).map { Line(label: $0.label, amount: $0.amount, overpaid: $0.overpaid) },
                           c.expect, "\(c)")
        }
    }
}

/// A DeltaView as the fixture writes it.
struct WireDelta: Decodable, Equatable {
    var kind: String
    var up: Bool? = nil
    var good: Bool? = nil
    var amount: String? = nil

    init?(_ d: DeltaView?) {
        switch d {
        case nil: return nil
        case .new: kind = "new"
        case .same: kind = "same"
        case let .change(up, good, amount): kind = "change"; self.up = up; self.good = good; self.amount = amount
        }
    }
}
