import XCTest
@testable import KiraCore

/// Home's "Spending by Category" against fixtures/money.json
/// `spendingBreakdown` (port of SpendingBreakdownFixtureTest.kt).
final class SpendingBreakdownFixtureTests: XCTestCase {
    final class Node: Decodable {
        let id: String; let name: String; let spent: Double; let delta: WireDelta?; let children: [Node]; let type: String?
    }
    struct Slice: Decodable { let id: String; let name: String; let type: String; let share: Double; let label: String }
    struct Expect: Decodable { let show: Bool; let bar: [Slice]; let roots: [Node]; let openByDefault: String? }
    struct Case: Decodable { let name: String; let transactions: [Transaction]; let prev: [Transaction]?; let expect: Expect }
    struct Section: Decodable { let cases: [Case] }
    struct Scenario: Decodable { let categories: [KiraCore.Category] }

    func assertNode(_ want: Node, _ got: SpendNode, _ path: String) {
        let here = "\(path)/\(want.id)"
        XCTAssertEqual(got.id, want.id, here)
        XCTAssertEqual(got.name, want.name, here)
        XCTAssertLessThan(abs(want.spent - got.spent), 0.005, "\(here) spent: got \(got.spent), fixture says \(want.spent)")
        XCTAssertEqual(WireDelta(got.delta), want.delta, "\(here) delta")
        if let t = want.type { XCTAssertEqual(got.type, t, "\(here) type") }
        XCTAssertEqual(got.children.map(\.id), want.children.map(\.id), "\(here) children")
        for (w, g) in zip(want.children, got.children) { assertNode(w, g, here) }
    }

    func testTheCardDrawsTheWebsTreeBarAndComparisons() {
        let categories = Fixtures.decode(Scenario.self, "money", at: ["scenario"]).categories
        for c in Fixtures.decode(Section.self, "money", at: ["spendingBreakdown"]).cases {
            let got = spendingBreakdown(c.transactions, prev: c.prev, categories: categories)
            let want = c.expect
            XCTAssertEqual(got.show, want.show, "\(c.name): show")
            XCTAssertEqual(got.openByDefault, want.openByDefault, "\(c.name): open")
            XCTAssertEqual(got.bar.map(\.label), want.bar.map(\.label), "\(c.name): legend")
            for (w, g) in zip(want.bar, got.bar) {
                XCTAssertEqual(g.type, w.type, "\(c.name): \(w.id) type")
                XCTAssertLessThan(abs(w.share - g.share), 1e-9, "\(c.name): \(w.id) share")
            }
            XCTAssertEqual(got.roots.map(\.id), want.roots.map(\.id), "\(c.name): roots")
            for (w, g) in zip(want.roots, got.roots) { assertNode(w, g, c.name) }
        }
    }
}
