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
                #if DEBUG
                if DemoSource.enabled { RootView(uid: "demo", source: DemoSource()) }
                else if let user = auth.user { RootView(uid: user.uid) } else { SignInView() }
                #else
                if let user = auth.user { RootView(uid: user.uid) } else { SignInView() }
                #endif
            }
            .environment(auth)
            .onOpenURL { GIDSignIn.sharedInstance.handle($0) }
        }
    }
}
