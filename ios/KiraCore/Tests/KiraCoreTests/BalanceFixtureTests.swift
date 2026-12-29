import XCTest
@testable import KiraCore

/// Balance effects, activity lines, validation and the list, held to
/// `fixtures/balance.json` (port of BalanceFixtureTest.kt). If these fail,
/// the clients would write different balances for the same save.
final class BalanceFixtureTests: XCTestCase {
    struct SaveExpect: Decodable { let save: [String: Double]; let delete: [String: Double] }
    struct SaveCase: Decodable { let name: String; let tx: Transaction; let expect: SaveExpect }
    struct EditCase: Decodable { let name: String; let before: Transaction; let after: Transaction; let expect: [String: Double] }
    struct KnownCase: Decodable { let effect: [String: Double]; let known: [String]; let expect: [String: Double] }
    struct PathCase: Decodable { let categoryId: String?; let expect: String }
    struct One: Decodable { let tx: Transaction; let expect: String }
    struct Two: Decodable { let before: Transaction; let after: Transaction; let expect: String }
    struct Activity: Decodable { let added: One; let addedWithoutCategory: One; let editedAmount: Two; let editedSameAmount: Two; let deleted: One }
    struct Draft: Decodable {
        let type: TxType; let amount: String; let date: String; let accountId: String; let toAccountId: String
        let l1Id: String?; let l2Id: String?; let l3Id: String?; let l2Count: Int; let l3Count: Int
        let whose: String; let othersPart: String
        var draft: TransactionDraft {
            TransactionDraft(type: type, amount: amount, date: date, accountId: accountId, toAccountId: toAccountId,
                             l1Id: l1Id, l2Id: l2Id, l3Id: l3Id, l2Count: l2Count, l3Count: l3Count,
                             whose: Whose(rawValue: whose)!, othersPart: othersPart)
        }
    }
    struct ValidationCase: Decodable { let name: String; let draft: Draft; let expect: String? }
    struct AmountCase: Decodable { let value: String; let accepted: Bool }
    struct MoneyCase: Decodable { let n: Double; let expect: String }
    struct ShortCase: Decodable { let current: Double; let projected: Double; let short: Bool }
    struct Short: Decodable { let cases: [ShortCase] }
    struct Group: Decodable, Equatable { let date: String; let ids: [String]; let net: Double; let netLabel: String }
    struct Row: Decodable, Equatable { let id: String; let title: String; let subtitle: String; let amount: String }
    struct SummaryTx: Decodable { let type: TxType; let amount: Double }
    struct SummaryCase: Decodable { let transactions: [SummaryTx]; let expect: String }
    struct RelativeDayCase: Decodable { let date: String; let today: String; let expect: String? }
    struct ItemSummaryExpect: Decodable, Equatable { let count: Int; let total: Double; let average: Double; let label: String }
    struct ItemSummaryCase: Decodable { let transactions: [Transaction]; let expect: ItemSummaryExpect? }
    struct Added: Decodable { let id: String; let createdMs: Int64? }
    struct LastAddedCase: Decodable { let transactions: [Added]; let expect: String? }
    struct RepeatedNotesCase: Decodable { let transactions: [Transaction]; let type: TxType; let categoryId: String?; let source: IncomeSource?; let typed: String; let expect: [String] }
    struct ListCase: Decodable {
        let accounts: [String: String]; let transactions: [Transaction]; let sortedIds: [String]
        let groups: [Group]; let rows: [Row]; let summary: String; let summaries: [SummaryCase]
        let relativeDays: [RelativeDayCase]; let itemSummaries: [ItemSummaryCase]; let lastAdded: [LastAddedCase]
        let repeatedNotes: [RepeatedNotesCase]
    }
    struct TotalCase: Decodable { let balances: [Double]; let expect: Double }
    struct AccountsTotal: Decodable { let cases: [TotalCase] }
    struct TypedBalance: Decodable { let type: String; let balance: Double }
    struct Share: Decodable { let type: String; let total: Double }
    struct BreakdownCase: Decodable { let accounts: [TypedBalance]; let expect: [Share] }
    struct TypeBreakdown: Decodable { let cases: [BreakdownCase] }
    struct SideCase: Decodable, Equatable { let direction: DebtDirection; let total: Double; let people: String }
    struct DebtSummaryCase: Decodable, Equatable { let lead: SideCase; let other: SideCase? }
    struct GroupCase: Decodable, Equatable { let key: String; let displayName: String; let ids: [String] }
    struct DebtCase: Decodable { let debts: [DueDebt]; let summary: DebtSummaryCase?; let open: [GroupCase]; let settled: [GroupCase] }
    struct PaymentsLeftCase: Decodable { let amount: Double; let installmentAmount: Double?; let expect: Int? }
    struct DebtsFixture: Decodable { let cases: [DebtCase]; let paymentsLeft: [PaymentsLeftCase] }
    struct SenCase: Decodable { let n: Double; let expect: Double }
    struct Fixture: Decodable {
        let save: [SaveCase]; let edit: [EditCase]; let onlyKnownAccounts: KnownCase
        let validation: [ValidationCase]; let amountInput: [AmountCase]; let short: Short; let roundToSen: [SenCase]
        let money: [MoneyCase]; let list: ListCase; let accountsTotal: AccountsTotal; let typeBreakdown: TypeBreakdown; let debts: DebtsFixture
        let categories: [KiraCore.Category]; let categoryPath: [PathCase]; let activity: Activity
    }

    lazy var fixture: Fixture = try! Fixtures.decode(Fixture.self, "balance", at: [])

    /// The effect as a dictionary, failing on a repeated account.
    func dict(_ e: BalanceEffect, file: StaticString = #filePath, line: UInt = #line) -> [String: Double] {
        XCTAssertEqual(Set(e.map(\.0)).count, e.count, "an account appears twice", file: file, line: line)
        return Dictionary(e, uniquingKeysWith: { a, _ in a })
    }

    func testSaveAndDeleteEffectsMatchTheWeb() {
        for c in fixture.save {
            XCTAssertEqual(dict(balanceEffect(c.tx)), c.expect.save, c.name)
            XCTAssertEqual(dict(deleteBalanceEffect(c.tx)), c.expect.delete, c.name)
        }
    }

    func testEditEffectsMatchTheWeb() {
        for c in fixture.edit { XCTAssertEqual(dict(editBalanceEffect(c.before, c.after)), c.expect, c.name) }
    }

    /// Review Focus 4: an account deleted elsewhere must not fail the batch.
    func testEffectsOnUnknownAccountsAreDropped() {
        let c = fixture.onlyKnownAccounts
        let effect: BalanceEffect = c.effect.sorted { $0.key < $1.key }.map { ($0.key, $0.value) }
        XCTAssertEqual(dict(onlyKnownAccounts(effect, c.known)), c.expect)
    }

    func testCategoryPathsMatchTheWeb() {
        for c in fixture.categoryPath {
            XCTAssertEqual(categoryPath(c.categoryId, fixture.categories), c.expect, "\(String(describing: c.categoryId))")
        }
    }

    func testActivityLinesMatchTheWeb() {
        let a = fixture.activity, cats = fixture.categories
        XCTAssertEqual(addedActivity(a.added.tx, cats), a.added.expect)
        XCTAssertEqual(addedActivity(a.addedWithoutCategory.tx, cats), a.addedWithoutCategory.expect)
        XCTAssertEqual(editedActivity(a.editedAmount.before, a.editedAmount.after, cats), a.editedAmount.expect)
        XCTAssertEqual(editedActivity(a.editedSameAmount.before, a.editedSameAmount.after, cats), a.editedSameAmount.expect)
        XCTAssertEqual(deletedActivity(a.deleted.tx, cats), a.deleted.expect)
    }

    func testFormValidationMatchesTheWeb() {
        for c in fixture.validation { XCTAssertEqual(validateTransactionDraft(c.draft.draft), c.expect, c.name) }
    }

    func testTheAmountFieldAcceptsWhatTheWebAccepts() {
        for c in fixture.amountInput { XCTAssertEqual(isAmountInput(c.value), c.accepted, "\"\(c.value)\"") }
    }

    func testStoredBalanceReadToTheSen() {
        for c in fixture.roundToSen { XCTAssertEqual(roundToSen(c.n), c.expect, "\(c.n)") }
    }

    func testAnAccountIsShortOnlyWhenThisSavePushesItBelowZero() {
        for c in fixture.short.cases { XCTAssertEqual(leavesShort(c.current, c.projected), c.short, "\(c.current) -> \(c.projected)") }
    }

    func testRinggitPrintExactlyAsTheWebPrintsThem() {
        for c in fixture.money { XCTAssertEqual(formatRinggit(c.n), c.expect, "\(c.n)") }
    }

    func testTheListSortsGroupsAndWordsRowsAsTheWebDoes() {
        let l = fixture.list
        let sorted = sortTransactions(l.transactions)
        XCTAssertEqual(sorted.map(\.id), l.sortedIds)
        XCTAssertEqual(groupByDate(sorted).map { g in
            Group(date: g.date, ids: g.transactions.map(\.id), net: dayNet(g.transactions), netLabel: dayNetLabel(dayNet(g.transactions)))
        }, l.groups)
        let cats = Dictionary(uniqueKeysWithValues: fixture.categories.map { ($0.id, $0) })
        XCTAssertEqual(sorted.map { t in
            Row(id: t.id, title: txRowTitle(t, cats), subtitle: txRowSubtitle(t) { l.accounts[$0] }, amount: txRowAmount(t))
        }, l.rows)
    }

    func testTheSplitByAccountTypeIsTheWebs() {
        for c in fixture.typeBreakdown.cases {
            let got = accountTypeBreakdown(c.accounts.map { ($0.type, $0.balance) })
            XCTAssertEqual(got.map(\.type), c.expect.map(\.type), "\(c.accounts)")
            XCTAssertEqual(got.map(\.total), c.expect.map(\.total), "\(c.accounts)")
        }
    }

    func testTheAccountsTotalIsTheWebsDouble() {
        for c in fixture.accountsTotal.cases { XCTAssertEqual(accountsTotal(c.balances), c.expect, "\(c.balances)") }
    }

    func testTheLineOverTheListReadsAsTheWebs() {
        let l = fixture.list
        XCTAssertEqual(listSummary(sortTransactions(l.transactions)), l.summary)
        for c in l.summaries {
            let txs = c.transactions.map { Transaction(type: $0.type, amount: $0.amount, date: "2026-12-03", accountId: "a") }
            XCTAssertEqual(listSummary(txs), c.expect)
        }
    }

    func testDayHeadingsSayTodayAndYesterdayAsTheWebDoes() {
        for c in fixture.list.relativeDays {
            XCTAssertEqual(relativeDay(c.date, today: c.today), c.expect, "\(c.date) on \(c.today)")
        }
    }

    func testTheHeadlineOfAFilteredListMatchesTheWebs() {
        for (i, c) in fixture.list.itemSummaries.enumerated() {
            let got = itemSummary(c.transactions).map {
                ItemSummaryExpect(count: $0.count, total: $0.total, average: $0.average, label: $0.label)
            }
            XCTAssertEqual(got, c.expect, "case \(i)")
        }
    }

    func testLastAddedIsTheNewestSaveAndTheFirstWinsATie() {
        for (i, c) in fixture.list.lastAdded.enumerated() {
            XCTAssertEqual(lastAdded(c.transactions, createdMs: \.createdMs)?.id, c.expect, "case \(i)")
        }
    }

    func testDebtsLeadWithWhatYouOweAndGroupByPersonAsTheWebDoes() {
        XCTAssertEqual(fixture.debts.cases.count, 7)
        for (i, c) in fixture.debts.cases.enumerated() {
            let got = debtSummary(c.debts).map { s in
                DebtSummaryCase(lead: SideCase(direction: s.lead.direction, total: s.lead.total, people: s.lead.people),
                                other: s.other.map { SideCase(direction: $0.direction, total: $0.total, people: $0.people) })
            }
            XCTAssertEqual(got, c.summary, "case \(i)")
            func groups(_ settled: Bool) -> [GroupCase] {
                groupDebts(c.debts, settled: settled).map { GroupCase(key: $0.key, displayName: $0.displayName, ids: $0.debts.map(\.id)) }
            }
            XCTAssertEqual(groups(false), c.open, "open, case \(i)")
            XCTAssertEqual(groups(true), c.settled, "settled, case \(i)")
        }
    }

    func testPaymentsLeftComeFromWhatIsStillOwing() {
        XCTAssertEqual(fixture.debts.paymentsLeft.count, 9)
        for c in fixture.debts.paymentsLeft {
            XCTAssertEqual(paymentsLeft(amount: c.amount, installmentAmount: c.installmentAmount), c.expect, "\(c)")
        }
    }

    func testRepeatedNotesAreOfferedAsTheWebOffersThem() {
        XCTAssertFalse(fixture.list.repeatedNotes.isEmpty)
        for (i, c) in fixture.list.repeatedNotes.enumerated() {
            XCTAssertEqual(repeatedNotes(c.transactions, type: c.type, categoryId: c.categoryId, source: c.source, typed: c.typed), c.expect, "case \(i)")
        }
    }

    func testProjectedBalanceIsCurrentPlusTheEffectToTheSen() {
        XCTAssertEqual(projectedBalance(10.1, [("a", -0.2)], "a"), 9.9)
        XCTAssertEqual(projectedBalance(10, [("b", 5)], "a"), 10)
    }

    /// JavaScript's toFixed(2): an exact binary tie goes up, and 1.005 (binary
    /// 1.00499...) goes down. printf would round the tie to even.
    func testToFixedRoundsTheExactBinaryValueHalfUp() {
        XCTAssertEqual(toFixed2(0.125), "0.13")
        XCTAssertEqual(toFixed2(1.005), "1.00")
        XCTAssertEqual(toFixed2(12), "12.00")
        XCTAssertEqual(toFixed2(1234567.5), "1234567.50")
    }

    // ── Invariants ────────────────────────────────────────────────────────

    var allTxs: [Transaction] { fixture.save.map(\.tx) + fixture.edit.flatMap { [$0.before, $0.after] } }

    func testATransferWithBothEndsCreatesOrDestroysNoMoney() {
        for t in allTxs where t.type == .transfer && t.toAccountId != nil {
            XCTAssertEqual((balanceEffect(t).reduce(0) { $0 + $1.1 } * 100).rounded(), 0)
        }
    }

    func testDeletingIsTheExactReverseOfSaving() {
        for t in allTxs { XCTAssertEqual(dict(deleteBalanceEffect(t)), dict(balanceEffect(t)).mapValues { -$0 }) }
    }

    func testAnEditToItselfMovesNothing() {
        for t in allTxs { XCTAssertTrue(editBalanceEffect(t, t).isEmpty) }
    }
}
