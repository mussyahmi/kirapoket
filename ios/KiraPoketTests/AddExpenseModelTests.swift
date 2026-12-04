import KiraCore
import XCTest
@testable import KiraPoket

/// Review Focus 2: a double tap on Save must not log the expense twice.
@MainActor
final class AddExpenseModelTests: XCTestCase {
    struct Offline: Error {}

    /// Holds every write until told to answer, as a slow network does.
    final class SuspendingWriter: TransactionWriter, @unchecked Sendable {
        private let lock = NSLock()
        private var _adds = 0
        private var waiting: [CheckedContinuation<SaveOutcome, Error>] = []
        var fail = false
        var adds: Int { lock.withLock { _adds } }
        var isWaiting: Bool { lock.withLock { !waiting.isEmpty } }

        func addTransaction(uid: String, fields: [String: Any], effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
            try await withCheckedThrowingContinuation { c in
                lock.withLock { _adds += 1; waiting.append(c) }
            }
        }
        func updateTransaction(uid: String, id: String, fields: [String: Any?], effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
            .saved(id: id)
        }
        /// Answers every write waiting, so a second one fails the test rather than hanging it.
        func answer() {
            let all = lock.withLock { () -> [CheckedContinuation<SaveOutcome, Error>] in defer { waiting = [] }; return waiting }
            for c in all { if fail { c.resume(throwing: Offline()) } else { c.resume(returning: .saved(id: "new")) } }
        }
    }

    func model(_ w: SuspendingWriter) -> AddExpenseModel {
        let data = CycleData(
            profile: Profile(salaryDay: 25, cycleStarts: [:]),
            accounts: [Account(id: "bank", name: "Bank", type: "bank", balance: 100, archived: false, earmarked: false)],
            categories: [], transactions: [])
        let cycle = CycleRange(start: LocalDate(iso: "2026-11-25")!, end: LocalDate(iso: "2026-12-24")!)
        let m = AddExpenseModel(uid: "u", data: data, cycle: cycle, writer: w,
                                today: LocalDate(iso: "2026-12-04")!, now: (14, 5))
        m.setType(.transfer) // no category needed; the save itself is what is tested
        m.setAmount("12.5")
        m.setAccount("bank")
        return m
    }

    private func waitForWrite(_ w: SuspendingWriter) async {
        for _ in 0..<1000 where !w.isWaiting { await Task.yield() }
    }

    func testTwoSavesWhileTheFirstIsInFlightWriteOnce() async {
        let w = SuspendingWriter()
        let m = model(w)
        let first = Task { await m.save() }
        let second = Task { await m.save() }
        await waitForWrite(w)
        for _ in 0..<50 { await Task.yield() } // give a second write the chance to start
        XCTAssertTrue(m.form.saving)
        w.answer()
        let a = await first.value, b = await second.value
        XCTAssertEqual(w.adds, 1, "one tap, one row")
        XCTAssertEqual([a, b].compactMap { $0 }, [.saved(id: "new")])
        XCTAssertEqual(m.form.saved?.id, "new")
        XCTAssertFalse(m.form.saving)
    }

    func testAFailedSaveSaysSoAndKeepsTheForm() async {
        let w = SuspendingWriter()
        w.fail = true
        let m = model(w)
        let save = Task { await m.save() }
        await waitForWrite(w)
        w.answer()
        let outcome = await save.value
        XCTAssertNil(outcome)
        XCTAssertEqual(m.form.error, "Could not save this transaction. Nothing was changed; try again.")
        XCTAssertEqual(m.form.amount, "12.5")
        XCTAssertFalse(m.form.saving)
    }
}
