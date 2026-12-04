import KiraCore
import SwiftUI

enum RootTab: Hashable { case home, transactions }

/// The signed-in app: the system TabView, so iOS draws its own Liquid Glass
/// rather than an imitation. Home and Transactions are tabs; Add sits in its
/// own circle (the separated search-role tab on iOS 26) and opens the add
/// sheet instead of a page. Below iOS 26, a floating circle does the same.
struct RootView: View {
    @Environment(AuthModel.self) private var auth
    @State private var home: HomeModel
    @State private var tab: RootTab = .home
    @State private var adding = false
    /// The row the form opens on; nil adds a new one.
    @State private var editing: KiraCore.Transaction?
    @State private var message: String?
    private let uid: String
    private let writer: TransactionWriter

    init(uid: String, source: CycleSource & TransactionWriter = FirestoreRepository()) {
        self.uid = uid
        writer = source
        _home = State(initialValue: HomeModel(source: source))
    }

    var body: some View {
        TabView(selection: $tab) {
            homeTab.tabItem { Label("Home", systemImage: "house") }.tag(RootTab.home)
            transactionsTab.tabItem { Label("Transactions", systemImage: "arrow.left.arrow.right") }.tag(RootTab.transactions)
        }
        // Add opens a sheet, not a page, so it is not a tab: its own circle
        // beside the bar, as on the web and Android. The search-role tab
        // that iOS 26 separates did not separate on iOS 27.
        // The one primary action, on both tabs, once there is something to add it to.
        .overlay(alignment: .bottomTrailing) { if home.state.data != nil { addCircle.ignoresSafeArea(.keyboard) } }
        .tint(KiraTheme.color("primary"))
        .toast($message)
        .sheet(isPresented: $adding, onDismiss: { editing = nil }) {
            if let data = home.state.data, let cycle = home.state.cycle {
                ExpenseSheet(uid: uid, data: data, cycle: cycle, editing: editing, writer: writer,
                             onClose: { adding = false }, onSaved: saved)
            }
        }
        .task(id: uid) { await home.load(uid: uid) }
        #if DEBUG
        .onAppear { if CommandLine.arguments.contains("-KiraTransactions") { tab = .transactions } }
        .onChange(of: home.state.data != nil) { _, loaded in
            if loaded && CommandLine.arguments.contains("-KiraAdd") { adding = true }
        }
        #endif
    }

    /// Folds the row in without a read and says what happened, as Android does.
    private func saved(_ outcome: SaveOutcome, _ tx: KiraCore.Transaction) {
        let before = editing
        if let before { home.recordEdited(before, tx) } else { home.recordAdded(tx) }
        message = switch outcome {
        case .saved: before != nil ? "Changes saved."
            : tx.type == .income ? "Income saved." : tx.type == .transfer ? "Transfer saved." : "Expense saved."
        // Said plainly: it is on the phone, not yet on the server.
        case .queued: "Saved on this phone. It will sync when you're back online."
        }
        adding = false
    }

    /// Centred on the tab bar's own height, on its trailing side.
    @ViewBuilder
    private var addCircle: some View {
        let label = Image(systemName: "plus").font(.system(size: 22, weight: .semibold))
            .foregroundStyle(KiraTheme.color("primary-foreground"))
            .frame(width: 56, height: 56)
        Group {
            if #available(iOS 26, *) {
                Button { editing = nil; adding = true } label: { label }
                    .glassEffect(.regular.tint(KiraTheme.color("primary")).interactive(), in: Circle())
            } else {
                Button { editing = nil; adding = true } label: { label.background(KiraTheme.color("primary"), in: Circle()) }
                    .shadow(color: .black.opacity(0.18), radius: KiraTheme.shadowRadius("e4"), y: 8)
            }
        }
        .accessibilityLabel("Add transaction")
        .padding(.trailing, KiraTheme.spacing.lg)
        .padding(.bottom, -9)
    }

    private var homeTab: some View {
        NavigationStack {
            HomeView(model: home, uid: uid, onViewAll: { tab = .transactions }, onMessage: { message = $0 })
                .navigationTitle("KiraPoket")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { accountMenu }
        }
    }

    private var transactionsTab: some View {
        NavigationStack {
            TransactionsView(home: home, uid: uid, onEdit: { editing = $0; adding = true }, onMessage: { message = $0 })
                .navigationTitle("Transactions")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { accountMenu }
        }
    }

    private var accountMenu: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            Menu {
                Section("Signed in as \(auth.user?.email ?? "")") {}
                Button("Sign out", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) { auth.signOut() }
            } label: {
                Image(systemName: "person.crop.circle")
            }
            .accessibilityLabel("Account")
        }
    }
}

/// A fresh form each time it opens, so a cancelled half-filled one never comes back.
private struct ExpenseSheet: View {
    @State private var model: AddExpenseModel
    let onClose: () -> Void
    let onSaved: (SaveOutcome, KiraCore.Transaction) -> Void

    init(uid: String, data: CycleData, cycle: CycleRange, editing: KiraCore.Transaction?, writer: TransactionWriter,
         onClose: @escaping () -> Void, onSaved: @escaping (SaveOutcome, KiraCore.Transaction) -> Void) {
        _model = State(initialValue: AddExpenseModel(uid: uid, data: data, cycle: cycle, editing: editing, writer: writer))
        self.onClose = onClose
        self.onSaved = onSaved
    }

    var body: some View { AddExpenseView(model: model, onClose: onClose, onSaved: onSaved) }
}
