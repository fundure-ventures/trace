# Auto-update

`#app`

## Problem
Trace sits in the menu bar for days without being quit, so people rarely
notice or install new releases. Checking GitHub, downloading a ZIP, and
replacing the app by hand is easy to forget.

## Solution
Trace checks for a new release once a day. With **Install updates
automatically** on (the default), it downloads the update in the background
and, as soon as Trace is idle in the menu bar, replaces itself and reopens
with no prompt. With it off, Trace shows an update window when a new release
is found so people decide when to install. The current app version appears
as a non-interactive label at the bottom of the menu bar
[Settings](app-settings.md) submenu.

## Touchpoints
- [App settings](app-settings.md) → Install updates automatically,
  current version
- [Menu bar agent](menu-bar-agent.md) keeps Trace running, so updates
  install without waiting for a quit
- Never interrupts [Screenshot capture](screenshot-capture.md),
  [Board window](board-window.md), or [Copy trace](copy-trace.md)

## Rules
```text
New release found
├─ Install updates automatically on
│  ├─ Download → silent, in the background
│  ├─ Trace idle in the menu bar → replace and reopen with no prompt
│  └─ Capturing, a trace open, or a copy finishing → wait until idle
└─ Install updates automatically off
   └─ Show the update window → install only when the user chooses
Quit Trace with a downloaded update → install it on quit
Settings
└─ Bottom label → current app version, not an action
Updates
├─ Only published releases signed with the Trace update key install
└─ Debug builds never update themselves
```

## FAQ
- **Will an update close my open trace?** No. Trace waits until no trace is
  open and nothing is being captured or copied.
- **How do I stop automatic installs?** Settings → turn off **Install updates
  automatically**. Trace still checks daily and asks before installing.
- **Where can I see the installed version?** At the bottom of Settings.
- **How does Trace find updates?** It checks daily in the background.

## Acceptance criteria
- On a fresh install, Settings shows **Install updates automatically** checked.
- With automatic installs on and Trace idle in the menu bar, publishing a new
  release leads Trace to download it, quit, and reopen as the new version
  without any prompt.
- With a trace open while an update downloads, Trace keeps the trace open and
  installs only after the user closes it.
- If a copy is still finishing after the trace closes, installation waits
  until the copy completes. Saved traces remain available after relaunch.
- With automatic installs off, a new release shows an update window and
  nothing installs until the user chooses to.
- Turning automatic installs off, quitting, and relaunching keeps the setting
  off.
- If a downloaded update has an invalid signature, Trace keeps the existing
  version running and usable rather than installing it.
- Settings shows the current app version at the bottom as a non-interactive
  label.
