import FirebaseCore
import GoogleSignIn
import SwiftUI

@main
struct KiraPoketApp: App {
    @State private var auth: AuthModel

    init() {
        FirebaseApp.configure()
        _auth = State(initialValue: AuthModel())
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if auth.user == nil { SignInView() } else { RootView() }
            }
            .environment(auth)
            .onOpenURL { GIDSignIn.sharedInstance.handle($0) }
        }
    }
}
