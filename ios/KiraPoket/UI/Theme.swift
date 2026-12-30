import KiraCore
import SwiftUI
import UIKit

/// The web client's design tokens as a SwiftUI theme, as Android's Theme.kt.
///
/// Nothing here chooses a value. Every colour, size and radius comes from
/// fixtures/tokens.json, bundled from the repo's one copy (project.yml), so a
/// brand change in globals.css reaches all three clients.
enum KiraTheme {
    static let tokens: Tokens = {
        guard let url = Bundle.main.url(forResource: "tokens", withExtension: "json") else {
            fatalError("tokens.json is not in the app bundle; project.yml bundles ../fixtures/tokens.json.")
        }
        do { return try Tokens.load(from: url) } catch { fatalError("tokens.json does not parse: \(error)") }
    }()

    /// A colour by its CSS name, following the system's light or dark mode.
    static func color(_ name: String) -> Color {
        do {
            let light = try tokens.color(name, dark: false), dark = try tokens.color(name, dark: true)
            return Color(UIColor { $0.userInterfaceStyle == .dark ? uiColor(dark) : uiColor(light) })
        } catch {
            fatalError("\(error)")
        }
    }

    private static func uiColor(_ t: ColorToken) -> UIColor {
        let c = t.rgba
        return UIColor(red: c.r, green: c.g, blue: c.b, alpha: c.a)
    }

    static let spacing = KiraSpacing(tokens.spacing)

    /// A radius role (sm to 4xl), in points.
    static func radius(_ role: String) -> CGFloat {
        guard let r = tokens.radius[role] else { fatalError("No radius role '\(role)'") }
        return r
    }

    // Corners by role (DESIGN.md, Surfaces). Buttons, chips and segmented
    // controls are Capsules and need no number.

    /// Inputs, inner tiles, and rows and cells inside a card.
    static var fieldRadius: CGFloat { radius("field") }
    /// Cards, as Android's MaterialTheme.shapes.medium.
    static var cardRadius: CGFloat { radius("card") }
    /// The Left this cycle panel.
    static var panelRadius: CGFloat { radius("panel") }
    /// A sheet's top corners.
    static var sheetRadius: CGFloat { radius("sheet") }

    /// The web's `py-5 px-5`: between two steps of the spacing ramp.
    static let cardPadding: CGFloat = 20

    /// Apple's 44pt floor, which is also the web's 44px. Android alone uses 48.
    static let touchTarget: CGFloat = 44

    /// DESIGN.md, Motion: short and quiet (0.25 s, ease-out, no bounce), and
    /// none at all when Reduce Motion is on. Android's `kiraMotion()` and the
    /// web's `duration-300` are the same rule.
    static var quick: Animation? {
        UIAccessibility.isReduceMotionEnabled ? nil : .easeOut(duration: 0.25)
    }

    /// Nunito at a step of the web's type scale (xs to 4xl). Scales with
    /// Dynamic Type, as Android's sp scale with the font size setting.
    static func font(_ step: String, _ weight: Font.Weight = .regular) -> Font {
        guard let size = tokens.typeScale[step] else { fatalError("No \"\(step)\" in the type scale") }
        return .custom(nunito(weight), size: CGFloat(size), relativeTo: textStyle(step))
    }

    /// Nunito at a size off the scale: only the 10pt tab label, iOS's own,
    /// as Android and the web (`text-2xs`) use it.
    static func font(size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom(nunito(weight), size: size, relativeTo: .caption2)
    }

    /// The tokens' shadow for a web e1..e5 level.
    static func shadowRadius(_ level: String) -> CGFloat {
        do { return CGFloat(try tokens.elevation(level)) } catch { fatalError("\(error)") }
    }

    private static func nunito(_ w: Font.Weight) -> String {
        switch w {
        case .medium: "Nunito-Medium"
        case .semibold: "Nunito-SemiBold"
        case .bold: "Nunito-Bold"
        case .heavy, .black: "Nunito-ExtraBold"
        default: "Nunito-Regular"
        }
    }

    private static func textStyle(_ step: String) -> Font.TextStyle {
        switch step {
        case "xs": .caption
        case "sm": .subheadline
        case "base": .body
        case "lg", "xl": .title3
        case "2xl": .title2
        default: .largeTitle
        }
    }
}

/// The spacing ramp, named: 2, 4, 8, 12, 16, 24, 32, 48.
struct KiraSpacing {
    let xxs, xs, sm, md, lg, xl, xxl, xxxl: CGFloat

    init(_ ramp: [Int]) {
        func step(_ i: Int) -> CGFloat { i < ramp.count ? CGFloat(ramp[i]) : 0 }
        (xxs, xs, sm, md, lg, xl, xxl, xxxl) = (step(0), step(1), step(2), step(3), step(4), step(5), step(6), step(7))
    }
}

/// A sheet's fill, as Android's frostedContainer and the web's popover/90: the
/// popover colour, mostly solid, over a blur of the screen behind. iOS's own
/// sheet glass let bright things behind it (the orange Today button) bleed
/// through as smudges; this keeps the frost and drops the smudges.
/// MariSolat's sheet (`latarHelaianKaca`), so both apps' sheets feel the same:
/// on iOS 26 the system's glass sheet shows through, with a thin layer of
/// the page colour so text stays clear over busy content; before iOS 26, a
/// blurred material with the large corners of an iOS 26 sheet.
private struct FrostedSheet: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.background { Color(uiColor: .systemBackground).opacity(0.45).ignoresSafeArea() }
        } else {
            content.presentationBackground(.regularMaterial).presentationCornerRadius(KiraTheme.sheetRadius)
        }
    }
}

extension View {
    /// The fill for every sheet: see FrostedSheet.
    func frostedSheet() -> some View { modifier(FrostedSheet()) }
}
