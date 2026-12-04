import Foundation
import KiraCore

extension LocalDate {
    /// Display only, never arithmetic: "d MMM", "EEEE, d MMM yyyy", in English
    /// as the web and Android print them.
    func formatted(_ pattern: String) -> String {
        var c = DateComponents()
        (c.year, c.month, c.day) = (year, month, day)
        let cal = Calendar(identifier: .gregorian)
        let f = DateFormatter()
        f.calendar = cal
        f.locale = Locale(identifier: "en_GB")
        f.timeZone = cal.timeZone
        f.dateFormat = pattern
        return f.string(from: cal.date(from: c)!)
    }
}

/// "14:05" as "2:05 PM", as Android prints it; nil if unreadable.
func clockTime(_ hhmm: String) -> String? {
    let parts = hhmm.split(separator: ":").compactMap { Int($0) }
    guard parts.count >= 2, (0..<24).contains(parts[0]), (0..<60).contains(parts[1]) else { return nil }
    var c = DateComponents()
    (c.year, c.month, c.day, c.hour, c.minute) = (2000, 1, 1, parts[0], parts[1])
    let cal = Calendar(identifier: .gregorian)
    let f = DateFormatter()
    f.calendar = cal
    f.locale = Locale(identifier: "en_US_POSIX")
    f.timeZone = cal.timeZone
    f.dateFormat = "h:mm a"
    return f.string(from: cal.date(from: c)!)
}
