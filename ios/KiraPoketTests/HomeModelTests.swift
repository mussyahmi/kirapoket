import KiraCore
import XCTest
@testable import KiraPoket

/// Review Focus 1: offline, a refresh must say so and keep what is on screen.
@MainActor
final class HomeModelTests: XCTestCase {
    struct Offline: Error {}

    final class FakeSource: CycleSource, @unchecked Sendable {
        var loads = 0
        var failFrom = Int.max
        let tx = KiraCore.Transaction(id: "t1", type: .expense, amount: 12.5, date: "2026-12-03", accountId: "bank")

        func loadProfile(uid: String) async throws -> Profile {
            loads += 1
            if loads >= failFrom { throw Offline() }
            return Profile(salaryDay: 25, cycleStarts: [:])
        }
        /// What the server holds, read when a load reads it; `hold` pauses
        /// a read after that point, as a slow network would.
        var serverName = "v1"
        var hold = false
        func loadCycle(uid: String, profile: Profile, range: CycleRange) async throws -> CycleData {
            let name = serverName
            while hold { await Task.yield() }
            return CycleData(profile: profile, accounts: [Account(id: "bank", name: "Bank", type: "bank", balance: 100, archived: false, earmarked: false)],
                      categories: [KiraCore.Category(id: "c", name: name, level: 3)], transactions: [tx])
        }
        /// Pauses the rows' reads, which is what a cycle step waits on.
        var holdRows = false
        func loadTransactionsBetween(uid: String, start: String, end: String) async throws -> [KiraCore.Transaction] {
            while holdRows { await Task.yield() }
            return []
        }
        func hasTransactionBefore(uid: String, date: String) async throws -> Bool { false }
        var failDelete = false
        var deleted: [(String, BalanceEffect, String)] = []
        func deleteTransaction(uid: String, id: String, effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
            if failDelete { throw Offline() }
            deleted.append((id, effect, activity))
            return .saved(id: id)
        }
    }

    func model(_ src: FakeSource) -> HomeModel { HomeModel(source: src, today: { LocalDate(iso: "2026-12-04")! }) }

    func testAFailedRefreshKeepsTheDataReportsAndStopsRefreshing() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        XCTAssertEqual(m.state.data?.transactions.count, 1)
        src.failFrom = 2
        let message = await m.refresh(uid: "u")
        XCTAssertNotNil(message)
        XCTAssertTrue(message!.hasPrefix("Couldn't refresh."))
        XCTAssertEqual(m.state.data?.transactions.count, 1, "what was on screen stays")
        XCTAssertFalse(m.state.refreshing)
        XCTAssertNil(m.state.error, "not an error page")
    }

    /// A save during a running refresh (a reorder, then an edit) must not
    /// leave what the running one read before the edit on screen.
    func testARefreshAskedForDuringOneReadsAgainAfterIt() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        src.hold = true
        let first = Task { await m.refresh(uid: "u") }
        while !m.state.refreshing { await Task.yield() }
        for _ in 0..<50 { await Task.yield() }
        src.serverName = "v2"
        _ = await m.refresh(uid: "u")
        src.hold = false
        _ = await first.value
        while m.state.refreshing { await Task.yield() }
        XCTAssertEqual(m.state.data?.categories.first?.name, "v2", "the edit that landed mid-refresh is on screen")
    }

    func testAFailedFirstLoadIsAnErrorAndRetryReallyRetries() async {
        let src = FakeSource()
        src.failFrom = 1
        let m = model(src)
        await m.load(uid: "u")
        XCTAssertNotNil(m.state.error)
        XCTAssertFalse(m.state.loading)
        src.failFrom = .max
        await m.load(uid: "u")
        XCTAssertNil(m.state.error)
        XCTAssertEqual(m.state.figures.expenses, 12.5)
    }

    func testAnAddFoldsInWithoutARead() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        let reads = src.loads
        m.recordAdded(KiraCore.Transaction(id: "t2", type: .expense, amount: 7.5, date: "2026-12-04", accountId: "bank"))
        XCTAssertEqual(src.loads, reads)
        XCTAssertEqual(m.state.figures.expenses, 20)
        XCTAssertEqual(m.state.data?.accounts.first?.balance, 92.5)
    }

    /// The widget's snapshot: written for the current cycle, kept current by
    /// a local add, and never for a past cycle Home has stepped back to.
    func testOnlyTheCurrentCycleReachesTheWidget() async {
        let src = FakeSource()
        var written: [(Double, CycleRange)] = []
        let m = HomeModel(source: src, today: { LocalDate(iso: "2026-12-04")! },
                          onCurrentCycle: { written.append(($0, $1)) })
        await m.load(uid: "u")
        let current = try! XCTUnwrap(m.state.cycle)
        XCTAssertEqual(written.last?.1, current)
        XCTAssertEqual(written.last?.0, m.state.figures.remaining)

        m.recordAdded(KiraCore.Transaction(id: "t2", type: .expense, amount: 7.5, date: "2026-12-04", accountId: "bank"))
        XCTAssertEqual(written.last?.0, m.state.figures.remaining, "a local add updates the widget")

        let before = written.count
        _ = await m.step(uid: "u", by: -1)
        XCTAssertEqual(m.state.offset, -1)
        XCTAssertTrue(written[before...].allSatisfy { $0.1 == current }, "a past cycle never reaches the widget")
    }

    func testStepForwardFromNowDoesNothing() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        let message = await m.step(uid: "u", by: 1)
        XCTAssertNil(message)
        XCTAssertEqual(m.state.offset, 0)
    }

    func testADeleteWritesTheReverseEffectAndFoldsIn() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        let reads = src.loads
        let outcome = await m.delete(uid: "u", tx: src.tx)
        XCTAssertEqual(outcome, .saved(id: "t1"))
        XCTAssertEqual(src.deleted.count, 1)
        XCTAssertEqual(src.deleted.first?.1.first?.0, "bank")
        XCTAssertEqual(src.deleted.first?.1.first?.1, 12.5, "the expense goes back in the account")
        XCTAssertEqual(src.loads, reads, "no read")
        XCTAssertEqual(m.state.data?.transactions.count, 0)
        XCTAssertEqual(m.state.data?.accounts.first?.balance, 112.5)
    }

    func testAFailedDeleteChangesNothing() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        src.failDelete = true
        let outcome = await m.delete(uid: "u", tx: src.tx)
        XCTAssertNil(outcome)
        XCTAssertEqual(m.state.data?.transactions.count, 1)
        XCTAssertEqual(m.state.data?.accounts.first?.balance, 100)
    }

    private let written = [ForecastItem(id: "9", label: "Bonus", amount: 100)]

    /// Expected income saved while a cycle step reads: the step must not put
    /// the old list back, or the next save would write it to the server.
    func testAForecastRecordedDuringACycleStepSurvivesIt() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        src.holdRows = true
        let step = Task { await m.step(uid: "u", by: -1) }
        // Long enough for the step to be waiting on its reads.
        for _ in 0..<200 { await Task.yield() }
        XCTAssertTrue(m.state.refreshing)
        m.recordForecast(written)
        src.holdRows = false
        _ = await step.value
        XCTAssertEqual(m.state.offset, -1)
        XCTAssertEqual(m.state.data?.profile.forecastIncome, written)
    }

    /// The same during a refresh whose profile was read before the save, and
    /// whose second read then fails.
    func testAForecastRecordedDuringARefreshSurvivesItWhenTheSecondReadFails() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        src.hold = true
        let refresh = Task { await m.refresh(uid: "u") }
        for _ in 0..<200 { await Task.yield() }
        XCTAssertTrue(m.state.refreshing)
        m.recordForecast(written)
        src.failFrom = 3
        src.hold = false
        _ = await refresh.value
        XCTAssertEqual(m.state.data?.profile.forecastIncome, written)
    }

}
