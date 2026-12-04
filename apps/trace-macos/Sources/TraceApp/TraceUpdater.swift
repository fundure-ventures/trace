import AppKit
import Sparkle
import TraceLogging

/// Wraps Sparkle so downloaded updates install and relaunch Trace only while
/// it is idle in the menu bar, never in the middle of a capture or annotation.
@MainActor
final class TraceUpdater: NSObject, SPUUpdaterDelegate {
    private var controller: SPUStandardUpdaterController!
    private let isIdle: () -> Bool
    private var pendingInstall: (() -> Void)?

    init(isIdle: @escaping () -> Bool) {
        self.isIdle = isIdle
        super.init()
#if DEBUG && !TRACE_UPDATER_TEST
        // Debug builds share the release Info.plist, so they must never
        // replace themselves with a published release.
        let startsUpdater = false
#else
        let startsUpdater = true
#endif
#if TRACE_UPDATER_TEST
        let userDriverDelegate: SPUStandardUserDriverDelegate? = self
#else
        let userDriverDelegate: SPUStandardUserDriverDelegate? = nil
#endif
        controller = SPUStandardUpdaterController(
            startingUpdater: startsUpdater,
            updaterDelegate: self,
            userDriverDelegate: userDriverDelegate
        )
    }

    var installsAutomatically: Bool {
        get { controller.updater.automaticallyDownloadsUpdates }
        set { controller.updater.automaticallyDownloadsUpdates = newValue }
    }

    func installIfIdle() {
        guard let install = pendingInstall, isIdle() else {
            return
        }
        pendingInstall = nil
        TraceLogger.shared.record(.notice, category: .lifecycle, "Installing downloaded update")
        install()
    }

    func updater(
        _ updater: SPUUpdater,
        willInstallUpdateOnQuit item: SUAppcastItem,
        immediateInstallationBlock immediateInstallHandler: @escaping () -> Void
    ) -> Bool {
        pendingInstall = immediateInstallHandler
        installIfIdle()
#if TRACE_UPDATER_TEST
        TraceUpdaterProbe.emit("downloaded", ["deferred": pendingInstall != nil])
#endif
        return true
    }
}

#if TRACE_UPDATER_TEST
extension TraceUpdater: SPUStandardUserDriverDelegate {
    func checkForUpdatesForTesting() {
        controller.updater.checkForUpdatesInBackground()
    }

    func updater(
        _ updater: SPUUpdater,
        didFinishUpdateCycleFor updateCheck: SPUUpdateCheck,
        error: Error?
    ) {
        var current = error as NSError?
        var errors: [[String: Any]] = []
        while let error = current {
            errors.append(["domain": error.domain, "code": error.code])
            current = error.userInfo[NSUnderlyingErrorKey] as? NSError
        }
        TraceUpdaterProbe.emit("cycle-finished", ["errors": errors])
    }

    nonisolated func standardUserDriverWillHandleShowingUpdate(
        _ handleShowingUpdate: Bool,
        forUpdate update: SUAppcastItem,
        state: SPUUserUpdateState
    ) {
        MainActor.assumeIsolated {
            TraceUpdaterProbe.emit("offered", ["standardUI": handleShowingUpdate])
        }
    }
}
#endif
