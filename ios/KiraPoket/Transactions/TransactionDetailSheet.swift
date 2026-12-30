import KiraCore
import SwiftUI

/// `docs/ui-patterns.md`, Detail sheet: identity, the one number, supporting
/// facts, one solid action, and Delete alone below a divider. A transaction
/// has nothing to archive. Android's TransactionSheet, in a system sheet.
struct TransactionDetailSheet: View {
    let tx: KiraCore.Transaction
    let categories: [String: KiraCore.Category]
    let accountNames: [String: String]
    let onEdit: () -> Void
    let onDelete: () -> Void
    /// "See all Groceries": the list narrowed to this one's category. Nil
    /// when there is none to see (not an expense, or no category).
    var seeAll: (name: String, action: () -> Void)? = nil
    private let space = KiraTheme.spacing

    var body: some View {
        let style = TypeStyle(tx.type)
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                // 1. Identity: a 32pt tile, tinted from the mark it holds.
                HStack(spacing: space.md) {
                    Image(systemName: style.symbol).font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(style.strong)
                        .frame(width: 32, height: 32)
                        .background(style.soft, in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
                    Text(txRowTitle(tx, categories)).font(KiraTheme.font("base", .medium))
                }

                // 2. The one number.
                Text(txRowAmount(tx)).font(KiraTheme.font("2xl", .bold)).foregroundStyle(style.strong)
                    .frame(maxWidth: .infinity).padding(.vertical, space.lg)
                    .background(style.soft, in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))

                // 3. Supporting facts, labelled by an icon rather than a word.
                VStack(alignment: .leading, spacing: space.md) {
                    Text(dateLine).font(KiraTheme.font("sm"))
                    Fact(symbol: "wallet.bifold", value: accountLine)
                    if let line = categoryLine { Fact(symbol: "tag", value: line) }
                    // Source is income's category, so it takes the same tag.
                    if tx.type == .income { Fact(symbol: "tag", value: incomeSourceMeta(incomeSourceOf(tx)).label) }
                    if let whose = whoseMoneyLabel(tx, money: formatRinggit) {
                        Fact(symbol: "person.2",
                             value: isSplitExpense(tx) ? "\(whose) · \(formatRinggit(ownShare(tx))) yours" : whose)
                    }
                    if let note = tx.note, !note.isEmpty, tx.type != .income { Fact(symbol: "note.text", value: note, muted: true) }
                }

                // 4. The actions, one row: See all outlined, Edit solid.
                // 5. The way out, below a divider.
                VStack(alignment: .leading, spacing: space.lg) {
                    if canEditOnPhone(tx) || seeAll != nil {
                        HStack(spacing: space.sm) {
                            if let seeAll {
                                Button(action: seeAll.action) {
                                    Text("See all \(seeAll.name)").font(KiraTheme.font("sm", .medium))
                                        .lineLimit(1).minimumScaleFactor(0.8)
                                        .foregroundStyle(KiraTheme.color("foreground"))
                                        .padding(.horizontal, space.md)
                                        .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                                        .overlay(Capsule().strokeBorder(KiraTheme.color("border")))
                                        .contentShape(Capsule())
                                }
                                .buttonStyle(.plain)
                            }
                            if canEditOnPhone(tx) {
                                Button(action: onEdit) {
                                    Label("Edit", systemImage: "pencil").font(KiraTheme.font("sm", .semibold))
                                        .foregroundStyle(KiraTheme.color("primary-foreground"))
                                        .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                                }
                                .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(KiraTheme.color("primary"))
                            }
                        }
                    }
                    if !canEditOnPhone(tx) {
                        // Said, not hidden: a missing Edit button reads as a bug.
                        Text("Edit this one on the website. The app can only edit your own expenses so far.")
                            .font(KiraTheme.font("xs")).muted()
                    }
                    Divider()
                    HStack {
                        Spacer()
                        // Muted until pressed, a tier below Edit; the red is
                        // kept for the confirm step.
                        Button(action: onDelete) {
                            Label("Delete", systemImage: "trash").font(KiraTheme.font("sm", .medium))
                                .frame(minHeight: KiraTheme.touchTarget)
                        }
                        .buttonStyle(.plain).muted()
                    }
                }
            }
            .padding(space.xl)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .presentationDetents([.medium, .large])
        .frostedSheet()
        .presentationDragIndicator(.visible)
    }

    private var dateLine: String {
        let date = LocalDate(iso: tx.date)?.formatted("d MMMM yyyy") ?? tx.date
        return tx.time.flatMap(clockTime).map { "\(date) at \($0)" } ?? date
    }

    private var accountLine: String {
        let from = accountNames[tx.accountId] ?? "Unknown account"
        guard tx.type == .transfer else { return from }
        return "\(from) → \(tx.toAccountId.flatMap { accountNames[$0] } ?? "Unknown account")"
    }

    /// "Food & Drinks › Groceries": the item under its subcategory, as the web shows it.
    private var categoryLine: String? {
        guard let cat = tx.categoryId.flatMap({ categories[$0] }),
              let parent = cat.parentId.flatMap({ categories[$0] }) else { return nil }
        return parent.id != cat.id ? "\(parent.name) › \(cat.name)" : parent.name
    }
}

/// One fact under a muted icon: the web's `flex items-center gap-2`.
private struct Fact: View {
    let symbol: String
    let value: String
    var muted = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: KiraTheme.spacing.sm) {
            Image(systemName: symbol).font(.system(size: 13)).frame(width: 16)
                .foregroundStyle(KiraTheme.color("muted-foreground"))
            Text(value).font(KiraTheme.font("sm"))
                .foregroundStyle(muted ? KiraTheme.color("muted-foreground") : KiraTheme.color("foreground"))
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
