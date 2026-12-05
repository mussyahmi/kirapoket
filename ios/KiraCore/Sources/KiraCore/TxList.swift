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
