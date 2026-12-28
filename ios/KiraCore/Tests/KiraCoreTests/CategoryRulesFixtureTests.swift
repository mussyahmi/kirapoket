import XCTest
@testable import KiraCore

/// The Categories screen's rules against fixtures/money.json `categoryRules`
/// (port of CategoryRulesFixtureTest.kt).
final class CategoryRulesFixtureTests: XCTestCase {
    struct Actions: Decodable, Equatable { let addItem, rename, archive, delete: Bool }
    struct ActionCase: Decodable { let id: String; let expect: Actions }
    struct BlockCase: Decodable { let id: String; let linkedTxCount: Int; let expect: String? }
    struct Ctx: Decodable { let level: Int; let parentId: String?; let type: String? }
    struct Section: Decodable {
        let categories: [KiraCore.Category]; let actions: [ActionCase]; let deleteBlock: [BlockCase]
        let subtotals: [String: Double]
    }
    struct Cycle: Decodable { let start: String; let end: String }

    let s = Fixtures.decode(Cycle.self, "money", at: ["scenario", "cycle"])
    let fx = Fixtures.decode(Section.self, "money", at: ["categoryRules"])
    var range: CycleRange { CycleRange(start: LocalDate(iso: s.start)!, end: LocalDate(iso: s.end)!) }
    func by(_ id: String) -> KiraCore.Category { fx.categories.first { $0.id == id }! }

    func testActionsMatchTheWeb() {
        for c in fx.actions {
            let a = categoryActions(by(c.id))
            XCTAssertEqual(Actions(addItem: a.addItem, rename: a.rename, archive: a.archive, delete: a.delete), c.expect, c.id)
        }
    }

    func testDeleteRefusalsMatchTheWeb() {
        for c in fx.deleteBlock {
            XCTAssertEqual(deleteBlockReason(by(c.id), fx.categories, linkedTxCount: c.linkedTxCount), c.expect, "\(c.id) \(c.linkedTxCount)")
        }
    }

    func testSubtotalsMatchTheWeb() {
        let got = categorySubtotals(fx.categories, range)
        XCTAssertEqual(Set(got.keys), Set(fx.subtotals.keys))
        for (k, v) in fx.subtotals { XCTAssertLessThan(abs((got[k] ?? -1) - v), 0.005, k) }
    }

    func testFormChecksAndWrittenFieldsMatchTheWeb() {
        let forms = (Fixtures.load("money")["categoryRules"] as! [String: Any])["forms"] as! [[String: Any]]
        for f in forms {
            let name = f["name"] as! String
            let raw = f["form"] as! [String: Any]
            let form = CategoryForm(
                name: raw["name"] as! String, budgetType: raw["budgetType"] as! String, budget: raw["budget"] as! String,
                budgetWeekdays: (raw["budgetWeekdays"] as! [NSNumber]).map(\.intValue), dueDay: raw["dueDay"] as! String,
                note: raw["note"] as! String, links: raw["links"] as! [String], color: raw["color"] as! String)
            let ctx = f["ctx"] as! [String: Any]
            let expect = f["expect"] as! [String: Any]
            XCTAssertEqual(validateCategoryForm(form), expect["error"] as? String, "\(name): error")
            guard let edit = expect["edit"] as? [String: Any], let create = expect["create"] as? [String: Any] else { continue }
            same(edit, categoryEditFields(form, range), "\(name): edit")
            same(create, categoryCreateFields(form, level: (ctx["level"] as! NSNumber).intValue,
                                              parentId: ctx["parentId"] as? String, type: ctx["type"] as? String, range),
                 "\(name): create")
        }
    }

    /// JSON from the web against a Swift dictionary; NSNull and nil both mean "delete the field".
    func same(_ want: [String: Any], _ got: [String: Any?], _ what: String) {
        XCTAssertEqual(Set(want.keys), Set(got.keys), "\(what): keys")
        for (k, w) in want { same(w, got[k] ?? nil, "\(what).\(k)") }
    }

    func same(_ want: Any, _ got: Any?, _ what: String) {
        switch want {
        case is NSNull: XCTAssertNil(got, what)
        case let s as String: XCTAssertEqual(s, got as? String, what)
        case let a as [Any]:
            guard let g = got as? [Any] else { return XCTFail("\(what): got \(String(describing: got))") }
            XCTAssertEqual(a.count, g.count, what)
            for (i, e) in a.enumerated() where i < g.count { same(e, g[i], "\(what)[\(i)]") }
        case let n as NSNumber:
            let g: Double? = (got as? Double) ?? (got as? Int).map(Double.init)
            XCTAssertEqual(n.doubleValue, g, what)
        default: XCTFail("\(what): unexpected \(want)")
        }
    }
}
