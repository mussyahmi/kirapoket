import SwiftUI

/// A short message over the tab bar, Android's GlassSnackbar: saved, queued
/// and failed, worded as Android words them. Popover glass, as the web's
/// toast: the system material, readable over anything.
struct Toast: ViewModifier {
    @Binding var message: String?

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottom) {
            if let message {
                Text(message)
                    .font(KiraTheme.font("sm", .medium))
                    .foregroundStyle(KiraTheme.color("popover-foreground"))
                    .multilineTextAlignment(.leading)
                    .padding(.horizontal, KiraTheme.spacing.lg)
                    .padding(.vertical, KiraTheme.spacing.md)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: KiraTheme.radius("xl"), style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: KiraTheme.radius("xl"), style: .continuous)
                        .strokeBorder(KiraTheme.color("popover-foreground").opacity(0.1)))
                    .shadow(color: .black.opacity(0.14), radius: KiraTheme.shadowRadius("e3"), y: 6)
                    .padding(.horizontal, KiraTheme.spacing.lg)
                    .padding(.bottom, 96) // clear of the tab bar
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .onTapGesture { self.message = nil }
                    .task(id: message) {
                        try? await Task.sleep(for: .seconds(4))
                        withAnimation(KiraTheme.quick) { self.message = nil }
                    }
                    .accessibilityAddTraits(.isStaticText)
            }
        }
        .animation(KiraTheme.quick, value: message)
    }
}

extension View {
    func toast(_ message: Binding<String?>) -> some View { modifier(Toast(message: message)) }
}
