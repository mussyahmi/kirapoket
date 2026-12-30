import Foundation

// The expected income lines behind `forecastIncomeItems` on the user document,
// as Android's ForecastIncome.kt. Every change writes the whole list, and lines
// are matched by id, never label.

public struct ForecastItem: Equatable, Sendable, Identifiable {
    public var id: String
    public var label: String
    public var amount: Double
    public init(id: String, label: String, amount: Double) { self.id = id; self.label = label; self.amount = amount }
}

/// A comma is refused rather than guessed at, and so are signs and exponents.
public func parseForecastAmount(_ text: String) -> Double? {
    let t = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard t.range(of: #"^([0-9]+(\.[0-9]*)?|\.[0-9]+)$"#, options: .regularExpression) != nil,
          let value = Double(t), value > 0, value.isFinite else { return nil }
    return value
}

/// Lines written by older clients may have no id.
public func withIds(_ items: [ForecastItem], newId: () -> String) -> [ForecastItem] {
    items.map { item in
        guard item.id.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return item }
        return ForecastItem(id: newId(), label: item.label, amount: item.amount)
    }
}

public func addForecast(_ items: [ForecastItem], label: String, amount: Double, id: String) -> [ForecastItem] {
    items + [ForecastItem(id: id, label: label.trimmingCharacters(in: .whitespacesAndNewlines), amount: amount)]
}

public func updateForecast(_ items: [ForecastItem], id: String, label: String, amount: Double) -> [ForecastItem] {
    let trimmed = label.trimmingCharacters(in: .whitespacesAndNewlines)
    return items.map { $0.id == id ? ForecastItem(id: id, label: trimmed, amount: amount) : $0 }
}

public func deleteForecast(_ items: [ForecastItem], id: String) -> [ForecastItem] {
    items.filter { $0.id != id }
}

/// An index outside the list changes nothing.
public func moveForecast(_ items: [ForecastItem], from: Int, to: Int) -> [ForecastItem] {
    guard items.indices.contains(from), items.indices.contains(to) else { return items }
    var moved = items
    moved.insert(moved.remove(at: from), at: to)
    return moved
}

public func forecastWire(_ items: [ForecastItem]) -> [[String: Any]] {
    items.map { ["id": $0.id, "label": $0.label, "amount": $0.amount] }
}
