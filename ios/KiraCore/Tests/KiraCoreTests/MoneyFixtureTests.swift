import XCTest
@testable import KiraCore

/// Income, budget and due dates against `fixtures/money.json`, as
/// `MoneyFixtureTest.kt` checks the Kotlin port.
final class MoneyFixtureTests: XCTestCase {
    struct Range: Decodable { let start: String; let end: String
        var cycle: CycleRange { CycleRange(start: LocalDate(iso: start)!, end: LocalDate(iso: end)!) } }
    struct Scenario: Decodable { let cycle: Range; let today: String; let categories: [KiraCore.Category]; let transactions: [Transaction] }
    struct ShareExpect: Decodable { let own: Double; let others: Double; let isOwnExpense: Bool; let isSplit: Bool }
    struct ShareCase: Decodable { let name: String; let why: String; let tx: Transaction; let expect: ShareExpect }
    struct Breakdown: Decodable { let borrowed: Double; let withdrawn: Double; let total: Double }
    struct Held: Decodable { let held: Double; let paid: Double; let left: Double }
    struct IncomeExpect: Decodable {
        let earned: Double, gifts: Double, nonIncomeInflow: Double
        let breakdown: Breakdown, heldForOthers: Held
        let sourceOfUntagged: IncomeSource
        let countedAsIncome: [String], countedAsNonIncome: [String], countedAsOwnSpending: [String]
        let totalOwnSpending: Double
    }
    struct IncomeTotals: Decodable { let expect: IncomeExpect }
    struct WeekdayExpect: Decodable { let everyDay: Int, monToFri: Int, weekendsOnly: Int, none: Int }
    struct WeekdayCounts: Decodable { let expect: WeekdayExpect }
    struct BudgetExpect: Decodable { let effectiveBudget: Double; let dailyDays: Int }
    struct BudgetCase: Decodable { let name: String; let why: String; let categoryId: String; let range: Range?; let expect: BudgetExpect }
    struct SubtreeCase: Decodable { let rootId: String; let expect: [String] }
    struct ImpactExpect: Decodable { let categoryName: String; let budget: Double; let spent: Double; let projected: Double }
    struct ImpactCase: Decodable { let name: String; let why: String; let categoryId: String; let amount: Double; let excludeTransactionId: String?; let expect: ImpactExpect? }
    struct DueDateCase: Decodable { let name: String; let why: String; let dueDay: Int; let range: Range; let expect: String? }
    struct BillExpect: Decodable { let categoryId: String; let state: String; let paid: Double; let expected: Double?; let outstanding: Double?; let date: String; let daysAway: Int }
    struct DueThisCycleFx: Decodable { let expect: [BillExpect]; let outstandingBeforePayday: Double }
    struct SplitBillExpect: Decodable { let amount: Double; let yourShare: Double; let creditedToTheBill: Double?; let stillOutstanding: Double?; let billState: String?; let countedAgainstTheBudget: Double? }
    struct SplitBillNote: Decodable { let transactionId: String; let expect: SplitBillExpect }
    struct DebtCase: Decodable { let name: String; let why: String; let debt: DebtDue; let expect: Double }
    struct Fixture: Decodable {
        let scenario: Scenario, shares: [ShareCase], incomeTotals: IncomeTotals, weekdayCounts: WeekdayCounts
        let budgets: [BudgetCase], subtrees: [SubtreeCase], impacts: [ImpactCase], dueDates: [DueDateCase]
        let dueThisCycle: DueThisCycleFx, splitBillNote: SplitBillNote, debts: [DebtCase]
    }

    lazy var fx: Fixture = Fixtures.decode(Fixture.self, "money", at: [])
    var categories: [KiraCore.Category] { fx.scenario.categories }
    var transactions: [Transaction] { fx.scenario.transactions }
    var cycle: CycleRange { fx.scenario.cycle.cycle }
    var today: LocalDate { LocalDate(iso: fx.scenario.today)! }

    func money(_ expected: Double, _ actual: Double, _ what: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertLessThan(abs(expected - actual), 0.005, "\(what): got \(actual), fixture says \(expected)", file: file, line: line)
    }

    func testTheFixtureFileWasActuallyLoaded() {
        XCTAssertGreaterThanOrEqual(fx.shares.count, 11)
        XCTAssertGreaterThanOrEqual(fx.impacts.count, 6)
        XCTAssertGreaterThanOrEqual(transactions.count, 14)
        XCTAssertGreaterThanOrEqual(categories.count, 9)
    }

    func testEveryShareCaseReproducesExactly() {
        for c in fx.shares {
            money(c.expect.own, ownShare(c.tx), "[\(c.name)] own")
            money(c.expect.others, othersShare(c.tx), "[\(c.name)] others")
            XCTAssertEqual(c.expect.isOwnExpense, isOwnExpense(c.tx), "[\(c.name)] isOwnExpense")
            XCTAssertEqual(c.expect.isSplit, isSplitExpense(c.tx), "[\(c.name)] isSplit")
        }
    }

    func testIncomeTotalsReproduceExactly() {
        let e = fx.incomeTotals.expect
        money(e.earned, sumEarnedIncome(transactions), "earned")
        money(e.gifts, sumGiftIncome(transactions), "gifts")
        money(e.nonIncomeInflow, sumNonIncomeInflow(transactions), "nonIncomeInflow")
        let b = nonIncomeInflowBreakdown(transactions)
        money(e.breakdown.borrowed, b.borrowed, "borrowed")
        money(e.breakdown.withdrawn, b.withdrawn, "withdrawn")
        money(e.breakdown.total, b.total, "breakdown total")
        let h = heldForOthersBalance(transactions)
        money(e.heldForOthers.held, h.held, "held")
        money(e.heldForOthers.paid, h.paid, "paid for others")
        money(e.heldForOthers.left, h.left, "still holding")
        XCTAssertEqual(e.sourceOfUntagged, incomeSourceOf(transactions.first { $0.id == "i7" }!))
        XCTAssertEqual(e.countedAsIncome, transactions.filter(isEarnedIncome).map(\.id))
        XCTAssertEqual(e.countedAsNonIncome, transactions.filter(isNonIncomeInflow).map(\.id))
        XCTAssertEqual(e.countedAsOwnSpending, transactions.filter(isOwnExpense).map(\.id))
        money(e.totalOwnSpending, transactions.reduce(0) { $0 + ownShare($1) }, "total own spending")
    }

    func testWeekdayCountsReproduceExactly() {
        let e = fx.weekdayCounts.expect
        XCTAssertEqual(e.everyDay, countWeekdays([0, 1, 2, 3, 4, 5, 6], cycle))
        XCTAssertEqual(e.monToFri, countWeekdays([1, 2, 3, 4, 5], cycle))
        XCTAssertEqual(e.weekendsOnly, countWeekdays([0, 6], cycle))
        XCTAssertEqual(e.none, countWeekdays([], cycle))
    }

    func testEveryBudgetCaseReproducesExactly() {
        for c in fx.budgets {
            let cat = categories.first { $0.id == c.categoryId }!
            money(c.expect.effectiveBudget, effectiveCatBudget(cat, c.range?.cycle), "[\(c.name)] effectiveBudget")
            XCTAssertEqual(c.expect.dailyDays, dailyBudgetDays(cat, c.range?.cycle), "[\(c.name)] dailyDays")
        }
    }

    func testEverySubtreeReproducesExactly() {
        for s in fx.subtrees {
            XCTAssertEqual(s.expect, categorySubtreeIds(categories, rootId: s.rootId).sorted(), "subtree of \(s.rootId)")
        }
    }

    func testEveryBudgetImpactReproducesExactly() {
        for c in fx.impacts {
            let got = computeBudgetImpact(categories: categories, transactions: transactions, categoryId: c.categoryId,
                                          amount: c.amount, cycleStartStr: fx.scenario.cycle.start,
                                          cycleEndStr: fx.scenario.cycle.end, excludeTransactionId: c.excludeTransactionId)
            guard let want = c.expect else { XCTAssertNil(got, "[\(c.name)]"); continue }
            guard let got else { XCTFail("[\(c.name)] expected an impact"); continue }
            XCTAssertEqual(want.categoryName, got.categoryName)
            money(want.budget, got.budget, "[\(c.name)] budget")
            money(want.spent, got.spent, "[\(c.name)] spent")
            money(want.projected, got.projected, "[\(c.name)] projected")
        }
    }

    func testEveryDueDateResolvesExactly() {
        for c in fx.dueDates {
            let r = c.range.cycle
            XCTAssertEqual(c.expect, dueDateInCycle(c.dueDay, start: r.start, end: r.end)?.description, "[\(c.name)]")
        }
    }

    func testBillsDueThisCycleReproduceExactly() {
        let due = dueThisCycle(categories, cycleTransactions: transactions, start: cycle.start, end: cycle.end, today: today)
        XCTAssertEqual(fx.dueThisCycle.expect.count, due.count)
        for (got, want) in zip(due, fx.dueThisCycle.expect) {
            XCTAssertEqual(want.categoryId, got.category.id, "bill order or identity")
            XCTAssertEqual(want.state, got.state.rawValue, "[\(want.categoryId)] state")
            money(want.paid, got.paid, "[\(want.categoryId)] paid")
            XCTAssertEqual(want.expected, got.expected)
            XCTAssertEqual(want.outstanding, got.outstanding)
            XCTAssertEqual(want.date, got.date.description)
            XCTAssertEqual(want.daysAway, got.daysAway)
        }
        money(fx.dueThisCycle.outstandingBeforePayday, outstandingBeforePayday(due), "outstandingBeforePayday")
    }

    func testABillSettledWithSomeoneElsesMoneyCountsOnlyYourShare() {
        let e = fx.splitBillNote.expect
        let due = dueThisCycle(categories, cycleTransactions: transactions, start: cycle.start, end: cycle.end, today: today)
        let bill = due.first { $0.category.id == "insurance" }!
        let tx = transactions.first { $0.id == fx.splitBillNote.transactionId }!
        money(e.amount, tx.amount, "amount")
        money(e.yourShare, ownShare(tx), "your share")
        money(e.creditedToTheBill!, bill.paid, "credited")
        money(e.stillOutstanding!, bill.outstanding!, "outstanding")
        XCTAssertEqual(e.billState, bill.state.rawValue)
        let spent = computeBudgetImpact(categories: categories, transactions: transactions, categoryId: "insurance", amount: 0,
                                        cycleStartStr: fx.scenario.cycle.start, cycleEndStr: fx.scenario.cycle.end)!.spent
        money(e.countedAgainstTheBudget!, spent, "counted against the budget")
    }

    func testEveryDebtInstalmentReproducesExactly() {
        for c in fx.debts { money(c.expect, amountDueNow(c.debt), "[\(c.name)]") }
    }

    // Invariants

    private func javaRound(_ x: Double) -> Double { (x + 0.5).rounded(.down) }

    private func syntheticExpenses() -> [Transaction] {
        var s: Int64 = 7
        func rand() -> Double { s = (s &* 1_103_515_245 &+ 12345) % 2_147_483_648; return Double(s) / 2_147_483_648.0 }
        return (0..<2000).map { i in
            let amount = javaRound(rand() * 50000.0) / 100.0
            switch i % 4 {
            case 0: return Transaction(id: "e\(i)", amount: amount)
            case 1: return Transaction(id: "e\(i)", amount: amount, forOthers: true)
            case 2: return Transaction(id: "e\(i)", amount: amount, othersAmount: javaRound(rand() * amount * 100.0) / 100.0)
            default: return Transaction(id: "e\(i)", amount: amount, othersAmount: javaRound((rand() * 2 - 0.5) * amount * 1000.0) / 1000.0)
            }
        }
    }

    func testYourShareAndTheirShareAlwaysAddBackToTheAmount() {
        for tx in syntheticExpenses() {
            let own = ownShare(tx), others = othersShare(tx)
            XCTAssertGreaterThanOrEqual(own, 0); XCTAssertGreaterThanOrEqual(others, 0)
            XCTAssertLessThanOrEqual(own, tx.amount + 0.005)
            XCTAssertLessThan(abs(own + others - tx.amount), 0.005)
        }
    }

    func testSharesAreWholeSen() {
        for tx in syntheticExpenses() {
            for v in [ownShare(tx), othersShare(tx)] { XCTAssertLessThan(abs(v * 100 - javaRound(v * 100)), 1e-6, "\(v)") }
        }
    }

    func testIncomeAndTransfersContributeNoShare() {
        for type in [TxType.income, .transfer] {
            let tx = Transaction(id: "z", type: type, amount: 123.45, forOthers: true, othersAmount: 50)
            XCTAssertEqual(ownShare(tx), 0); XCTAssertEqual(othersShare(tx), 0); XCTAssertFalse(isOwnExpense(tx))
        }
    }

    func testWeekdaySubsetsPartitionTheCyclesDays() {
        let total = countWeekdays(ALL_WEEKDAYS, cycle)
        XCTAssertEqual(total, cycle.start.daysUntil(cycle.end) + 1)
        for (a, b) in [([1, 2, 3, 4, 5], [0, 6]), ([0], [1, 2, 3, 4, 5, 6]), ([0, 1, 2], [3, 4, 5, 6])] {
            XCTAssertEqual(total, countWeekdays(a, cycle) + countWeekdays(b, cycle))
        }
    }

    func testBillsAreInsideTheCycleAndSortedSoonestFirst() {
        let due = dueThisCycle(categories, cycleTransactions: transactions, start: cycle.start, end: cycle.end, today: today)
        for s in due { XCTAssertTrue(s.date >= cycle.start && s.date <= cycle.end) }
        for i in 1..<due.count { XCTAssertFalse(due[i - 1].date > due[i].date) }
    }

    func testSpendingOutsideTheCycleNeverCounts() {
        let outside = [Transaction(id: "before", amount: 500, date: "2026-03-24", categoryId: "celcom"),
                       Transaction(id: "after", amount: 500, date: "2026-04-25", categoryId: "celcom")]
        func spent(_ txs: [Transaction]) -> Double {
            computeBudgetImpact(categories: categories, transactions: txs, categoryId: "celcom", amount: 0,
                                cycleStartStr: fx.scenario.cycle.start, cycleEndStr: fx.scenario.cycle.end)!.spent
        }
        money(spent(transactions), spent(transactions + outside), "outside the cycle")
    }

    func testADebtNeverAsksForMoreThanIsLeft() {
        for amount in [0.0, 0.5, 150, 400, 12000] {
            for inst in [nil, 0.0, 1, 400, 99999] as [Double?] {
                let asked = amountDueNow(DebtDue(amount: amount, installmentAmount: inst))
                XCTAssertLessThanOrEqual(asked, amount + 1e-9); XCTAssertGreaterThanOrEqual(asked, 0)
            }
        }
    }
}
