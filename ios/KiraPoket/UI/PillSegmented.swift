import SwiftUI

/// A segmented control as one pill, the picked choice a pill inside it, so
/// there is no flat seam between choices. Android's PillSegmented, the web's
/// `rounded-full p-1` track.
///
/// `height` and `inset` are what is drawn; every choice is still at least
/// 44pt to tap (DESIGN.md, Touch). Both are floors: large text wraps and the
/// pill grows.
struct PillSegmented<Value: Hashable>: View {
    let label: String
    let options: [(value: Value, label: String)]
    let selected: Value
    var height: CGFloat
    var inset: CGFloat
    var step: String
    /// Equal shares of the width; false hugs the words.
    var fills: Bool
    let onSelect: (Value) -> Void
    @Namespace private var thumb
    @Environment(\.dynamicTypeSize) private var typeSize

    init(_ label: String, options: [(Value, String)], selected: Value,
         height: CGFloat = KiraTheme.touchTarget, inset: CGFloat = KiraTheme.spacing.xs,
         step: String = "sm", fills: Bool = true, onSelect: @escaping (Value) -> Void) {
        self.label = label
        self.options = options.map { (value: $0.0, label: $0.1) }
        self.selected = selected
        self.height = height
        self.inset = inset
        self.step = step
        self.fills = fills
        self.onSelect = onSelect
    }

    var body: some View {
        let tap = max(height, KiraTheme.touchTarget)
        let margin = (tap - height) / 2
        // Equal shares stop fitting their words at the accessibility text
        // sizes, so the choices stack and the track squares off around them.
        let stacked = fills && typeSize.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(spacing: 0)) : AnyLayout(HStackLayout(spacing: 0))
        let track = stacked ? AnyShape(RoundedRectangle(cornerRadius: KiraTheme.cardRadius, style: .continuous)) : AnyShape(Capsule())
        layout {
            ForEach(options, id: \.value) { option in
                let on = option.value == selected
                Button { withAnimation(KiraTheme.quick) { onSelect(option.value) } } label: {
                    Text(option.label).font(KiraTheme.font(step, .medium))
                        .multilineTextAlignment(.center)
                        .foregroundStyle(KiraTheme.color(on ? "primary-foreground" : "muted-foreground"))
                        .padding(.horizontal, fills ? KiraTheme.spacing.sm : KiraTheme.spacing.md)
                        .padding(.vertical, KiraTheme.spacing.xxs)
                        .frame(maxWidth: fills ? .infinity : nil, minHeight: height - 2 * inset, maxHeight: .infinity)
                        .background {
                            if on {
                                Capsule().fill(KiraTheme.color("primary")).matchedGeometryEffect(id: "thumb", in: thumb)
                            }
                        }
                        .padding(.vertical, margin + inset)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.horizontal, inset)
        .background(track.stroke(KiraTheme.color("border")).padding(.vertical, margin))
        // As tall as the tallest choice, no taller.
        .fixedSize(horizontal: !fills, vertical: true)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(label)
    }
}
