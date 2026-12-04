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
        func loadCycle(uid: String, profile: Profile, range: CycleRange) async throws -> CycleData {
            CycleData(profile: profile, accounts: [Account(id: "bank", name: "Bank", type: "bank", balance: 100, archived: false, earmarked: false)],
                      categories: [], transactions: [tx])
        }
        func loadTransactionsBetween(uid: String, start: String, end: String) async throws -> [KiraCore.Transaction] { [] }
        func hasTransactionBefore(uid: String, date: String) async throws -> Bool { false }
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

    func testStepForwardFromNowDoesNothing() async {
        let src = FakeSource()
        let m = model(src)
        await m.load(uid: "u")
        let message = await m.step(uid: "u", by: 1)
        XCTAssertNil(message)
        XCTAssertEqual(m.state.offset, 0)
    }
}
