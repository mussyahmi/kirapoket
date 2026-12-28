import XCTest
@testable import KiraCore

/// The Accounts screen's rules against fixtures/money.json `accountRules`
/// (port of AccountRulesFixtureTest.kt).
final class AccountRulesFixtureTests: XCTestCase {
    struct Form: Decodable { let name: String; let type: String; let balance: String; let earmarked: Bool }
    struct Fields: Decodable, Equatable { let name: String; let type: String; let balance: Double; let earmarked: Bool }
    struct FormExpect: Decodable { let error: String?; let fields: Fields? }
    struct FormCase: Decodable { let name: String; let form: Form; let expect: FormExpect }
    struct StateExpect: Decodable, Equatable { let kind: String; let offerArchive: Bool }
    struct StateCase: Decodable { let linkedTxCount: Int?; let archived: Bool; let countFailed: Bool; let expect: StateExpect }
    struct InputCase: Decodable { let balance: Double; let expect: String }
    struct Section: Decodable { let forms: [FormCase]; let deleteState: [StateCase]; let balanceInput: [InputCase] }

    let fx = Fixtures.decode(Section.self, "money", at: ["accountRules"])

    func testFormChecksAndSavedFieldsMatchTheWeb() {
        for c in fx.forms {
            let form = AccountForm(name: c.form.name, type: c.form.type, balance: c.form.balance, earmarked: c.form.earmarked)
            XCTAssertEqual(validateAccountForm(form), c.expect.error, c.name)
            guard let want = c.expect.fields else { continue }
            let got = accountWriteFields(form)
            XCTAssertEqual(Fields(name: got["name"] as! String, type: got["type"] as! String,
                                  balance: got["balance"] as! Double, earmarked: got["earmarked"] as! Bool), want, c.name)
        }
    }

    func testDeleteSheetStatesMatchTheWeb() {
        for c in fx.deleteState {
            let s = accountDeleteState(linkedTxCount: c.linkedTxCount, archived: c.archived, countFailed: c.countFailed)
            XCTAssertEqual(StateExpect(kind: s.kind, offerArchive: s.offerArchive), c.expect, "\(String(describing: c.linkedTxCount)) \(c.archived)")
        }
    }

    func testTheEditFormsBalancePrefillMatchesTheWebsToFixed() {
        for c in fx.balanceInput { XCTAssertEqual(accountBalanceInput(c.balance), c.expect, "\(c.balance)") }
    }
}
