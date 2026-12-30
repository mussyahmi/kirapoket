import SwiftUI

/// The web's <Card> (src/components/ui/card.tsx), as Android's KiraCard: the
/// card surface, a 1pt ring at a tenth of the text colour, the e1 shadow, the
/// card radius, and 20pt of padding with 16pt between its parts. `dense` is
/// 16pt, for the cards that are long lists of rows. A coloured panel passes
/// `radius`.
///
/// padding is for the cards that bleed to the edge, as the summary card's
/// hero and tiles do.
struct KiraCard<Content: View>: View {
    var padding: CGFloat? = nil
    var dense = false
    var radius: CGFloat = KiraTheme.cardRadius
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        VStack(alignment: .leading, spacing: KiraTheme.spacing.lg) { content }
            .padding(padding ?? (dense ? KiraTheme.spacing.lg : KiraTheme.cardPadding))
            .frame(maxWidth: .infinity, alignment: .leading)
            .foregroundStyle(KiraTheme.color("card-foreground"))
            // A tint or a row that bleeds to the edge follows the corner.
            .clipShape(shape)
            .background(KiraTheme.color("card"), in: shape)
            .overlay(shape.strokeBorder(KiraTheme.color("card-foreground").opacity(0.1), lineWidth: 1))
            .shadow(color: .black.opacity(0.08), radius: KiraTheme.shadowRadius("e1"), y: 1)
    }
}

/// The web's CardHeader with a CardTitle: text-base, medium; action on the right.
struct KiraCardTitle<Action: View>: View {
    let text: String
    @ViewBuilder var action: Action

    var body: some View {
        HStack {
            Text(text).font(KiraTheme.font("base", .medium))
            Spacer(minLength: KiraTheme.spacing.sm)
            action
        }
    }
}

extension KiraCardTitle where Action == EmptyView {
    init(_ text: String) { self.init(text: text) { EmptyView() } }
}
