import Foundation
import KiraCore
import Observation
import os

/// What the form writes: FirestoreRepository adopts it; tests pass a fake.
protocol TransactionWriter: Sendable {
    func addTransaction(uid: String, fields: [String: Any], effect: BalanceEffect, activity: String) async throws -> SaveOutcome
    func updateTransaction(uid: String, id: String, fields: [String: Any?], effect: BalanceEffect, activity: String) async throws -> SaveOutcome
}

extension FirestoreRepository: TransactionWriter {}

/// Android's ExpenseForm: what has been picked.
struct ExpenseForm {
    var type: TxType = .expense
    var amount = ""
    var date: LocalDate
    /// Hour and minute, as the time picker gives them.
    var time: (hour: Int, minute: Int)
    var accountId = ""
    /// Transfer only: where the money goes.
    var toAccountId = ""
    /// Income only: where the money came from, which decides if it counts as income.
    var source: IncomeSource = DEFAULT_INCOME_SOURCE
    /// Expense only: whose money paid. Only your part counts as spending.
    var whose: Whose = .mine
    /// With `.both`: how much was someone else's, as typed.
    var othersPart = ""
    var l1Id: String?
    var l2Id: String?
    var l3Id: String?
    var note = ""
    /// The validation message to show, if the last attempt was refused.
    var error: String?
    /// The confirm sheet is open.
    var confirming = false
    var saving = false
    /// Set once saved; the form closes on it.
    var outcome: SaveOutcome?
    /// What was saved, with its new id, so Home can fold it in without a read.
    var saved: KiraCore.Transaction?

    var hhmm: String { String(format: "%02d:%02d", time.hour, time.minute) }
}

/// One account's balance before and after the save.
struct AccountImpact: Identifiable {
    let account: Account
    let before: Double
    let after: Double
    var id: String { account.id }
}

/// Everything the confirm sheet shows, worked out when it opens.
struct ExpensePreview {
    let type: TxType
    let amount: Double
    let date: LocalDate
    let time: String
    let accountName: String
    let toAccountName: String?
    let categoryPath: String
    let sourceLabel: String?
    let sourceExcluded: Bool
    let note: String
    let impacts: [AccountImpact]
    let budget: BudgetImpact?
}

/// Android's AddExpenseViewModel. Every rule comes from KiraCore; this keeps
/// the picks and asks, and decides nothing itself.
@MainActor @Observable
final class AddExpenseModel {
    private(set) var form: ExpenseForm

    let isEdit: Bool
    let confirmBeforeSaving: Bool
    /// Active accounts, plus either account of the row being edited if it has
    /// since been archived: dropping it would silently move the money.
    let accounts: [Account]
    /// Roots with something under them, Needs then Wants then Savings.
    let level1: [KiraCore.Category]

    @ObservationIgnored private let uid: String
    @ObservationIgnored private let data: CycleData
    @ObservationIgnored private let cycle: CycleRange
    @ObservationIgnored private let editing: KiraCore.Transaction?
    /// Last cycle's rows, already loaded for Home: more notes to offer again.
    @ObservationIgnored private let noteHistory: [KiraCore.Transaction]
    @ObservationIgnored private let writer: TransactionWriter
    @ObservationIgnored private let active: [KiraCore.Category]
    @ObservationIgnored private let log = Logger(subsystem: "my.kirapoket", category: "expense")

    init(uid: String, data: CycleData, cycle: CycleRange, editing: KiraCore.Transaction? = nil,
         noteHistory: [KiraCore.Transaction] = [],
         writer: TransactionWriter = FirestoreRepository(),
         today: LocalDate = .today(), now: (Int, Int) = AddExpenseModel.clockNow()) {
        self.uid = uid
        self.data = data
        self.cycle = cycle
        self.editing = editing
        self.noteHistory = noteHistory
        self.writer = writer
        isEdit = editing != nil
        confirmBeforeSaving = data.profile.confirmBeforeSaving
        accounts = data.activeAccounts + data.accounts.filter { a in
            a.archived && editing.map { a.id == $0.accountId || a.id == $0.toAccountId } == true
        }
        let active = data.activeCategories
        self.active = active
        let order = ["needs": 0, "wants": 1, "savings": 2]
        level1 = active
            .filter { c in c.level == 1 && active.contains { $0.level == 2 && $0.parentId == c.id } }
            .enumerated().sorted { a, b in
                let (x, y) = (order[a.element.type ?? ""] ?? 9, order[b.element.type ?? ""] ?? 9)
                return x != y ? x < y : a.offset < b.offset
            }.map(\.element)
        form = ExpenseForm(date: today, time: now)
        if let editing { form = formFor(editing, now: now) }
    }

    nonisolated static func clockNow() -> (Int, Int) {
        let c = Calendar.current.dateComponents([.hour, .minute], from: Date())
        return (c.hour ?? 0, c.minute ?? 0)
    }

    /// The edit form starts from the saved row, walked up to its root for the pickers.
    private func formFor(_ tx: KiraCore.Transaction, now: (Int, Int)) -> ExpenseForm {
        var chain: [KiraCore.Category] = []
        var next = data.categories.first { $0.id == tx.categoryId }
        while let c = next, chain.count < 3 {
            chain.insert(c, at: 0)
            next = c.parentId.flatMap { p in data.categories.first { $0.id == p } }
        }
        let parts = tx.time?.split(separator: ":").compactMap { Int($0) } ?? []
        var f = ExpenseForm(date: LocalDate(iso: tx.date) ?? form.date,
                            time: parts.count >= 2 ? (parts[0], parts[1]) : now)
        f.type = tx.type
        f.amount = amountText(tx.amount)
        f.accountId = tx.accountId
        f.toAccountId = tx.toAccountId ?? ""
        f.source = tx.source ?? DEFAULT_INCOME_SOURCE
        f.whose = tx.forOthers ? .others : (tx.othersAmount ?? 0) > 0 ? .both : .mine
        f.othersPart = (tx.othersAmount ?? 0) > 0 ? amountText(tx.othersAmount!) : ""
        f.l1Id = chain.count > 0 ? chain[0].id : nil
        f.l2Id = chain.count > 1 ? chain[1].id : nil
        f.l3Id = chain.count > 2 ? chain[2].id : nil
        f.note = tx.note ?? ""
        return f
    }

    func level2() -> [KiraCore.Category] { children(form.l1Id, level: 2) }
    func level3() -> [KiraCore.Category] { children(form.l2Id, level: 3) }

    private func children(_ parentId: String?, level: Int) -> [KiraCore.Category] {
        guard let parentId else { return [] }
        return active.filter { $0.level == level && $0.parentId == parentId }
            .enumerated().sorted { a, b in
                let (x, y) = (a.element.sortOrder ?? 0, b.element.sortOrder ?? 0)
                return x != y ? x < y : a.offset < b.offset
            }.map(\.element)
    }

    /// A transfer's destinations: anywhere but where it comes from.
    func toAccounts() -> [Account] { accounts.filter { $0.id != form.accountId } }

    // ── Edits ─────────────────────────────────────────────────────────────

    /// Refused at the keystroke, as on the web, so the field never holds junk.
    func setAmount(_ value: String) { if isAmountInput(value) { form.amount = value; form.error = nil } }
    func setDate(_ date: LocalDate) { form.date = date; form.error = nil }
    func setTime(_ hour: Int, _ minute: Int) { form.time = (hour, minute) }

    /// The web's type switch: category picks go, a source only belongs to
    /// income, whose money only to an expense.
    func setType(_ type: TxType) {
        guard form.type != type else { return }
        form.type = type
        form.l1Id = nil; form.l2Id = nil; form.l3Id = nil
        if type != .income { form.source = DEFAULT_INCOME_SOURCE }
        if type != .expense { form.whose = .mine; form.othersPart = "" }
        form.error = nil
    }

    func setSource(_ s: IncomeSource) { form.source = s; form.error = nil }
    func setWhose(_ w: Whose) { form.whose = w; form.error = nil }
    func setOthersPart(_ value: String) { if isAmountInput(value) { form.othersPart = value; form.error = nil } }

    /// Your part of a split, for the hint while typing; KiraCore's ownShare,
    /// so the hint cannot disagree with the dashboard.
    func ownPart() -> Double? {
        guard form.type == .expense, form.whose == .both,
              let amount = Double(form.amount), let theirs = Double(form.othersPart) else { return nil }
        let own = ownShare(KiraCore.Transaction(type: .expense, amount: amount, othersAmount: theirs))
        return own > 0 ? own : nil
    }

    /// Picking the destination as the source clears the destination.
    func setAccount(_ id: String) {
        form.accountId = id
        if form.toAccountId == id { form.toAccountId = "" }
        form.error = nil
    }

    func setToAccount(_ id: String) { form.toAccountId = id; form.error = nil }
    func setNote(_ note: String) { form.note = note }

    /// Notes written twice or more, offered under the note field so a repeat
    /// is one tap: in the picked item, narrowed by what is typed. Only once
    /// everything else would save (amount, account, category down to its
    /// item), so what is offered belongs to that item and not to whatever
    /// was picked half way. KiraCore's repeatedNotes, the web's rule, over
    /// the rows this form already holds (this cycle); no extra read.
    func noteOptions() -> [String] {
        guard validateTransactionDraft(draft()) == nil else { return [] }
        return repeatedNotes(data.transactions + noteHistory,
                      type: form.type,
                      categoryId: form.type == .expense ? (form.l3Id ?? form.l2Id ?? form.l1Id) : nil,
                      source: form.type == .income ? form.source : nil,
                      typed: form.note)
    }

    /// Tapping the picked root again keeps it: an expense always has one.
    func pickL1(_ id: String) {
        guard form.l1Id != id else { return }
        form.l1Id = id; form.l2Id = nil; form.l3Id = nil; form.error = nil
    }

    func pickL2(_ id: String) {
        guard form.l2Id != id else { return }
        form.l2Id = id; form.l3Id = nil; form.error = nil
    }

    /// The item can be tapped off again, as on the web.
    func pickL3(_ id: String) { form.l3Id = form.l3Id == id ? nil : id; form.error = nil }

    // ── Saving ────────────────────────────────────────────────────────────

    private func draft() -> TransactionDraft {
        TransactionDraft(type: form.type, amount: form.amount, date: form.date.description,
                         accountId: form.accountId, toAccountId: form.toAccountId,
                         l1Id: form.l1Id, l2Id: form.l2Id, l3Id: form.l3Id,
                         l2Count: level2().count, l3Count: level3().count,
                         whose: form.whose, othersPart: form.othersPart)
    }

    /// The web's doSave payload: a destination only for a transfer, a source
    /// only for income, a category for anything but a transfer.
    private func transaction() -> KiraCore.Transaction {
        var t = editing ?? KiraCore.Transaction()
        t.type = form.type
        t.amount = Double(form.amount) ?? 0
        t.date = form.date.description
        t.time = form.hhmm
        t.accountId = form.accountId
        t.toAccountId = form.type == .transfer ? form.toAccountId : nil
        t.categoryId = form.type == .transfer ? nil : (form.l3Id ?? form.l2Id ?? form.l1Id)
        t.source = form.type == .income ? form.source : nil
        t.forOthers = form.type == .expense && form.whose == .others
        t.othersAmount = form.type == .expense && form.whose == .both ? Double(form.othersPart) : nil
        let note = form.note.trimmingCharacters(in: .whitespacesAndNewlines)
        t.note = note.isEmpty ? nil : note
        return t
    }

    /// What saving moves: the whole amount for a new row, the difference for an edit.
    private func effect(_ tx: KiraCore.Transaction) -> BalanceEffect {
        onlyKnownAccounts(editing.map { editBalanceEffect($0, tx) } ?? balanceEffect(tx), data.accounts.map(\.id))
    }

    /// What the confirm sheet shows for the current form; nil while it is invalid.
    func preview() -> ExpensePreview? {
        guard validateTransactionDraft(draft()) == nil else { return nil }
        let tx = transaction()
        // An old row's account may since have been deleted on the web: it
        // still saves, named as the detail sheet names it, and moves nothing.
        let account = accounts.first { $0.id == form.accountId }
        let effect = effect(tx)
        let moved = data.accounts.filter { a in effect.contains { $0.0 == a.id } }
        let inLoadedCycle = form.date >= cycle.start && form.date <= cycle.end
        let meta = tx.source.map(incomeSourceMeta)
        let sourceLabel: String? = meta?.label ?? {
            guard tx.type == .expense else { return nil }
            if tx.forOthers { return "Someone else's money" }
            if othersShare(tx) > 0 { return "\(formatRinggit(othersShare(tx))) someone else's · \(formatRinggit(ownShare(tx))) yours" }
            return nil
        }()
        return ExpensePreview(
            type: tx.type, amount: tx.amount, date: form.date, time: form.hhmm,
            accountName: account?.name ?? "Unknown account",
            toAccountName: tx.toAccountId.flatMap { id in accounts.first { $0.id == id }?.name },
            categoryPath: tx.type == .expense ? categoryPath(tx.categoryId, data.categories) : "",
            sourceLabel: sourceLabel,
            sourceExcluded: meta.map { !$0.isIncome } ?? false,
            note: form.note.trimmingCharacters(in: .whitespacesAndNewlines),
            impacts: (moved.isEmpty ? (account.map { [$0] } ?? []) : moved).map {
                AccountImpact(account: $0, before: $0.balance, after: projectedBalance($0.balance, effect, $0.id))
            },
            // An item only, inside the cycle this phone loaded, and only your part.
            budget: tx.type == .expense && !tx.forOthers && inLoadedCycle ? form.l3Id.flatMap {
                computeBudgetImpact(categories: data.categories, transactions: data.transactions, categoryId: $0,
                                    amount: ownShare(tx), cycleStartStr: cycleKey(cycle.start),
                                    cycleEndStr: cycleKey(cycle.end), excludeTransactionId: editing?.id)
            } : nil)
    }

    /// Validates; then opens the confirm sheet, or saves straight away if
    /// the user turned confirming off. Returns the outcome of a direct save.
    func submit() async -> SaveOutcome? {
        if let problem = validateTransactionDraft(draft()) {
            form.error = problem
            return nil
        }
        if confirmBeforeSaving { form.confirming = true; return nil }
        return await save()
    }

    func dismissConfirm() { form.confirming = false }

    /// One write however many times it is called: while in flight, and
    /// after it landed while the form is still closing.
    func save() async -> SaveOutcome? {
        guard !form.saving, form.outcome == nil else { return nil }
        let tx = transaction()
        form.saving = true
        form.error = nil
        do {
            let outcome: SaveOutcome
            if let editing {
                outcome = try await writer.updateTransaction(
                    uid: uid, id: editing.id, fields: updateFields(for: tx), effect: effect(tx),
                    activity: editedActivity(editing, tx, data.categories))
            } else {
                outcome = try await writer.addTransaction(
                    uid: uid, fields: addFields(for: tx), effect: effect(tx),
                    activity: addedActivity(tx, data.categories))
            }
            var saved = tx
            saved.id = outcome.id
            // The repository stamps a new row with the time now; the same
            // here, so "Last added" shows it before any re-read. An edit keeps
            // the row's own.
            if editing == nil { saved.createdAt = Int64((Date().timeIntervalSince1970 * 1000).rounded()) }
            form.saving = false
            form.confirming = false
            form.outcome = outcome
            form.saved = saved
            return outcome
        } catch {
            log.error("save failed: \(error.localizedDescription, privacy: .public)")
            form.saving = false
            form.confirming = false
            form.error = "Could not save this transaction. Nothing was changed; try again."
            return nil
        }
    }
}

/// An amount as the web's edit form shows it: "12.5", and "4500".
private func amountText(_ amount: Double) -> String {
    amount == amount.rounded() && abs(amount) < 1e15 ? String(Int64(amount)) : String(amount)
}
