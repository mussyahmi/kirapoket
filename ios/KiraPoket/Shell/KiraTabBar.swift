import SwiftUI

/// The bottom bar, drawn here rather than by the system, so it can sit as it
/// does on Android and the web: a glass capsule of tabs, and the add circle on
/// its own beside it. The system bar always centres on the screen, and with
/// three tabs it ran under the circle.
///
/// The capsule centres while it clears the circle on both sides; once it
/// cannot, it moves to the left and narrows to what is left beside the
/// circle. Sizes are Android's GlassBottomBar's.
struct KiraTabBar: View {
    struct Item {
        let tab: RootTab
        let label: String
        let icon: Image
    }

    let items: [Item]
    @Binding var selected: RootTab
    /// Nil hides the circle (nothing loaded yet to add to).
    let onAdd: (() -> Void)?
    /// The selected tab tapped again: iOS goes back to that tab's first page.
    var onReselect: (RootTab) -> Void = { _ in }
    @Namespace private var lens

    static let height: CGFloat = 56
    private static let tabWidth: CGFloat = 94
    private static let addSize: CGFloat = 52

    var body: some View {
        GeometryReader { geo in
            let gap = KiraTheme.spacing.sm
            let circle = onAdd != nil ? Self.addSize + gap : 0
            let natural = Self.tabWidth * CGFloat(items.count)
            let centred = natural <= geo.size.width - circle * 2
            let width = centred ? natural : min(natural, geo.size.width - circle)
            ZStack(alignment: centred ? .center : .leading) {
                capsule.frame(width: width, height: Self.height)
                if let onAdd {
                    HStack { Spacer(); addCircle(onAdd) }
                }
            }
            .frame(width: geo.size.width, height: Self.height, alignment: centred ? .center : .leading)
        }
        .frame(height: Self.height)
        .padding(.horizontal, KiraTheme.spacing.lg)
        .padding(.bottom, KiraTheme.spacing.sm)
    }

    private var capsule: some View {
        HStack(spacing: 0) {
            ForEach(items, id: \.tab) { item in
                let active = item.tab == selected
                Button {
                    if item.tab == selected { onReselect(item.tab) }
                    withAnimation(.snappy(duration: 0.3)) { selected = item.tab }
                } label: {
                    VStack(spacing: 2) {
                        item.icon.renderingMode(.template).resizable().scaledToFit()
                            .frame(width: 22, height: 22)
                        // MariSolat's 11pt tab label, as Android and the web use.
                        Text(item.label).font(KiraTheme.font(size: 11, active ? .semibold : .medium))
                            .lineLimit(1)
                    }
                    .foregroundStyle(active ? KiraTheme.color("primary") : KiraTheme.color("foreground"))
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background {
                        // The lens: clear glass behind the active tab.
                        if active {
                            Capsule().fill(Color.primary.opacity(0.06))
                                .padding(4)
                                .matchedGeometryEffect(id: "lens", in: lens)
                        }
                    }
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(active ? [.isSelected] : [])
            }
        }
        .modifier(BarGlass(shape: Capsule(), tint: nil))
    }

    private func addCircle(_ onAdd: @escaping () -> Void) -> some View {
        Button(action: onAdd) {
            Image(systemName: "plus").font(.system(size: 22, weight: .semibold))
                .foregroundStyle(KiraTheme.color("primary-foreground"))
                .frame(width: Self.addSize, height: Self.addSize)
        }
        .buttonStyle(.plain)
        .modifier(BarGlass(shape: Circle(), tint: KiraTheme.color("primary")))
        .accessibilityLabel("Add transaction")
    }
}

/// Liquid Glass where the system has it (iOS 26), else the material with a
/// hairline and the e4 drop. Also the + beside a page title (TitleAddButton).
struct BarGlass<S: Shape>: ViewModifier {
    let shape: S
    let tint: Color?

    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.glassEffect(tint.map { .regular.tint($0).interactive() } ?? .regular.interactive(), in: shape)
        } else {
            content
                .background { if let tint { shape.fill(tint) } else { shape.fill(.ultraThinMaterial) } }
                .overlay { shape.stroke(Color.primary.opacity(0.06), lineWidth: 1) }
                .shadow(color: .black.opacity(0.18), radius: KiraTheme.shadowRadius("e4"), y: 8)
        }
    }
}
