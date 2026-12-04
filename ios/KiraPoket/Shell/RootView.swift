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
    @State private var message: String?
    private let uid: String

    init(uid: String, source: CycleSource = FirestoreRepository()) {
        self.uid = uid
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
        .overlay(alignment: .bottomTrailing) { addCircle.ignoresSafeArea(.keyboard) }
        .tint(KiraTheme.color("primary"))
        .toast($message)
        .sheet(isPresented: $adding) {
            AddPlaceholder()
        }
        .task(id: uid) { await home.load(uid: uid) }
    }

    /// Centred on the tab bar's own height, on its trailing side.
    @ViewBuilder
    private var addCircle: some View {
        let label = Image(systemName: "plus").font(.system(size: 22, weight: .semibold))
            .foregroundStyle(KiraTheme.color("primary-foreground"))
            .frame(width: 56, height: 56)
        Group {
            if #available(iOS 26, *) {
                Button { adding = true } label: { label }
                    .glassEffect(.regular.tint(KiraTheme.color("primary")).interactive(), in: Circle())
            } else {
                Button { adding = true } label: { label.background(KiraTheme.color("primary"), in: Circle()) }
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
            TransactionsPlaceholder(model: home, uid: uid, onMessage: { message = $0 })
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

/// Until Task 11: Home's state, as a list would read it.
private struct TransactionsPlaceholder: View {
    let model: HomeModel
    let uid: String
    let onMessage: (String) -> Void

    var body: some View {
        List {
            Text(listSummary(model.state.data?.transactions ?? []))
        }
        .refreshable { if let m = await model.refresh(uid: uid) { onMessage(m) } }
    }
}

/// Until Task 12.
private struct AddPlaceholder: View {
    var body: some View { Text("Add transaction").presentationDetents([.medium]) }
}
