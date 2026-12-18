# Development

This file covers development setup, commands, and engineering best practices.

## Prerequisites

- macOS 13+
- Full Xcode with Swift 5.10 support
- Bun 1.4+
- Bluetooth for Neo input
- Screen Recording and Microphone permissions

The launcher selects full Xcode automatically. An explicitly set
`DEVELOPER_DIR` must point to full Xcode. Set `TRACE_MACOS_SDK_PATH` if the
required macOS 26.5 SDK is not found automatically.

## Run

The repository produces two application bundles:

| Product | Purpose | Output |
| --- | --- | --- |
| Trace Debug | Fast local iteration with a separate bundle identity and ad-hoc signature | built at `.build/Trace Debug.app`, launched from `/Applications/Trace Debug.app` |
| Trace | Production release build, unsigned until the signing step | `.build/Trace.app` |

The app quick actions intentionally contain only **Launch Debug**,
**Build Release**, and **Sign Release**.

Build, package, ad-hoc sign, and launch the debug product:

```sh
./tools/trace
```

Build the debug product without launching:

```sh
TRACE_BUILD_ONLY=1 ./tools/trace
```

`Trace Debug.app` uses the `com.traceproject.app.debug` bundle identifier so
its launch registration, privacy grants, preferences, and ad-hoc signature do
not replace the production product. Launching installs it at one canonical
location (`/Applications/Trace Debug.app`, or `TRACE_APP_INSTALL_DIR`) so
worktrees share stable Launch Services and TCC state.

Build the unsigned production product:

```sh
./tools/build-release
```

Inject an explicit release version while building:

```sh
./tools/build-release 0.2.0 2
```

The build compiles `design/app-icon/trace.icon` with Xcode's `actool`, bundles
the layered `Assets.car` and fallback `trace.icns`, and merges the generated
icon metadata before the optional signing step. Edit the source in Icon
Composer and rebuild; the standalone Blender PNGs are not used as the
application icon. Use an Xcode version that supports the source's Icon
Composer features (verified with Xcode 27).

The production artwork is A1 Midnight / Fine. In `trace.icon`, the Afterimage
group contains four independently editable PNG strokes. Keep their Screen
blend modes to preserve the bright intersections. The dot grid sits in its
own group above the midnight fill. `trace-e.blend` and its Python tools belong
to the previous design.

For the separate Afterimage icon study, open `design/app-icon/afterimage/index.html` in Chrome with an internet connection to load p5.js and DialKit 3.0. Seed `0` recreates the reference grid. Use the sliders to adjust shape, tilt, thickness, texture, color separation, glow, and background brightness. Raise **Dot Opacity** above zero to show a centered grid, then adjust **Dot Size** and **Dot Spacing** in 1024 px artwork units. **Next seed** keeps the tweaks; **Reset tweaks** restores the current seed. Bookmark the full URL and note the tile code to reproduce a design in the same browser. Click a tile to save a square 1024 × 1024 PNG without the preview's rounded corners.

**[A1 · Midnight / Fine](design/app-icon/afterimage/a1-midnight-fine.png)** is the dotted reference for the layered icon. Open [the saved settings](design/app-icon/afterimage/index.html?seed=0#shape=0.45&tilt=-15&thickness=1.15&texture=1.51&colorSeparation=1.06&glow=1.81&backgroundBrightness=0.9&dotOpacity=0.17&dotSize=19&dotSpacing=111) locally and select the top-left tile. The reference reproduces the embedded browser's unblurred halo passes. [Chrome’s export](design/app-icon/afterimage/a1-midnight-fine-glow.png) applies canvas blur, spreading the glow beyond the stroke.

For known issues and fixes, see [Troubleshooting](TROUBLESHOOTING.md).

Reset debug-product onboarding, calibration, window state, and privacy grants:

```sh
./tools/trace --clear
```

Dictation accepts `OPEN_ROUTER_API_KEY` or `OPENROUTER_API_KEY`.
Keys may also be supplied through `TRACE_ENV_FILE` or an untracked repository
root `.env`. The same root file supplies `VITE_TLDRAW_LICENSE_KEY` to the web
renderer. The local `.env` is copied only into the installed debug product so
it can resolve credentials away from the repository. It is never copied into
the unsigned or signed production product. Never commit keys.

## Build

```sh
export DEVELOPER_DIR="$(./tools/resolve-xcode-developer-dir)"
swift build
```

Build the web renderer:

```sh
cd apps/trace-macos/WebCanvas
bun install --frozen-lockfile
bun run build
```

## Production signing

Required local credentials:

- A `Developer ID Application` certificate installed in a keychain.
- A `trace-notary` notarytool keychain profile.
- The Sparkle update-signing key in the login Keychain. Its public half is
  `SUPublicEDKey` in `apps/trace-macos/Trace-Info.plist`; check it with
  `.build/artifacts/sparkle/Sparkle/bin/generate_keys -p`.

Store API credentials locally once:

```sh
xcrun notarytool store-credentials trace-notary \
  --key /path/to/AuthKey_KEYID.p8 \
  --key-id KEYID \
  --issuer ISSUER_ID
```

After `store-credentials` succeeds, local notarization reads the saved Keychain
profile.
Then the standard manual sequence is:

```sh
./tools/build-release 0.2.0 2
./tools/sign-release 0.2.0 2
./tools/generate-appcast 0.2.0 2
```

Set `TRACE_CODE_SIGN_IDENTITY` only
when more than one matching identity is installed, or
`TRACE_NOTARY_KEYCHAIN_PROFILE` when using a differently named profile.

Signing writes `.build/release/Trace-0.2.0-2.zip` and its SHA-256 file.
`generate-appcast` signs that ZIP with the Sparkle key and writes
`.build/release/appcast.xml`, the update feed installed apps read.

### Sparkle signing key

Installed copies of Trace only accept updates signed by the Sparkle private
key, so losing it means users must reinstall manually. Back it up somewhere
safe, such as a password manager, and never commit it:

```sh
.build/artifacts/sparkle/Sparkle/bin/generate_keys -x /secure/path/sparkle-key
.build/artifacts/sparkle/Sparkle/bin/generate_keys -f /secure/path/sparkle-key
```

`-x` exports the key and `-f` imports it on a new Mac. Delete the exported
file afterwards.

## Publishing a GitHub Release

Use the repository Trace release skill to publish
a release. Its checked-in definition is
`.github/skills/trace-release/SKILL.md`.

The skill:

1. Derives the next patch version and globally higher build number from
   published GitHub Releases, then validates them.
2. Drafts release notes for explicit approval.
3. Builds `.build/Trace.app` from current `main`.
4. Developer ID-signs, notarizes, staples, and Gatekeeper-verifies it.
5. Verifies the embedded version/build, archive checksum, and Sparkle appcast.
6. Creates `vVERSION` on the exact release commit and uploads only the
   notarized ZIP, SHA-256 file, and `appcast.xml` to GitHub Releases.
   Publishing rolls the update out to installed copies.

## Code testing quality

The **Acceptance criteria** in the feature files listed in
[`FEATURES.md`](FEATURES.md) are the source of truth for test assertions.
Only assertions that protect those user-observable outcomes are relevant.

- Before writing or changing a test, identify the feature and acceptance
  criterion it protects. If an important outcome is missing, document it in
  the feature file first; do not invent requirements inside tests.
- Assert what the user can do and what happens, not internal calls, state
  structure, component layout, or current constants unless the criterion
  explicitly requires that observable result.
- Use the smallest reliable test or probe that demonstrates the outcome.
  Unit tests are useful when they protect an acceptance criterion; a unit
  test of a helper alone does not prove that the feature works end to end.
- Confirm each new test fails when the behavior it protects is broken, then
  restore the behavior. A passing test without this check is not evidence
  that it prevents the regression.
- Refactoring without changing acceptance criteria should not require
  rewriting assertions. Rewrite or remove tests that freeze implementation
  details instead of protecting the documented outcome.
- Keep tests independent of feature-file wording: link their intent to the
  criterion, but exercise behavior rather than matching documentation text.

## Test

Run the macOS suite, including native executable tests, WebCanvas tests,
release-tool tests, and the real updater integration test:

```sh
./tools/test
```

This requires a logged-in macOS GUI session, full Xcode, the macOS 26.5 SDK,
Bun, and Python 3. No release credentials are required. The updater scenarios
may briefly show their own test board and update window.
There is no GitHub Actions workflow configured for this repository; a macOS
runner with these prerequisites can invoke the same command.

Run individual native suites:

```sh
swift run neo-transport-tests
swift run neo-input-tests
swift run trace-geometry-tests
swift run trace-calibration-tests
swift run trace-metrics-tests
swift run trace-stroke-processing-tests
swift run trace-lab-replay-tests
swift run trace-app-core-tests
swift run trace-voice-tests
swift run trace-logging-tests
```

### Updater end-to-end test

```sh
./tools/tests/updater-e2e-test
# Optional focused scenario:
./tools/tests/updater-e2e-test --case open-trace
```

The test builds the real Trace executable with `TRACE_UPDATER_TEST` in Release
mode and packages two versions of an isolated app. Sparkle fetches a real
appcast and ZIP from a loopback-only server, validates the Ed25519 signature,
replaces the installed test bundle, and relaunches it. Completion requires a
new process reporting version B at the same path, version B on disk, the new
payload, and valid bundle signatures. Events and command acknowledgments have
bounded deadlines; elapsed time alone never counts as success.

The scenarios cover idle installation, waiting for a real open trace and then
copy finalization, automatic-install opt-out and its persistence, and rejection
of a modified archive while the old app remains usable. Copy finalization is
held and released through the app's normal progress methods; the test does not
perform microphone recording, screen capture, or a full Dictation copy.

Each scenario uses a fresh bundle identifier, drawing directory, preferences,
and temporary Ed25519 key. No production Keychain entry is read or written,
no public release is created, and no installed Trace copy is modified. Test
hooks and the local-HTTP exception exist only in the test variant. Cleanup
stops its processes/server and removes its bundles, keys, preferences, and
Sparkle cache. Normal Debug and Release builds do not contain the test hooks.

This suite uses ad-hoc code signing and a temporary update-signing key. It
does not replace the final Developer ID/notarization/Gatekeeper check, nor
does it verify GitHub hosting or the production signing key. Before shipping,
also exercise two signed, notarized builds through a separate staging feed.

### Local diagnostic logs

Trace uses Apple's unified `Logger` in Debug and Release. Filter Console by
the app's bundle identifier and category: lifecycle, capture, storage, canvas,
dictation, input, or clipboard.

Debug builds also retain notices, errors, and faults in
`~/Library/Logs/Trace Debug/`. Release builds use only unified logging unless
verbose persistence is enabled. Enable **Diagnostics → Persist Debug Logs**
from the Trace menu-bar menu or application menu to retain debug breadcrumbs
across launches, without restarting. This opt-in also enables local files in
Release, under `~/Library/Logs/Trace/`. **Diagnostics → Open Logs** opens the
current build's folder.

For a launch-time override, set `TRACE_PERSIST_DEBUG_LOGS=1` to enable verbose
persistence, or `0` to disable it. It overrides the saved preference at startup;
the menu can still change it for the running process. The Copilot app's
**Launch Debug** operation enables this flag by default, and `tools/trace`
explicitly forwards it through Launch Services to the app. Release build/sign
operations do not enable it. For example, launch an
already built Debug app from Terminal:

```sh
TRACE_PERSIST_DEBUG_LOGS=1 "/Applications/Trace Debug.app/Contents/MacOS/trace"
```

Alternatively, enable the saved preference before launching from Finder:

```sh
defaults write "$( /usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' \
  '/Applications/Trace Debug.app/Contents/Info.plist' )" TracePersistDebugLogs -bool true
```

Logs are JSON Lines (`trace.jsonl` and four rotated files), capped at 2 MiB
per file / 10 MiB total. Files older than seven days are removed on the next
write; inactive apps do not run a background cleanup service. Writes run on a
serial utility queue, coordinate across app instances, and drain on normal
termination. Forced termination can lose queued entries. Logs are owner-only,
excluded from backups, and never uploaded automatically.

Entries include timestamp, session ID, version/build, category, operation,
source file/function/line, and safe error type/domain/code.
Dictation request failures retain the HTTP status as the error code
(for example, 429 for a rate or quota limit), without the provider's response
body or message. Every failed HTTP response is logged, including recoverable
responses before a retry and failures while Copy waits for Dictation. The structured
`httpResponse` field records status, attempt number, parsed retry delay, and
whether another retry will be scheduled. Provider error types and names use
fixed allowlists; unrecognized values become `other`, and absent values stay
absent. A successful retry also records a notice. Unreadable successful
responses record their HTTP status without their body.
Other errors retain their original safe type/domain/code.
Messages are static labels: keys, device identifiers, file paths, screenshots,
strokes, transcripts, request/response bodies, arbitrary error descriptions,
and JavaScript error payloads are not recorded. Unknown error domains are
replaced with `custom`.
This policy applies even when verbose persistence is enabled. Input Lab,
Neo diagnostics, and the explicitly enabled Sidecar input probe keep their
separate existing logging behavior.

Hardware-free checks:

```sh
swift build --product trace
TRACE_GLOBAL_SHORTCUTS_PROBE=1 .build/debug/trace
TRACE_OPEN_FILE_PROBE=1 .build/debug/trace
TRACE_HARDWARE_FREE_PROBE=1 .build/debug/trace
TRACE_BUILD_ONLY=1 ./tools/trace
TRACE_PRODUCT_TLDRAW_PROBE=1 ".build/Trace Debug.app/Contents/MacOS/trace"
```

For focused text-entry, toolbar, and tool-width checks, use
`TRACE_PRODUCT_TLDRAW_PROBE=text` with the same debug executable. This checks
double-click text creation, the Text tool and shortcut, spaces, editing through
color changes, snapshot persistence, and whole-point Pen (1-12 pt),
Highlighter (16-124 pt), and Text (12-124 pt) sizing. Text uses the same slider
for font size with its own persisted setting. It verifies independent tool
sizes across toolbar and keyboard switches, rendered strokes and text,
and app-model recreation, plus opaque screenshot capture after using
Highlighter. Rectangle outlines use Pen's width and preserve their geometry
at both ends of its 1-12 pt range.

Use `TRACE_PRODUCT_TLDRAW_PROBE=framing` to verify that reopening a saved
document centers and fits off-page content instead of framing the original
page rectangle.
The same probe checks the toolbar's group divider gaps and the Text symbol's
size, plus the native separated drawing-tool segments and their selection.
It also checks native Copy routing for selected text, a text caret, and objects
selected before holding Command, without writing to the system clipboard.

For legacy progressive-Copy helpers, run `TRACE_PROGRESSIVE_COPY_PROBE=1 .build/debug/trace`
after `swift build`. This hardware-free diagnostic uses an isolated pasteboard
to check initial and late image/PDF copies, clipboard ownership, and preservation
of the frozen image. It also checks usable toolbar controls, original-document
audio/transcript persistence across close and new-trace actions, saved edits
after reopening, and partial request-timeout results. It includes a short
recording with no initial text whose transcript arrives after 3 seconds.
`swift run trace-voice-tests` covers that regression, six-second recording
chunks, delayed success, API errors, and reported request timeouts with
preserved audio chunks.
The toolbar checks in the hardware-free probe cover visible Dictation progress
and disabled duplicate actions during Copy. Manually verify the waiting Copy
flow with slow transcription:
the board stays open, the recording button spins, and the first paste contains
the complete transcript after the board closes.

## Diagnostics

### Connected-device screenshots

When devices are found, **New Screenshot trace** in the menu bar and File menu
becomes a source submenu. Its first entry is `from <frontmost app>.app`, followed
by `from <device name>` entries. Without devices, the original desktop capture
action and shortcut remain unchanged.
The desktop source also shows the configured capture shortcut, making its
target explicit; device sources have no shortcut. Changing the shortcut in
Setup updates both the parent item and desktop source.

Selecting a device creates a blank trace if none is open, or inserts an editable
screenshot centered in the current viewport without changing its zoom or
replacing the open document. The desktop source retains the existing new-trace
behavior. Device capture errors leave the existing trace intact.

- Android requires an installed `adb` (SDK Platform Tools), debugging enabled,
  and authorization on the device. Trace searches PATH, Homebrew, the standard
  Android SDK location, `ANDROID_HOME`, and `ANDROID_SDK_ROOT`. Unauthorized and
  offline devices appear disabled with setup hints.
- Physical iOS devices require a paired, available device and an Xcode version
  providing `devicectl device capture screenshot` (verified with Xcode 27).
  Wi-Fi capture works for already-paired devices on the same network; being on
  the same network alone does not grant access. Trace also checks the standard
  `/Applications/Xcode.app` when the selected developer tools cannot resolve
  `devicectl`. Simulator entries are excluded.
- Devices are refreshed every ten seconds and when opening the source menu.
  Opening the screenshot submenu also warms available iOS connections with a
  background display-information request, without taking a screenshot.
  In-flight requests and requests finished in the last ten seconds are skipped.
  Warm-up failures are logged but never prevent capture, and there is no
  continuous connection keep-alive. Clicking immediately can still incur
  connection setup time.
  Tool availability is resolved once per app session; restart Trace after
  installing ADB or Xcode. Neither tool is bundled with Trace.
- Captures run off the UI thread with timeouts and private temporary files.
  Android secure windows may produce blank screenshots.

Focused native checks on an already-built debug executable:

```sh
TRACE_DEVICE_SCREENSHOT_PROBE=1 .build/debug/trace
```

These cover discovery parsing, source-menu ordering and availability,
new-document versus current-document routing, command failures, and timeouts.
Web viewport-placement checks are included in `WebCanvas`'s test suite.

```sh
./tools/neo-diagnostics
./tools/trace-input-lab
```

Build either app without launching:

```sh
TRACE_BUILD_ONLY=1 ./tools/neo-diagnostics
TRACE_BUILD_ONLY=1 ./tools/trace-input-lab
```

## Project constraints

- Trace is an AppKit `LSUIElement` menu agent; the product canvas is the
  bundled hidden-UI tldraw renderer.
- Neo stroke data is authoritative in `document.json`; tldraw owns mouse
  drawing and stores its state in `tldraw.json`.
- `.traceboard` packages contain the source image, `document.json`, and
  optional voice, transcript, and tldraw files.
- Launch local debug builds through `./tools/trace` so web resources, the
  debug identity, and the ad-hoc signature are applied consistently.
- Build production bundles through `./tools/build-release` and sign that exact
  `.build/Trace.app` through `./tools/sign-release`.
