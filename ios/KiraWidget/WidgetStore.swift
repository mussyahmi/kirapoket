import Foundation
import KiraCore
import WidgetKit

/// The widget's only source: a few values Home writes once it has the
/// current cycle's figures, in the App Group both targets share. The widget
/// never reads Firestore: every read there counts against a daily quota this
/// project has hit before. Android's WidgetStore.
///
/// Compiled into the app and the widget both (project.yml), so the keys are
/// written down once.
enum WidgetStore {
    static let group = "group.my.kirapoket"
    /// The URL the widget's + opens; RootView answers it with the add form.
    static let addURL = URL(string: "kirapoket://add")!

    private static let left = "left", start = "start", end = "end", writtenAt = "writtenAt"

    private static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

    static func read() -> WidgetSnapshot? {
        guard let d = defaults,
              // As a string: a Double round trip is exact, but the text is
              // what Android stores, and reads the same in a debugger.
              let left = d.string(forKey: left).flatMap(Double.init),
              let start = d.string(forKey: start).flatMap({ LocalDate(iso: $0) }),
              let end = d.string(forKey: end).flatMap({ LocalDate(iso: $0) }) else { return nil }
        return WidgetSnapshot(left: left, cycle: CycleRange(start: start, end: end),
                              writtenAt: Date(timeIntervalSince1970: d.double(forKey: writtenAt)))
    }

    /// Saves the snapshot and redraws every KiraPoket widget, unless the
    /// figure and the cycle are what the widget already shows.
    static func write(_ snapshot: WidgetSnapshot) {
        guard let d = defaults else { return }
        if let old = read(), old.left == snapshot.left, old.cycle == snapshot.cycle { return }
        d.set(String(snapshot.left), forKey: left)
        d.set(snapshot.cycle.start.description, forKey: start)
        d.set(snapshot.cycle.end.description, forKey: end)
        d.set(snapshot.writtenAt.timeIntervalSince1970, forKey: writtenAt)
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// On sign-out: the next person to hold this phone sees no figures.
    static func clear() {
        guard let d = defaults, d.object(forKey: left) != nil else { return }
        for key in [left, start, end, writtenAt] { d.removeObject(forKey: key) }
        WidgetCenter.shared.reloadAllTimelines()
    }
}
