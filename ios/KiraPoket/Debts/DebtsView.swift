import KiraCore
import SwiftUI

/// Debts, answering "how much do I still owe, and to whom?" (DESIGN.md), as
/// the web's Debts page and Android's DebtsScreen read: the answer card, one
/// card per person, then the settled ones behind Show settled. View only for
/// now: adding, paying and editing stay on the website.
///
/// Reads nothing: these are the debts Home already loaded for "Due before
/// payday". The wording and maths are KiraCore's (Debts.swift), held to
/// fixtures/balance.json.
struct DebtsView: View {
    let home: HomeModel
    let uid: String
    let onMessage: (String) -> Void
    @State private var showSettled = false
    @State private var expanded: Set<String> = []
    private let space = KiraTheme.spacing

    var body: some View {
        if let data = home.state.data {
            list(data.debts)
        } else {
            // Until Home has loaded, its own loading and error states.
            HomeView(model: home, uid: uid, onMessage: onMessage)
        }
    }

    private func list(_ debts: [DueDebt]) -> some View {
        let summary = debtSummary(debts)
        let open = groupDebts(debts, settled: false)
        let settled = groupDebts(debts, settled: true)
        let settledCount = debts.filter(\.settled).count
        let today = LocalDate.today().description

        return KiraScroll {
            LazyVStack(alignment: .leading, spacing: space.sm) {
                PageTitle("Debts").padding(.bottom, space.sm)
                if let summary { answer(summary).padding(.bottom, space.md) }

                if open.isEmpty { empty(anySettled: settledCount > 0) }
                ForEach(open, id: \.key) { g in person(g, key: g.key, today: today) }

                if settledCount > 0 {
                    Button { showSettled.toggle() } label: {
                        Text("\(showSettled ? "Hide" : "Show") settled (\(settledCount))")
                            .font(KiraTheme.font("xs")).underline().muted()
                            .frame(minHeight: KiraTheme.touchTarget)
                    }
                    .buttonStyle(.plain)
                    .padding(.top, space.sm)
                    if showSettled {
                        ForEach(settled, id: \.key) { g in person(g, key: "s-\(g.key)", today: today) }
                    }
                }
            }
            .padding(.horizontal, space.lg)
            .padding(.top, space.sm)
            .padding(.bottom, space.xl)
            .opacity(home.state.refreshing ? 0.6 : 1)
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .refreshable { if let m = await home.refresh(uid: uid) { onMessage(m) } }
    }

    /// The answer first: what you still owe, and to whom.
    private func answer(_ s: DebtSummary) -> some View {
        KiraCard(padding: space.xl) {
            VStack(alignment: .leading, spacing: space.xs) {
                Text(s.lead.direction == .iOwe ? "STILL TO PAY" : "OWED TO YOU")
                    .font(KiraTheme.font("xs", .medium)).tracking(0.6).muted()
                Text(formatRinggit(s.lead.total))
                    .font(KiraTheme.font("4xl", .bold))
                    .minimumScaleFactor(0.6).lineLimit(1)
                Text(s.lead.people).font(KiraTheme.font("sm")).padding(.top, space.xs)
                if let other = s.other {
                    Text("\(formatRinggit(other.total)) owed to you \(other.people)").font(KiraTheme.font("sm")).muted()
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// One person: their one debt as a card, or several behind a header that opens.
    @ViewBuilder
    private func person(_ g: DebtGroup, key: String, today: String) -> some View {
        if g.debts.count == 1 {
            KiraCard(padding: 0) { DebtRow(debt: g.debts[0], today: today, showName: true) }
                .opacity(g.debts[0].settled ? 0.6 : 1)
        } else {
            let open = expanded.contains(key)
            // A settled debt counts at what it was, an open one at what is left.
            let counted: (DueDebt) -> Double = { $0.settled ? ($0.originalAmount ?? $0.amount) : $0.amount }
            let iOwe = g.debts.filter { $0.direction == .iOwe }.reduce(0) { $0 + counted($1) }
            let theyOwe = g.debts.filter { $0.direction == .theyOwe }.reduce(0) { $0 + counted($1) }
            let dot = iOwe > 0 && theyOwe == 0 ? "danger" : theyOwe > 0 && iOwe == 0 ? "success" : "warning"
            KiraCard(padding: 0) {
                VStack(spacing: 0) {
                    Button {
                        withAnimation(.easeOut(duration: 0.2)) {
                            if open { expanded.remove(key) } else { expanded.insert(key) }
                        }
                    } label: {
                        HStack(spacing: space.md) {
                            Circle().fill(KiraTheme.color(dot)).frame(width: 10, height: 10)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: space.sm) {
                                    Text(g.displayName).font(KiraTheme.font("sm", .semibold))
                                    DebtPill(text: "\(g.debts.count) entries", background: "muted", ink: "muted-foreground")
                                }
                                HStack(spacing: space.sm) {
                                    if theyOwe > 0 { Text(formatRinggit(theyOwe)).font(KiraTheme.font("sm", .semibold)).foregroundStyle(KiraTheme.color("success")) }
                                    if iOwe > 0 { Text(formatRinggit(iOwe)).font(KiraTheme.font("sm", .semibold)).foregroundStyle(KiraTheme.color("danger")) }
                                }
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.down").font(.system(size: 13, weight: .semibold)).muted()
                                .rotationEffect(.degrees(open ? 180 : 0))
                        }
                        .padding(space.md)
                        .frame(minHeight: KiraTheme.touchTarget)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint(open ? "Hides \(g.displayName)'s debts" : "Shows \(g.displayName)'s debts")
                    if open {
                        ForEach(g.debts, id: \.id) { d in
                            KiraTheme.color("border").frame(height: 1)
                            DebtRow(debt: d, today: today, showName: false)
                        }
                    }
                }
            }
            .opacity(g.debts.allSatisfy(\.settled) ? 0.6 : 1)
        }
    }

    /// No open debts: says why it is empty, and where to add one for now.
    private func empty(anySettled: Bool) -> some View {
        VStack(spacing: space.lg) {
            Image("TabDebts").resizable().scaledToFit().frame(width: 28, height: 28)
                .foregroundStyle(KiraTheme.color("primary"))
                .frame(width: 64, height: 64)
                .background(KiraTheme.color("primary").opacity(0.1), in: Circle())
            Text(anySettled ? "All settled up" : "No debts tracked").font(KiraTheme.font("base", .semibold))
            Text("Money you owe and money owed to you show here. Add a debt on the KiraPoket website for now.")
                .font(KiraTheme.font("sm")).muted().multilineTextAlignment(.center).frame(maxWidth: 280)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, space.xxxl)
    }
}

/// The web's DebtCard, without its buttons: who, which way, what is left, and when.
private struct DebtRow: View {
    let debt: DueDebt
    let today: String
    let showName: Bool
    private let space = KiraTheme.spacing

    var body: some View {
        let iOwe = debt.direction == .iOwe
        HStack(alignment: .top, spacing: space.md) {
            Circle().fill(KiraTheme.color(iOwe ? "danger" : "success")).frame(width: 10, height: 10).padding(.top, 6)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: space.sm) {
                    if showName { Text(debt.personName).font(KiraTheme.font("sm", .semibold)).lineLimit(1) }
                    if iOwe { DebtPill(text: "I owe", background: "danger-soft", ink: "danger-strong") }
                    else { DebtPill(text: "Owes me", background: "success-soft", ink: "success-strong") }
                }
                HStack(alignment: .firstTextBaseline, spacing: space.sm) {
                    Text(formatRinggit(debt.amount)).font(KiraTheme.font("base", .bold))
                        .foregroundStyle(KiraTheme.color(iOwe ? "danger" : "success"))
                    if let original = debt.originalAmount, original != debt.amount {
                        Text(formatRinggit(original)).font(KiraTheme.font("xs")).strikethrough().muted()
                    }
                }
                if let note = debt.note, !note.trimmingCharacters(in: .whitespaces).isEmpty {
                    Text(note).font(KiraTheme.font("xs")).muted()
                }
                // The web's wrapping row of facts, one per line here when they don't fit.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: space.sm) { facts }
                    VStack(alignment: .leading, spacing: 2) { facts }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(space.md)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private var facts: some View {
        if !debt.date.isEmpty { Text(day(debt.date)).font(KiraTheme.font("xs")).muted() }
        if let due = debt.dueDate, !due.isEmpty {
            let overdue = !debt.settled && due < today
            Text((overdue ? "Overdue · " : "Due · ") + day(due))
                .font(KiraTheme.font("xs", overdue ? .medium : .regular))
                .foregroundStyle(KiraTheme.color(overdue ? "danger" : "muted-foreground"))
        }
        // Derived from what is left, never counted down separately.
        if !debt.settled, let i = debt.installmentAmount, let left = paymentsLeft(amount: debt.amount, installmentAmount: i) {
            Text("\(formatRinggit(i))/month · \(left) left").font(KiraTheme.font("xs")).muted()
        }
        if debt.settled, let s = debt.settledDate { Text("Settled · \(day(s))").font(KiraTheme.font("xs")).muted() }
    }

    private func day(_ iso: String) -> String { LocalDate(iso: iso)?.formatted("d MMM yyyy") ?? iso }
}

private struct DebtPill: View {
    let text: String
    let background: String
    let ink: String
    var body: some View {
        Text(text).font(KiraTheme.font("xs", .medium)).foregroundStyle(KiraTheme.color(ink))
            .lineLimit(1)
            .padding(.horizontal, 8).padding(.vertical, 2)
            .background(KiraTheme.color(background), in: Capsule())
    }
}
