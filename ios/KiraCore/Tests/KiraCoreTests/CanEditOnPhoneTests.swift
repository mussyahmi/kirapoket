import XCTest
@testable import KiraCore

/// Which rows the phone's form may edit (port of CanEditOnPhoneTest.kt).
final class CanEditOnPhoneTests: XCTestCase {
    let expense = Transaction(type: .expense, amount: 10, date: "2026-12-03", accountId: "a")

    func with(_ f: (inout Transaction) -> Void) -> Transaction { var t = expense; f(&t); return t }

    func testAPlainExpenseIncomeAndTransferAreEditable() {
        XCTAssertTrue(canEditOnPhone(expense))
        XCTAssertTrue(canEditOnPhone(with { $0.type = .income; $0.source = .borrowed }))
        XCTAssertTrue(canEditOnPhone(with { $0.type = .transfer; $0.toAccountId = "b" }))
    }

    func testAnExpenseWithSomeoneElsesMoneyIs() {
        XCTAssertTrue(canEditOnPhone(with { $0.forOthers = true }))
        XCTAssertTrue(canEditOnPhone(with { $0.othersAmount = 4 }))
    }

    func testAnythingThatSettledADebtIsNot() {
        XCTAssertFalse(canEditOnPhone(with { $0.settledDebtIds = ["d"] }))
        XCTAssertFalse(canEditOnPhone(with { $0.type = .transfer; $0.toAccountId = "b"; $0.settledDebtIds = ["d"] }))
    }
}
