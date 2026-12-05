import KiraCore
import SwiftUI

/// The web's cycle selector: back while there is anything earlier, the range
/// in the middle, forward once you have gone back.
struct CycleHeader: View {
    let state: HomeState
    let onStep: (Int) -> Void

    var body: some View {
        if let cycle = state.cycle {
            VStack(spacing: KiraTheme.spacing.xs) {
                HStack {
                    arrow("chevron.left", "Previous cycle", shown: state.hasPrevCycle) { onStep(-1) }
                    Text("\(cycle.start.formatted("d MMM")) – \(cycle.end.formatted("d MMM yyyy"))")
                        .font(KiraTheme.font("sm", .medium))
                        .frame(maxWidth: .infinity)
                    arrow("chevron.right", "Next cycle", shown: state.offset < 0) { onStep(1) }
                }
                if !state.salaryDayIsReal {
                    // Never present a guessed cycle as the user's own.
                    Text("Assuming payday on the \(ordinal(state.salaryDay)). Set your salary day on the website to fix this.")
                        .font(KiraTheme.font("xs"))
                        .foregroundStyle(KiraTheme.color("warning-strong"))
                        .multilineTextAlignment(.center)
                } else if state.offset == 0 {
                    Text("Day \(cycle.dayNumber(of: .today())) of \(cycle.length)")
                        .font(KiraTheme.font("xs"))
                        .foregroundStyle(KiraTheme.color("muted-foreground"))
                }
            }
            .foregroundStyle(KiraTheme.color("foreground"))
        }
    }

    @ViewBuilder
    private func arrow(_ symbol: String, _ label: String, shown: Bool, action: @escaping () -> Void) -> some View {
        if shown {
            Button(action: action) {
                Image(systemName: symbol).font(.system(size: 15, weight: .semibold))
                    .frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(label)
        } else {
            Color.clear.frame(width: KiraTheme.touchTarget, height: KiraTheme.touchTarget)
        }
    }
}

/// 1st, 2nd, 3rd, 4th, 11th, 21st: a salary day as it is said aloud.
private func ordinal(_ n: Int) -> String {
    let suffix: String
    if (11...13).contains(n % 100) {
        suffix = "th"
    } else {
        switch n % 10 {
        case 1: suffix = "st"
        case 2: suffix = "nd"
        case 3: suffix = "rd"
        default: suffix = "th"
        }
    }
    return "\(n)\(suffix)"
}
