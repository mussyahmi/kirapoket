import FirebaseAuth
import FirebaseCore
import GoogleSignIn
import Observation
import os
import UIKit

/// What the UI may know about a session.
struct SignedInUser: Equatable {
    let uid: String
    let email: String
    var name: String? = nil
    var photo: URL? = nil
}

/// Signing in, and knowing who is signed in: Android's AuthRepository.
///
/// GoogleSignIn produces a Google ID token and nothing else; Firebase Auth
/// exchanges it for the same uid the web and Android write under. This class
/// is the only place they meet. The OAuth client is kira-poket's own iOS
/// client (GoogleService-Info.plist), so one Google account is one uid on
/// every client.
@MainActor @Observable
final class AuthModel {
    private(set) var user: SignedInUser?
    private(set) var busy = false
    var error: String?

    @ObservationIgnored private var listener: AuthStateDidChangeListenerHandle?
    @ObservationIgnored private let log = Logger(subsystem: "my.kirapoket", category: "auth")

    init() {
        // Firebase restores the session synchronously after configure(), so
        // there is no "not known yet" state to flash the sign-in screen in.
        user = Auth.auth().currentUser.map(Self.signedIn)
        listener = Auth.auth().addStateDidChangeListener { [weak self] _, u in
            Task { @MainActor in
                self?.user = u.map(Self.signedIn)
                if let u { self?.log.info("signed in as uid \(u.uid, privacy: .public)") }
            }
        }
    }

    deinit { if let listener { Auth.auth().removeStateDidChangeListener(listener) } }

    /// Google's entry is refreshed at every sign-in; the Firebase profile was
    /// copied once at sign-up, so a changed Google photo only shows through
    /// the provider, as MariSolat reads it.
    private static func signedIn(_ u: User) -> SignedInUser {
        let google = u.providerData.first { $0.providerID == "google.com" }
        let name = [google?.displayName, u.displayName].compactMap { $0 }.first { !$0.isEmpty }
        return SignedInUser(uid: u.uid, email: u.email ?? "", name: name, photo: google?.photoURL ?? u.photoURL)
    }

    func signIn() async {
        guard !busy else { return }
        busy = true
        error = nil
        defer { busy = false }

        guard let clientID = FirebaseApp.app()?.options.clientID, let presenter = Self.topViewController() else {
            error = "Could not open Google sign-in."
            return
        }
        GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: clientID)
        let result: GIDSignInResult
        do {
            result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
        } catch let e as GIDSignInError where e.code == .canceled {
            return // The person closed the sheet. Not an error; say nothing.
        } catch {
            log.error("Google sign-in failed: \(error.localizedDescription, privacy: .public)")
            self.error = "Could not sign in with Google. Check your connection and try again."
            return
        }
        guard let idToken = result.user.idToken?.tokenString else {
            error = "That Google account could not be read."
            return
        }
        do {
            let credential = GoogleAuthProvider.credential(withIDToken: idToken,
                                                           accessToken: result.user.accessToken.tokenString)
            _ = try await Auth.auth().signIn(with: credential)
        } catch {
            log.error("Firebase sign-in failed: \(error.localizedDescription, privacy: .public)")
            self.error = "Signed in to Google, but not to KiraPoket."
        }
    }

    /// Both, not just Firebase: a leftover Google session makes the next
    /// sign-in reuse the same account silently, which looks like sign-out
    /// did not work.
    func signOut() {
        GIDSignIn.sharedInstance.signOut()
        do { try Auth.auth().signOut() } catch { log.error("sign-out failed: \(error.localizedDescription, privacy: .public)") }
        // The next person to hold this phone sees no figures on the home screen.
        WidgetStore.clear()
    }

    private static func topViewController() -> UIViewController? {
        var v = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow)?.rootViewController
        while let p = v?.presentedViewController { v = p }
        return v
    }
}
