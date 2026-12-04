// swift-tools-version: 6.0
import PackageDescription

// KiraPoket's money maths, ported from android/core and held to the shared
// fixtures in ../../fixtures. Foundation only: no UIKit, no Firebase.
let package = Package(
    name: "KiraCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "KiraCore", targets: ["KiraCore"])],
    targets: [
        .target(name: "KiraCore"),
        .testTarget(name: "KiraCoreTests", dependencies: ["KiraCore"]),
    ],
    swiftLanguageModes: [.v5]
)
