import KiraCore
import SwiftUI

/// The web's CycleSummaryCard, as Android's SummaryCard: one hero figure, the
/// two that produced it, and footer lines for money in that isn't income.
/// Every figure and word is KiraCore's.
struct SummaryCard: View {
    let figures: CycleFigures
    /// Last cycle's figures, or nil when it had no transactions.
    let prev: CycleFigures?
    @Environment(\.colorScheme) private var scheme
    private let space = KiraTheme.spacing

    var body: some View {
        let positive = figures.remaining >= 0
        // The coloured hero panel: the panel corner, where a card has its own.
        KiraCard(padding: 0, radius: KiraTheme.panelRadius) {
            VStack(spacing: 0) {
                hero(positive: positive)
                Divider().overlay(KiraTheme.color("border"))
                HStack(spacing: 0) {
                    Tile(label: "Income", value: figures.income,
                         delta: prev.map { deltaView(figures.income, prev: $0.income, direction: .income, showZero: true) } ?? nil,
                         symbol: "arrow.down.left", role: "success")
                    Rectangle().fill(KiraTheme.color("border")).frame(width: 1)
                    Tile(label: "Expenses", value: figures.expenses,
                         delta: prev.map { deltaView(figures.expenses, prev: $0.expenses, direction: .expense, showZero: true) } ?? nil,
                         symbol: "arrow.up.right", role: "danger")
                }
                .fixedSize(horizontal: false, vertical: true)
                if figures.borrowed > 0 {
                    FooterLine(symbol: "exclamationmark.triangle", label: figures.borrowedLabel, amount: summaryMoney(figures.borrowed), warn: true)
                }
                if figures.gifts > 0 {
                    FooterLine(symbol: "gift", label: "Income includes gifts", amount: summaryMoney(figures.gifts), warn: false)
                }
                if let line = heldLine(held: figures.held.held, left: figures.held.left) {
                    FooterLine(symbol: line.overpaid ? "exclamationmark.triangle" : "person.2", label: line.label, amount: line.amount, warn: line.overpaid)
                }
            }
            // The hero's tint and a footer's ground follow the panel corner.
            // Here, not in KiraCard: clipping there would cut a dragged row.
            .clipShape(RoundedRectangle(cornerRadius: KiraTheme.panelRadius, style: .continuous))
        }
    }

    private func hero(positive: Bool) -> some View {
        VStack(spacing: space.sm) {
            Text(positive ? "LEFT THIS CYCLE" : "OVER THIS CYCLE")
                .font(KiraTheme.font("xs", .medium)).tracking(0.6)
                .foregroundStyle(KiraTheme.color("muted-foreground"))
            Text(summaryMoney(abs(figures.remaining)))
                .font(KiraTheme.font("4xl", .bold))
                .foregroundStyle(positive ? KiraTheme.color("card-foreground") : KiraTheme.color("danger"))
                .minimumScaleFactor(0.6).lineLimit(1)
            if let pill = heroDelta(remaining: figures.remaining, prevRemaining: prev?.remaining, hasPrev: prev != nil) {
                let ink = KiraTheme.color(pill.up ? "success-strong" : "danger-strong")
                HStack(spacing: space.xs) {
                    Image(systemName: pill.up ? "arrow.up" : "arrow.down").font(.system(size: 10, weight: .bold))
                    Text(pill.label).font(KiraTheme.font("xs", .medium))
                }
                .foregroundStyle(ink)
                .padding(.horizontal, space.md).padding(.vertical, space.xs)
                .background(KiraTheme.color(pill.up ? "success-soft" : "danger-soft"), in: Capsule())
            }
            if let meter = spendMeterView(spent: figures.expenses, total: figures.income, remaining: figures.remaining) {
                VStack(spacing: space.sm) {
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(KiraTheme.color("muted"))
                            // Full means spending reached income: danger.
                            Capsule().fill(KiraTheme.color(meter.fill >= 100 ? "danger" : "primary"))
                                .frame(width: g.size.width * meter.fill / 100)
                        }
                    }
                    .frame(height: 8)
                    HStack {
                        Text(meter.spentLabel).foregroundStyle(KiraTheme.color("muted-foreground"))
                        Spacer()
                        // Left is the headline, spent the supporting fact (DESIGN.md, Numbers).
                        Text(meter.leftLabel).font(KiraTheme.font("xs", .medium)).foregroundStyle(KiraTheme.color(meter.over ? "danger" : "card-foreground"))
                    }
                    .font(KiraTheme.font("xs"))
                }
                .frame(maxWidth: 320)
                .padding(.top, space.md)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(space.xl)
        // White like every other card: the page's warm glow already carries
        // the brand. Only a short cycle tints it red, as the web's
        // from-danger/10 (dark /25).
        .background(LinearGradient(colors: [positive ? .clear : KiraTheme.color("danger").opacity(scheme == .dark ? 0.25 : 0.1), .clear], startPoint: .top, endPoint: .bottom))
    }
}

private struct Tile: View {
    let label: String
    let value: Double
    let delta: DeltaView?
    let symbol: String
    /// success or danger: soft ground, strong icon, plain ink.
    let role: String

    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: symbol)
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(KiraTheme.color("\(role)-strong"))
                .frame(width: 40, height: 40)
                .background(KiraTheme.color("\(role)-soft"), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
            VStack(spacing: 0) {
                Text(label).font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("muted-foreground"))
                Text(summaryMoney(value)).font(KiraTheme.font("base", .semibold)).foregroundStyle(KiraTheme.color(role))
                DeltaLine(view: delta)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, KiraTheme.spacing.md)
        .padding(.vertical, KiraTheme.spacing.lg)
    }
}

/// A footer line: border on top, an icon, the words, the amount.
private struct FooterLine: View {
    let symbol: String
    let label: String
    let amount: String
    let warn: Bool

    var body: some View {
        let ink = KiraTheme.color(warn ? "warning-strong" : "muted-foreground")
        VStack(spacing: 0) {
            Divider().overlay(KiraTheme.color("border"))
            HStack(spacing: KiraTheme.spacing.sm) {
                Image(systemName: symbol).font(.system(size: 13))
                Text(label).frame(maxWidth: .infinity, alignment: .leading)
                Text(amount).font(KiraTheme.font("xs", .semibold))
            }
            .font(KiraTheme.font("xs"))
            .foregroundStyle(ink)
            .padding(.horizontal, KiraTheme.spacing.lg)
            .padding(.vertical, 10)
            .background(warn ? KiraTheme.color("warning-soft") : .clear)
        }
    }
}

/// The line against last cycle: "new", "same as last", or an arrow and the
/// difference, green when it is good news.
struct DeltaLine: View {
    let view: DeltaView?

    var body: some View {
        switch view {
        case nil: EmptyView()
        case .new: Text("new").font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("muted-foreground"))
        case .same: Text("same as last").font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("muted-foreground"))
        case let .change(up, good, amount):
            HStack(spacing: KiraTheme.spacing.xxs) {
                Image(systemName: up ? "arrow.up" : "arrow.down").font(.system(size: 9, weight: .bold))
                Text(amount).font(KiraTheme.font("xs"))
            }
            .foregroundStyle(KiraTheme.color(good ? "success" : "danger"))
        }
    }
}
