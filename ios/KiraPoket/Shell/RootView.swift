import KiraCore
import os
import SwiftUI

enum RootTab: Hashable { case home, transactions, debts }

/// Pages opened from Home rather than tabs of their own.
enum HomeRoute: Hashable { case budget, accounts, categories }

/// The signed-in app: the system TabView, so iOS draws its own Liquid Glass
/// rather than an imitation. Home and Transactions are tabs; Add sits in its
/// own circle (the separated search-role tab on iOS 26) and opens the add
/// sheet instead of a page. Below iOS 26, a floating circle does the same.
struct RootView: View {
    @Environment(AuthModel.self) private var auth
    @State private var home: HomeModel
    @State private var tab: RootTab = .home
    @State private var homePath: [HomeRoute] = []
    /// The open form, and which row it edits. One value, handed to the sheet:
    /// a separate `editing` state read inside `.sheet(isPresented:)` came
    /// through stale (nil) on first presentation, and an edit saved as a
    /// new row.
    @State private var form: FormRequest?
    @State private var message: String?
    /// Categories' "View linked transactions": that category, all time.
    @State private var allTime: AllTimeScope?
    /// The page the all-time list was opened from, which its back link returns to.
    @State private var allTimeFrom: HomeRoute = .categories
    /// The account sheet, opened from the photo in the header.
    @State private var showAccount = false
    /// The widget's + asked for the add form (kirapoket://add); answered once
    /// there is something to add it to, as this view's own + is.
    @Binding var wantsAdd: Bool
    private let uid: String
    private let writer: TransactionWriter
    private let store: CategoryStore
    private let accounts: AccountStore
    private let profiles: ProfileStore

    /// `widget` false keeps the figures off the home screen (demo data).
    init(uid: String, source: CycleSource & TransactionWriter & CategoryStore & AccountStore & ProfileStore = FirestoreRepository(),
         wantsAdd: Binding<Bool> = .constant(false), widget: Bool = true) {
        self.uid = uid
        writer = source
        store = source
        accounts = source
        profiles = source
        _wantsAdd = wantsAdd
        _home = State(initialValue: HomeModel(source: source, onCurrentCycle: widget ? { left, cycle in
            WidgetStore.write(WidgetSnapshot(left: left, cycle: cycle, writtenAt: .now))
        } : nil))
    }

    var body: some View {
        TabView(selection: $tab) {
            homeTab.tag(RootTab.home)
            transactionsTab.tag(RootTab.transactions)
            debtsTab.tag(RootTab.debts)
        }
        // The bar is ours (KiraTabBar), so the add circle can sit beside it
        // as on Android and the web; the system's stays hidden on every tab.
        // Floated over the pages, which each keep its height clear (barRoom):
        // a safe-area inset on the TabView itself never reached their scrolls.
        .overlay(alignment: .bottom) {
            KiraTabBar(items: [
                // Solid icons, as MariSolat's bar; the same glyphs as the web
                // (TabIcons.tsx) and Android (ic_tab_*_solid).
                .init(tab: .home, label: "Home", icon: Image("TabHome")),
                .init(tab: .transactions, label: "Transactions", icon: Image("TabTransactions")),
                .init(tab: .debts, label: "Debts", icon: Image("TabDebtsSolid")),
            ], selected: $tab, onAdd: home.state.data != nil ? { form = .add } : nil,
               onReselect: { if $0 == .home { homePath = [] }; if $0 == .transactions { allTime = nil } })
            .ignoresSafeArea(.keyboard)
        }
        .tint(KiraTheme.color("primary"))
        .toast($message)
        .sheet(isPresented: $showAccount) {
            // Opened over Home, as from its cards, so Back lands there.
            ProfileSheet(
                look: look,
                onAccounts: { tab = .home; homePath = [.accounts] },
                onBudget: { tab = .home; homePath = [.budget] },
                onCategories: { tab = .home; homePath = [.categories] },
                onSignOut: { auth.signOut() }
            )
        }
        .sheet(item: $form) { request in
            if let data = home.state.data, let cycle = home.state.cycle {
                ExpenseSheet(uid: uid, data: data, cycle: cycle, editing: request.editing,
                             noteHistory: home.state.prevTransactions, writer: writer,
                             onClose: { form = nil }, onSaved: { saved($0, $1, before: request.editing) })
            }
        }
        .task(id: uid) { await home.load(uid: uid) }
        .task(id: allTime.map { "\($0.kind.rawValue):\($0.id)" }) { await loadAllTime() }
        // Any other tab leaves the all-time list behind, as on Android.
        .onChange(of: tab) { _, now in if now != .transactions { allTime = nil } }
        .onChange(of: home.state.data != nil, initial: true) { openAddIfAsked() }
        .onChange(of: wantsAdd, initial: true) { openAddIfAsked() }
        #if DEBUG
        .onAppear {
            if CommandLine.arguments.contains("-KiraTransactions") { tab = .transactions }
            if CommandLine.arguments.contains("-KiraDebts") { tab = .debts }
            if CommandLine.arguments.contains("-KiraBudget") { homePath = [.budget] }
            if CommandLine.arguments.contains("-KiraAccounts") { homePath = [.accounts] }
            if CommandLine.arguments.contains("-KiraCategories") { homePath = [.categories] }
            if CommandLine.arguments.contains("-KiraProfile") { showAccount = true }
        }
        .onChange(of: home.state.data != nil) { _, loaded in
            if loaded && CommandLine.arguments.contains("-KiraAdd") { form = .add }
            // The newest row, as an Edit tap from its detail sheet would: demo data only.
            if loaded && CommandLine.arguments.contains("-KiraEditFirst") && DemoSource.enabled,
               let row = home.state.data.map({ sortTransactions($0.transactions) })?.first {
                form = .edit(row)
            }
            // Edits only the row a round trip added, never anything else.
            if loaded && CommandLine.arguments.contains("-KiraEditTest"),
               let row = home.state.data?.transactions.first(where: { $0.note == DebugArgs.testNote }) {
                form = .edit(row)
            }
        }
        #endif
    }

    /// The widget's +: the same form this view's own + opens, once loaded.
    /// A form already open (an edit half done) is left alone.
    private func openAddIfAsked() {
        guard wantsAdd, home.state.data != nil else { return }
        wantsAdd = false
        if form == nil { form = .add }
    }

    /// Folds the row in without a read and says what happened, as Android does.
    private func saved(_ outcome: SaveOutcome, _ tx: KiraCore.Transaction, before: KiraCore.Transaction?) {
        if let before { home.recordEdited(before, tx) } else { home.recordAdded(tx) }
        message = switch outcome {
        case .saved: before != nil ? "Changes saved."
            : tx.type == .income ? "Income saved." : tx.type == .transfer ? "Transfer saved." : "Expense saved."
        // Said plainly: it is on the phone, not yet on the server.
        case .queued: "Saved on this phone. It will sync when you're back online."
        }
        form = nil
        if allTime != nil { Task { await loadAllTime() } }
    }

    /// Reads the scoped category's or account's rows; Home's two cycles miss older ones.
    private func loadAllTime() async {
        guard let scope = allTime else { return }
        let same = { (now: AllTimeScope?) in now?.kind == scope.kind && now?.id == scope.id }
        do {
            let rows = switch scope.kind {
            case .category: try await store.loadCategoryTransactions(uid: uid, categoryId: scope.id)
            case .account: try await accounts.loadAccountTransactions(uid: uid, accountId: scope.id)
            }
            if same(allTime) { allTime = AllTimeScope(kind: scope.kind, id: scope.id, transactions: rows) }
        } catch {
            Logger(subsystem: "my.kirapoket", category: "transactions").warning("All-time list failed: \(error.localizedDescription, privacy: .public)")
            if same(allTime) { allTime = AllTimeScope(kind: scope.kind, id: scope.id, transactions: nil, failed: true) }
        }
    }

    /// The bar's height and margin, kept clear at the foot of every page so
    /// the last row scrolls up past the bar.
    private var barRoom: some View {
        Color.clear.frame(height: KiraTabBar.height + KiraTheme.spacing.sm)
    }

    /// Every page's header (MariSolat's PalangKepala) and the bottom bar's room.
    private func page<V: View>(_ view: V) -> some View {
        view
            .kiraPageChrome {
                KiraHeader(look: look, onLogo: { tab = .home; homePath = [] }, onAccount: { showAccount = true })
            }
            .safeAreaInset(edge: .bottom, spacing: 0) { barRoom }
    }

    /// The "‹ Home" link on a page pushed over Home; the edge swipe does the same.
    private var backHome: BackLink { BackLink(label: "Home") { homePath = [] } }

    /// The all-time list goes back to the page it was opened from, as on Android.
    private var backFromAllTime: BackLink? {
        allTime.map { _ in
            let from = allTimeFrom
            let label = switch from {
            case .budget: "Budget"
            case .accounts: "Accounts"
            case .categories: "Categories"
            }
            return BackLink(label: label) {
                allTime = nil
                tab = .home
                homePath = [from]
            }
        }
    }

    /// As Android: the page closes and Transactions opens on that one.
    private func openAllTime(_ kind: ScopeKind, _ id: String, from: HomeRoute) {
        allTimeFrom = from
        allTime = AllTimeScope(kind: kind, id: id)
        tab = .transactions
        homePath = []
    }

    private var homeTab: some View {
        NavigationStack(path: $homePath) {
            page(HomeView(model: home, uid: uid, onViewAll: { tab = .transactions },
                          onOpenBudget: { homePath = [.budget] }, onOpenAccounts: { homePath = [.accounts] }, onMessage: { message = $0 }))
                .navigationDestination(for: HomeRoute.self) { route in
                    switch route {
                    case .budget:
                        page(BudgetView(home: home, uid: uid, store: store, profiles: profiles, onMessage: { message = $0 },
                                        onOpenTransactions: { openAllTime(.category, $0, from: .budget) },
                                        onOpenCategories: { homePath = [.categories] }, back: backHome))
                    case .accounts:
                        page(AccountsView(home: home, uid: uid, store: accounts, onMessage: { message = $0 },
                                          onOpenTransactions: { openAllTime(.account, $0, from: .accounts) }, back: backHome))
                    case .categories:
                        page(CategoriesView(home: home, uid: uid, store: store, onMessage: { message = $0 },
                                            onOpenTransactions: { openAllTime(.category, $0, from: .categories) }, back: backHome))
                    }
                }
        }
        .toolbar(.hidden, for: .tabBar)
    }

    private var transactionsTab: some View {
        NavigationStack {
            page(TransactionsView(home: home, uid: uid, onEdit: { form = .edit($0) }, onMessage: { message = $0 },
                                  allTime: allTime, onClearAllTime: { allTime = nil },
                                  onDeleted: { if allTime != nil { Task { await loadAllTime() } } },
                                  back: backFromAllTime))
        }
        .toolbar(.hidden, for: .tabBar)
    }

    private var debtsTab: some View {
        NavigationStack {
            page(DebtsView(home: home, uid: uid, onMessage: { message = $0 }))
        }
        .toolbar(.hidden, for: .tabBar)
    }

    /// A name or photo set on the website's Settings wins, as there.
    private var look: AccountLook {
        let profile = home.state.data?.profile
        let custom = profile?.customPhotoURL.flatMap(URL.init(string:))
        let name = profile?.displayName.flatMap { $0.isEmpty ? nil : $0 } ?? auth.user?.name
        return AccountLook(name: name, email: auth.user?.email, photo: custom ?? auth.user?.photo)
    }
}

/// What the form was opened for.
enum FormRequest: Identifiable {
    case add
    case edit(KiraCore.Transaction)

    var id: String {
        switch self {
        case .add: "add"
        case let .edit(tx): "edit-\(tx.id)"
        }
    }

    var editing: KiraCore.Transaction? {
        if case let .edit(tx) = self { tx } else { nil }
    }
}

/// A fresh form each time it opens, so a cancelled half-filled one never comes back.
private struct ExpenseSheet: View {
    @State private var model: AddExpenseModel
    let onClose: () -> Void
    let onSaved: (SaveOutcome, KiraCore.Transaction) -> Void

    init(uid: String, data: CycleData, cycle: CycleRange, editing: KiraCore.Transaction?,
         noteHistory: [KiraCore.Transaction], writer: TransactionWriter,
         onClose: @escaping () -> Void, onSaved: @escaping (SaveOutcome, KiraCore.Transaction) -> Void) {
        _model = State(initialValue: AddExpenseModel(uid: uid, data: data, cycle: cycle, editing: editing,
                                                     noteHistory: noteHistory, writer: writer))
        self.onClose = onClose
        self.onSaved = onSaved
    }

    var body: some View { AddExpenseView(model: model, onClose: onClose, onSaved: onSaved) }
}
