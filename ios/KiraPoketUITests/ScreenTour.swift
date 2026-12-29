import XCTest

/// Not a test of behaviour: a tour that drives the app on a real phone and
/// keeps a screenshot of each stop, so a design change can be checked
/// without anyone scrolling by hand. Run it against a demo account, since
/// the shots show whatever account the phone is signed in to.
///
///     xcodebuild test -scheme ScreenTour -destination 'id=<iPhone udid>' \
///       -resultBundlePath tour.xcresult
///     xcrun xcresulttool export attachments --path tour.xcresult --output-path shots
///
/// It never saves anything: the confirm step is reached through the app's
/// own `-KiraReview` switch, which stops short of Save.
final class ScreenTour: XCTestCase {
    override func setUp() { continueAfterFailure = true }

    // Every stop in both themes (DESIGN.md: light first, dark must pass the
    // same check), forced through the app's own -KiraLight / -KiraDark.

    func testHome() {
        for theme in Theme.allCases {
            let app = launch([theme.arg])
            shot("\(theme)-home-1", app)
            for i in 2...5 {
                app.swipeUp(velocity: .slow)
                shot("\(theme)-home-\(i)", app)
            }
        }
    }

    func testTransactions() {
        for theme in Theme.allCases {
            let app = launch(["-KiraTransactions", theme.arg])
            shot("\(theme)-transactions-1", app)
            app.swipeUp(velocity: .slow)
            shot("\(theme)-transactions-2", app)
        }
    }

    /// Budget, opened from Home's card through the app's own -KiraBudget
    /// switch: the answer, the Summary, then Budgets by category.
    func testBudget() {
        for theme in Theme.allCases {
            let app = launch(["-KiraBudget", theme.arg])
            sleep(1)
            shot("\(theme)-budget-1", app)
            for i in 2...3 {
                app.swipeUp(velocity: .slow)
                shot("\(theme)-budget-\(i)", app)
            }
        }
    }

    /// The answer card's "N more running low" folds open to name them.
    /// Skipped quietly when the account has nothing else running low.
    func testBudgetFold() {
        for theme in Theme.allCases {
            let app = launch(["-KiraBudget", theme.arg])
            let fold = app.buttons.matching(NSPredicate(format: "label MATCHES '.*[0-9]+ more (running low|over budget).*'")).firstMatch
            guard fold.waitForExistence(timeout: 10) else { continue }
            fold.tap()
            sleep(1)
            shot("\(theme)-budget-fold", app)
        }
    }

    /// Not a screenshot: tapping Home while on Budget goes back to Home,
    /// as tapping the selected tab does across iOS. Demo data.
    func testHomeTabLeavesBudget() {
        let app = launch(["-KiraDemo", "-KiraBudget"])
        XCTAssertTrue(title("Budget", app).waitForExistence(timeout: 5), "Budget did not open")
        app.buttons["Home"].tap()
        XCTAssertTrue(title("Budget", app).waitForNonExistence(timeout: 5), "Home tab did not go back to Home")
        shot("home-tab-from-budget", app)
    }

    /// Not a screenshot: Budget's "‹ Home" link, the header's logo and the
    /// edge swipe each go back to Home, with the system bar hidden. Demo data.
    func testBackToHome() {
        let app = launch(["-KiraDemo", "-KiraBudget"])
        XCTAssertTrue(title("Budget", app).waitForExistence(timeout: 5), "Budget did not open")
        shot("budget-header", app)
        app.buttons["Back to Home"].tap()
        XCTAssertTrue(title("Budget", app).waitForNonExistence(timeout: 5), "the back link did not go Home")

        let account = app.buttons["Account"]
        account.tap()
        app.buttons["Categories"].firstMatch.tap()
        XCTAssertTrue(title("Categories", app).waitForExistence(timeout: 10), "Categories did not open")
        app.buttons["KiraPoket"].tap()
        XCTAssertTrue(title("Categories", app).waitForNonExistence(timeout: 5), "the logo did not go Home")

        account.tap()
        app.buttons["Budget"].firstMatch.tap()
        XCTAssertTrue(title("Budget", app).waitForExistence(timeout: 10), "Budget did not open from the sheet")
        sleep(1)
        // The iPhone's edge swipe, from the very left of the screen.
        let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.005, dy: 0.5))
        edge.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)))
        XCTAssertTrue(title("Budget", app).waitForNonExistence(timeout: 5), "the edge swipe did not go back")
    }

    /// The header's switch: moon in light, sun in dark. Leaves the phone on
    /// the mode it found. Not forced by -KiraLight / -KiraDark, which would win.
    func testThemeSwitch() {
        let app = launch(["-KiraDemo"])
        let toDark = app.buttons["Switch to dark mode"], toLight = app.buttons["Switch to light mode"]
        let startedLight = toDark.exists
        (startedLight ? toDark : toLight).tap()
        XCTAssertTrue((startedLight ? toLight : toDark).waitForExistence(timeout: 5), "the switch did not change the mode")
        sleep(1)
        shot("theme-switched", app)
        (startedLight ? toLight : toDark).tap()
        XCTAssertTrue((startedLight ? toDark : toLight).waitForExistence(timeout: 5), "the switch did not change back")
    }

    /// Home's Accounts card opens Accounts, and the Home tab comes back.
    func testAccountsFromHome() {
        let app = launch(["-KiraDemo"])
        let link = app.buttons["View all accounts"]
        XCTAssertTrue(app.buttons["Add transaction"].waitForExistence(timeout: 20), "Home did not load")
        for _ in 0..<6 where !link.isHittable { app.swipeUp() }
        link.tap()
        XCTAssertTrue(title("Accounts", app).waitForExistence(timeout: 5), "Accounts did not open")
        XCTAssertTrue(app.staticTexts["TOTAL BALANCE"].exists, "No total on Accounts")
        shot("accounts-from-home", app)
        app.buttons["Home"].tap()
        XCTAssertTrue(title("Accounts", app).waitForNonExistence(timeout: 5), "Home tab did not go back to Home")
    }

    /// The account sheet offers the pages and Sign out, as Android's does.
    func testAccountSheet() {
        let app = launch(["-KiraDemo"])
        let account = app.buttons["Account"]
        XCTAssertTrue(account.waitForExistence(timeout: 20), "No account button")
        account.tap()
        XCTAssertTrue(app.buttons["Sign out"].waitForExistence(timeout: 5), "No Sign out in the sheet")
        shot("account-sheet", app)
    }

    /// Not a screenshot: Budget opens from the account sheet, over Home, for
    /// when its Home card is hidden (no budget yet, or a past cycle).
    func testMenuOpensBudget() {
        let app = launch(["-KiraDemo"])
        let account = app.buttons["Account"]
        XCTAssertTrue(account.waitForExistence(timeout: 20), "No account button")
        account.tap()
        let budget = app.buttons["Budget"]
        XCTAssertTrue(budget.waitForExistence(timeout: 5), "No Budget in the sheet")
        XCTAssertTrue(app.buttons["Accounts"].exists, "No Accounts in the sheet")
        budget.tap()
        XCTAssertTrue(title("Budget", app).waitForExistence(timeout: 10), "Budget did not open")
        shot("menu-budget", app)
    }

    /// The list narrowed by "See all" on its newest categorised expense: the
    /// headline card, through the app's own -KiraSeeAllFirst switch.
    func testSeeAll() {
        for theme in Theme.allCases {
            let app = launch(["-KiraTransactions", "-KiraSeeAllFirst", theme.arg])
            shot("\(theme)-transactions-see-all", app)
        }
    }

    /// The form with its first item picked, scrolled to the note: the notes
    /// written twice or more show as chips under it (-KiraPick never saves).
    func testNoteChips() {
        for theme in Theme.allCases {
            let app = launch(["-KiraAdd", "-KiraPick", theme.arg])
            sleep(2)
            app.swipeUp()
            sleep(1)
            shot("\(theme)-note-chips", app)
        }
    }

    /// Categories, from the account menu's -KiraCategories switch: the tree,
    /// then an item's sheet, its edit form and the delete check, each opened
    /// by the app's own switches. None of them saves anything.
    func testCategories() {
        for theme in Theme.allCases {
            let app = launch(["-KiraCategories", theme.arg])
            shot("\(theme)-categories-1", app)
            app.swipeUp(velocity: .slow)
            shot("\(theme)-categories-2", app)
            for (flag, name) in [("-KiraCategoryItem", "item"), ("-KiraCategoryEdit", "edit"), ("-KiraCategoryDelete", "delete")] {
                let app = launch(["-KiraCategories", flag, theme.arg])
                sleep(2)
                shot("\(theme)-categories-\(name)", app)
            }
        }
    }

    /// The sheet hand-offs by tapping, as a person does: item details to
    /// Edit, Archive, Delete and Transactions. testCategories opens each sheet
    /// by flag, which never proved one sheet can open another.
    func testCategoryTapThrough() {
        for theme in Theme.allCases {
            let app = launch(["-KiraCategories", theme.arg])
            // A row's label carries its subtotal: "Groceries, · RM 350.00".
            func row(_ name: String) -> XCUIElement {
                app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "\(name),")).firstMatch
            }
            func openGroceries() {
                if !row("Groceries").exists { row("Food & Drinks").tap() }
                XCTAssertTrue(row("Groceries").waitForExistence(timeout: 5), "Food & Drinks did not open")
                row("Groceries").tap()
                XCTAssertTrue(app.buttons["Edit"].waitForExistence(timeout: 5), "Groceries' details did not open")
            }

            openGroceries()
            shot("\(theme)-tap-item", app)
            app.buttons["Edit"].tap()
            XCTAssertTrue(app.buttons["Cancel"].waitForExistence(timeout: 5), "Edit did not open from the details")
            sleep(1)
            shot("\(theme)-tap-edit", app)
            app.buttons["Cancel"].tap()
            XCTAssertTrue(app.buttons["Cancel"].waitForNonExistence(timeout: 5), "Edit did not close")

            openGroceries()
            app.buttons["Archive"].tap()
            XCTAssertTrue(app.buttons["Cancel"].waitForExistence(timeout: 5), "Archive did not open from the details")
            sleep(1)
            shot("\(theme)-tap-archive", app)
            app.buttons["Cancel"].tap()
            XCTAssertTrue(app.buttons["Cancel"].waitForNonExistence(timeout: 5), "Archive did not close")

            openGroceries()
            app.buttons["Delete"].tap()
            // Groceries has transactions, so the sheet blocks it and offers them.
            XCTAssertTrue(app.buttons["View linked transactions"].waitForExistence(timeout: 10), "Delete did not open from the details")
            shot("\(theme)-tap-delete", app)
            app.buttons["View linked transactions"].tap()
            XCTAssertTrue(app.descendants(matching: .any)["Groceries · All time"].waitForExistence(timeout: 10), "linked transactions did not open")
            sleep(2)
            shot("\(theme)-tap-linked", app)
        }
    }

    /// Accounts by tapping, as a person does: Maybank's details to Edit,
    /// Archive, Delete and its linked transactions, then the + form.
    /// Every sheet is cancelled: nothing is saved.
    func testAccounts() {
        for theme in Theme.allCases {
            let app = launch(["-KiraAccounts", theme.arg])
            // A row reads "Maybank, Bank, RM …" as one button.
            let maybank = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Maybank")).firstMatch
            func openMaybank() {
                XCTAssertTrue(maybank.waitForExistence(timeout: 10), "Maybank is not listed")
                maybank.tap()
                XCTAssertTrue(app.buttons["Edit"].waitForExistence(timeout: 5), "Maybank's details did not open")
                sleep(1)
            }
            func cancel(_ what: String) {
                XCTAssertTrue(app.buttons["Cancel"].waitForExistence(timeout: 5), "\(what) did not open")
                sleep(1)
                shot("\(theme)-accounts-\(what)", app)
                app.buttons["Cancel"].tap()
                XCTAssertTrue(app.buttons["Cancel"].waitForNonExistence(timeout: 5), "\(what) did not close")
            }

            shot("\(theme)-accounts", app)
            openMaybank()
            shot("\(theme)-accounts-detail", app)
            app.buttons["Edit"].tap()
            XCTAssertTrue(app.staticTexts["Edit account"].waitForExistence(timeout: 5), "Edit did not open from the details")
            cancel("edit")

            openMaybank()
            app.buttons["Archive"].tap()
            XCTAssertTrue(app.staticTexts["Archive account"].waitForExistence(timeout: 5), "Archive did not open from the details")
            cancel("archive")

            app.buttons["Add account"].tap()
            XCTAssertTrue(app.staticTexts["Add account"].waitForExistence(timeout: 5), "the + did not open the form")
            cancel("add")

            openMaybank()
            app.buttons["Delete"].tap()
            // Maybank has transactions, so the sheet blocks it and offers them.
            XCTAssertTrue(app.buttons["View linked transactions"].waitForExistence(timeout: 10), "Delete did not open from the details")
            XCTAssertTrue(app.staticTexts["Can't delete this account"].exists)
            shot("\(theme)-accounts-delete", app)
            app.buttons["View linked transactions"].tap()
            XCTAssertTrue(app.descendants(matching: .any)["Maybank · All time"].waitForExistence(timeout: 10), "linked transactions did not open")
            sleep(2)
            shot("\(theme)-accounts-linked", app)
            // The all-time list's "‹ Accounts" goes back to Accounts, as on Android.
            app.buttons["Back to Accounts"].tap()
            XCTAssertTrue(title("Accounts", app).waitForExistence(timeout: 5), "the back link did not return to Accounts")
        }
    }

    /// The glass, as MariSolat's: the top bar frosted once content scrolls
    /// under it, the bottom bar over moving content, and a sheet's glass.
    func testGlass() {
        for theme in Theme.allCases {
            let app = launch([theme.arg])
            app.swipeUp(velocity: .slow)
            sleep(2)
            shot("\(theme)-glass-home-scrolled", app)
            app.buttons["Transactions"].firstMatch.tap()
            sleep(2)
            app.swipeUp(velocity: .slow)
            sleep(2)
            shot("\(theme)-glass-transactions-scrolled", app)
            let app2 = launch(["-KiraAccounts", "-KiraAccountDetail", theme.arg])
            XCTAssertTrue(app2.buttons["Edit"].waitForExistence(timeout: 10), "the account sheet did not open")
            sleep(2)
            shot("\(theme)-glass-sheet", app2)
        }
    }

    /// The photo in the header and the profile sheet it opens. Shows the
    /// signed-in name and email: keep these shots local.
    func testProfile() {
        for theme in Theme.allCases {
            let app = launch([theme.arg])
            sleep(3)
            shot("\(theme)-profile-header", app)
            app.buttons["Account"].firstMatch.tap()
            XCTAssertTrue(app.buttons["Sign out"].waitForExistence(timeout: 10), "the profile sheet did not open")
            sleep(2)
            shot("\(theme)-profile-sheet", app)
        }
    }

    func testConfirmStep() {
        for theme in Theme.allCases {
            let app = launch(["-KiraAdd", "-KiraReview", theme.arg])
            sleep(3)
            shot("\(theme)-confirm", app)
        }
    }

    private enum Theme: String, CaseIterable, CustomStringConvertible {
        case light, dark
        var arg: String { self == .light ? "-KiraLight" : "-KiraDark" }
        var description: String { rawValue }
    }

    // MARK: -

    private func launch(_ args: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = args
        app.launch()
        // Home has loaded once the + button is there and the data behind it
        // has had a moment to arrive from Firestore.
        XCTAssertTrue(app.buttons["Add transaction"].waitForExistence(timeout: 20), "Not signed in, or Home did not load")
        sleep(3)
        return app
    }

    /// A screen's big title (PageTitle), which took over from the navigation bar's.
    private func title(_ name: String, _ app: XCUIApplication) -> XCUIElement {
        app.staticTexts.matching(NSPredicate(format: "identifier == 'PageTitle' AND label == %@", name)).firstMatch
    }

    private func shot(_ name: String, _ app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
