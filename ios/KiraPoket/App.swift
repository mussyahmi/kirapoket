import FirebaseCore
import GoogleSignIn
import SwiftUI

@main
struct KiraPoketApp: App {
    @State private var auth: AuthModel
    /// The widget's + was tapped; RootView opens the add form once loaded.
    @State private var wantsAdd = false

    init() {
        FirebaseApp.configure()
        _auth = State(initialValue: AuthModel())
    }

    /// Nil follows the phone. `-KiraLight` / `-KiraDark` force one, so the
    /// screen tour can check both without touching the phone's settings.
    private static var forcedScheme: ColorScheme? {
        #if DEBUG
        if CommandLine.arguments.contains("-KiraLight") { return .light }
        if CommandLine.arguments.contains("-KiraDark") { return .dark }
        #endif
        return nil
    }

    var body: some Scene {
        WindowGroup {
            Group {
                #if DEBUG
                if DemoSource.enabled { RootView(uid: "demo", source: DemoSource(), wantsAdd: $wantsAdd, widget: false) }
                else if let user = auth.user { RootView(uid: user.uid, wantsAdd: $wantsAdd) } else { SignInView() }
                #else
                if let user = auth.user { RootView(uid: user.uid, wantsAdd: $wantsAdd) } else { SignInView() }
                #endif
            }
            .environment(auth)
            .preferredColorScheme(Self.forcedScheme)
            .onOpenURL { url in
                if url == WidgetStore.addURL { wantsAdd = true } else { GIDSignIn.sharedInstance.handle(url) }
            }
        }
    }
}
