import SwiftUI
import UIKit

/// Light or dark, chosen in the app and kept on this phone only, as
/// MariSolat's `gelap` setting and Android's ThemeStore. Not synced: the web
/// keeps its own choice in the browser.
///
/// `.system` (the default, and all there was before) follows the phone. The
/// header's switch sets `.light` or `.dark` explicitly, as MariSolat's does.
/// Home-screen widgets always follow the home screen: WidgetKit draws them
/// outside this choice.
enum ThemeChoice: String {
    case system, light, dark

    /// The UserDefaults key, read with @AppStorage at the root and by the switch.
    static let key = "theme"

    var scheme: ColorScheme? {
        switch self {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }

    var style: UIUserInterfaceStyle {
        switch self {
        case .system: .unspecified
        case .light: .light
        case .dark: .dark
        }
    }
}

/// MariSolat's header (`Kepala`): the logo and wordmark on the left, going
/// Home, then the light/dark switch and the account photo on the right. No
/// screen title and no back button: each screen names itself in its own
/// big title (PageTitle), and an inner page has its "‹ Home" link there.
struct KiraHeader: View {
    let look: AccountLook
    let onLogo: () -> Void
    let onAccount: () -> Void
    @AppStorage(ThemeChoice.key) private var theme: ThemeChoice = .system
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let dark = scheme == .dark
        HStack(spacing: 0) {
            Button(action: onLogo) {
                HStack(spacing: 10) {
                    LogoTile()
                    Text(verbatim: "KiraPoket")
                        .font(KiraTheme.font("xl", .semibold))
                        .foregroundStyle(KiraTheme.color("foreground"))
                        .lineLimit(1)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("KiraPoket")
            .accessibilityHint("Goes to Home")
            .accessibilityIdentifier("HeaderLogo")
            Spacer(minLength: KiraTheme.spacing.sm)
            // Moon in light, sun in dark: a plain icon, no glass circle.
            Button { theme = dark ? .light : .dark } label: {
                Image(systemName: dark ? "sun.max" : "moon")
                    .font(.system(size: 19))
                    .foregroundStyle(KiraTheme.color("muted-foreground"))
                    .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(dark ? "Switch to light mode" : "Switch to dark mode")
            // The photo on its own, opening the account sheet.
            Button(action: onAccount) {
                AccountAvatar(look: look, size: 32)
                    .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Account")
        }
        .padding(.leading, 20)
        .padding(.trailing, KiraTheme.spacing.md)
        .padding(.vertical, KiraTheme.spacing.md)
    }
}

/// The web's LogoMark: the K on its spend meter, in primary-foreground on a
/// primary tile with the mark's own corners (rx 22 on its 100 grid). The
/// same paths as Android's ic_logo_mark.xml.
private struct LogoTile: View {
    static let size: CGFloat = 40

    var body: some View {
        Canvas { ctx, size in
            ctx.scaleBy(x: size.width / 100, y: size.height / 100)
            let fg = KiraTheme.color("primary-foreground")
            ctx.fill(Self.k, with: .color(fg))
            ctx.fill(Path(roundedRect: CGRect(x: 22, y: 67, width: 56, height: 13), cornerRadius: 6.5), with: .color(fg.opacity(0.35)))
            ctx.fill(Path(roundedRect: CGRect(x: 22, y: 67, width: 34, height: 13), cornerRadius: 6.5), with: .color(fg))
        }
        .frame(width: Self.size, height: Self.size)
        .background(KiraTheme.color("primary"), in: RoundedRectangle(cornerRadius: Self.size * 0.22, style: .continuous))
        .accessibilityHidden(true)
    }

    /// The K, from LogoMark.tsx's path (absolute M, L, Q and Z only).
    private static let k: Path = {
        let d = "M38.8 58L38.8 58Q36.5 58 35.2 56.7Q34 55.4 34 53.1L34 53.1L34 24.9Q34 22.5 35.2 21.2Q36.5 20 38.8 20L38.8 20Q41.2 20 42.4 21.2Q43.6 22.5 43.6 24.9L43.6 24.9L43.6 36.3L43.7 36.3L56.5 22.3Q57.5 21.2 58.6 20.6Q59.8 20 61.2 20L61.2 20Q63.4 20 64.4 21.1Q65.3 22.3 65.3 23.8Q65.2 25.3 64 26.5L64 26.5L51.3 40L51.3 36.1L64.7 51.2Q66 52.7 66 54.3Q66 55.9 65 56.9Q63.9 58 61.8 58L61.8 58Q60 58 58.9 57.3Q57.8 56.6 56.6 55.2L56.6 55.2L43.7 40.8L43.6 40.8L43.6 53.1Q43.6 55.4 42.4 56.7Q41.2 58 38.8 58Z"
        var path = Path()
        var numbers: [CGFloat] = []
        var command: Character = "M"
        func flush() {
            switch command {
            case "M" where numbers.count >= 2: path.move(to: CGPoint(x: numbers[0], y: numbers[1]))
            case "L" where numbers.count >= 2: path.addLine(to: CGPoint(x: numbers[0], y: numbers[1]))
            case "Q" where numbers.count >= 4:
                path.addQuadCurve(to: CGPoint(x: numbers[2], y: numbers[3]), control: CGPoint(x: numbers[0], y: numbers[1]))
            case "Z": path.closeSubpath()
            default: break
            }
            numbers = []
        }
        var token = ""
        for ch in d {
            if ch.isLetter {
                if !token.isEmpty { numbers.append(CGFloat(Double(token)!)); token = "" }
                flush()
                command = ch
                if ch == "Z" { flush() }
            } else if ch == " " {
                if !token.isEmpty { numbers.append(CGFloat(Double(token)!)); token = "" }
            } else {
                token.append(ch)
            }
        }
        return path
    }()
}

/// Whether the page's content has scrolled under the header. Set by
/// KiraScroll, read by KiraPageChrome.
struct TopBarScrolled: PreferenceKey {
    static let defaultValue = false
    static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// MariSolat's `PalangKepala`: the header laid in as a top safe-area inset,
/// so content starts below it and scrolls behind it. At the very top it is
/// simply the page (no line); once content scrolls under, frosted glass
/// (the system's thin material, status bar included) with a hairline at
/// border/60. A 300ms fade, none with Reduce Motion. The system navigation
/// bar is hidden; pushes stay NavigationStack's, and the edge swipe back is
/// kept by EdgeSwipeBack below.
struct KiraPageChrome<Header: View>: ViewModifier {
    @ViewBuilder let header: () -> Header
    @State private var scrolled = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.displayScale) private var displayScale

    func body(content: Content) -> some View {
        content
            .toolbar(.hidden, for: .navigationBar)
            .onPreferenceChange(TopBarScrolled.self) { scrolled = $0 }
            .safeAreaInset(edge: .top, spacing: 0) {
                header().background {
                    Rectangle()
                        .fill(.ultraThinMaterial)
                        .overlay(alignment: .bottom) {
                            Rectangle()
                                .fill(KiraTheme.color("border").opacity(0.6))
                                .frame(height: 1 / displayScale)
                        }
                        .ignoresSafeArea(edges: .top)
                        .opacity(scrolled ? 1 : 0)
                        .animation(reduceMotion ? nil : .easeInOut(duration: 0.3), value: scrolled)
                        .accessibilityHidden(true)
                }
            }
    }
}

/// A page's vertical scroll, as MariSolat's `SkrolTab`: a plain ScrollView
/// that tells the header (TopBarScrolled) whether it has left the top.
struct KiraScroll<Content: View>: View {
    @ViewBuilder var content: () -> Content
    @State private var scrolled = false
    @State private var frames = Frames()
    /// How far the page has scrolled, read only by the wash, so a scroll
    /// redraws the wash and not the page.
    @State private var wash = WashOffset()

    /// iOS 17's measurements, kept out of SwiftUI's state so a scroll does
    /// not rebuild the page every frame; only `scrolled` does.
    private final class Frames {
        var contentTop: CGFloat = 0
        var scrollTop: CGFloat = 0
    }

    var body: some View {
        Group {
            if #available(iOS 18.0, *) {
                ScrollView { content() }
                    .onScrollGeometryChange(for: Bool.self) { g in
                        // The rubber band at the top gives a negative offset: still "at the top".
                        g.contentOffset.y + g.contentInsets.top > 0.5
                    } action: { _, now in
                        scrolled = now
                    }
                    .onScrollGeometryChange(for: CGFloat.self) { g in
                        max(0, g.contentOffset.y + g.contentInsets.top)
                    } action: { _, y in
                        wash.y = y
                    }
            } else {
                ScrollView {
                    content().background {
                        GeometryReader { g in
                            Color.clear.preference(key: ContentTop.self, value: g.frame(in: .global).minY)
                        }
                    }
                }
                .background {
                    GeometryReader { g in
                        Color.clear.preference(key: ScrollTop.self, value: g.frame(in: .global).minY + g.safeAreaInsets.top)
                    }
                }
                .onPreferenceChange(ContentTop.self) { frames.contentTop = $0; update() }
                .onPreferenceChange(ScrollTop.self) { frames.scrollTop = $0; update() }
            }
        }
        .background { PageWash(offset: wash).ignoresSafeArea() }
        .preference(key: TopBarScrolled.self, value: scrolled)
    }

    private func update() {
        let now = frames.contentTop < frames.scrollTop - 0.5
        if now != scrolled { scrolled = now }
        wash.y = max(0, frames.scrollTop - frames.contentTop)
    }
}

@Observable final class WashOffset { var y: CGFloat = 0 }

/// The page wash, as the web's `--page-wash` (globals.css): MariSolat's glow
/// behind the top of the page, in KiraPoket's brand colour. An ellipse 130%
/// of the width and 95% of the height across, centred at 50%, -10%, the brand
/// at 22% (26% dark) fading out by 78%. Moved up as the page scrolls, so it
/// scrolls away with the content.
struct PageWash: View {
    let offset: WashOffset
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height
            // A circle's gradient squashed to the ellipse's height.
            RadialGradient(
                stops: [
                    .init(color: KiraTheme.color("primary").opacity(scheme == .dark ? 0.26 : 0.22), location: 0),
                    .init(color: .clear, location: 0.78),
                ],
                center: .center, startRadius: 0, endRadius: w * 1.3
            )
            .frame(width: w * 2.6, height: w * 2.6)
            .scaleEffect(x: 1, y: (h * 0.95) / (w * 1.3))
            .position(x: w / 2, y: -0.1 * h - offset.y)
        }
        .clipped()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// KiraScroll's iOS 17 measurements, outside it: a generic type cannot hold them.
private struct ContentTop: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

private struct ScrollTop: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

/// The iPhone's edge swipe back, with the navigation bar hidden.
///
/// SwiftUI's NavigationStack is a UINavigationController. With its bar
/// hidden, UIKit's own delegate for `interactivePopGestureRecognizer`
/// refuses to begin, so the swipe dies with the bar. Taking the delegate
/// over lets it begin again, but only when there is a page to pop back to:
/// at a stack's root a swipe that begins wedges the stack (a pop with
/// nothing under it), hence the count check. Every NavigationStack in the
/// app gets this, sheets included, which is the same rule iOS applies with
/// a visible bar.
extension UINavigationController: @retroactive UIGestureRecognizerDelegate {
    override open func viewDidLoad() {
        super.viewDidLoad()
        interactivePopGestureRecognizer?.delegate = self
    }

    public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        guard gestureRecognizer === interactivePopGestureRecognizer else { return true }
        // Not while a push or pop is still animating, which also wedges the stack.
        return viewControllers.count > 1 && transitionCoordinator == nil
    }
}

extension View {
    /// The header, laid over this page as MariSolat's: see KiraPageChrome.
    func kiraPageChrome<H: View>(@ViewBuilder header: @escaping () -> H) -> some View {
        modifier(KiraPageChrome(header: header))
    }
}
