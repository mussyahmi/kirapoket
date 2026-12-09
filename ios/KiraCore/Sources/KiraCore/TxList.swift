import Foundation

// How the transaction list orders, groups and words its rows. Ported from
// android/core TxList.kt; held to the money and list cases.

/// Ringgit as the web prints them with Intl.NumberFormat("ms-MY"):
/// "RM 1,234.50" and "-RM 12.00", the space a U+00A0. Rounded half up on the
/// shortest decimal form of the number, as Intl does: 1.005 prints 1.01.
public func formatRinggit(_ n: Double) -> String {
    var shortest = Decimal(string: "\(abs(n))")!
    var rounded = Decimal()
    NSDecimalRound(&rounded, &shortest, 2, .plain)
    let sen = NSDecimalNumber(decimal: rounded * 100).int64Value
    let whole = String(sen / 100)
    var grouped = ""
    for (i, ch) in whole.enumerated() {
        if i > 0 && (whole.count - i) % 3 == 0 { grouped.append(",") }
        grouped.append(ch)
    }
    let digits = grouped + "." + String(format: "%02lld", sen % 100)
    return n < 0 ? "-RM\u{00A0}\(digits)" : "RM\u{00A0}\(digits)"
}

/// Newest first: by date, then by time, a missing time counting as midnight.
/// Stable, as Kotlin's sortedWith.
public func sortTransactions(_ txs: [Transaction]) -> [Transaction] {
    txs.enumerated().sorted { a, b in
        let x = a.element, y = b.element
        if x.date != y.date { return x.date > y.date }
        let tx = x.time ?? "00:00", ty = y.time ?? "00:00"
        if tx != ty { return tx > ty }
        return a.offset < b.offset
    }.map(\.element)
}

public struct DayGroup: Sendable {
    public let date: String
    public let transactions: [Transaction]
}

/// Rows grouped by day, newest day first, each keeping the order it came in.
public func groupByDate(_ txs: [Transaction]) -> [DayGroup] {
    var order: [String] = [], by: [String: [Transaction]] = [:]
    for t in txs {
        if by[t.date] == nil { order.append(t.date) }
        by[t.date, default: []].append(t)
    }
    return order.sorted(by: >).map { DayGroup(date: $0, transactions: by[$0]!) }
}

/// Income in, expenses out, transfers neither; whole amounts, left to right.
public func dayNet(_ txs: [Transaction]) -> Double {
    txs.reduce(0.0) { sum, t in
        switch t.type {
        case .income: sum + t.amount
        case .expense: sum - t.amount
        case .transfer: sum
        }
    }
}

/// "+RM 50.00", "-RM 12.50", or "RM 0.00".
public func dayNetLabel(_ net: Double) -> String {
    let f = formatRinggit(abs(net))
    return net > 0 ? "+\(f)" : net < 0 ? "-\(f)" : f
}

/// "14 transactions · RM 1,909.10 out · RM 4,500.00 in".
public func listSummary(_ txs: [Transaction]) -> String {
    var out = 0.0, inn = 0.0
    for t in txs {
        switch t.type {
        case .expense: out += t.amount
        case .income: inn += t.amount
        case .transfer: break
        }
    }
    return "\(txs.count) transaction\(txs.count == 1 ? "" : "s")"
        + (out > 0 ? " · \(formatRinggit(out)) out" : "")
        + (inn > 0 ? " · \(formatRinggit(inn)) in" : "")
}

public func txRowTitle(_ tx: Transaction, _ categories: [String: Category]) -> String {
    switch tx.type {
    case .expense:
        return tx.categoryId.flatMap { categories[$0]?.name } ?? "Expense"
    case .income:
        guard let note = tx.note, let first = note.first else { return "Income" }
        return first.uppercased() + note.dropFirst()
    case .transfer:
        return "Transfer"
    }
}

/// Shown where an account id no longer matches an account, usually one that was deleted.
public let unknownAccount = "Unknown account"

/// The row's second line. accountName answers nil for an unknown id.
public func txRowSubtitle(_ tx: Transaction, _ accountName: (String) -> String?) -> String {
    let from = accountName(tx.accountId)
    let note = (tx.note?.isEmpty == false) ? tx.note : nil
    switch tx.type {
    case .transfer:
        let to = tx.toAccountId.flatMap(accountName)
        return "\(from ?? unknownAccount) → \(to ?? unknownAccount)\(note.map { " · \($0)" } ?? "")"
    case .income:
        return from ?? ""
    case .expense:
        return [from.flatMap { $0.isEmpty ? nil : $0 }, whoseMoneyLabel(tx, money: formatRinggit), note]
            .compactMap { $0 }.joined(separator: " · ")
    }
}

/// Signed for money in or out, bare for a transfer.
public func txRowAmount(_ tx: Transaction) -> String {
    let f = formatRinggit(tx.amount)
    switch tx.type {
    case .income: return "+\(f)"
    case .expense: return "-\(f)"
    case .transfer: return f
    }
}

/// Anything that did not settle debts: those stay on the web, whose edit
/// keeps the link between the payment and what it paid off.
public func canEditOnPhone(_ tx: Transaction) -> Bool { tx.settledDebtIds?.isEmpty ?? true }

/// "Today" or "Yesterday" for a day heading, or nil so the app keeps its own
/// date wording for older days. Both dates are the list's "yyyy-MM-dd";
/// today is passed in, so the answer never depends on a clock here.
public func relativeDay(_ date: String, today: String) -> String? {
    if date == today { return "Today" }
    return LocalDate(iso: today)?.plusDays(-1).description == date ? "Yesterday" : nil
}

/// The headline when the list is narrowed to one thing: what it cost you, how often.
public struct ItemSummary: Equatable, Sendable {
    /// Expenses that cost you something.
    public let count: Int
    /// Your share, as budgets count it: someone else's part left out.
    public let total: Double
    public let average: Double
    /// "6 times · RM 57.50 on average", or "Once".
    public let label: String
}

/// JavaScript's Math.round(x * 100) / 100, for the positive sums it is given.
private func roundToSen(_ x: Double) -> Double { (x * 100).rounded(.toNearestOrAwayFromZero) / 100 }

/// What a filtered list cost you: your share of its expenses, so it agrees
/// with the budget for the same item. An expense paid entirely with someone
/// else's money is left out of the count too; income and transfers are not
/// spending. Nil when nothing counts.
public func itemSummary(_ txs: [Transaction]) -> ItemSummary? {
    var count = 0
    var total = 0.0
    for t in txs {
        if t.type != .expense || t.forOthers { continue }
        let share = t.amount - (t.othersAmount ?? 0)
        if share <= 0 { continue }
        count += 1
        total += share
    }
    if count == 0 { return nil }
    total = roundToSen(total)
    let average = roundToSen(total / Double(count))
    let label = count == 1 ? "Once" : "\(count) times · \(formatRinggit(average)) on average"
    return ItemSummary(count: count, total: total, average: average, label: label)
}

/// The transaction entered most recently, whatever date it was for, so you
/// can see where you left off. createdMs is when it was saved; rows without
/// one (older data) are skipped. The first wins a tie. Nil when none has a time.
public func lastAdded<T>(_ txs: [T], createdMs: (T) -> Int64?) -> T? {
    var best: T?
    var bestMs = Int64.min
    for t in txs {
        guard let ms = createdMs(t), best == nil || ms > bestMs else { continue }
        best = t
        bestMs = ms
    }
    return best
}

/// Unicode-aware, as JavaScript's `\s` and Kotlin's `(?U)\s` are: a no-break space counts too.
private func isSpace(_ s: Unicode.Scalar) -> Bool { s.properties.isWhitespace }

/// The note trimmed, as `String.trim()` on the web and Android.
private func trimmedNote(_ note: String) -> String {
    let scalars = note.unicodeScalars
    guard let start = scalars.firstIndex(where: { !isSpace($0) }),
          let end = scalars.lastIndex(where: { !isSpace($0) }) else { return "" }
    return String(scalars[start...end])
}

/// What makes two notes the same: trimmed, inner whitespace runs one space,
/// lower-cased. Compared as UTF-16 units, as JavaScript and Kotlin compare.
private func noteKey(_ note: String) -> [UInt16] {
    var out = String.UnicodeScalarView()
    var inSpace = false
    for s in trimmedNote(note).unicodeScalars {
        if isSpace(s) {
            if !inSpace { out.append(" ") }
            inSpace = true
        } else {
            out.append(s)
            inSpace = false
        }
    }
    return Array(String(out).lowercased().utf16)
}

private func containsUnits(_ hay: [UInt16], _ needle: [UInt16]) -> Bool {
    if needle.isEmpty { return true }
    if needle.count > hay.count { return false }
    for i in 0...(hay.count - needle.count) where hay[i..<(i + needle.count)].elementsEqual(needle) {
        return true
    }
    return false
}

/// Notes worth offering again under the note field: written twice or more,
/// on the same type of transaction, in categoryId (any category when nil)
/// and for income from the same source (missing is earned), so a salary is
/// never offered the mamak. Narrowed to those containing what is typed and
/// not already equal to it. Most used first, then most recent, then
/// alphabetical; each shown as last written. Ported from `repeatedNotes` in
/// android/core TxList.kt; held to `list.repeatedNotes`.
public func repeatedNotes(_ txs: [Transaction], type: TxType, categoryId: String?, source: IncomeSource?,
                          typed: String, limit: Int = 4) -> [String] {
    let wantSource = source ?? DEFAULT_INCOME_SOURCE
    struct Group { var count: Int; var last: String; var text: String }
    var groups: [[UInt16]: Group] = [:]
    for tx in txs {
        if tx.type != type { continue }
        if let categoryId, tx.categoryId != categoryId { continue }
        if type == .income && (tx.source ?? DEFAULT_INCOME_SOURCE) != wantSource { continue }
        let note = tx.note ?? ""
        let key = noteKey(note)
        if key.isEmpty { continue }
        let when = "\(tx.date)T\(tx.time ?? "00:00")"
        if var g = groups[key] {
            g.count += 1
            if when > g.last {
                g.last = when
                g.text = trimmedNote(note)
            }
            groups[key] = g
        } else {
            groups[key] = Group(count: 1, last: when, text: trimmedNote(note))
        }
    }
    let want = noteKey(typed)
    return groups
        .filter { key, g in g.count >= 2 && key != want && containsUnits(key, want) }
        .sorted { a, b in
            if a.value.count != b.value.count { return a.value.count > b.value.count }
            if a.value.last != b.value.last { return a.value.last > b.value.last }
            return a.key.lexicographicallyPrecedes(b.key)
        }
        .prefix(max(limit, 0))
        .map(\.value.text)
}
