import SwiftUI

/// Placeholder until the tab shell (Task 10).
struct RootView: View {
    @Environment(AuthModel.self) private var auth

    var body: some View {
        VStack(spacing: KiraTheme.spacing.lg) {
            Text("Signed in").font(KiraTheme.font("lg", .semibold))
            Button("Sign out") { auth.signOut() }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(KiraTheme.color("background").ignoresSafeArea())
    }
}
