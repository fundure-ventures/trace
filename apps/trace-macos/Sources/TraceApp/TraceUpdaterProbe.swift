#if TRACE_UPDATER_TEST
import AppKit
import CryptoKit
import TraceVoice

/// Compiled only into the updater test executable, never normal Debug or Release.
@MainActor
enum TraceUpdaterProbe {
    struct Failure: Error {
        let message: String
        init(_ message: String) { self.message = message }
    }

    final class NoAPIKeyStore: OpenRouterAPIKeyStoring {
        func loadAPIKey() throws -> String? { nil }
        func saveAPIKey(_ apiKey: String) throws { throw Failure("Unexpected credential write") }
        func removeAPIKey() throws { throw Failure("Unexpected credential removal") }
    }

    static let root: URL = {
        guard let path = Bundle.main.object(
            forInfoDictionaryKey: "TraceUpdaterTestDirectory"
        ) as? String,
        Bundle.main.bundleIdentifier?.hasPrefix("com.traceproject.updater-test.") == true
        else {
            fatalError("Updater test requires an isolated test bundle")
        }
        return URL(fileURLWithPath: path, isDirectory: true)
    }()

    static func emit(_ event: String, _ fields: [String: Any] = [:]) {
        var record = fields
        record["event"] = event
        record["pid"] = ProcessInfo.processInfo.processIdentifier
        record["build"] = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion")
        record["bundle"] = Bundle.main.bundleURL.path
        do {
            let data = try JSONSerialization.data(withJSONObject: record)
            try data.write(
                to: root.appendingPathComponent("events/\(UUID().uuidString).json"),
                options: .atomic
            )
        } catch {
            fputs("updater probe could not write event: \(error)\n", stderr)
            exit(1)
        }
    }

    static func listen(handler: @escaping (String) throws -> [String: Any]) {
        var lastCommand = ""
        let path = root.appendingPathComponent("command")
        if FileManager.default.fileExists(atPath: path.path) {
            do {
                lastCommand = try String(contentsOf: path, encoding: .utf8)
            } catch {
                emit("failed", ["reason": "Could not read the previous command"])
                exit(1)
            }
        }
        Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in
            MainActor.assumeIsolated {
                guard FileManager.default.fileExists(atPath: path.path) else { return }
                do {
                    let command = try String(contentsOf: path, encoding: .utf8)
                    guard command != lastCommand else { return }
                    lastCommand = command
                    let parts = command.split(separator: " ", maxSplits: 1)
                    guard parts.count == 2 else {
                        throw Failure("Malformed updater test command")
                    }
                    var result = try handler(String(parts[1]))
                    result["commandID"] = String(parts[0])
                    emit("ack", result)
                } catch {
                    emit("failed", ["reason": String(describing: error)])
                    exit(1)
                }
            }
        }
        emit("launched")
    }

    nonisolated static func generateKey(in directory: URL) throws {
        let key = Curve25519.Signing.PrivateKey()
        let privateURL = directory.appendingPathComponent("test-key")
        try key.rawRepresentation.base64EncodedData().write(to: privateURL)
        try FileManager.default.setAttributes(
            [.posixPermissions: 0o600], ofItemAtPath: privateURL.path
        )
        try key.publicKey.rawRepresentation.base64EncodedData().write(
            to: directory.appendingPathComponent("test-key.pub")
        )
    }
}
#endif
