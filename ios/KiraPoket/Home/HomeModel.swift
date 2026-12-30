import FirebaseFirestore
import Foundation
import KiraCore
import Observation
import os

/// What Home reads: FirestoreRepository adopts it; tests pass a fake.
protocol CycleSource: Sendable {
    func loadProfile(uid: String) async throws -> Profile
    func loadCycle(uid: String, profile: Profile, range: CycleRange) async throws -> CycleData
    func loadTransactionsBetween(uid: String, start: String, end: String) async throws -> [KiraCore.Transaction]
    func hasTransactionBefore(uid: String, date: String) async throws -> Bool
    func deleteTransaction(uid: String, id: String, effect: BalanceEffect, activity: String) async throws -> SaveOutcome
}

extension FirestoreRepository: CycleSource {}

/// The dashboard, as Android's HomeState: every figure computed by KiraCore.
struct HomeState {
    var loading = true
    var error: String?
    var cycle: CycleRange?
    /// False when the user never set a salary day, so the UI can say so.
    var salaryDayIsReal = true
    var salaryDay = 0
    var figures = cycleFigures([])
    /// Last cycle's, for comparisons; nil when it had nothing.
    var prevFigures: CycleFigures?
    /// Last cycle's rows, kept so a local fold can recompute without a read,
    /// and shown by Transactions' Last cycle switch.
    var prevTransactions: [KiraCore.Transaction] = []
    /// The dates prevTransactions cover.
    var prevCycle: CycleRange?
    /// The five newest across this cycle and last, as the web's Recent card.
    var recent: [KiraCore.Transaction] = []
    var spending = spendingBreakdown([], prev: nil, categories: [])
    /// The Budget card: the item to watch this cycle; nil with no budgets.
    var budget: BudgetHeadline?
    var dueSoon = DueBeforePayday(rows: [], total: 0, noAmountCount: 0)
    /// What the figures were computed from; the add form starts from it.
    var data: CycleData?
    /// A refresh or a cycle step is reading; what is on screen stays.
    var refreshing = false
    /// Cycles back from the current one: 0 is now, -1 last cycle.
    var offset = 0
    /// Anything dated before this cycle, so the back arrow has somewhere to go.
    var hasPrevCycle = false
}

/// Android's HomeViewModel. Fetches and arranges; does no arithmetic.
@MainActor @Observable
final class HomeModel {
    private(set) var state = HomeState() {
        didSet { publishCurrentCycle() }
    }

    @ObservationIgnored private let source: CycleSource
    /// Told the summary card's own figure whenever Home holds the current
    /// cycle's (offset 0, loaded): the home-screen widget's snapshot. Never
    /// for a past cycle, which would put last month's figure on the widget.
    @ObservationIgnored private let onCurrentCycle: ((_ left: Double, _ cycle: CycleRange) -> Void)?
    @ObservationIgnored private let today: () -> LocalDate
    @ObservationIgnored private var loadedFor: String?
    /// Set when a refresh is asked for while one runs; that one reads again.
    @ObservationIgnored private var refreshAgain = false
    /// Counts recordForecast, so a refresh can tell one landed while it read.
    @ObservationIgnored private var forecastWrites = 0
    @ObservationIgnored private let log = Logger(subsystem: "my.kirapoket", category: "home")

    init(source: CycleSource, today: @escaping () -> LocalDate = { .today() },
         onCurrentCycle: ((_ left: Double, _ cycle: CycleRange) -> Void)? = nil) {
        self.source = source
        self.today = today
        self.onCurrentCycle = onCurrentCycle
    }

    private func publishCurrentCycle() {
        guard let onCurrentCycle, !state.loading, state.offset == 0, let cycle = state.cycle, state.data != nil else { return }
        onCurrentCycle(state.figures.remaining, cycle)
    }

    /// Once per uid unless forced: every extra call is document reads
    /// against a daily quota this project has already hit once.
    func load(uid: String, force: Bool = false) async {
        if !force && loadedFor == uid { return }
        loadedFor = uid
        state = HomeState(loading: true)
        do {
            state = try await fetch(uid: uid, offset: 0)
            log.info("loaded \(self.state.data?.transactions.count ?? 0, privacy: .public) transactions this cycle")
        } catch {
            log.error("load failed: \(error.localizedDescription, privacy: .public)")
            loadedFor = nil // let a retry actually retry
            state = HomeState(loading: false, error: friendlyMessage(error))
        }
    }

    /// Pull to refresh. What is on screen stays while it reads, and stays if
    /// the read fails; the failure is returned as a sentence for a message.
    @discardableResult
    func refresh(uid: String) async -> String? {
        guard state.data != nil else { return nil }
        // A save during a running refresh (a reorder, then an edit): the
        // running read may predate the edit, so read once more after it
        // rather than drop the request. Dropping it left the old row on
        // screen, and the next edit could write the old value back.
        if state.refreshing { refreshAgain = true; return nil }
        state.refreshing = true
        do {
            repeat {
                refreshAgain = false
                let writes = forecastWrites
                var next = try await fetch(uid: uid, offset: state.offset)
                // The profile may have been read before that write.
                if forecastWrites != writes, let written = state.data?.profile.forecastIncome {
                    next.data?.profile.forecastIncome = written
                }
                state = next
                if refreshAgain { state.refreshing = true }
            } while refreshAgain
            loadedFor = uid
            return nil
        } catch {
            refreshAgain = false
            log.error("refresh failed: \(error.localizedDescription, privacy: .public)")
            state.refreshing = false
            return "Couldn't refresh. \(friendlyMessage(error))"
        }
    }

    /// The salary day decides the cycle, the cycle decides the rows: two
    /// round trips, not collapsible.
    private func fetch(uid: String, offset: Int) async throws -> HomeState {
        let profile = try await source.loadProfile(uid: uid)
        let day = profile.effectiveSalaryDay, now = today()
        let reference = cycleReferenceDate(salaryDay: day, offset: offset, cycleStarts: profile.cycleStarts, now: now)
        let cycle = salaryCycleRange(salaryDay: day, referenceDate: reference, cycleStarts: profile.cycleStarts)
        let prev = previousCycleRange(salaryDay: day, referenceDate: reference, cycleStarts: profile.cycleStarts)
        async let prevTxs = source.loadTransactionsBetween(uid: uid, start: cycleKey(prev.start), end: cycleKey(prev.end))
        async let hasPrev = source.hasTransactionBefore(uid: uid, date: cycleKey(cycle.start))
        let data = try await source.loadCycle(uid: uid, profile: profile, range: cycle)
        return try await summarise(data, prev: prevTxs, cycle: cycle, prevCycle: prev, salaryDay: day, salaryDayIsReal: profile.hasSalaryDay,
                                   today: now, offset: offset, hasPrevCycle: hasPrev)
    }

    /// Pages by cycles, as the web's arrows. Accounts, categories and debts
    /// are kept; only the two cycles' rows are read.
    @discardableResult
    func step(uid: String, by: Int) async -> String? {
        guard let data = state.data, !state.refreshing else { return nil }
        let offset = min(state.offset + by, 0)
        guard offset != state.offset else { return nil }
        let current = state
        state.refreshing = true
        do {
            let now = today(), starts = data.profile.cycleStarts
            let reference = cycleReferenceDate(salaryDay: current.salaryDay, offset: offset, cycleStarts: starts, now: now)
            let cycle = salaryCycleRange(salaryDay: current.salaryDay, referenceDate: reference, cycleStarts: starts)
            let prev = previousCycleRange(salaryDay: current.salaryDay, referenceDate: reference, cycleStarts: starts)
            async let txs = source.loadTransactionsBetween(uid: uid, start: cycleKey(cycle.start), end: cycleKey(cycle.end))
            async let prevTxs = source.loadTransactionsBetween(uid: uid, start: cycleKey(prev.start), end: cycleKey(prev.end))
            async let hasPrev = source.hasTransactionBefore(uid: uid, date: cycleKey(cycle.start))
            let (rows, prevRows, older) = try await (txs, prevTxs, hasPrev)
            // Taken after the reads, with no await before state is set: the
            // expected income may have been saved while they ran.
            var next = state.data ?? data
            next.transactions = rows
            state = summarise(next, prev: prevRows, cycle: cycle, prevCycle: prev, salaryDay: current.salaryDay,
                                        salaryDayIsReal: current.salaryDayIsReal, today: now, offset: offset, hasPrevCycle: older)
            return nil
        } catch {
            log.error("cycle step failed: \(error.localizedDescription, privacy: .public)")
            state.refreshing = false
            return "Couldn't load that cycle. \(friendlyMessage(error))"
        }
    }

    func retry(uid: String) async { await load(uid: uid, force: true) }

    /// Android's HomeViewModel.delete: the row, the balance put back and the
    /// activity line in one batch; folded in locally once written or queued.
    /// Nil when it failed, and then nothing on screen has changed.
    func delete(uid: String, tx: KiraCore.Transaction) async -> SaveOutcome? {
        guard let data = state.data else { return nil }
        do {
            let outcome = try await source.deleteTransaction(
                uid: uid, id: tx.id,
                effect: onlyKnownAccounts(deleteBalanceEffect(tx), data.accounts.map(\.id)),
                activity: deletedActivity(tx, data.categories))
            recordDeleted(tx)
            return outcome
        } catch {
            log.error("delete failed: \(error.localizedDescription, privacy: .public)")
            return nil
        }
    }

    // ── Folding this phone's own writes in, without a read ──────────────────
    // A re-fetch costs every category again against the daily quota, and
    // after an offline save a server read would fail outright. KiraCore
    // recomputes from the same data plus the change, as a reload would.

    /// The expected income list just written. No figure here is computed from
    /// it, so nothing is summarised again.
    func recordForecast(_ items: [ForecastItem]) {
        // A running refresh may have read the profile before the write.
        if state.refreshing { refreshAgain = true }
        forecastWrites += 1
        state.data?.profile.forecastIncome = items
    }

    func recordAdded(_ tx: KiraCore.Transaction) { fold(balanceEffect(tx), removeId: nil, add: tx) }

    func recordEdited(_ before: KiraCore.Transaction, _ after: KiraCore.Transaction) {
        fold(editBalanceEffect(before, after), removeId: before.id, add: after)
    }

    func recordDeleted(_ tx: KiraCore.Transaction) { fold(deleteBalanceEffect(tx), removeId: tx.id, add: nil) }

    private func fold(_ raw: BalanceEffect, removeId: String?, add: KiraCore.Transaction?) {
        guard var data = state.data, let cycle = state.cycle else { return }
        let effect = onlyKnownAccounts(raw, data.accounts.map(\.id))
        data.accounts = data.accounts.map { a in
            var a = a
            a.balance = projectedBalance(a.balance, effect, a.id)
            return a
        }
        // Balances move whatever the date; rows only if inside a cycle that
        // is loaded. Last cycle's rows can be edited from Transactions too.
        func within(_ range: CycleRange?) -> Bool {
            guard let range, let day = add.flatMap({ LocalDate(iso: $0.date) }) else { return false }
            return day >= range.start && day <= range.end
        }
        data.transactions = data.transactions.filter { $0.id != removeId } + (within(cycle) ? [add!] : [])
        let prev = state.prevTransactions.filter { $0.id != removeId } + (within(state.prevCycle) ? [add!] : [])
        state = summarise(data, prev: prev, cycle: cycle, prevCycle: state.prevCycle, salaryDay: state.salaryDay,
                          salaryDayIsReal: state.salaryDayIsReal, today: today(), offset: state.offset,
                          hasPrevCycle: state.hasPrevCycle)
    }

    private func summarise(_ data: CycleData, prev: [KiraCore.Transaction], cycle: CycleRange, prevCycle: CycleRange?, salaryDay: Int,
                           salaryDayIsReal: Bool, today: LocalDate, offset: Int, hasPrevCycle: Bool) -> HomeState {
        let due = dueThisCycle(data.activeCategories, cycleTransactions: data.transactions,
                               start: cycle.start, end: cycle.end, today: today)
        return HomeState(
            loading: false,
            cycle: cycle,
            salaryDayIsReal: salaryDayIsReal,
            salaryDay: salaryDay,
            figures: cycleFigures(data.transactions),
            prevFigures: prev.isEmpty ? nil : cycleFigures(prev),
            prevTransactions: prev,
            prevCycle: prevCycle,
            recent: Array(sortTransactions(data.transactions + prev).prefix(5)),
            // Every category, archived included, as the web passes them.
            spending: spendingBreakdown(data.transactions, prev: prev.isEmpty ? nil : prev, categories: data.categories),
            budget: budgetHeadline(budgetItems(data.activeCategories, data.transactions, cycle)),
            // A past cycle has nothing still due: the web empties the card there.
            dueSoon: offset < 0 ? DueBeforePayday(rows: [], total: 0, noAmountCount: 0)
                : dueBeforePayday(bills: due, debts: data.debts, today: today.description, cycleEnd: cycle.end.description),
            data: data,
            offset: offset,
            hasPrevCycle: hasPrevCycle)
    }
}

/// Firestore's messages are for developers; these are the cases a person
/// can act on, as Android words them.
func friendlyMessage(_ error: Error) -> String {
    let e = error as NSError
    guard e.domain == FirestoreErrorDomain else { return "Could not reach your data. Check your connection." }
    switch FirestoreErrorCode.Code(rawValue: e.code) {
    case .permissionDenied: return "This account cannot read that data. Try signing out and back in."
    case .unavailable: return "Can't reach your data right now. Check your connection."
    case .resourceExhausted: return "KiraPoket has hit its daily limit. It resets at midnight US Pacific."
    case .failedPrecondition: return "This build is missing a database index. The developer has to add it; retrying won't help."
    default: return "Could not load your data."
    }
}
