import XCTest
@testable import KiraPoket

/// Every activity names its client, so the admin page can split users by platform.
final class ActivityFieldsTests: XCTestCase {
    func testAnActivityFromThePhoneSaysIOS() {
        let fields = activityFields(uid: "u", type: "transaction_add", description: "Added RM 5.00", timestamp: "t")
        XCTAssertEqual(fields["platform"] as? String, "ios")
        XCTAssertEqual(fields["userId"] as? String, "u")
        XCTAssertEqual(fields["type"] as? String, "transaction_add")
        XCTAssertEqual(fields["description"] as? String, "Added RM 5.00")
        XCTAssertEqual(fields["timestamp"] as? String, "t")
    }
}
