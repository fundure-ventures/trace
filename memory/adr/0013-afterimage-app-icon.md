# Use a layered, hand-drawn loop for the Trace app icon

**Status:** Accepted

## Context

Circling something to draw attention to it is a gesture people use on both [screenshots](../features/screenshot-capture.md) and [blank boards](../features/blank-trace.md). We wanted that gesture to be recognizable in the Dock without relying on a miniature interface or a particular drawing tool.

## Decision

Use **Afterimage, A1 Midnight / Fine**. Four slightly offset strokes trace the same imperfect loop. The fine stroke leaves the center open, and the visible overlap at the top makes the loop look drawn by hand.

Blue, green, yellow, and red echo the [drawing tools](../features/drawing-tools.md). Screen blending makes the colors brighten toward white where they meet, rather than turning muddy. A subtle [dot grid](../features/canvas-grid.md) on a dark blue-green background suggests the canvas without competing with the stroke.

The [Icon Composer document](../../apps/trace-macos/trace.icon) is the only production source. It keeps the four inks independently editable in the Afterimage group and the gradient dots in a separate group. The build compiles the document into the layered macOS icon and its fallback.

## Rejected alternatives

- A marker with a glowing red tip connected drawing with recording, but made the tool more prominent than the gesture.
- A red circle around a simplified interface made screenshot annotation explicit, but the interface lost detail at Dock size and left out blank boards.

## Consequences

- The loop still reads when the dots and individual colors become hard to distinguish.
- The icon uses a fixed interpretation of Trace’s inks, not the adaptive page colors in [ADR 0008](0008-background-derived-color-theming.md). Palette changes do not update it automatically.
- Changes to stroke spacing or blending can close the center or lose the bright overlap. Check both at small sizes and in monochrome appearances.
