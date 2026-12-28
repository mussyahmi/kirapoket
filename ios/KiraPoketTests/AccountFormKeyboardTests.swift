import XCTest
@testable import KiraPoket

/// A credit card's balance is negative: the balance field needs a minus key,
/// which the decimal pad does not have.
final class AccountFormKeyboardTests: XCTestCase {
    func testTheBalanceKeyboardHasAMinusKey() {
        XCTAssertEqual(AccountFormSheet.balanceKeyboard, .numbersAndPunctuation)
    }
}
