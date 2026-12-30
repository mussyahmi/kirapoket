import FirebaseFirestore
import KiraCore
import os

/// What became of a save.
enum SaveOutcome: Equatable {
    /// The server has it.
    case saved(id: String)
    /// On this phone and on its way; Firestore sends it when it can.
    case queued(id: String)

    var id: String {
        switch self { case let .saved(id), let .queued(id): id }
    }
}

/// Reading and writing the user's data: Android's FirestoreRepository.kt,
/// query for query. The collections are top level and every query is scoped
/// by userId, which is how the web lays them out and how the rules are
/// written. Document-to-type mapping lives in KiraCore (FirestoreMapping).
///
/// Every read is source: .server. The default falls back to the on-device
/// cache, and a query against an empty cache succeeds with no documents: on
/// Android, offline or over quota, Home then showed RM0 as though it were the
/// user's data. Server-only turns that into an error the screen can name.
final class FirestoreRepository: @unchecked Sendable {
    private let db = Firestore.firestore()
    private let log = Logger(subsystem: "my.kirapoket", category: "data")
    /// How long a write waits for the server before reporting Queued.
    static let serverWait: Duration = .seconds(4)

    // ── Reads ──────────────────────────────────────────────────────────────

    /// The profile alone: the salary day decides which dates to ask for.
    /// Hand it back to loadCycle rather than reading it twice.
    func loadProfile(uid: String) async throws -> Profile {
        let doc = try await db.collection("users").document(uid).getDocument(source: .server)
        return profile(from: plain(doc.data() ?? [:]))
    }

    /// Everything for one cycle; the four reads run together.
    func loadCycle(uid: String, profile: Profile, range: CycleRange) async throws -> CycleData {
        async let accounts = loadAccounts(uid: uid)
        async let categories = loadCategories(uid: uid)
        async let transactions = loadTransactions(uid: uid, start: cycleKey(range.start), end: cycleKey(range.end))
        async let debts = loadDebts(uid: uid)
        let (cats, archived) = try await categories
        return try await CycleData(profile: profile, accounts: accounts, categories: cats, transactions: transactions,
                                   archivedCategoryIds: archived, debts: debts)
    }

    /// One date range on its own: Home's comparison with last cycle.
    func loadTransactionsBetween(uid: String, start: String, end: String) async throws -> [KiraCore.Transaction] {
        try await loadTransactions(uid: uid, start: start, end: end)
    }

    /// Whether anything is dated before date: Home's back arrow. One document
    /// at most, on the same index as loadTransactions.
    func hasTransactionBefore(uid: String, date: String) async throws -> Bool {
        let snap = try await db.collection("transactions")
            .whereField("userId", isEqualTo: uid)
            .whereField("date", isLessThan: date)
            .order(by: "date", descending: true)
            .limit(to: 1)
            .getDocuments(source: .server)
        return !snap.isEmpty
    }

    /// One category's transactions from all time, newest first, as the
    /// website's /transactions?category=. Home holds two cycles only.
    func loadCategoryTransactions(uid: String, categoryId: String) async throws -> [KiraCore.Transaction] {
        try await db.collection("transactions")
            .whereField("userId", isEqualTo: uid)
            .whereField("categoryId", isEqualTo: categoryId)
            .order(by: "date", descending: true)
            .getDocuments(source: .server)
            .documents.map { transaction(from: plain($0.data()), id: $0.documentID) }
    }

    /// Every transaction on one category, all time, counted on the server.
    /// The delete check needs this: the loaded cycles miss older ones.
    func countCategoryTransactions(uid: String, categoryId: String) async throws -> Int {
        let snap = try await db.collection("transactions")
            .whereField("userId", isEqualTo: uid)
            .whereField("categoryId", isEqualTo: categoryId)
            .count
            .getAggregation(source: .server)
        return snap.count.intValue
    }

    private func loadTransactions(uid: String, start: String, end: String) async throws -> [KiraCore.Transaction] {
        // date is yyyy-MM-dd, which sorts as text, so a string range is a date range.
        try await db.collection("transactions")
            .whereField("userId", isEqualTo: uid)
            .whereField("date", isGreaterThanOrEqualTo: start)
            .whereField("date", isLessThanOrEqualTo: end)
            .order(by: "date", descending: true)
            .getDocuments(source: .server)
            .documents.map { transaction(from: plain($0.data()), id: $0.documentID) }
    }

    private func loadAccounts(uid: String) async throws -> [Account] {
        try await db.collection("accounts").whereField("userId", isEqualTo: uid).getDocuments(source: .server)
            .documents.map { account(from: plain($0.data()), id: $0.documentID) }
    }

    private func loadCategories(uid: String) async throws -> ([KiraCore.Category], Set<String>) {
        let docs = try await db.collection("categories").whereField("userId", isEqualTo: uid).getDocuments(source: .server).documents
        let archived = Set(docs.filter { $0.data()["archived"] as? Bool == true }.map(\.documentID))
        return (docs.map { category(from: plain($0.data()), id: $0.documentID) }, archived)
    }

    /// All debts, as the web reads them: a settled == false filter would miss
    /// one saved before that field was always written.
    private func loadDebts(uid: String) async throws -> [DueDebt] {
        try await db.collection("debts").whereField("userId", isEqualTo: uid).getDocuments(source: .server)
            .documents.compactMap { debt(from: plain($0.data()), id: $0.documentID) }
    }

    /// Timestamps as Dates, so KiraCore needs no Firebase types.
    private func plain(_ d: [String: Any]) -> [String: Any] {
        d.mapValues { ($0 as? Timestamp)?.dateValue() ?? $0 }
    }

    // ── Writes ─────────────────────────────────────────────────────────────
    // The transaction, its balance change and its activity entry in one
    // batch, as the web's addTransaction. The balance moves by increment,
    // never to a value computed from what was loaded: another device may
    // have moved it since. effect must already be onlyKnownAccounts.

    func addTransaction(uid: String, fields: [String: Any], effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
        let batch = db.batch()
        let ref = db.collection("transactions").document()
        batch.setData(fields.merging(["userId": uid, "createdAt": Timestamp(date: Date())]) { _, new in new }, forDocument: ref)
        addSideEffects(batch, uid: uid, effect: effect, type: "transaction_add", activity: activity)
        return try await commit(batch, id: ref.documentID)
    }

    /// A nil value deletes that field, as undefined does on the web.
    func updateTransaction(uid: String, id: String, fields: [String: Any?], effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.updateData(fields.mapValues { $0 ?? FieldValue.delete() }, forDocument: db.collection("transactions").document(id))
        addSideEffects(batch, uid: uid, effect: effect, type: "transaction_edit", activity: activity)
        return try await commit(batch, id: id)
    }

    func deleteTransaction(uid: String, id: String, effect: BalanceEffect, activity: String) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.deleteDocument(db.collection("transactions").document(id))
        addSideEffects(batch, uid: uid, effect: effect, type: "transaction_delete", activity: activity)
        return try await commit(batch, id: id)
    }

    // ── Categories ─────────────────────────────────────────────────────────
    // The fields come from KiraCore's categoryCreateFields / categoryEditFields,
    // the rules the website saves with, so both write one document.

    func addCategory(uid: String, fields: [String: Any?]) async throws -> SaveOutcome {
        let batch = db.batch()
        let ref = db.collection("categories").document()
        var doc: [String: Any] = ["userId": uid]
        for (k, v) in fields { if let v { doc[k] = v } }
        batch.setData(doc, forDocument: ref)
        return try await commit(batch, id: ref.documentID)
    }

    /// A nil value deletes that field, as the website's updateCategory.
    func updateCategory(id: String, fields: [String: Any?]) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.updateData(fields.mapValues { $0 ?? FieldValue.delete() }, forDocument: db.collection("categories").document(id))
        return try await commit(batch, id: id)
    }

    func deleteCategory(id: String) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.deleteDocument(db.collection("categories").document(id))
        return try await commit(batch, id: id)
    }

    /// One set of siblings in a new order: sortOrder is each one's index.
    func reorderCategories(_ ids: [String]) async throws -> SaveOutcome {
        let batch = db.batch()
        for (i, id) in ids.enumerated() {
            batch.updateData(["sortOrder": i], forDocument: db.collection("categories").document(id))
        }
        return try await commit(batch, id: ids.first ?? "")
    }

    /// Archives or brings back a category, with the activity entry the website writes.
    func setCategoryArchived(uid: String, id: String, name: String, archived: Bool) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.updateData(["archived": archived], forDocument: db.collection("categories").document(id))
        batch.setData(activityFields(uid: uid, type: "category_archive",
                                     description: "\(archived ? "Archived" : "Unarchived") category \"\(name)\"",
                                     timestamp: Timestamp(date: Date())),
                      forDocument: db.collection("activities").document())
        return try await commit(batch, id: id)
    }

    // ── Accounts ───────────────────────────────────────────────────────────
    // The fields come from KiraCore's accountWriteFields, the rule the
    // website saves with. Activity types and words are the website's.

    func addAccount(uid: String, fields: [String: Any]) async throws -> SaveOutcome {
        let batch = db.batch()
        let ref = db.collection("accounts").document()
        let name = fields["name"] as? String ?? ""
        batch.setData(fields.merging(["userId": uid, "createdAt": Timestamp(date: Date())]) { _, new in new }, forDocument: ref)
        batch.setData(activityFields(uid: uid, type: "account_add", description: "Added account \"\(name)\"", timestamp: Timestamp(date: Date())),
                      forDocument: db.collection("activities").document())
        return try await commit(batch, id: ref.documentID)
    }

    /// Edit writes no activity, as the website.
    func updateAccount(id: String, fields: [String: Any]) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.updateData(fields, forDocument: db.collection("accounts").document(id))
        return try await commit(batch, id: id)
    }

    func deleteAccount(uid: String, id: String, name: String) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.deleteDocument(db.collection("accounts").document(id))
        batch.setData(activityFields(uid: uid, type: "account_delete", description: "Deleted account \"\(name)\"", timestamp: Timestamp(date: Date())),
                      forDocument: db.collection("activities").document())
        return try await commit(batch, id: id)
    }

    func setAccountArchived(uid: String, id: String, name: String, archived: Bool) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.updateData(["archived": archived], forDocument: db.collection("accounts").document(id))
        batch.setData(activityFields(uid: uid, type: "account_archive",
                                     description: "\(archived ? "Archived" : "Unarchived") account \"\(name)\"",
                                     timestamp: Timestamp(date: Date())),
                      forDocument: db.collection("activities").document())
        return try await commit(batch, id: id)
    }

    /// The active accounts in a new order: sortOrder is each one's index.
    func reorderAccounts(_ ids: [String]) async throws -> SaveOutcome {
        let batch = db.batch()
        for (i, id) in ids.enumerated() {
            batch.updateData(["sortOrder": i], forDocument: db.collection("accounts").document(id))
        }
        return try await commit(batch, id: ids.first ?? "")
    }

    /// Every transaction on the account, all time, on the server: money out
    /// of it plus transfers into it, as the website's countAccountTransactions.
    func countAccountTransactions(uid: String, accountId: String) async throws -> Int {
        let base = db.collection("transactions").whereField("userId", isEqualTo: uid)
        let from = try await base.whereField("accountId", isEqualTo: accountId).count.getAggregation(source: .server)
        let to = try await base.whereField("toAccountId", isEqualTo: accountId).count.getAggregation(source: .server)
        return from.count.intValue + to.count.intValue
    }

    /// The account's transactions from all time, newest first, as the
    /// website's /transactions?account=.
    func loadAccountTransactions(uid: String, accountId: String) async throws -> [KiraCore.Transaction] {
        func read(_ field: String) async throws -> [KiraCore.Transaction] {
            try await db.collection("transactions")
                .whereField("userId", isEqualTo: uid)
                .whereField(field, isEqualTo: accountId)
                .order(by: "date", descending: true)
                .getDocuments(source: .server)
                .documents.map { transaction(from: plain($0.data()), id: $0.documentID) }
        }
        return mergeAccountRows(try await read("accountId"), try await read("toAccountId"))
    }

    // ── Profile ────────────────────────────────────────────────────────────

    /// The whole expected income list, as the website writes it. No activity
    /// entry, as there. A merge, not an update: only the website creates
    /// users/{uid}, so a phone-first user may not have the document yet.
    func saveForecastIncome(uid: String, items: [ForecastItem]) async throws -> SaveOutcome {
        let batch = db.batch()
        batch.setData(["uid": uid, "forecastIncomeItems": forecastWire(items)],
                      forDocument: db.collection("users").document(uid), merge: true)
        return try await commit(batch, id: uid)
    }

    private func addSideEffects(_ batch: WriteBatch, uid: String, effect: BalanceEffect, type: String, activity: String) {
        for (accountId, delta) in effect {
            batch.updateData(["balance": FieldValue.increment(delta)], forDocument: db.collection("accounts").document(accountId))
        }
        batch.setData(activityFields(uid: uid, type: type, description: activity, timestamp: Timestamp(date: Date())),
                      forDocument: db.collection("activities").document())
    }

    /// Firestore applies a batch locally at once and sends it when it can;
    /// the commit completes on the server's answer. Wait a few seconds for
    /// it and, failing that, report Queued: the SDK retries when back online.
    /// A rejection before the wait is up throws, which the caller reports.
    private func commit(_ batch: WriteBatch, id: String) async throws -> SaveOutcome {
        let log = self.log
        let answer = AsyncThrowingStream<Void, Error> { continuation in
            batch.commit { error in
                if let error {
                    log.error("write rejected: \(error.localizedDescription, privacy: .public)")
                    continuation.finish(throwing: error)
                } else {
                    continuation.yield(())
                    continuation.finish()
                }
            }
        }
        return try await withThrowingTaskGroup(of: SaveOutcome.self) { group in
            group.addTask {
                for try await _ in answer { return .saved(id: id) }
                return .saved(id: id)
            }
            group.addTask {
                try await Task.sleep(for: Self.serverWait)
                return .queued(id: id)
            }
            let first = try await group.next()!
            group.cancelAll()
            return first
        }
    }
}

/// What Categories and the all-time Transactions list read and write.
/// FirestoreRepository adopts it; the demo answers without a server.
protocol CategoryStore: Sendable {
    func loadCategoryTransactions(uid: String, categoryId: String) async throws -> [KiraCore.Transaction]
    func countCategoryTransactions(uid: String, categoryId: String) async throws -> Int
    func addCategory(uid: String, fields: [String: Any?]) async throws -> SaveOutcome
    func updateCategory(id: String, fields: [String: Any?]) async throws -> SaveOutcome
    func deleteCategory(id: String) async throws -> SaveOutcome
    func reorderCategories(_ ids: [String]) async throws -> SaveOutcome
    func setCategoryArchived(uid: String, id: String, name: String, archived: Bool) async throws -> SaveOutcome
}

extension FirestoreRepository: CategoryStore {}

/// The Accounts screen's reads and writes, so the demo can stand in.
protocol AccountStore: Sendable {
    func addAccount(uid: String, fields: [String: Any]) async throws -> SaveOutcome
    func updateAccount(id: String, fields: [String: Any]) async throws -> SaveOutcome
    func deleteAccount(uid: String, id: String, name: String) async throws -> SaveOutcome
    func setAccountArchived(uid: String, id: String, name: String, archived: Bool) async throws -> SaveOutcome
    func reorderAccounts(_ ids: [String]) async throws -> SaveOutcome
    func countAccountTransactions(uid: String, accountId: String) async throws -> Int
    func loadAccountTransactions(uid: String, accountId: String) async throws -> [KiraCore.Transaction]
}

extension FirestoreRepository: AccountStore {}

/// Budget's write to the user document, so the demo can stand in.
protocol ProfileStore: Sendable {
    func saveForecastIncome(uid: String, items: [ForecastItem]) async throws -> SaveOutcome
}

extension FirestoreRepository: ProfileStore {}

/// An account's rows from its two queries, out of it and into it: a
/// transfer to itself comes back from both and is listed once. Newest first,
/// then by id, so the order is stable.
func mergeAccountRows(_ from: [KiraCore.Transaction], _ to: [KiraCore.Transaction]) -> [KiraCore.Transaction] {
    var seen = Set<String>()
    return (from + to).filter { seen.insert($0.id).inserted }
        .sorted { $0.date != $1.date ? $0.date > $1.date : $0.id < $1.id }
}

/// One activity-log entry, as the website writes it, plus which client wrote
/// it so the admin page can split active users by platform.
func activityFields(uid: String, type: String, description: String, timestamp: Any) -> [String: Any] {
    ["userId": uid, "type": type, "description": description, "platform": "ios", "timestamp": timestamp]
}
