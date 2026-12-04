import Foundation

// The salary cycle, ported from android/core Cycle.kt (itself src/lib/cycle.ts)
// and held to fixtures/cycle.json. Read the fixture, not this file, as the
// contract. Comments on why each rule exists live in Cycle.kt.

/// Inclusive on both ends.
public struct CycleRange: Equatable, Hashable, Sendable {
    public let start: LocalDate
    public let end: LocalDate
    public init(start: LocalDate, end: LocalDate) { self.start = start; self.end = end }
}

public let DEFAULT_SALARY_DAY = 25
public let MANUAL_START_TOLERANCE_DAYS = 7

public typealias CycleKey = String
public typealias CycleStarts = [CycleKey: String]

public extension CycleRange {
    /// "Day X": the start is day 1.
    func dayNumber(of date: LocalDate) -> Int { start.daysUntil(date) + 1 }
    /// Days in the cycle, both ends counted.
    var length: Int { start.daysUntil(end) + 1 }
}

public func cycleKey(_ date: LocalDate) -> CycleKey { date.description }

/// The boundary inside one month (index zero-based, may be -1 or 12), with the
/// salary day clamped to the month's last day.
func monthBoundary(year: Int, monthIndexZeroBased: Int, salaryDay: Int) -> LocalDate {
    let first = LocalDate(year: year, month: 1, day: 1)!.plusMonths(monthIndexZeroBased)
    return LocalDate(year: first.year, month: first.month, day: min(salaryDay, first.lengthOfMonth))!
}

/// Moves a boundary [by] months, rebuilt from the salary day so a clamped
/// boundary does not stay clamped.
public func stepCycleStart(_ start: LocalDate, salaryDay: Int, by: Int) -> LocalDate {
    monthBoundary(year: start.year, monthIndexZeroBased: start.month - 1 + by, salaryDay: salaryDay)
}

public func autoCycleStart(salaryDay: Int, referenceDate: LocalDate) -> LocalDate {
    let thisMonth = monthBoundary(year: referenceDate.year, monthIndexZeroBased: referenceDate.month - 1, salaryDay: salaryDay)
    if referenceDate.day >= thisMonth.day { return thisMonth }
    return monthBoundary(year: referenceDate.year, monthIndexZeroBased: referenceDate.month - 2, salaryDay: salaryDay)
}

public func isValidManualStart(_ key: CycleKey, _ value: String?) -> Bool {
    guard let value, !value.isEmpty, let k = LocalDate(iso: key), let v = LocalDate(iso: value) else { return false }
    return abs(k.daysUntil(v)) <= MANUAL_START_TOLERANCE_DAYS
}

public func manualStartFor(_ key: CycleKey, _ cycleStarts: CycleStarts?) -> String? {
    let value = cycleStarts?[key]
    return isValidManualStart(key, value) ? value : nil
}

public func effectiveCycleStart(_ autoStart: LocalDate, _ cycleStarts: CycleStarts?) -> LocalDate {
    guard let manual = cycleStarts?[cycleKey(autoStart)], let manualDate = LocalDate(iso: manual) else { return autoStart }
    let lo = autoStart.plusDays(-MANUAL_START_TOLERANCE_DAYS)
    let hi = autoStart.plusDays(MANUAL_START_TOLERANCE_DAYS)
    return (manualDate >= lo && manualDate <= hi) ? manualDate : autoStart
}

public func salaryCycleRange(salaryDay: Int, referenceDate: LocalDate = .today(), cycleStarts: CycleStarts? = nil) -> CycleRange {
    func effective(_ d: LocalDate) -> LocalDate { effectiveCycleStart(d, cycleStarts) }
    var auto = autoCycleStart(salaryDay: salaryDay, referenceDate: referenceDate)
    // A manual start can move a boundary across the reference date; the cycle
    // moves with it, in either direction.
    if !(effective(stepCycleStart(auto, salaryDay: salaryDay, by: 1)) > referenceDate) {
        auto = stepCycleStart(auto, salaryDay: salaryDay, by: 1)
    } else if effective(auto) > referenceDate {
        auto = stepCycleStart(auto, salaryDay: salaryDay, by: -1)
    }
    return CycleRange(
        start: effective(auto),
        end: effective(stepCycleStart(auto, salaryDay: salaryDay, by: 1)).plusDays(-1)
    )
}

/// The automatic boundary key, deliberately without overrides.
public func cycleStartKey(salaryDay: Int, referenceDate: LocalDate = .today()) -> CycleKey {
    cycleKey(salaryCycleRange(salaryDay: salaryDay, referenceDate: referenceDate).start)
}

public func nextCycleStartKey(_ key: CycleKey, salaryDay: Int) -> CycleKey {
    cycleKey(stepCycleStart(LocalDate(iso: key)!, salaryDay: salaryDay, by: 1))
}

/// Months since year zero of the cycle's start month (zero-based month).
public func cycleIndexOf(_ date: LocalDate, salaryDay: Int) -> Int {
    let start = autoCycleStart(salaryDay: salaryDay, referenceDate: date)
    return start.year * 12 + (start.month - 1)
}

/// A reference date [offset] cycles from [now], five days past the boundary.
public func cycleReferenceDate(salaryDay: Int, offset: Int, cycleStarts: CycleStarts? = nil, now: LocalDate = .today()) -> LocalDate {
    if offset == 0 { return now }
    let start = salaryCycleRange(salaryDay: salaryDay, referenceDate: now, cycleStarts: cycleStarts).start
    let shifted = start.plusMonths(offset)
    return monthBoundary(year: shifted.year, monthIndexZeroBased: shifted.month - 1, salaryDay: salaryDay).plusDays(5)
}

/// The most recent [count] cycles, newest first.
public func recentCycleRanges(salaryDay: Int, count: Int, cycleStarts: CycleStarts? = nil, now: LocalDate = .today()) -> [CycleRange] {
    var out: [CycleRange] = []
    var ref = now
    for _ in 0..<max(count, 0) {
        let range = salaryCycleRange(salaryDay: salaryDay, referenceDate: ref, cycleStarts: cycleStarts)
        out.append(range)
        let from = cycleKey(range.start)
        var prev = range.start.plusDays(-1)
        var guardCount = 0
        while guardCount < 45 && cycleKey(salaryCycleRange(salaryDay: salaryDay, referenceDate: prev, cycleStarts: cycleStarts).start) == from {
            prev = prev.plusDays(-1)
            guardCount += 1
        }
        if guardCount >= 45 { return out }
        ref = prev
    }
    return out
}

/// The cycle before the one [referenceDate] falls in.
public func previousCycleRange(salaryDay: Int, referenceDate: LocalDate = .today(), cycleStarts: CycleStarts? = nil) -> CycleRange {
    let current = salaryCycleRange(salaryDay: salaryDay, referenceDate: referenceDate, cycleStarts: cycleStarts)
    let walk = recentCycleRanges(salaryDay: salaryDay, count: 2, cycleStarts: cycleStarts, now: referenceDate)
    guard walk.count > 1 else { return CycleRange(start: current.start, end: current.start.plusDays(-1)) }
    let previous = walk[1]
    let end = current.start.plusDays(-1)
    return CycleRange(start: previous.start, end: previous.end < end ? previous.end : end)
}
