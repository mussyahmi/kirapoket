import FirebaseCore
import GoogleSignIn
import SwiftUI
import UIKit

@main
struct KiraPoketApp: App {
    @State private var auth: AuthModel
    /// The widget's + was tapped; RootView opens the add form once loaded.
    @State private var wantsAdd = false
    /// The header's light/dark switch, kept on this phone (ThemeChoice).
    @AppStorage(ThemeChoice.key) private var theme: ThemeChoice = .system

    init() {
        FirebaseApp.configure()
        _auth = State(initialValue: AuthModel())
    }

    /// Nil leaves it to the in-app choice. `-KiraLight` / `-KiraDark` force
    /// one, so the screen tour can check both without touching any setting.
    private static var forcedScheme: ColorScheme? {
        #if DEBUG
        if CommandLine.arguments.contains("-KiraLight") { return .light }
        if CommandLine.arguments.contains("-KiraDark") { return .dark }
        #endif
        return nil
    }

    private func applyToWindows(_ choice: ThemeChoice) {
        var style = choice.style
        if let forced = Self.forcedScheme { style = forced == .dark ? .dark : .light }
        for window in UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).flatMap(\.windows) {
            window.overrideUserInterfaceStyle = style
        }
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
            .preferredColorScheme(Self.forcedScheme ?? theme.scheme)
            // Sheets are presentations of their own, and preferredColorScheme(nil)
            // does not always go back to the phone's mode (MariSolat's note):
            // the windows carry the choice too, so every sheet follows it.
            .onChange(of: theme, initial: true) { _, now in applyToWindows(now) }
            .onOpenURL { url in
                if url == WidgetStore.addURL { wantsAdd = true } else { GIDSignIn.sharedInstance.handle(url) }
            }
        }
    }
}
