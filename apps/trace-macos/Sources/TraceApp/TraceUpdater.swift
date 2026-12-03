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
#if DEBUG
        // Debug builds share the release Info.plist, so they must never
        // replace themselves with a published release.
        let startsUpdater = false
#else
        let startsUpdater = true
#endif
        controller = SPUStandardUpdaterController(
            startingUpdater: startsUpdater,
            updaterDelegate: self,
            userDriverDelegate: nil
        )
    }

    var installsAutomatically: Bool {
        get { controller.updater.automaticallyDownloadsUpdates }
        set { controller.updater.automaticallyDownloadsUpdates = newValue }
    }

    var canCheckForUpdates: Bool {
        controller.updater.canCheckForUpdates
    }

    func checkForUpdates() {
        controller.checkForUpdates(nil)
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
        return true
    }
}
