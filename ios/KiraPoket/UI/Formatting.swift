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
