import KiraCore
import os
import SwiftUI

/// Budget, answering "which category is running out?" (DESIGN.md), as the
/// web's Budget page and Android's BudgetScreen read: the answer card, the
/// Summary, then Budgets by category. An item row opens the sheet Categories
/// opens, and the Expected tab edits the expected income lines. Opened from
/// Home's Budget card.
///
/// Reads nothing: the cycle Home already loaded. Every sum is KiraCore's
/// (BudgetPage.swift, BudgetHeadline.swift), held to fixtures/money.json.
struct BudgetView: View {
    let home: HomeModel
    let uid: String
    let store: CategoryStore
    let profiles: ProfileStore
    let onMessage: (String) -> Void
    /// An item's Transactions, all time.
    let onOpenTransactions: (String) -> Void
    let onOpenCategories: () -> Void
    /// The "‹ Home" link above the title.
    var back: BackLink?
    @State private var modeChoice: IncomeMode?
    @State private var openInfo: String?
    @State private var openRoots: Set<String>?
    @State private var openGroups: Set<String> = []
    @State private var restOpen = false
    @State private var detail: KiraCore.Category?
    @State private var form: CategoryFormRequest?
    @State private var archiveTarget: KiraCore.Category?
    @State private var deleteTarget: KiraCore.Category?
    @State private var line: ForecastLineRequest?
    /// An expected income write is on its way. One at a time: each sends the
    /// whole list, so a second started from the old list would undo the first.
    @State private var savingForecast = false
    /// Bumped to redraw the lines in their saved order after a refused drag.
    @State private var forecastRevision = 0
    /// Ids for lines an older client wrote without one.
    @State private var idBase = currentMillis()
    private let space = KiraTheme.spacing

    var body: some View {
        if let data = home.state.data, let cycle = home.state.cycle {
            page(data, cycle)
        } else {
            HomeView(model: home, uid: uid, onMessage: onMessage)
        }
    }

    private func page(_ data: CycleData, _ cycle: CycleRange) -> some View {
        let active = data.activeCategories
        let forecast = identified(data.profile.forecastIncome)
        let plan = budgetPlan(data.categories, active, data.transactions, cycle, forecast: forecast.map(\.amount))
        let tree = budgetTree(data.categories, active, data.transactions, cycle)
        let headline = budgetHeadline(budgetItems(active, data.transactions, cycle))
        let mode = modeChoice ?? defaultIncomeMode(plan, forecastCount: forecast.count)
        let hasBudgets = plan.totalBudgeted > 0

        return ScrollViewReader { proxy in
        KiraScroll {
            VStack(alignment: .leading, spacing: space.xl) {
                PageTitle("Budget", back: back).padding(.bottom, -space.md)
                VStack(alignment: .leading, spacing: space.sm) {
                    Text("\(cycle.start.formatted("d MMM")) – \(cycle.end.formatted("d MMM yyyy"))")
                        .font(KiraTheme.font("xs")).muted()
                    // Only until the first budget exists, after that it's noise.
                    if !hasBudgets {
                        Text("Decide how much of this cycle's income goes to each category, then see how your spending keeps up.")
                            .font(KiraTheme.font("sm")).muted()
                    }
                }
                if let h = headline { answer(h) }
                summary(plan, mode: mode, forecast: forecast)
                treeCard(tree, hasBudgets: hasBudgets) { id in detail = data.categories.first { $0.id == id } }
            }
            .padding(.horizontal, space.lg)
            .padding(.top, space.sm)
            .padding(.bottom, space.lg)
            .opacity(home.state.refreshing ? 0.6 : 1)
            Color.clear.frame(height: 1).id("end")
        }
        #if DEBUG
        .task { if CommandLine.arguments.contains("-KiraScrolled") { proxy.scrollTo("end", anchor: .bottom) } }
        #endif
        }
        .foregroundStyle(KiraTheme.color("foreground"))
        .background(KiraTheme.color("background").ignoresSafeArea())
        .refreshable { if let m = await home.refresh(uid: uid) { onMessage(m) } }
        .categorySheets(detail: $detail, form: $form, archive: $archiveTarget, delete: $deleteTarget,
                        home: home, uid: uid, data: data, cycle: cycle, store: store,
                        onMessage: onMessage, onOpenTransactions: onOpenTransactions)
        .sheet(item: $line) { request in lineSheet(request.initial) }
    }

    // MARK: The answer

    private func answer(_ h: BudgetHeadline) -> some View {
        let over = h.state == .over
        return KiraCard(padding: space.xl) {
            VStack(alignment: .leading, spacing: space.xs) {
                VStack(alignment: .leading, spacing: space.xs) {
                    Text(h.state == .over ? "OVER BUDGET" : h.state == .low ? "RUNNING LOW" : "ON TRACK")
                        .font(KiraTheme.font("xs", .medium)).tracking(0.6).muted()
                    Text(formatRinggit(abs(h.lead.budget - h.lead.spent)))
                        .font(KiraTheme.font("4xl", .bold))
                        .foregroundStyle(KiraTheme.color(over ? "danger" : "card-foreground"))
                        .minimumScaleFactor(0.6).lineLimit(1)
                    Text(over ? "over the \(formatRinggit(h.lead.budget)) budget for \(h.lead.name)"
                              : "left of \(formatRinggit(h.lead.budget)) for \(h.lead.name)")
                        .font(KiraTheme.font("sm")).padding(.top, space.xs)
                    Meter(spent: h.lead.spent, total: h.lead.budget,
                          color: KiraTheme.color(over ? "danger" : h.state == .low ? "warning" : "primary"))
                        .padding(.top, space.md)
                    if h.rest.isEmpty {
                        Text(answerCaption(h)).font(KiraTheme.font("sm")).muted().padding(.top, space.sm)
                    }
                }
                .accessibilityElement(children: .combine)
                if !h.rest.isEmpty { restFold(h.rest, over: over) }
            }
        }
    }

    private func answerCaption(_ h: BudgetHeadline) -> String {
        switch h.state {
        case .ok: "Nothing is running low yet."
        case .over: "Everything else is within budget."
        case .low: "Everything else has room."
        }
    }

    /// The others in the lead's state fold open under it, so "2 more running
    /// low" names them instead of leaving a count.
    private func restFold(_ rest: [BudgetItem], over: Bool) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { restOpen.toggle() } label: {
                HStack(spacing: space.sm) {
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)).muted()
                        .rotationEffect(.degrees(restOpen ? 180 : 0))
                    Text("\(rest.count) more \(over ? "over budget" : "running low")")
                        .font(KiraTheme.font("sm")).muted()
                    Spacer(minLength: 0)
                }
                .frame(minHeight: KiraTheme.touchTarget).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(restOpen ? "Hides them" : "Shows them")
            if restOpen {
                ForEach(Array(rest.enumerated()), id: \.element.id) { i, item in
                    if i > 0 { Divider() }
                    HStack(spacing: space.md) {
                        Text(item.name).font(KiraTheme.font("sm")).lineLimit(1)
                        Spacer(minLength: space.sm)
                        Text("\(formatRinggit(abs(item.budget - item.spent))) \(over ? "over" : "left")")
                            .font(KiraTheme.font("sm", .medium)).monospacedDigit()
                            .foregroundStyle(KiraTheme.color(over ? "danger" : "card-foreground"))
                    }
                    .frame(minHeight: KiraTheme.touchTarget)
                    .accessibilityElement(children: .combine)
                }
            }
        }
        .padding(.top, space.xs)
    }

    // MARK: Summary

    private func summary(_ plan: BudgetPlan, mode: IncomeMode, forecast: [ForecastItem]) -> some View {
        let income = mode == .forecast ? plan.forecastIncome : plan.actualIncome
        let left = leftToBudget(plan, income: income)
        let leftToSpend = income - plan.totalSpent
        let incomeWord = mode == .actual ? "income received" : "expected income"

        return KiraCard(dense: true) {
            // The switch drops under the title when large text leaves no room.
            ViewThatFits(in: .horizontal) {
                KiraCardTitle(text: "Summary") {
                    HStack(spacing: space.sm) {
                        Text("Income").font(KiraTheme.font("xs")).muted().fixedSize()
                        incomeSwitch(mode, fills: false)
                    }
                }
                VStack(alignment: .leading, spacing: space.sm) {
                    KiraCardTitle("Summary")
                    Text("Income").font(KiraTheme.font("xs")).muted()
                    incomeSwitch(mode, fills: true)
                }
            }
            VStack(alignment: .leading, spacing: space.xl) {
                VStack(alignment: .leading, spacing: space.sm) {
                    HStack {
                        Text(mode == .actual ? "Income received" : "Expected income").font(KiraTheme.font("sm")).muted()
                        Spacer(minLength: space.sm)
                        Text(formatRinggit(income)).font(KiraTheme.font("lg", .semibold))
                    }
                    if mode == .actual && plan.actualIncome == 0 {
                        note("No income logged this cycle yet. Log your salary when it comes in, or switch to Expected to plan ahead.")
                    }
                    if mode == .forecast {
                        expectedIncome(forecast)
                    }
                }
                section("YOUR PLAN") {
                    explain("budgeted", "Set aside in budgets", formatRinggit(plan.totalBudgeted), tone: "muted-foreground",
                            info: "The total of every budget you've set for this cycle.")
                    if plan.unbudgeted > 0 {
                        explain("unbudgeted", "Spent without a budget", "− \(formatRinggit(plan.unbudgeted))", tone: "warning-strong",
                                info: "Spending on items that don't have a budget yet. It still comes out of your income, so give them a budget if it happens often.")
                    }
                    if plan.overBudget > 0 {
                        explain("over", "Spent over budget", "− \(formatRinggit(plan.overBudget))", tone: "danger",
                                info: "How far spending went past its budgets. It comes out of your income on top of the budgets themselves.")
                    }
                    Divider()
                    explain("left", "Left to budget", formatRinggit(left), tone: left < 0 ? "danger" : "info", strong: true,
                            info: "Your \(incomeWord), minus everything above. It's money without a plan yet: give it a budget, or keep it as a buffer.")
                    if left < 0 {
                        Text("Your budgets and spending add up to more than your \(incomeWord).")
                            .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color("danger"))
                    }
                }
                section("SO FAR THIS CYCLE") {
                    HStack {
                        Text("Spent").font(KiraTheme.font("sm")).muted()
                        Spacer(minLength: space.sm)
                        Text(formatRinggit(plan.totalSpent)).font(KiraTheme.font("sm", .medium))
                            .foregroundStyle(KiraTheme.color("danger"))
                    }
                    HStack {
                        Text("Left to spend").font(KiraTheme.font("sm", .semibold))
                        Spacer(minLength: space.sm)
                        Text(formatRinggit(leftToSpend)).font(KiraTheme.font("sm", .semibold))
                            .foregroundStyle(KiraTheme.color(leftToSpend < 0 ? "danger" : "success"))
                    }
                    if income > 0 {
                        Meter(spent: plan.totalSpent, total: income, color: KiraTheme.color(leftToSpend < 0 ? "danger" : "success"))
                    }
                }
            }
        }
    }

    private func incomeSwitch(_ mode: IncomeMode, fills: Bool) -> some View {
        PillSegmented("Which income to use", options: [(.actual, "Received"), (.forecast, "Expected")],
                      selected: mode, height: 32, inset: space.xxs, step: "xs", fills: fills) { modeChoice = $0 }
    }

    // MARK: Expected income

    /// The same ids on every draw and at save time; the next save keeps them.
    private func identified(_ lines: [ForecastItem]) -> [ForecastItem] {
        var next = idBase
        return withIds(lines) { next += 1; return String(next) }
    }

    /// The list as it is now, which a refresh may have changed under an open sheet.
    private var currentLines: [ForecastItem] { identified(home.state.data?.profile.forecastIncome ?? []) }

    /// The Expected tab's lines: tap to edit, the grip to reorder, then the add row.
    private func expectedIncome(_ lines: [ForecastItem]) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            if lines.isEmpty {
                note("Add the income you expect this cycle, so you can plan before it arrives.")
            }
            Reorderable(items: lines, gripSize: { _ in 14 }, onReorder: { reorder(currentLines, $0) }) { item, grip in
                HStack(spacing: 0) {
                    grip
                    Button { if !savingForecast { line = ForecastLineRequest(initial: item) } } label: {
                        HStack(spacing: space.sm) {
                            Text(item.label).font(KiraTheme.font("sm")).lineLimit(1)
                            Spacer(minLength: space.sm)
                            Text(formatRinggit(item.amount)).font(KiraTheme.font("sm")).muted()
                        }
                        .frame(minHeight: KiraTheme.touchTarget)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityHint("Edits this line")
                }
            }
            .id(forecastRevision)
            Button { if !savingForecast { line = ForecastLineRequest(initial: nil) } } label: {
                Label("Add expected income", systemImage: "plus").font(KiraTheme.font("sm", .medium)).muted()
                    .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }

    private func lineSheet(_ initial: ForecastItem?) -> some View {
        ForecastLineSheet(
            initial: initial,
            onSave: { label, amount in
                let lines = currentLines
                guard let initial else {
                    return await write(addForecast(lines, label: label, amount: amount, id: String(currentMillis())),
                                       said: "Expected income added.")
                }
                // Gone since the sheet opened: an update would change nothing.
                guard lines.contains(where: { $0.id == initial.id }) else { return .changedElsewhere }
                return await write(updateForecast(lines, id: initial.id, label: label, amount: amount),
                                   said: "Expected income updated.")
            },
            onDelete: initial.map { item in
                {
                    let lines = currentLines
                    guard lines.contains(where: { $0.id == item.id }) else { return .changedElsewhere }
                    return await write(deleteForecast(lines, id: item.id), said: "Expected income deleted.")
                }
            })
    }

    /// The screen changes only once the list is written, or queued on this phone.
    private func write(_ next: [ForecastItem], said: String) async -> ForecastFailure? {
        savingForecast = true
        defer { savingForecast = false }
        do {
            let outcome = try await profiles.saveForecastIncome(uid: uid, items: next)
            saved(next)
            if case .queued = outcome { onMessage(queuedMessage) } else { onMessage(said) }
            return nil
        } catch {
            forecastLog.error("expected income save failed: \(error.localizedDescription, privacy: .public)")
            return .notSaved
        }
    }

    private func saved(_ lines: [ForecastItem]) {
        // Stay on the tab being edited: with the last line gone the default
        // would otherwise jump to Received.
        modeChoice = .forecast
        home.recordForecast(lines)
    }

    private func reorder(_ lines: [ForecastItem], _ ids: [String]) {
        guard !savingForecast else { forecastRevision += 1; return }
        var next = lines
        for (to, id) in ids.enumerated() {
            if let from = next.firstIndex(where: { $0.id == id }) { next = moveForecast(next, from: from, to: to) }
        }
        savingForecast = true
        Task {
            defer { savingForecast = false }
            do {
                let outcome = try await profiles.saveForecastIncome(uid: uid, items: next)
                saved(next)
                if case .queued = outcome { onMessage(queuedMessage) }
            } catch {
                forecastLog.error("expected income reorder failed: \(error.localizedDescription, privacy: .public)")
                forecastRevision += 1
                onMessage("Couldn't save the new order. Try again.")
            }
        }
    }

    private func explain(_ key: String, _ label: String, _ amount: String, tone: String, strong: Bool = false,
                         info: String) -> some View {
        let open = openInfo == key
        let color = KiraTheme.color(tone)
        return VStack(alignment: .leading, spacing: space.xs) {
            Button { openInfo = open ? nil : key } label: {
                HStack {
                    HStack(spacing: space.xs) {
                        Text(label).font(KiraTheme.font("sm", strong ? .semibold : .regular))
                        // Says the row explains itself, as the web's info icon.
                        Image(systemName: "info.circle").font(.system(size: 12))
                    }
                    .foregroundStyle(color)
                    Spacer(minLength: space.sm)
                    Text(amount).font(KiraTheme.font("sm", strong ? .semibold : .medium)).foregroundStyle(color)
                }
                .frame(minHeight: 40).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(open ? "Hides the explanation" : "Explains this figure")
            if open {
                Text(info).font(KiraTheme.font("xs"))
                    .foregroundStyle(tone == "muted-foreground" || strong ? KiraTheme.color("muted-foreground") : color)
                    .padding(.leading, space.md)
                    .overlay(alignment: .leading) { Rectangle().fill(color.opacity(0.4)).frame(width: 2) }
            }
        }
    }

    private func section<C: View>(_ title: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: space.sm) {
            Text(title).font(KiraTheme.font("xs", .semibold)).tracking(1.2).muted()
            content()
        }
        .padding(space.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(KiraTheme.color("muted").opacity(0.5), in: RoundedRectangle(cornerRadius: KiraTheme.fieldRadius, style: .continuous))
    }

    private func note(_ text: String) -> some View {
        Text(text).font(KiraTheme.font("xs")).muted()
    }

    // MARK: Budgets by category

    private func treeCard(_ tree: [BudgetRoot], hasBudgets: Bool, onOpen: @escaping (String) -> Void) -> some View {
        let open = openRoots ?? Set([largestRoot(tree)].compactMap { $0 })
        return KiraCard(dense: true) {
            KiraCardTitle("Budgets by category")
            if !hasBudgets {
                VStack(alignment: .leading, spacing: space.sm) {
                    Text("No budgets yet. Setting one takes a minute:").font(KiraTheme.font("sm")).muted()
                    ForEach(Array([
                        "Open Categories and pick an item, like Groceries under Food & Drinks.",
                        "Enter how much you plan to spend on it each cycle.",
                        "Come back here to see how much is spent and how much is left.",
                    ].enumerated()), id: \.offset) { i, step in
                        Text("\(i + 1). \(step)").font(KiraTheme.font("sm")).muted()
                    }
                    Button(action: onOpenCategories) {
                        Label("Set your first budget", systemImage: "tag").font(KiraTheme.font("sm", .semibold))
                            .foregroundStyle(KiraTheme.color("primary-foreground"))
                            .frame(maxWidth: .infinity, minHeight: KiraTheme.touchTarget)
                    }
                    .buttonStyle(.pill)
                    .padding(.top, space.sm)
                }
            } else {
                VStack(alignment: .leading, spacing: space.xl) {
                    ForEach(tree) { root in
                        rootBlock(root, open: open.contains(root.id), onOpen: onOpen) {
                            var next = open
                            if next.contains(root.id) { next.remove(root.id) } else { next.insert(root.id) }
                            openRoots = next
                        }
                    }
                }
            }
        }
    }

    private func rootBlock(_ root: BudgetRoot, open: Bool, onOpen: @escaping (String) -> Void,
                           toggle: @escaping () -> Void) -> some View {
        let color = rootColor(root.type)
        let over = root.budget > 0 && root.spent > root.budget
        return VStack(alignment: .leading, spacing: space.md) {
            Button(action: toggle) {
                HStack(spacing: space.sm) {
                    Image(systemName: "chevron.down").font(.system(size: 11, weight: .semibold)).muted()
                        .rotationEffect(.degrees(open ? 0 : -90))
                    Circle().fill(color).frame(width: 10, height: 10)
                    Text(root.name).font(KiraTheme.font("sm", .semibold))
                    Spacer(minLength: space.sm)
                    Text(root.budget == 0 ? "\(formatRinggit(root.spent)) spent"
                         : over ? "Over by \(formatRinggit(root.spent - root.budget)) · \(formatRinggit(root.budget)) budget"
                         : "\(formatRinggit(root.budget - root.spent)) left of \(formatRinggit(root.budget))")
                        .font(KiraTheme.font("xs"))
                        .foregroundStyle(KiraTheme.color(over ? "danger" : "muted-foreground"))
                        .lineLimit(1).minimumScaleFactor(0.8)
                }
                .frame(minHeight: KiraTheme.touchTarget).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(open ? "Collapse \(root.name)" : "Expand \(root.name)")
            if open {
                VStack(alignment: .leading, spacing: space.lg) {
                    ForEach(root.groups) { g in group(g, color: color, onOpen: onOpen) }
                }
                .padding(.leading, space.lg)
                .overlay(alignment: .leading) { Rectangle().fill(color.opacity(0.4)).frame(width: 2) }
                .padding(.leading, space.xs)
            }
        }
    }

    private func group(_ g: BudgetGroup, color: Color, onOpen: @escaping (String) -> Void) -> some View {
        let over = g.budget > 0 && g.budgetedSpent > g.budget
        let remaining = g.budget - g.budgetedSpent
        let open = openGroups.contains(g.id)
        let shown = open ? g.items : g.items.filter { !g.usedUp.contains($0.id) }
        return VStack(alignment: .leading, spacing: space.sm) {
            HStack {
                Text(g.name).font(KiraTheme.font("sm", .medium)).lineLimit(1)
                Spacer(minLength: space.sm)
                Text(formatRinggit(g.spent) + (g.budget > 0 ? " / \(formatRinggit(g.budget))" : ""))
                    .font(KiraTheme.font("xs"))
                    .foregroundStyle(KiraTheme.color(over ? "danger" : "muted-foreground"))
            }
            if g.budget > 0 {
                HStack(spacing: space.sm) {
                    Bar(fill: g.budgetedSpent / g.budget, color: over ? KiraTheme.color("danger") : color)
                    Text(over ? "\(formatRinggit(abs(remaining))) over" : remaining == 0 ? "Used up" : "\(formatRinggit(remaining)) left")
                        .font(KiraTheme.font("xs"))
                        .foregroundStyle(KiraTheme.color(over ? "danger" : "muted-foreground"))
                        .fixedSize()
                }
            }
            if !shown.isEmpty {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(shown) { line in
                        Button { onOpen(line.id) } label: { item(line) }.buttonStyle(.plain)
                    }
                }
                .padding(.leading, space.md)
                .overlay(alignment: .leading) { Rectangle().fill(KiraTheme.color("border").opacity(0.4)).frame(width: 1) }
            }
            if !g.usedUp.isEmpty {
                Button {
                    if open { openGroups.remove(g.id) } else { openGroups.insert(g.id) }
                } label: {
                    Text(open ? "Hide" : "\(g.usedUp.count) used up").font(KiraTheme.font("xs")).muted()
                        .frame(minHeight: KiraTheme.touchTarget).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func item(_ line: BudgetLine) -> some View {
        let over = line.budget > 0 && line.spent > line.budget
        let none = line.budget == 0
        let remaining = line.budget - line.spent
        let tone = over ? "danger" : none ? "warning-strong" : "muted-foreground"
        let state = none ? "(no budget)" : over ? "(\(formatRinggit(abs(remaining))) over)"
            : remaining == 0 ? "(used up)" : "(\(formatRinggit(remaining)) left)"
        return HStack {
            Text(line.name).font(KiraTheme.font("xs"))
                .foregroundStyle(KiraTheme.color(over ? "danger-strong" : tone)).lineLimit(1)
            Spacer(minLength: space.sm)
            Text(formatRinggit(line.spent) + (none ? "" : " / \(formatRinggit(line.budget))") + " " + state)
                .font(KiraTheme.font("xs")).foregroundStyle(KiraTheme.color(tone))
        }
        .frame(minHeight: KiraTheme.touchTarget)
        .contentShape(Rectangle())
    }

    private func rootColor(_ type: String?) -> Color {
        switch type {
        case "needs": KiraTheme.color("cat-needs")
        case "wants": KiraTheme.color("cat-wants")
        case "savings": KiraTheme.color("cat-savings")
        default: KiraTheme.color("muted-foreground")
        }
    }
}

/// What the line sheet is for: a new line when `initial` is nil.
private struct ForecastLineRequest: Identifiable {
    let initial: ForecastItem?
    var id: String { initial?.id ?? "add" }
}

private let forecastLog = Logger(subsystem: "my.kirapoket", category: "budget")
private let queuedMessage = "Saved on this phone. It will sync when you're back online."

/// Ids as the website makes them: the time in milliseconds.
private func currentMillis() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

/// The web's SpendMeter: the bar, then "63% spent" and "37% left" under it,
/// worded by KiraCore.
private struct Meter: View {
    let spent: Double
    let total: Double
    let color: Color

    var body: some View {
        if let view = spendMeterView(spent: spent, total: total, remaining: total - spent) {
            VStack(spacing: KiraTheme.spacing.sm) {
                Bar(fill: view.fill / 100, color: color)
                HStack {
                    Text(view.spentLabel).muted()
                    Spacer()
                    Text(view.leftLabel).font(KiraTheme.font("xs", .medium))
                        .foregroundStyle(KiraTheme.color(view.over ? "danger" : "card-foreground"))
                }
                .font(KiraTheme.font("xs"))
            }
        }
    }
}

/// A rounded bar, filled to `fill` (0...1).
private struct Bar: View {
    let fill: Double
    let color: Color

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(KiraTheme.color("muted"))
                Capsule().fill(color).frame(width: geo.size.width * min(max(fill, 0), 1))
            }
        }
        .frame(height: 8)
    }
}
