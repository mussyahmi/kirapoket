import KiraCore
import SwiftUI

/// The dashboard. Reads nothing and computes nothing: HomeModel hands it a
/// state KiraCore already worked out.
struct HomeView: View {
    let model: HomeModel
    let uid: String
    var onViewAll: () -> Void = {}
    var onOpenBudget: () -> Void = {}
    var onOpenAccounts: () -> Void = {}
    /// A sentence for the message bar: a refresh or a step that failed.
    var onMessage: (String) -> Void = { _ in }

    var body: some View {
        let state = model.state
        Group {
            if state.loading {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let error = state.error {
                VStack(spacing: KiraTheme.spacing.md) {
                    Text(error).font(KiraTheme.font("sm")).foregroundStyle(KiraTheme.color("danger-strong"))
                        .multilineTextAlignment(.center)
                    Button { Task { await model.retry(uid: uid) } } label: { Text("Try again").font(KiraTheme.font("sm", .medium)) }
                        .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).tint(KiraTheme.color("primary"))
                        .frame(minHeight: KiraTheme.touchTarget)
                }
                .padding(KiraTheme.spacing.xl)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollViewReader { proxy in
                KiraScroll {
                    VStack(spacing: KiraTheme.spacing.lg) {
                        CycleHeader(state: state) { by in
                            Task { if let m = await model.step(uid: uid, by: by) { onMessage(m) } }
                        }
                        SummaryCard(figures: state.figures, prev: state.prevFigures)
                        DueCard(due: state.dueSoon)
                        // Budget is not a tab: Home is where the item running out shows.
                        if state.offset == 0, let budget = state.budget { BudgetCard(headline: budget, onViewAll: onOpenBudget) }
                        // Balances and the newest rows are today's: neither
                        // belongs to a past cycle, so the web hides both there.
                        if state.offset == 0 { AccountsCard(accounts: state.data?.activeAccounts ?? [], onViewAll: onOpenAccounts) }
                        SpendingCard(breakdown: state.spending, hasPrev: state.prevFigures != nil)
                        if state.offset == 0, let data = state.data {
                            RecentCard(recent: state.recent, data: data, onViewAll: onViewAll)
                        }
                    }
                    .padding(KiraTheme.spacing.xl)
                    .opacity(state.refreshing ? 0.6 : 1)
                    Color.clear.frame(height: 1).id("end")
                }
                .refreshable { if let m = await model.refresh(uid: uid) { onMessage(m) } }
                #if DEBUG
                .task { if CommandLine.arguments.contains("-KiraScrolled") { proxy.scrollTo("end", anchor: .bottom) } }
                #endif
                }
            }
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .task(id: uid) { await model.load(uid: uid) }
    }
}
