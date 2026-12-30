import SwiftUI

/// Who is signed in, as the header and the account sheet show them.
struct AccountLook: Equatable {
    var name: String?
    var email: String?
    var photo: URL?

    var initial: String? {
        let source = (name?.isEmpty == false ? name : email)?.trimmingCharacters(in: .whitespaces)
        return source?.first.map { String($0).uppercased() }
    }
}

/// The account's photo, as MariSolat's AvatarAkaun: the initial on the brand
/// colour while it loads or when it fails (offline), the photo over it once
/// it arrives. The same as the web and Android.
struct AccountAvatar: View {
    let look: AccountLook
    let size: CGFloat

    var body: some View {
        // The brand circle is only for the initial: under a loaded photo it
        // showed as an orange ring round the photo's edge.
        ZStack {
            if let url = look.photo {
                AsyncImage(url: url) { phase in
                    if case .success(let image) = phase { image.resizable().scaledToFill() } else { initialCircle }
                }
            } else {
                initialCircle
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    private var initialCircle: some View {
        ZStack {
            Circle().fill(KiraTheme.color("primary"))
            if let initial = look.initial {
                Text(initial)
                    .font(KiraTheme.font(size: size * 0.42, .semibold))
                    .foregroundStyle(KiraTheme.color("primary-foreground"))
            } else {
                Image(systemName: "person")
                    .font(.system(size: size * 0.45))
                    .foregroundStyle(KiraTheme.color("primary-foreground"))
            }
        }
    }
}

/// MariSolat's account sheet (LembaranAkaun), opened from the photo in the
/// header: who is signed in, the pages in one grouped card of rows, then
/// Sign out as an outlined pill. The same as the web and Android.
struct ProfileSheet: View {
    let look: AccountLook
    let onAccounts: () -> Void
    let onBudget: () -> Void
    let onCategories: () -> Void
    let onSignOut: () -> Void
    @Environment(\.dismiss) private var dismiss

    private var tint: Color { KiraTheme.color("foreground").opacity(0.06) }

    var body: some View {
        VStack(spacing: 12) {
            // A label, not a button.
            HStack(spacing: 12) {
                AccountAvatar(look: look, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    if let name = look.name, !name.isEmpty {
                        Text(name).font(KiraTheme.font("base", .semibold)).lineLimit(1)
                    }
                    if let email = look.email {
                        Text(email).font(KiraTheme.font("sm")).foregroundStyle(KiraTheme.color("muted-foreground")).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .background(tint, in: RoundedRectangle(cornerRadius: KiraTheme.cardRadius, style: .continuous))

            VStack(spacing: 0) {
                row("Accounts", "wallet.bifold", onAccounts)
                row("Budget", "chart.bar", onBudget)
                row("Categories", "tag", onCategories)
            }
            .padding(4)
            .background(tint, in: RoundedRectangle(cornerRadius: KiraTheme.cardRadius, style: .continuous))

            Button {
                dismiss()
                onSignOut()
            } label: {
                Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                    .font(KiraTheme.font("sm", .medium))
                    .frame(maxWidth: .infinity, minHeight: 44)
                    .foregroundStyle(KiraTheme.color("primary"))
                    .overlay(Capsule().strokeBorder(KiraTheme.color("primary").opacity(0.5), lineWidth: 1))
                    .contentShape(Capsule())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 24)
        .padding(.top, 28)
        .padding(.bottom, 16)
        .foregroundStyle(KiraTheme.color("foreground"))
        .frostedSheet()
        .presentationDetents([.height(360), .large])
    }

    /// One row, as MariSolat's BarisLagi: a tinted icon chip, the label, a chevron.
    private func row(_ label: String, _ icon: String, _ action: @escaping () -> Void) -> some View {
        Button {
            dismiss()
            action()
        } label: {
            HStack(spacing: 12) {
                Image(systemName: icon)
                    .font(.system(size: 16, weight: .medium))
                    .foregroundStyle(KiraTheme.color("primary"))
                    .frame(width: 36, height: 36)
                    .background(KiraTheme.color("primary").opacity(0.1), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
                Text(label).font(KiraTheme.font("base", .semibold))
                Spacer(minLength: 0)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(KiraTheme.color("muted-foreground"))
            }
            .padding(8)
            .frame(minHeight: 48)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}
