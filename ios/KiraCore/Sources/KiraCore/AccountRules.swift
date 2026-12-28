import Foundation

/// The Accounts form and delete sheet, ported from the website's
/// `src/lib/accountRules.ts` through `:core`'s AccountRules.kt, held to
/// fixtures/money.json `accountRules`.

/// The web's types and labels, in its order.
public let accountTypes: [(String, String)] = [
    ("bank", "Bank"), ("cash", "Cash"), ("ewallet", "E-wallet"),
    ("credit", "Credit card"), ("savings", "Savings"), ("other", "Other"),
]

public struct AccountForm: Equatable, Sendable {
    public var name: String
    public var type: String
    public var balance: String
    public var earmarked: Bool
    public init(name: String = "", type: String = "bank", balance: String = "", earmarked: Bool = false) {
        self.name = name; self.type = type; self.balance = balance; self.earmarked = earmarked
    }
}

/// Strict, as the web's Number(): "1,200.50", "RM50" and "12d" are refused.
private func amountOf(_ s: String) -> Double? {
    let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !t.isEmpty, let d = Double(t), d.isFinite else { return nil }
    return d
}

/// The first thing wrong with the form, in the website's words, or nil.
public func validateAccountForm(_ form: AccountForm) -> String? {
    if form.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Account name is required." }
    if amountOf(form.balance) == nil { return "Please enter a valid balance." }
    return nil
}

/// What a save writes: the name trimmed, the balance rounded to the sen as
/// the web's Math.round(x*100)/100 (a half goes towards +infinity).
public func accountWriteFields(_ form: AccountForm) -> [String: Any] {
    [
        "name": form.name.trimmingCharacters(in: .whitespacesAndNewlines),
        "type": form.type,
        "balance": ((amountOf(form.balance) ?? 0) * 100 + 0.5).rounded(.down) / 100,
        "earmarked": form.earmarked,
    ]
}

public struct AccountDeleteState: Equatable, Sendable {
    public let kind: String
    public let offerArchive: Bool
}

/// "failed" when the count can't reach the server (offline, a queued delete
/// would land over transactions the loaded cycles miss), "checking" while it
/// loads, "blocked" when anything links, "free" otherwise.
public func accountDeleteState(linkedTxCount: Int?, archived: Bool, countFailed: Bool = false) -> AccountDeleteState {
    if countFailed { return AccountDeleteState(kind: "failed", offerArchive: false) }
    guard let n = linkedTxCount else { return AccountDeleteState(kind: "checking", offerArchive: false) }
    return n > 0 ? AccountDeleteState(kind: "blocked", offerArchive: !archived) : AccountDeleteState(kind: "free", offerArchive: false)
}

/// The edit form's balance, to the sen, as the web's toFixed(2): from the
/// exact binary value (C printf's 20 places), ties away from zero, so
/// increment drift never shows.
public func accountBalanceInput(_ balance: Double) -> String {
    // C's printf writes the exact digits; Foundation's String(format:) stops at 17.
    var buf = [CChar](repeating: 0, count: 64)
    _ = withVaList([balance]) { vsnprintf(&buf, buf.count, "%.20f", $0) }
    var exact = Decimal(string: String(cString: buf), locale: Locale(identifier: "en_US_POSIX")) ?? Decimal(balance)
    var rounded = Decimal()
    NSDecimalRound(&rounded, &exact, 2, .plain)
    let f = NumberFormatter()
    f.locale = Locale(identifier: "en_US_POSIX")
    f.minimumFractionDigits = 2; f.maximumFractionDigits = 2
    f.minimumIntegerDigits = 1; f.usesGroupingSeparator = false
    return f.string(from: rounded as NSDecimalNumber) ?? String(format: "%.2f", balance)
}
