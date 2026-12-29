import XCTest
@testable import KiraCore

/// The design tokens, held to fixtures/tokens.json (port of
/// TokensFixtureTest.kt). These guard a pipeline, not a port: does the file
/// still arrive, still parse, and still hold a usable theme.
final class TokensFixtureTests: XCTestCase {
    lazy var tokens: Tokens = try! Tokens.load(from: Fixtures.directory.appendingPathComponent("tokens.json"))

    func testTheGeneratedTokensParse() {
        XCTAssertTrue(tokens.note.contains("globals.css"), "the note should say where these came from, got: \(tokens.note)")
        XCTAssertFalse(tokens.colors.light.isEmpty, "the light palette is empty")
        XCTAssertFalse(tokens.colors.dark.isEmpty, "the dark palette is empty")
    }

    func testBothThemesDefineTheSameColours() {
        XCTAssertEqual(tokens.colors.light.keys.sorted(), tokens.colors.dark.keys.sorted(),
                       "a colour exists in one theme only, so one mode would render a hole")
    }

    func testAnOpaqueColourSurvivesTheTopBit() throws {
        let primary = try tokens.color("primary", dark: false)
        XCTAssertEqual(primary.argb32 >> 24, 0xFF, "alpha was lost")
        XCTAssertEqual(String(format: "%08x", primary.argb32), primary.argb.dropFirst().lowercased(), "packing and unpacking disagree")
    }

    func testRGBAComponentsAreFractionsOfTheHex() throws {
        let c = try tokens.color("primary", dark: false)
        let (r, g, b, a) = c.rgba
        XCTAssertEqual(a, 1)
        XCTAssertEqual(r, Double((c.argb32 >> 16) & 0xFF) / 255)
        XCTAssertEqual(g, Double((c.argb32 >> 8) & 0xFF) / 255)
        XCTAssertEqual(b, Double(c.argb32 & 0xFF) / 255)
    }

    func testATranslucentColourKeepsItsAlpha() throws {
        // --border in dark mode is oklch(1 0 0 / 10%).
        XCTAssertLessThan(try tokens.color("border", dark: true).rgba.a, 1)
    }

    func testTheColoursTheAppIsAboutToUseAllExist() throws {
        for name in ["background", "foreground", "card", "card-foreground", "primary", "primary-foreground", "secondary",
                     "muted", "muted-foreground", "destructive", "border", "success", "danger", "warning", "info",
                     "cat-needs", "cat-wants", "cat-savings", "popover", "accent"] {
            _ = try tokens.color(name, dark: false)
            _ = try tokens.color(name, dark: true)
        }
    }

    func testAskingForAColourThatDoesNotExistSaysWhatToDo() {
        XCTAssertThrowsError(try tokens.color("there-is-no-such-colour", dark: false)) { error in
            XCTAssertTrue("\(error)".contains("globals.css"), "the error should point at the source file, got: \(error)")
        }
    }

    func testLightAndDarkAreGenuinelyDifferentThemes() throws {
        XCTAssertNotEqual(try tokens.color("background", dark: false).argb, try tokens.color("background", dark: true).argb)
    }

    func testTheSpacingRampArrivesAscending() {
        XCTAssertGreaterThanOrEqual(tokens.spacing.count, 6, "the spacing ramp looks truncated")
        XCTAssertEqual(tokens.spacing.sorted(), tokens.spacing, "spacing is unordered")
        XCTAssertTrue(tokens.spacing.allSatisfy { $0 > 0 }, "a spacing step is not positive")
    }

    func testTheTypeScaleCoversTheSizesTheUINames() {
        for step in ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl"] {
            XCTAssertGreaterThan(tokens.typeScale[step] ?? 0, 0, "missing type step \(step)")
        }
    }

    func testRadiusRolesArePresentAndOrdered() {
        let values = ["sm", "md", "lg", "xl", "2xl", "3xl"].map { tokens.radius[$0] ?? -1 }
        XCTAssertFalse(values.contains(-1), "a radius role is missing")
        XCTAssertEqual(values.sorted(), values, "radius roles are out of order")
    }

    func testRoleRadiiAreMariSolats() {
        XCTAssertEqual(tokens.radius["field"], 16)
        XCTAssertEqual(tokens.radius["card"], 24)
        XCTAssertEqual(tokens.radius["panel"], 28)
        XCTAssertEqual(tokens.radius["sheet"], 32)
    }

    func testElevationMapsEveryWebLevel() throws {
        for level in ["e1", "e2", "e3", "e4", "e5"] { XCTAssertGreaterThan(try tokens.elevation(level), 0, level) }
        XCTAssertGreaterThan(try tokens.elevation("e5"), try tokens.elevation("e1"), "elevation does not increase")
        XCTAssertThrowsError(try tokens.elevation("e9"))
    }
}
