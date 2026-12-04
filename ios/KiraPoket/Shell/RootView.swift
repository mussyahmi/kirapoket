import SwiftUI

/// Placeholder until the tab shell (Task 10): Home alone.
struct RootView: View {
    @Environment(AuthModel.self) private var auth
    @State private var home = HomeModel(source: FirestoreRepository())

    var body: some View {
        if let user = auth.user { HomeView(model: home, uid: user.uid) }
    }
}
