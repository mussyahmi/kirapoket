import Foundation

// What the transaction form refuses to save, ported from android/core
// TxValidation.kt; held to the validation and amountInput cases.

public enum Whose: String, Sendable { case mine, others, both }

nonisolated(unsafe) private let amountPattern = try! Regex(#"\d+(\.\d{0,2})?"#)
nonisolated(unsafe) private let leadingNumber = try! Regex(#"\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?"#)

/// Digits, then at most two decimals. Refused at the keystroke otherwise.
public func isAmountInput(_ value: String) -> Bool {
    value.isEmpty || value.wholeMatch(of: amountPattern) != nil && value.allSatisfy(\.isASCII)
}

/// JavaScript's parseFloat: the longest leading number, or NaN.
func jsParseFloat(_ s: String) -> Double {
    guard let m = s.prefixMatch(of: leadingNumber) else { return .nan }
    return strtod(String(s[m.range]).trimmingCharacters(in: .whitespaces), nil)
}

public struct TransactionDraft: Equatable, Sendable {
    public var type: TxType
    public var amount: String
    public var date: String
    public var accountId: String
    public var toAccountId: String
    public var l1Id: String?
    public var l2Id: String?
    public var l3Id: String?
    /// How many choices the next level down offers under the current pick.
    public var l2Count: Int
    public var l3Count: Int
    public var whose: Whose
    public var othersPart: String

    public init(type: TxType, amount: String, date: String, accountId: String, toAccountId: String = "",
                l1Id: String? = nil, l2Id: String? = nil, l3Id: String? = nil, l2Count: Int = 0, l3Count: Int = 0,
                whose: Whose = .mine, othersPart: String = "") {
        self.type = type; self.amount = amount; self.date = date; self.accountId = accountId
        self.toAccountId = toAccountId; self.l1Id = l1Id; self.l2Id = l2Id; self.l3Id = l3Id
        self.l2Count = l2Count; self.l3Count = l3Count; self.whose = whose; self.othersPart = othersPart
    }
}

/// The first thing wrong with the draft, or nil if it can be saved.
public func validateTransactionDraft(_ d: TransactionDraft) -> String? {
    let amount = jsParseFloat(d.amount)
    if d.amount.isEmpty || amount.isNaN || amount <= 0 { return "Please enter a valid amount." }
    if d.date.isEmpty { return "Please select a date." }
    if d.accountId.isEmpty { return "Please select an account." }
    if d.type == .transfer && d.toAccountId.isEmpty { return "Please select a destination account." }
    if d.type == .transfer && d.accountId == d.toAccountId { return "Source and destination accounts must differ." }
    if d.type == .expense {
        if d.l1Id == nil { return "Please select a category." }
        if d.l2Count > 0 && d.l2Id == nil { return "Please select a subcategory." }
        if d.l2Id != nil && d.l3Count == 0 { return "This subcategory has no items. Please add items first." }
        if d.l2Id != nil && d.l3Id == nil { return "Please select an item." }
        if d.whose == .both {
            let o = jsParseFloat(d.othersPart)
            if d.othersPart.isEmpty || !o.isFinite || o <= 0 { return "Enter how much was someone else's money." }
            if o >= amount {
                return "Someone else's part must be less than the amount. If it was all theirs, pick \"Someone else's\"."
            }
        }
    }
    return nil
}
