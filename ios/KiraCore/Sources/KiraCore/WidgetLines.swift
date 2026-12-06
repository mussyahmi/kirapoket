import Foundation

/// What Home last knew about the current cycle, kept for the home-screen
/// widget. `left` is the summary card's own figure (`CycleFigures.remaining`),
/// copied, never recomputed: the widget does no arithmetic of its own.
/// Android's WidgetSnapshot.
public struct WidgetSnapshot: Equatable, Sendable {
    public let left: Double
    public let cycle: CycleRange
    /// When Home wrote it.
    public let writtenAt: Date

    public init(left: Double, cycle: CycleRange, writtenAt: Date) {
        self.left = left
        self.cycle = cycle
        self.writtenAt = writtenAt
    }
}

/// The widget's three lines. `caption` and `amount` are nil when there is
/// nothing to show, and `line` then carries the whole message.
public struct WidgetLines: Equatable, Sendable {
    public let caption: String?
    public let amount: String?
    public let line: String
    /// Spent more than came in: the amount takes the danger colour, as on Home.
    public let over: Bool
}

/// The snapshot plus today, as words. The caption and amount are worded
/// exactly as Home's SummaryCard words them, the day line as Home's cycle
/// header does, and the day count is CycleRange's, the same one Home uses.
///
/// Today outside the stored cycle means Home has not run since payday (or the
/// clock moved): the number stays, since it was true when written, and the
/// day line asks for the app to be opened instead of counting a cycle that
/// has ended.
public func widgetLines(snapshot: WidgetSnapshot?, today: LocalDate) -> WidgetLines {
    guard let snapshot else {
        return WidgetLines(caption: nil, amount: nil, line: "Open KiraPoket to see what's left", over: false)
    }
    let positive = snapshot.left >= 0
    let cycle = snapshot.cycle
    let current = today >= cycle.start && today <= cycle.end
    return WidgetLines(
        caption: positive ? "LEFT THIS CYCLE" : "OVER THIS CYCLE",
        amount: summaryMoney(abs(snapshot.left)),
        line: current ? "Day \(cycle.dayNumber(of: today)) of \(cycle.length)" : "Open KiraPoket to update",
        over: !positive)
}
