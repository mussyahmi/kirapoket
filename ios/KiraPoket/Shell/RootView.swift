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
    /// The open form, and which row it edits. One value, handed to the sheet:
    /// a separate `editing` state read inside `.sheet(isPresented:)` came
    /// through stale (nil) on first presentation, and an edit saved as a
    /// new row.
    @State private var form: FormRequest?
    @State private var message: String?
    /// The widget's + asked for the add form (kirapoket://add); answered once
    /// there is something to add it to, as this view's own + is.
    @Binding var wantsAdd: Bool
    private let uid: String
    private let writer: TransactionWriter

    /// `widget` false keeps the figures off the home screen (demo data).
    init(uid: String, source: CycleSource & TransactionWriter = FirestoreRepository(),
         wantsAdd: Binding<Bool> = .constant(false), widget: Bool = true) {
        self.uid = uid
        writer = source
        _wantsAdd = wantsAdd
        _home = State(initialValue: HomeModel(source: source, onCurrentCycle: widget ? { left, cycle in
            WidgetStore.write(WidgetSnapshot(left: left, cycle: cycle, writtenAt: .now))
        } : nil))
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
        .sheet(item: $form) { request in
            if let data = home.state.data, let cycle = home.state.cycle {
                ExpenseSheet(uid: uid, data: data, cycle: cycle, editing: request.editing,
                             noteHistory: home.state.prevTransactions, writer: writer,
                             onClose: { form = nil }, onSaved: { saved($0, $1, before: request.editing) })
            }
        }
        .task(id: uid) { await home.load(uid: uid) }
        .onChange(of: home.state.data != nil, initial: true) { openAddIfAsked() }
        .onChange(of: wantsAdd, initial: true) { openAddIfAsked() }
        #if DEBUG
        .onAppear { if CommandLine.arguments.contains("-KiraTransactions") { tab = .transactions } }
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
    }

    /// Centred on the tab bar's own height, on its trailing side.
    @ViewBuilder
    private var addCircle: some View {
        let label = Image(systemName: "plus").font(.system(size: 22, weight: .semibold))
            .foregroundStyle(KiraTheme.color("primary-foreground"))
            .frame(width: 56, height: 56)
        Group {
            if #available(iOS 26, *) {
                Button { form = .add } label: { label }
                    .glassEffect(.regular.tint(KiraTheme.color("primary")).interactive(), in: Circle())
            } else {
                Button { form = .add } label: { label.background(KiraTheme.color("primary"), in: Circle()) }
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
            TransactionsView(home: home, uid: uid, onEdit: { form = .edit($0) }, onMessage: { message = $0 })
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
