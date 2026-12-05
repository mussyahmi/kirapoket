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

    func testHome() {
        let app = launch()
        shot("home-1", app)
        for i in 2...5 {
            app.swipeUp(velocity: .slow)
            shot("home-\(i)", app)
        }
    }

    func testTransactions() {
        let app = launch(["-KiraTransactions"])
        shot("transactions-1", app)
        app.swipeUp(velocity: .slow)
        shot("transactions-2", app)
    }

    func testConfirmStep() {
        let app = launch(["-KiraAdd", "-KiraReview"])
        sleep(3)
        shot("confirm", app)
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

    private func shot(_ name: String, _ app: XCUIApplication) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
