# Auto-update with Sparkle from GitHub Releases

**Status:** Accepted

## Context
Trace ships as a notarized Developer ID ZIP on GitHub Releases. It runs as a
menu bar agent that people rarely quit, so update-on-quit alone would almost
never install anything, and an update must never interrupt a capture, an open
trace, or a copy in progress. Trace is not sandboxed and has no Mac App Store
build. See [Auto-update](../features/auto-update.md) and the release skill.

## Decision
Embed Sparkle 2 through Swift Package Manager, pinned to an exact version.
Read a single-item `appcast.xml` uploaded as an asset of each published
release, through `releases/latest/download/appcast.xml`, and verify every
update with Sparkle's EdDSA signature on top of Developer ID notarization.

Automatic checks and automatic downloads are on by default. Trace returns
`true` from Sparkle's `willInstallUpdateOnQuit` delegate and calls the
immediate-install block only while the app is idle in the menu bar: waiting
for or armed with the pen, and with no copy finishing. It re-checks on every
app state change and when a copy ends. The Settings toggle maps directly to
Sparkle's `automaticallyDownloadsUpdates`, which Sparkle persists itself.
Debug builds create the updater without starting it, so they never replace
themselves with a release.

The bundle step copies `Sparkle.framework` into `Contents/Frameworks` and
removes its XPC services, which only sandboxed apps need. Signing re-signs
`Autoupdate`, `Updater.app`, and the framework, inside out, with the app's
identity and hardened runtime but without app entitlements.

## Rejected alternatives
- Custom updater against the GitHub API: avoids a dependency, but reimplements
  download validation, signature checks, atomic bundle replacement, relaunch,
  and admin-rights handling that Sparkle already provides.
- Sparkle's `generate_appcast`: it scans a whole folder and would add older
  ZIPs and deltas left in `.build/release`. A one-item appcast per release
  matches the single-asset release flow.
- Install only on quit: simpler, but a menu bar agent may run for weeks.

## Consequences
- Publishing a GitHub Release rolls the update out; drafts and prereleases
  are never offered.
- The Sparkle EdDSA private key in the release machine's login Keychain is
  now a release credential. Losing it strands installed copies on manual
  updates, so it must be backed up and must never be committed.
- Copies released before the updater existed need one manual update.
- Any future sandboxed or App Store build must restore Sparkle's XPC services
  or disable Sparkle.
- The idle definition must keep excluding capture, open traces, and copy
  finalization.
