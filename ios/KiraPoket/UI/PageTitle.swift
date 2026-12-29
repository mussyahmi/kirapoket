import SwiftUI

/// Where an inner page's back link goes, and what it says: "Home", or the
/// page it came from. Android's BackLink.
struct BackLink {
    let label: String
    let onBack: () -> Void
}

/// A screen's own name, at the top of its content, as MariSolat's
/// `TajukHalaman` and Android's PageTitle: Nunito bold at the 3xl step,
/// left-aligned, scrolling away with the content. Home has none; the
/// header's wordmark is its name.
///
/// An inner page (Budget, Accounts, Categories, an all-time list) has
/// MariSolat's back link above it: "‹ Home" in primary, 14/600. The edge
/// swipe does the same for a pushed page.
///
/// `action` is the page's own action (Accounts' add), on the right of the title.
struct PageTitle<Action: View>: View {
    let title: String
    var back: BackLink?
    @ViewBuilder var action: () -> Action

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let back { BackLinkRow(link: back) }
            HStack(alignment: .center, spacing: KiraTheme.spacing.lg) {
                Text(title)
                    .font(KiraTheme.font("3xl", .bold))
                    .foregroundStyle(KiraTheme.color("foreground"))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("PageTitle")
                action()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension PageTitle where Action == EmptyView {
    init(_ title: String, back: BackLink? = nil) {
        self.init(title: title, back: back) { EmptyView() }
    }
}

/// MariSolat's back link: a chevron and the destination's name, 14/600 in
/// primary. Padded up and left of the text, so the touch area reaches the
/// 44pt floor while the link sits where the eye expects it.
private struct BackLinkRow: View {
    let link: BackLink

    var body: some View {
        Button(action: link.onBack) {
            HStack(spacing: KiraTheme.spacing.xs) {
                Image(systemName: "chevron.left").font(.system(size: 14, weight: .semibold))
                Text(link.label).font(KiraTheme.font("sm", .semibold))
            }
            .foregroundStyle(KiraTheme.color("primary"))
            .frame(minHeight: KiraTheme.touchTarget)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Back to \(link.label)")
    }
}

/// A page's own add, beside its title: the same glass + circle as the add
/// beside the bottom bar, untinted and smaller.
struct TitleAddButton: View {
    let label: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: "plus").font(.system(size: 20, weight: .semibold))
                .foregroundStyle(KiraTheme.color("primary"))
                .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
        }
        .buttonStyle(.plain)
        .modifier(BarGlass(shape: Circle(), tint: nil))
        .accessibilityLabel(label)
    }
}
