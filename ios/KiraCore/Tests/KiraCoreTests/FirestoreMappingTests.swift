import XCTest
@testable import KiraCore

/// Documents to KiraCore types and back, as FirestoreRepository.kt and
/// AddExpenseViewModel.kt map them. Values arrive as Firestore's iOS SDK
/// hands them over: NSNumber for every number, Date for a Timestamp (the app
/// converts Timestamp before calling in).
final class FirestoreMappingTests: XCTestCase {
    let expenseDoc: [String: Any] = [
        "userId": "u1", "type": "expense", "amount": NSNumber(value: 12.5), "date": "2026-12-03", "time": "08:15",
        "accountId": "bank", "categoryId": "groceries", "othersAmount": NSNumber(value: 4), "note": "Mydin",
        "createdAt": Date(timeIntervalSince1970: 1_765_000_000.25),
    ]

    func testATransactionsDocumentMapsToATransaction() {
        let t = transaction(from: expenseDoc, id: "t1")
        XCTAssertEqual(t, Transaction(id: "t1", type: .expense, amount: 12.5, date: "2026-12-03", accountId: "bank",
                                      categoryId: "groceries", othersAmount: 4, time: "08:15", note: "Mydin",
                                      createdAt: 1_765_000_000_250))
    }

    /// Rows from before createdAt was written, and the phone's own unsynced
    /// ones, have none: "Last added" skips them rather than guessing.
    func testATransactionWithoutCreatedAtHasNone() {
        var d = expenseDoc; d["createdAt"] = nil
        XCTAssertNil(transaction(from: d, id: "t1").createdAt)
    }

    func testAWholeNumberAmountReadsAsADouble() {
        var d = expenseDoc; d["amount"] = NSNumber(value: 20)
        XCTAssertEqual(transaction(from: d, id: "t1").amount, 20)
    }

    func testIncomeSourcesReadAsTheWebWritesThem() {
        for s in ["earned", "gift", "returned", "borrowed", "withdrawn", "held"] {
            let t = transaction(from: ["type": "income", "amount": NSNumber(value: 1), "source": s], id: "i")
            XCTAssertEqual(t.source?.rawValue, s)
        }
    }

    func testAnUnknownOrMissingSourceIsNilAsKotlinMapsIt() {
        XCTAssertNil(transaction(from: ["type": "income", "source": "lottery"], id: "i").source)
        XCTAssertNil(transaction(from: ["type": "income"], id: "i").source)
    }

    func testAnUnknownTypeIsAnExpenseAsOnAndroid() {
        XCTAssertEqual(transaction(from: ["type": "mystery"], id: "x").type, .expense)
    }

    func testSettledDebtsAndForOthersAreCarried() {
        let t = transaction(from: ["type": "expense", "forOthers": true, "settledDebtIds": ["d1", 3, "d2"]], id: "x")
        XCTAssertTrue(t.forOthers)
        XCTAssertEqual(t.settledDebtIds, ["d1", "d2"])
    }

    func testAddFieldsLeaveOutWhatIsAbsentAndRoundTrip() {
        let t = transaction(from: expenseDoc, id: "t1")
        let f = addFields(for: t)
        XCTAssertEqual(Set(f.keys), ["type", "amount", "date", "time", "accountId", "categoryId", "othersAmount", "note"])
        XCTAssertNil(f["forOthers"], "absent rather than false, as the web writes it")
        // createdAt is the repository's to stamp, so it comes back from the server only.
        XCTAssertEqual(transaction(from: f.merging(["createdAt": expenseDoc["createdAt"]!]) { a, _ in a }, id: "t1"), t)
    }

    func testUpdateFieldsNameEveryFieldTheFormControlsWithNilToDelete() {
        let t = Transaction(id: "t1", type: .income, amount: 100, date: "2026-12-03", accountId: "bank", source: .gift, time: "09:00")
        let f = updateFields(for: t)
        XCTAssertEqual(Set(f.keys), ["type", "toAccountId", "source", "forOthers", "othersAmount", "amount", "date", "time",
                                    "accountId", "categoryId", "note"])
        XCTAssertEqual(f["source"] as? String, "gift")
        XCTAssertNil(f["toAccountId"]!, "a transfer switched to income drops its destination")
        XCTAssertNil(f["forOthers"]!, "deleted rather than false")
        XCTAssertNil(f["note"]!)
    }

    func testACategoryDocumentMaps() {
        let c = category(from: ["name": "Groceries", "level": NSNumber(value: 3), "parentId": "food", "budget": NSNumber(value: 300),
                                "budgetType": "daily", "budgetWeekdays": [NSNumber(value: 1), NSNumber(value: 5)],
                                "budgetSelectedDates": ["2026-12-01"], "dueDay": NSNumber(value: 28), "type": "needs",
                                "sortOrder": NSNumber(value: 2)], id: "groceries")
        XCTAssertEqual(c.id, "groceries"); XCTAssertEqual(c.name, "Groceries"); XCTAssertEqual(c.level, 3)
        XCTAssertEqual(c.parentId, "food"); XCTAssertEqual(c.budget, 300); XCTAssertEqual(c.budgetType, .daily)
        XCTAssertEqual(c.budgetWeekdays, [1, 5]); XCTAssertEqual(c.budgetSelectedDates, ["2026-12-01"])
        XCTAssertEqual(c.dueDay, 28); XCTAssertEqual(c.type, "needs"); XCTAssertEqual(c.sortOrder, 2)
    }

    func testACategoryCarriesNoteLinksColourAndArchived() {
        let c = category(from: ["name": "Rent", "note": "pay early", "links": ["https://x.my"], "color": "#fff", "archived": true], id: "r")
        XCTAssertEqual(c.note, "pay early"); XCTAssertEqual(c.links, ["https://x.my"])
        XCTAssertEqual(c.color, "#fff"); XCTAssertTrue(c.archived)
        XCTAssertFalse(category(from: ["name": "x"], id: "x").archived)
    }

    func testACategoryWithoutALevelIsLevelTwoAndAnUnknownBudgetTypeIsNil() {
        let c = category(from: ["name": "x", "budgetType": "weekly"], id: "x")
        XCTAssertEqual(c.level, 2)
        XCTAssertNil(c.budgetType)
    }

    func testAnAccountDocumentMaps() {
        let a = account(from: ["name": "Maybank", "type": "bank", "balance": NSNumber(value: 1500.25), "earmarked": true,
                               "sortOrder": NSNumber(value: 1), "createdAt": Date(timeIntervalSince1970: 10)], id: "bank")
        XCTAssertEqual(a, Account(id: "bank", name: "Maybank", type: "bank", balance: 1500.25, archived: false, earmarked: true,
                                  sortOrder: 1, createdAt: 10_000))
        XCTAssertEqual(account(from: [:], id: "z").type, "other")
    }

    func testExpectedIncomeLinesKeepTheirIdAndAMissingOneIsBlank() {
        let p = profile(from: ["forecastIncomeItems": [
            ["id": "a", "label": "Salary", "amount": NSNumber(value: 3000)],
            ["label": "Side", "amount": NSNumber(value: 200)],
        ]])
        XCTAssertEqual(p.forecastIncome, [ForecastItem(id: "a", label: "Salary", amount: 3000),
                                          ForecastItem(id: "", label: "Side", amount: 200)])
    }

    func testTheProfileKeepsAnUnsetSalaryDayUnset() {
        let p = profile(from: ["cycleStarts": ["2026-11-25": "2026-11-24", "bad": 3]])
        XCTAssertNil(p.salaryDay)
        XCTAssertFalse(p.hasSalaryDay)
        XCTAssertEqual(p.effectiveSalaryDay, DEFAULT_SALARY_DAY)
        XCTAssertEqual(p.cycleStarts, ["2026-11-25": "2026-11-24"])
        XCTAssertTrue(p.confirmBeforeSaving)
        let q = profile(from: ["salaryDay": NSNumber(value: 25), "confirmBeforeSaving": false])
        XCTAssertEqual(q.salaryDay, 25)
        XCTAssertFalse(q.confirmBeforeSaving)
    }

    func testADebtWithoutAnAmountIsSkippedAndAnythingButIOweIsTheyOwe() {
        XCTAssertNil(debt(from: ["personName": "Mak"], id: "d"))
        let d = debt(from: ["personName": "Mak", "amount": NSNumber(value: 50), "direction": "lent"], id: "d")
        XCTAssertEqual(d?.direction, .theyOwe)
        XCTAssertEqual(debt(from: ["amount": NSNumber(value: 50), "direction": "i_owe", "dueDate": "2026-12-20"], id: "d")?.direction, .iOwe)
        // What the Debts screen reads: when it was made, what it started at, when settled.
        let full = debt(from: ["amount": NSNumber(value: 900), "direction": "i_owe", "date": "2026-09-12",
                               "originalAmount": NSNumber(value: 1200), "settled": true, "settledDate": "2026-12-01"], id: "d")
        XCTAssertEqual(full?.date, "2026-09-12")
        XCTAssertEqual(full?.originalAmount, 1200)
        XCTAssertEqual(full?.settledDate, "2026-12-01")
        XCTAssertEqual(debt(from: ["amount": NSNumber(value: 5)], id: "d")?.date, "")
    }

    func testActiveAccountsAreUnarchivedInTheWebsOrder() {
        let a = [
            Account(id: "late", name: "", type: "", balance: 0, archived: false, earmarked: false, sortOrder: nil, createdAt: 300),
            Account(id: "gone", name: "", type: "", balance: 0, archived: true, earmarked: false, sortOrder: 0, createdAt: 1),
            Account(id: "second", name: "", type: "", balance: 0, archived: false, earmarked: false, sortOrder: 1, createdAt: 200),
            Account(id: "first", name: "", type: "", balance: 0, archived: false, earmarked: false, sortOrder: 1, createdAt: 100),
            Account(id: "undated", name: "", type: "", balance: 0, archived: false, earmarked: false, sortOrder: nil, createdAt: nil),
        ]
        let data = CycleData(profile: profile(from: [:]), accounts: a, categories: [], transactions: [])
        XCTAssertEqual(data.activeAccounts.map(\.id), ["first", "second", "late", "undated"])
    }

    func testActiveCategoriesLookOneLevelUp() {
        let cats = [KiraCore.Category(id: "g", level: 1), KiraCore.Category(id: "s", level: 2, parentId: "g"),
                    KiraCore.Category(id: "i", level: 3, parentId: "s"), KiraCore.Category(id: "k", level: 2, parentId: "x")]
        let data = CycleData(profile: profile(from: [:]), accounts: [], categories: cats, transactions: [], archivedCategoryIds: ["g", "k"])
        XCTAssertEqual(data.activeCategories.map(\.id), ["i"], "s's parent is archived; i's grandparent is not looked at")
    }
}
