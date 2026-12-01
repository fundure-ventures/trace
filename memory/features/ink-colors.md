# Ink colors

`#board`

## Problem
Sketches need a neutral ink without the meaning or emphasis of an accent.
Fixed inks can also vanish on some backgrounds or clash with them.

## Solution
One neutral graphite ink and four accent inks whose rendered color is derived
from the page background, so they stay legible and in character on any page
([ADR 0008](../adr/0008-background-derived-color-theming.md)).

## Touchpoints
- [Board window](board-window.md) toolbar swatches
- Driven by [Page background](page-background.md)
- Used by [Drawing tools](drawing-tools.md)

## Rules
```text
Choose ink
└─ Toolbar swatch → canonical color; never themed
Neutral sketch ink
├─ Light page → soft graphite, not pure black
├─ Dark page → lighter neutral ink for legibility
└─ Colored page → subtle page tint, not an accent hue
Document ink
├─ Save → store color name
└─ Reopen → derive appearance from document background
Background theming
└─ Adjust lightness/tint → preserve hue family and named color
```

## FAQ
- **Why does red look different on a dark page?** Inks adapt for contrast.
- **Will my old trace change color?** Only if its page background changes.
- **Which color is best for ordinary sketches?** Choose Neutral, the graphite
  swatch beside the four accents. It also works with Highlighter, Rectangle,
  and Text.

## Acceptance criteria
- Users always see the same recognizable red, blue, yellow, and green
  toolbar swatches, regardless of page background.
- Users can choose the neutral swatch for ordinary sketches, rectangles,
  text, and highlighting without assigning an accent meaning.
- Neutral ink is soft graphite on light pages, lightens for dark pages,
  and picks up a subtle tint on colored pages while remaining neutral.
- Changing the page background adapts drawn ink for legibility while
  preserving each chosen color's identity.
- Saving and reopening a trace preserves the chosen ink names and derives
  their appearance from that document's background.
