import Foundation

// The design tokens, read from the web's own fixtures/tokens.json, as
// android/core Tokens.kt reads them. Nothing is ported: the web writes the
// palette and ramps, the app bundles that one file, and it is parsed at
// launch, so there is no second copy of a colour to go stale.

public struct ColorToken: Decodable, Sendable {
    /// #AARRGGBB, exactly as the generator wrote it.
    public let argb: String
    /// The authored OKLCH, kept so a diff shows what a change meant.
    public let source: String

    public var argb32: UInt32 { UInt32(argb.dropFirst(), radix: 16) ?? 0 }

    /// sRGB components, 0 to 1, as SwiftUI's Color(.sRGB, ...) wants them.
    public var rgba: (r: Double, g: Double, b: Double, a: Double) {
        let v = argb32
        func ch(_ shift: UInt32) -> Double { Double((v >> shift) & 0xFF) / 255 }
        return (ch(16), ch(8), ch(0), ch(24))
    }
}

public struct Palettes: Decodable, Sendable {
    public let light: [String: ColorToken]
    public let dark: [String: ColorToken]
}

public struct TokenError: Error, CustomStringConvertible {
    public let description: String
}

public struct Tokens: Decodable, Sendable {
    public struct Elevation: Decodable, Sendable { public let why: String; public let dp: [String: Int] }
    public struct Divergences: Decodable, Sendable { public let elevation: Elevation }

    public let note: String
    public let colors: Palettes
    /// The spacing ramp in points, smallest first.
    public let spacing: [Int]
    /// xs to 4xl, in points.
    public let typeScale: [String: Int]
    /// Percentages, not fractions.
    public let opacity: [Int]
    /// Role to points. Roles, not a ramp.
    public let radius: [String: Double]
    public let divergences: Divergences

    public static func load(from url: URL) throws -> Tokens {
        try JSONDecoder().decode(Tokens.self, from: Data(contentsOf: url))
    }

    /// A colour by its CSS custom-property name, without the leading --.
    public func color(_ name: String, dark: Bool) throws -> ColorToken {
        guard let c = (dark ? colors.dark : colors.light)[name] else {
            throw TokenError(description: "No design token named '\(name)'. It must exist in both :root and .dark in "
                + "globals.css, then `npm run fixtures` in the repo root.")
        }
        return c
    }

    /// A shadow radius for a web shadow-e1..e5 level: a judged equivalent,
    /// as on Android, since the web composes two shadows. Pick by z-position.
    public func elevation(_ level: String) throws -> Int {
        guard let v = divergences.elevation.dp[level] else {
            throw TokenError(description: "No elevation level '\(level)'. Expected one of e1 to e5.")
        }
        return v
    }
}
