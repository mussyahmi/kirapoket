import KiraCore
import SwiftUI

/// Android's ConfirmSheet: what is about to be saved, every account it moves,
/// and the item's budget. Cancel outlined, Save solid.
struct ConfirmSheet: View {
    let preview: ExpensePreview
    let isEdit: Bool
    let saving: Bool
    let onCancel: () -> Void
    let onSave: () -> Void
    private let space = KiraTheme.spacing
    @Environment(\.dynamicTypeSize) private var typeSize
    /// Opens tall, so the whole step is read and finished without a scroll.
    @State private var detent: PresentationDetent = .large

    var body: some View {
        let anyShort = preview.impacts.contains { leavesShort($0.before, $0.after) }
        let (sign, accent): (String, Color) = switch preview.type {
        case .expense: ("-", KiraTheme.color("danger-strong"))
        case .income: ("+", KiraTheme.color("success-strong"))
        case .transfer: ("", KiraTheme.color("info-strong"))
        }
        ScrollView {
            VStack(alignment: .leading, spacing: space.lg) {
                // The web's two titles, word for word.
                Text(isEdit ? "Confirm changes" : "Confirm new transaction").font(KiraTheme.font("base", .medium))

                VStack(spacing: space.xs) {
                    Caption(preview.type.rawValue)
                    Text("\(sign)\(formatRinggit(preview.amount))").font(KiraTheme.font("2xl", .bold)).foregroundStyle(accent)
                }
                .frame(maxWidth: .infinity)

                VStack(spacing: space.sm) {
                    Detail("Date", "\(preview.date.formatted("d MMM yyyy")), \(clockTime(preview.time) ?? preview.time)")
                    if preview.type == .transfer {
                        Detail("Accounts", "\(preview.accountName)  →  \(preview.toAccountName ?? "")")
                    } else {
                        Detail("Account", preview.accountName)
                    }
                    if !preview.categoryPath.isEmpty { Detail("Category", preview.categoryPath) }
                    if let label = preview.sourceLabel {
                        Detail("Source", label, under: preview.sourceExcluded ? "Not counted as income" : nil)
                    }
                    if !preview.note.isEmpty { Detail("Note", preview.note) }
                }

                // Empty only when the row's account no longer exists: nothing moves.
                if !preview.impacts.isEmpty {
                VStack(alignment: .leading, spacing: space.sm) {
                    Caption("Account impact")
                    // One panel per account that moves: an edit that switches
                    // account moves two, one back and one out.
                    ForEach(preview.impacts) { impact in
                        let short = leavesShort(impact.before, impact.after)
                        Panel(tint: short ? KiraTheme.color("danger-soft") : nil) {
                            Pair {
                                Text(impact.account.name).font(KiraTheme.font("sm", .medium))
                            } trailing: {
                                // An amount never breaks in two: before and after take a line each instead.
                                ViewThatFits(in: .horizontal) {
                                    Text("\(formatRinggit(impact.before))  →  \(formatRinggit(impact.after))").lineLimit(1)
                                    VStack(alignment: .leading) {
                                        Text(formatRinggit(impact.before))
                                        Text("→ \(formatRinggit(impact.after))")
                                    }
                                }
                                .font(KiraTheme.font("sm"))
                                .foregroundStyle(short ? KiraTheme.color("danger-strong") : KiraTheme.color("foreground"))
                            }
                            if short {
                                Text("Short by \(formatRinggit(-impact.after)), not enough in this account.")
                                    .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger-strong"))
                            }
                        }
                    }
                }

                }

                if let b = preview.budget {
                    VStack(alignment: .leading, spacing: space.sm) {
                        Caption("Budget impact")
                        Panel(tint: b.isOver ? KiraTheme.color("danger-soft") : nil) {
                            Pair {
                                Text(b.categoryName).font(KiraTheme.font("sm", .medium))
                            } trailing: {
                                Text("\(formatRinggit(b.leftOrOver)) \(b.isOver ? "over" : "left")").font(KiraTheme.font("xs", .medium))
                                    .foregroundStyle(b.isOver ? KiraTheme.color("danger-strong") : KiraTheme.color("muted-foreground"))
                            }
                            ProgressView(value: b.usedFraction)
                                .tint(b.isOver ? KiraTheme.color("danger") : KiraTheme.color("primary"))
                            // No grey on a coloured panel: a shade of the panel's own colour.
                            Text("\(formatRinggit(b.projected)) of \(formatRinggit(b.budget))").font(KiraTheme.font("xs"))
                                .foregroundStyle(KiraTheme.color(b.isOver ? "danger-strong" : "muted-foreground"))
                        }
                    }
                }
            }
            .padding(space.xl)
        }
        // Pinned under the summary, which scrolls when it is taller than the sheet.
        .safeAreaInset(edge: .bottom) { buttons(anyShort: anyShort) }
        .foregroundStyle(KiraTheme.color("foreground"))
        .presentationDetents([.medium, .large], selection: $detent)
        .frostedSheet()
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(saving)
    }

    /// Cancel outlined, the action solid: the confirm-dialog rule. Stacked at
    /// the accessibility text sizes, where two no longer fit side by side.
    private func buttons(anyShort: Bool) -> some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: space.sm)) : AnyLayout(HStackLayout(spacing: space.md))
        return layout {
            Button(action: onCancel) {
                Text("Cancel").font(KiraTheme.font("sm", .semibold)).frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
            }
            .buttonStyle(.pill(.outline(nil))).disabled(saving)
            Button(action: onSave) {
                // Saving past zero is allowed, and the button says so.
                Text(saving ? "Saving…" : anyShort ? "Save anyway" : "Save")
                    .font(KiraTheme.font("sm", .semibold)).foregroundStyle(KiraTheme.color("primary-foreground")).frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
            }
            .buttonStyle(.pill).disabled(saving)
        }
        .padding(.horizontal, space.xl).padding(.vertical, space.md)
        .background(.bar)
    }
}

private struct Caption: View {
    let text: String
    init(_ text: String) { self.text = text }
    // The web's `text-xs uppercase tracking-wide`: capitals only on a tiny
    // label, with tracking-wide's 0.025em of 12pt.
    var body: some View { Text(text.uppercased()).font(KiraTheme.font("xs", .medium)).tracking(0.3).muted() }
}

/// Two things at either end of a row; one above the other at the
/// accessibility text sizes, where they would squeeze each other into pieces.
private struct Pair<Leading: View, Trailing: View>: View {
    @ViewBuilder let leading: Leading
    @ViewBuilder let trailing: Trailing
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: KiraTheme.spacing.xs) { leading; trailing }
        } else {
            HStack { leading; Spacer(); trailing }
        }
    }
}

private struct Panel<Content: View>: View {
    let tint: Color?
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: KiraTheme.spacing.sm) { content }
            .padding(KiraTheme.spacing.md)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tint ?? KiraTheme.color("muted"), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
    }
}

/// A label and its value; `under` is a muted second line beneath the value.
private struct Detail: View {
    let label: String
    let value: String
    var under: String?
    init(_ label: String, _ value: String, under: String? = nil) { self.label = label; self.value = value; self.under = under }

    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        // Stacked at the accessibility text sizes, so a value has the whole line.
        let stacked = typeSize.isAccessibilitySize
        let layout = stacked ? AnyLayout(VStackLayout(alignment: .leading, spacing: 0))
            : AnyLayout(HStackLayout(alignment: .firstTextBaseline, spacing: KiraTheme.spacing.md))
        layout {
            Text(label).font(KiraTheme.font("xs")).muted()
            if !stacked { Spacer() }
            VStack(alignment: stacked ? .leading : .trailing, spacing: 0) {
                Text(value).font(KiraTheme.font("xs")).multilineTextAlignment(stacked ? .leading : .trailing)
                if let under { Text(under).font(KiraTheme.font("xs")).muted() }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
