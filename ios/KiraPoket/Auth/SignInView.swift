import SwiftUI

/// The way in: one screen, one action, worded as Android's SignInScreen.
/// One solid button, because the web has one way in too, and two clients
/// with different account models would be two accounts.
struct SignInView: View {
    @Environment(AuthModel.self) private var auth
    private let space = KiraTheme.spacing

    var body: some View {
        VStack(spacing: 0) {
            Text("KiraPoket")
                .font(KiraTheme.font("3xl", .bold))
                .foregroundStyle(KiraTheme.color("primary"))
            // Tight: the tagline belongs to the wordmark.
            Text("Duit masuk, duit keluar. Simple.")
                .font(KiraTheme.font("sm"))
                .foregroundStyle(KiraTheme.color("muted-foreground"))
                .multilineTextAlignment(.center)
                .padding(.top, space.sm)

            // Wide: the wordmark group and the action read as two things.
            Button { Task { await auth.signIn() } } label: {
                HStack(spacing: space.sm) {
                    if auth.busy { ProgressView().tint(KiraTheme.color("primary-foreground")) }
                    Text(auth.busy ? "Signing in" : "Continue with Google")
                        .font(KiraTheme.font("sm", .medium))
                }
                .frame(maxWidth: 320, minHeight: KiraTheme.touchTarget)
                .foregroundStyle(KiraTheme.color("primary-foreground"))
                .background(KiraTheme.color("primary"), in: RoundedRectangle(cornerRadius: KiraTheme.radius("lg"), style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(auth.busy)
            .padding(.top, space.xxl)

            if let error = auth.error {
                // Close to the button it is about.
                Text(error)
                    .font(KiraTheme.font("xs"))
                    .foregroundStyle(KiraTheme.color("danger-strong"))
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 320)
                    .padding(.top, space.md)
            }

            Text("Same account as the website. Your data follows you.")
                .font(KiraTheme.font("xs"))
                .foregroundStyle(KiraTheme.color("muted-foreground"))
                .multilineTextAlignment(.center)
                .padding(.top, space.xxl)
        }
        .padding(.horizontal, space.xl)
        .padding(.vertical, space.xxl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(KiraTheme.color("background").ignoresSafeArea())
    }
}
