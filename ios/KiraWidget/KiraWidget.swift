import KiraCore
import SwiftUI
import WidgetKit

@main
struct KiraWidgetBundle: WidgetBundle {
    var body: some Widget { LeftWidget() }
}

/// The home-screen widget: Home's question, "how much is left until payday?",
/// without opening the app. Android's LeftWidget, small size.
///
/// Everything it says comes from KiraCore's `widgetLines`, over the snapshot
/// Home wrote (WidgetStore); this file only lays it out.
struct LeftWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "LeftWidget", provider: LeftProvider()) { entry in
            LeftWidgetView(lines: widgetLines(snapshot: entry.snapshot, today: LocalDate.today(now: entry.date)))
                .containerBackground(KiraTheme.color("card"), for: .widget)
        }
        .configurationDisplayName("Left this cycle")
        .description("What's left until payday.")
        .supportedFamilies([.systemSmall])
    }
}

struct LeftEntry: TimelineEntry {
    let date: Date
    let snapshot: WidgetSnapshot?
}

struct LeftProvider: TimelineProvider {
    func placeholder(in context: Context) -> LeftEntry { LeftEntry(date: .now, snapshot: nil) }

    func getSnapshot(in context: Context, completion: @escaping (LeftEntry) -> Void) {
        completion(LeftEntry(date: .now, snapshot: WidgetStore.read()))
    }

    /// Now, and again at the next midnight, when the day line moves on. The
    /// figure only changes when Home writes, and that reloads the timeline.
    func getTimeline(in context: Context, completion: @escaping (Timeline<LeftEntry>) -> Void) {
        let now = Date.now, snapshot = WidgetStore.read()
        let midnight = Calendar.current.nextDate(after: now, matching: DateComponents(hour: 0, minute: 0, second: 0),
                                                 matchingPolicy: .nextTime) ?? now.addingTimeInterval(86_400)
        completion(Timeline(entries: [LeftEntry(date: now, snapshot: snapshot), LeftEntry(date: midnight, snapshot: snapshot)],
                            policy: .after(midnight)))
    }
}

struct LeftWidgetView: View {
    let lines: WidgetLines

    var body: some View {
        // Tap anywhere: the app, as its icon opens it (a widget's default).
        VStack(alignment: .leading, spacing: 0) {
            // The caption has the full width: beside the + it would be cut.
            if let caption = lines.caption {
                Text(caption)
                    .font(KiraTheme.font("xs", .medium)).tracking(0.6)
                    .foregroundStyle(KiraTheme.color("muted-foreground"))
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
            if let amount = lines.amount {
                // The one number, the largest thing (DESIGN.md, Numbers):
                // text-4xl on Home, stepped down to fit a small widget.
                Text(amount)
                    .font(KiraTheme.font("2xl", .bold))
                    .foregroundStyle(KiraTheme.color(lines.over ? "danger" : "card-foreground"))
                    .lineLimit(1).minimumScaleFactor(0.6)
                    .padding(.bottom, KiraTheme.spacing.xs)
            }
            // The day line, and the + at the foot on the right, under the thumb.
            HStack(alignment: .center, spacing: KiraTheme.spacing.sm) {
                if lines.amount == nil {
                    // No figures: the message is all there is, so it reads as text.
                    Text(lines.line)
                        .font(KiraTheme.font("sm", .medium))
                        .foregroundStyle(KiraTheme.color("card-foreground"))
                        .lineLimit(3)
                } else {
                    Text(lines.line)
                        .font(KiraTheme.font("xs"))
                        .foregroundStyle(KiraTheme.color("muted-foreground"))
                        // One line: beside the + on a small widget it wrapped
                        // to "Day 22 / of 30".
                        .lineLimit(1).minimumScaleFactor(0.8)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    addButton
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    /// The bottom bar's +, a solid primary circle at iOS's 44pt touch floor
    /// (KiraTheme.touchTarget): at 48 the day line beside it wrapped on a
    /// small widget. Its glyph in the primary's foreground.
    private var addButton: some View {
        Link(destination: WidgetStore.addURL) {
            Image(systemName: "plus")
                .font(.system(size: 20, weight: .semibold))
                .foregroundStyle(KiraTheme.color("primary-foreground"))
                .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                .background(KiraTheme.color("primary"), in: Circle())
        }
        .accessibilityLabel("Add transaction")
    }
}

#Preview(as: .systemSmall) {
    LeftWidget()
} timeline: {
    let cycle = CycleRange(start: LocalDate(iso: "2026-11-28")!, end: LocalDate(iso: "2026-12-27")!)
    LeftEntry(date: .now, snapshot: WidgetSnapshot(left: 2285.92, cycle: cycle, writtenAt: .now))
    LeftEntry(date: .now, snapshot: WidgetSnapshot(left: -40.5, cycle: cycle, writtenAt: .now))
    LeftEntry(date: .now, snapshot: nil)
}
