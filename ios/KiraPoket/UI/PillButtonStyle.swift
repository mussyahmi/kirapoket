import SwiftUI

/// Every filled and outlined button: a Capsule 44pt tall (DESIGN.md, Touch),
/// growing only when large text needs it. The system's bordered styles add
/// padding of their own around a 44pt label, which drew filled buttons taller
/// than the outlined ones beside them.
struct PillButtonStyle: ButtonStyle {
    enum Kind {
        case filled, destructive
        /// The border colour; nil is the ordinary one.
        case outline(Color?)
    }
    var kind: Kind = .filled

    func makeBody(configuration: Configuration) -> some View {
        Face(kind: kind, configuration: configuration)
    }

    /// A view of its own, so it can read whether the button is disabled.
    private struct Face: View {
        let kind: Kind
        let configuration: ButtonStyleConfiguration
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .foregroundStyle(ink)
                .frame(minHeight: KiraTheme.touchTarget)
                .background(fill, in: Capsule())
                .overlay(Capsule().strokeBorder(border))
                .contentShape(Capsule())
                .opacity(!isEnabled ? 0.5 : configuration.isPressed ? 0.7 : 1)
        }

        private var ink: Color {
            switch kind {
            case .filled: KiraTheme.color("primary-foreground")
            case .destructive: .white
            case .outline: KiraTheme.color("foreground")
            }
        }

        private var fill: Color {
            switch kind {
            case .filled: KiraTheme.color("primary")
            case .destructive: KiraTheme.color("destructive")
            case .outline: .clear
            }
        }

        private var border: Color {
            if case .outline(let color) = kind { return color ?? KiraTheme.color("border") }
            return .clear
        }
    }
}

extension ButtonStyle where Self == PillButtonStyle {
    static var pill: PillButtonStyle { PillButtonStyle() }
    static func pill(_ kind: PillButtonStyle.Kind) -> PillButtonStyle { PillButtonStyle(kind: kind) }
}
