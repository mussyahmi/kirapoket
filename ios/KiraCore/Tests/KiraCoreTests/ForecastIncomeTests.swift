import XCTest
@testable import KiraCore

final class ForecastIncomeTests: XCTestCase {
    private let a = ForecastItem(id: "a", label: "A", amount: 1)
    private let b = ForecastItem(id: "b", label: "B", amount: 2)
    private let c = ForecastItem(id: "c", label: "C", amount: 3)
    private let twins = [ForecastItem(id: "a", label: "Side", amount: 200),
                         ForecastItem(id: "b", label: "Side", amount: 200)]

    func testParsesPlainPositiveDecimals() {
        XCTAssertEqual(parseForecastAmount("50"), 50)
        XCTAssertEqual(parseForecastAmount(" 50.5 "), 50.5)
        XCTAssertEqual(parseForecastAmount(".5"), 0.5)
        XCTAssertEqual(parseForecastAmount("50."), 50)
    }

    func testRefusesEverythingElse() {
        for text in ["0", "-5", "", "abc", "1,200", "+5", "1e3", "NaN", "Infinity", "50d", ".", "1.2.3", "0x10", "١٢"] {
            XCTAssertNil(parseForecastAmount(text), text)
        }
        XCTAssertNil(parseForecastAmount(String(repeating: "9", count: 400)), "overflows to infinity")
    }

    func testBlankIdsGetAFreshOne() {
        let items = [ForecastItem(id: "", label: "Salary", amount: 3000), ForecastItem(id: "a", label: "Side", amount: 200)]
        XCTAssertEqual(withIds(items, newId: { "new" }),
                       [ForecastItem(id: "new", label: "Salary", amount: 3000), ForecastItem(id: "a", label: "Side", amount: 200)])
    }

    func testAddAppendsATrimmedLine() {
        XCTAssertEqual(addForecast([], label: "  Bonus ", amount: 100, id: "9"),
                       [ForecastItem(id: "9", label: "Bonus", amount: 100)])
    }

    func testUpdateMatchesByIdNotLabel() {
        XCTAssertEqual(updateForecast(twins, id: "b", label: " Side job ", amount: 250),
                       [ForecastItem(id: "a", label: "Side", amount: 200), ForecastItem(id: "b", label: "Side job", amount: 250)])
    }

    func testDeleteMatchesByIdNotLabel() {
        XCTAssertEqual(deleteForecast(twins, id: "a"), [ForecastItem(id: "b", label: "Side", amount: 200)])
    }

    func testMoveReorders() {
        XCTAssertEqual(moveForecast([a, b, c], from: 0, to: 2), [b, c, a])
        XCTAssertEqual(moveForecast([a, b, c], from: 2, to: 0), [c, a, b])
    }

    func testMoveOutOfRangeChangesNothing() {
        XCTAssertEqual(moveForecast([a, b], from: 2, to: 0), [a, b])
        XCTAssertEqual(moveForecast([a, b], from: 0, to: -1), [a, b])
    }

    func testWireShapeIsTheWebs() {
        let wire = forecastWire([ForecastItem(id: "a", label: "Salary", amount: 3000)])
        XCTAssertEqual(wire as NSArray, [["id": "a", "label": "Salary", "amount": 3000.0]] as NSArray)
    }
}
