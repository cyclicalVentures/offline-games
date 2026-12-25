---
name: Belt Foundry
description: A landscape-first flight console for mining, building and trading in the asteroid belt.
colors:
  ink: "#08142b"
  deep: "#0d1e39"
  rail: "#102444"
  edge: "#365476"
  text: "#f5faff"
  sub: "#b6cce7"
  sky: "#71e3ff"
  gold: "#ffcd51"
  mint: "#66f4c0"
  coral: "#ff9c82"
  cyan: "#69edff"
  amber: "#ffce57"
  red: "#ff8e85"
  hot: "#ffb728"
  hot-text: "#301c0c"
  go: "#1972df"
  button: "#1c385f"
  active: "#1156aa"
  danger: "#8b3541"
  white: "#ffffff"
typography:
  display:
    fontFamily: "Deck, sans-serif"
    fontSize: "clamp(45px, min(7.5vw, 14dvh), 86px)"
    fontWeight: 400
    lineHeight: 0.87
    letterSpacing: "-0.034em"
  headline:
    fontFamily: "Deck, sans-serif"
    fontSize: "clamp(20px, 3.3vw, 29px)"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  label:
    fontFamily: "Tail, sans-serif"
    fontSize: "clamp(16px, 2.1vw, 19px)"
    fontWeight: 700
    lineHeight: 1.15
  body:
    fontFamily: "system-ui, sans-serif"
    fontSize: "clamp(14px, 1.8vw, 16px)"
    fontWeight: 500
    lineHeight: 1.42
rounded:
  meter: "4px"
  tab: "6px"
  control: "9px"
  window: "14px"
spacing:
  tabs: "3px"
  icon: "6px"
  row: "7px"
  stack: "10px"
  panel: "clamp(9px, 1.6vw, 18px)"
components:
  button:
    backgroundColor: "{colors.button}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-hot:
    backgroundColor: "{colors.hot}"
    textColor: "{colors.hot-text}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-go:
    backgroundColor: "{colors.go}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  button-plain:
    textColor: "{colors.text}"
    padding: "4px"
  button-active:
    backgroundColor: "{colors.active}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "6px 12px"
  navigation:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.sub}"
    height: "clamp(46px, 8dvh, 64px)"
  quantity:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "4px"
  meter:
    height: "8px"
    rounded: "{rounded.meter}"
  sheet:
    backgroundColor: "{colors.deep}"
    textColor: "{colors.text}"
    width: "min(440px, 100%)"
---

# Belt Foundry

## Overview

**Creative North Star — The Prospector’s bridge**

Keep the same ship in sight from flight to refit. Players can recognize the orange holds, striped corridors and blue cockpit on a tiny moving hull, then inspect the crew and charge inside each module.

The painted cover puts the drill and its hard-hat crew in the spotlight. In play, the dark star field leaves room for the ship, ore counts and the next decision.

**Key characteristics**

- One set of beveled modules across the palette, hull, portrait and route preview.
- A persistent status bar and controls within reach of either thumb.
- Exact quantities in context, with deeper figures one inspection away.

## Colors

The navy rails frame the map. White labels carry current values, pale blue carries context and gold marks emphasis and keyboard focus. In the Exchange, mint bids and coral asks always have headings. Coral also flags problems in forms.

**The course rule.** Ring the selected ship and number queued stops in cyan. Use amber for a targeted site or the destination under the pointer. Keep the arrow and stop number visible in both states.

## Typography

The launcher supplies local Fugaz One (`Deck`) for the tilted two-line title and headings, and Barlow Condensed Bold (`Tail`) for controls and tabular figures. Use the system face for instructions up to 62 characters wide. Map labels have a dark stroke behind the letters.

## Layout

Keep the game inside `.bf` in [the game entry point](../../../src/games/belt-foundry/index.ts). Respect the device safe areas. Map, Build and Exchange share the top bar with credits, project progress, alerts, session state and menu. Inspection sheets open from the right below it.

| Viewport | What changes |
| --- | --- |
| 844 × 390 | Map tools flank the ship. The guide sits in the order bar. Exchange shows the list beside the selected resource. |
| 568 × 320 | Stack navigation icons above labels. Drop the ship portrait and guide robot from the bar. Exchange shows one pane at a time. |
| Portrait phones | Fit a wide field by rotating the camera. Keep text upright. Move the guide onto the map and the module palette below the grid. |

## Elevation & Depth

Buttons catch light at the top and have a darker lower lip. Pressing moves them down (2px). Keep table rows flat. A dim backdrop and leftward shadow separate an open sheet from the world. Reduced motion stops the traveling dashes and crew loops while preserving route geometry.

## Shapes

Use [the shared tile artwork](../../../src/games/belt-foundry/ui/tiles.ts) on its 48-unit grid. Preserve the outline, beveled case and distinct equipment silhouette. Keep round selection rings separate from rectangular module footprints.

## Components

- **Map.** Choose Move to preview a numbered ghost. The first contact fixes the destination. Drag at least 9 CSS pixels to set facing. Release sends the move in a live match. Queue appends stops. A second finger cancels the preview and zooms the camera.
- **Build.** Tap or drag a module, rotate it and review the bill. Use translucent amber for the preview, dashed cyan for planned pieces and a red exclamation mark for conflicts. Dim the parent hull when pairing airlocks. Deck, Crew paths, Power and Access share the grid.
- **Exchange.** Separate Depth, Trades and My orders. Show up to five levels per side. Keep quantity, price limits, available stock or credits, and the fill estimate together. Review precedes confirmation.
- **Controls.** Amber draws attention to Move, Mine and Review. Blue advances a task. Dark red marks destructive actions. Give buttons and fields a minimum 44 × 44 CSS pixel target and an inset gold focus outline. Pair the cargo meter with used and total units.

## Do's and Don'ts

- **Do** check both landscape sizes with a route, a construction preview and an open order ticket.
- **Do** preserve tap placement, keyboard focus and the option to dismiss guidance.
- **Don't** send orders during camera gestures.
- **Don't** present a last trade as a current quote or a preview as a completed fill.
