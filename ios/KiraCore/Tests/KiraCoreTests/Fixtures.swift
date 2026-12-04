import Foundation

/// The shared fixtures, read where they live (`<repo>/fixtures`), never
/// copied: a copy is the drift they exist to prevent. Found from this file's
/// own path, so these tests run on the Mac (`swift test`), not on a device.
enum Fixtures {
    static let directory: URL = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent() // KiraCoreTests
        .deletingLastPathComponent() // Tests
        .deletingLastPathComponent() // KiraCore
        .deletingLastPathComponent() // ios
        .deletingLastPathComponent() // repo root
        .appendingPathComponent("fixtures")

    static func data(_ name: String) -> Data {
        let url = directory.appendingPathComponent("\(name).json")
        guard let data = try? Data(contentsOf: url) else { fatalError("missing fixture \(url.path)") }
        return data
    }

    static func load(_ name: String) -> [String: Any] {
        (try? JSONSerialization.jsonObject(with: data(name))) as? [String: Any] ?? [:]
    }

    /// Decodes the value at [path] inside fixture [name].
    static func decode<T: Decodable>(_ type: T.Type, _ name: String, at path: [String]) -> T {
        var node: Any = load(name)
        for key in path {
            guard let next = (node as? [String: Any])?[key] else { fatalError("no \(path) in \(name)") }
            node = next
        }
        let bytes = try! JSONSerialization.data(withJSONObject: node, options: [.fragmentsAllowed])
        return try! JSONDecoder().decode(T.self, from: bytes)
    }
}
