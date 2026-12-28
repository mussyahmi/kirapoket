import XCTest
import KiraCore
@testable import KiraPoket

/// An account's all-time list reads money out of it and transfers into it, as two queries.
final class MergeAccountRowsTests: XCTestCase {
    func testATransferIntoTheAccountIsListedOnce() {
        let t = KiraCore.Transaction(id: "t1", type: .transfer, date: "2026-12-01", accountId: "bank", toAccountId: "bank")
        XCTAssertEqual(mergeAccountRows([t], [t]).map(\.id), ["t1"])
    }

    func testRowsAreNewestFirst() {
        let old = KiraCore.Transaction(id: "a", date: "2026-10-01", accountId: "bank")
        let new = KiraCore.Transaction(id: "b", type: .transfer, date: "2026-12-01", accountId: "cash", toAccountId: "bank")
        XCTAssertEqual(mergeAccountRows([old], [new]).map(\.id), ["b", "a"])
    }
}
