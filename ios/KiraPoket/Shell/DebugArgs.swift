#if DEBUG
import Foundation

/// Launch arguments for looking at screens and for the round trip on a demo
/// account. Compiled out of Release.
enum DebugArgs {
    /// The note a round-trip row carries; edit and delete touch only that row.
    static let testNote = "iOS round trip test"

    /// The argument after `flag`, as in `-KiraAmount 61.20`.
    static func value(_ flag: String) -> String? {
        let args = CommandLine.arguments
        guard let i = args.firstIndex(of: flag), i + 1 < args.count else { return nil }
        return args[i + 1]
    }
}
#endif
