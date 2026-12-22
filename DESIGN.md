---
name: Last Light
description: A painted fleet game for a table of captains, with a playable sea map, a flagship cutaway and private orders.
colors:
  fleet-deep: "#0b3239"
  fleet-deck: "#153e42"
  fleet-key: "#255453"
  fleet-cream: "#fff0cf"
  fleet-parchment: "#f2d69d"
  fleet-paper-ink: "#213d3a"
  fleet-command-coral: "#ffa26b"
  fleet-lever-brass: "#e5b76d"
  fleet-course-gold: "#ffe2a5"
  fleet-warning: "#813e37"
  fleet-flag-blue: "#74bcf4"
  fleet-flag-gold: "#f3be58"
  fleet-flag-coral: "#ff8c72"
  fleet-flag-jade: "#7ed4aa"
typography:
  fleet-display:
    fontFamily: '"Fleet Display", Georgia, serif'
    fontSize: "clamp(53px, 14.7vw, 112px)"
    fontWeight: 400
    lineHeight: 0.78
    letterSpacing: "-0.037em"
  fleet-headline:
    fontFamily: '"Fleet Display", Georgia, serif'
    fontSize: "clamp(29px, 7.1vw, 48px)"
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: "-0.026em"
  fleet-panel-title:
    fontFamily: '"Fleet Condensed", "Arial Narrow", sans-serif'
    fontSize: "clamp(19px, 4.4vw, 25px)"
    fontWeight: 700
    lineHeight: 1
  fleet-body:
    fontFamily: '"Trebuchet MS", system-ui, sans-serif'
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.35
  fleet-control:
    fontFamily: '"Fleet Condensed", "Arial Narrow", sans-serif'
    fontSize: "17px"
    fontWeight: 700
    lineHeight: 1.12
  fleet-command:
    fontFamily: '"Fleet Condensed", "Arial Narrow", sans-serif'
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1
  fleet-ready:
    fontFamily: '"Fleet Condensed", "Arial Narrow", sans-serif'
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 0.9
rounded:
  fleet-control: "6px"
  fleet-field: "4px"
  circle: "50%"
spacing:
  tight: "4px"
  key-gap: "6px"
  inline: "8px"
  row-gap: "12px"
  inset: "16px"
components:
  fleet-primary:
    backgroundColor: "{colors.fleet-command-coral}"
    textColor: "#2b302a"
    typography: "{typography.fleet-command}"
    rounded: "{rounded.key}"
    padding: "10px 15px"
  fleet-secondary:
    backgroundColor: "#234c4b"
    textColor: "#ffedc9"
    typography: "{typography.fleet-command}"
    rounded: "{rounded.key}"
    padding: "10px 15px"
  fleet-length:
    backgroundColor: "#f5e1af"
    textColor: "#22433e"
    rounded: "{rounded.fleet-control}"
    padding: "7px 10px"
  fleet-length-selected:
    backgroundColor: "#245551"
    textColor: "#fff1cb"
    rounded: "{rounded.fleet-control}"
    padding: "7px 10px"
  fleet-name:
    backgroundColor: "#fff1cd"
    textColor: "#203e39"
    typography: "{typography.fleet-control}"
    rounded: "{rounded.fleet-field}"
    padding: "7px 11px"
    height: "40px"
  fleet-scoreboard:
    backgroundColor: "#123a40"
    textColor: "#f4e8c7"
  fleet-dock:
    backgroundColor: "#123b40"
    textColor: "#ecd6a0"
    height: "34px"
  fleet-ready:
    backgroundColor: "{colors.fleet-lever-brass}"
    textColor: "#253b35"
    typography: "{typography.fleet-ready}"
    rounded: "{rounded.fleet-control}"
    padding: "3px 9px"
  fleet-sheet:
    backgroundColor: "{colors.fleet-parchment}"
    textColor: "{colors.fleet-paper-ink}"
    rounded: "{rounded.outline}"
    width: "min(100%, 470px)"
    padding: "clamp(13px, 3.8vw, 25px)"
---

# Design System: Last Light

## Overview

**Creative North Star: "Secret orders at sea"**

Last Light opens like a painted maritime adventure poster. The ivory cutter crosses the foreground under an orange pennant. The Lighthouse beam cuts through the space beneath the title. Keeping the lettering and launch button separate from the painting lets both stay readable as the crop changes.

Last Light on the Reaches puts a painted map above an open-sided flagship. A captain drags a vessel across the water, sees its ghost at the destination, then checks the crew and energy it will take to get there. The same nine painted pieces depict the four flagships, four vessel types and bot in the flagship picker, dock, map, guide and orders.

The cover and Menu show the installed build and a written update status. Show the file count during a download and the filename beside Retry if it fails. A captain can restart from Menu after finishing their orders. [Audio lab design](src/station-view/DESIGN.md)

**Key Characteristics:**

- Hand-painted gouache, ink contours, and warm lights against deep water.
- A numbered flag follows each captain through setup, orders, and the reveal.
- In Fleet, the dock and the painted map lead to the same vessel orders. A ghost and turn badge mark its destination.
- The flagship opens sideways so crew and system state can be read in place.

## Colors

### Primary

Fleet uses coral for **Pass one phone**, **Set sail** and **Take command**. **Play over sound** is outlined on teal. The planning screen gives the private commitment its own material, a brass **Ready** lever with a red handle.

### Secondary

Fleet distinguishes the pale dashed course from gold straits and dotted open-water legs. Brass stripes show planned energy against a green bar. The gauge flashes red when a proposed order exceeds the available energy. A silver bar, yellow bolt, red ruby and gold star identify titanium, energy, rubies and points. A rust-red warning points to the affected place on the map.

### Tertiary

Two to four numbered flags follow seat order. Blue is 1, Gold is 2, Coral is 3 and Jade is 4. These swatches travel with the seat even when a captain has a custom name.

Fleet repeats the captain’s color on ship pennants, outpost crews, tinted shallows and region outlines. The scoreboard pairs the numbered flag with a name and score. A crown marks the first flag in rank order.

**The Numbered Flag Rule.** Keep the same number and swatch on a captain’s badge, ownership marks, and public reveal flag. Pair the number with the captain’s name in the reveal key.

### Neutral

Deep teal surrounds the painted water. The order panel sits one shade lighter. Cream letters carry commands on teal. Dark green ink carries explanations on parchment. Fine olive and brass rules group neighboring rows.

## Typography

### Fleet

Fugaz One, bundled as Fleet Display, sets the two-line tilted cover title, setup headings and public handoff. Barlow Condensed Bold, bundled as Fleet Condensed, sets ship names, commands, ordinal turns and tabular scores. Stroked lettering holds the tiny place names against painted water. Zoom brings names back on busier maps. Trebuchet MS carries the guide and report copy.

## Layout

### Fleet

The portrait bridge follows the visible browser viewport as browser bars and the keyboard move. Setup yields artwork height first and lets the controls scroll when the keyboard leaves too little room. The installed game paints edge to edge. Only the controls leave room for the status bar and home indicator. In reading order it shows the scoreboard, round and cargo strip, map, dock, ship panel and energy rail. At 390 × 844 the painted map is 390px square with a 34px dock directly beneath it. On short phones the map and cutaway yield height to keep **Ready** in view. Course and target lists use pages of four. Opening a build, crew, upgrade or intel panel replaces the ship panel in place.

On screens at least 740px wide and at least as wide as tall, both top strips span the bridge. The map and dock sit to the left of the ship and lever, in two columns (1.17fr and 0.83fr) within a 1400px frame. Short landscape (up to 480px tall) uses a compact two-column layout. During replay the map takes the dock’s space and the flagship becomes a narrow status strip.

**The Private Orders Rule.** On a shared phone, show the next captain’s flag and Take command between private maps. Limit the shared replay and Battle report to events visible to every captain.

## Elevation & Depth

In Fleet, a translucent oval anchors an outpost to the water. Dotted and solid rings distinguish reachable and selected places. The planned course has a dark under-stroke. The lever’s top highlight, bottom bevel and round handle give it a direction to pull. The parchment scoreboard opens immediately below its strip. Menus and the field guide appear on centered, double-ruled parchment over a dark scrim.

## Shapes

Fleet’s flags wave from a pole and have a notched fly. On the map, roofs, cranes, waterwheels and the tall striped lighthouse identify places. Reefs have a low coral ring and a ruby. The landing craft’s flat ramp, patrol boat’s narrow bow, submarine’s periscope and ROV’s yellow body distinguish vessels even at dock size. The ship system keys and upgrade levels have small, square-set corners. An outlined dash marks an empty crew position.

## Components

### Fleet

- **Setup.** Show **Short**, **Standard** and **Long** together with rounds and minutes. The chosen button fills with dark teal on parchment. Each captain chooses one of four illustrated hulls. Their larger portrait, starting upgrade and one sentence explain the choice. A **Good first ship** ribbon marks the Gunboat.
- **Scoreboard and cards.** A single tap on the row of ranked flags opens the cards, regions, last-round and total points table. Beneath it, the captain sees the round, three cargo counts and the current card’s points. Each resource shows its expected income for the round. Tapping the bot count opens the crew and income breakdown. Tapping the card opens its condition and the next card. During the ceasefire it gives the round when guns are free.
- **Map and dock.** Drag a flagship or vessel to plot its course. The dashed wake ends at a translucent copy of that piece with an ordinal turn badge. Other planned courses stay visible as finer lines and smaller ghosts. The capture flag becomes a lamp at the lighthouse. The dock anchors the flagship selector at the left and **Home port** at the right. The selected vessel gains a brass underline. Hidden craft are translucent to their owner, sonar covers places with faint rings, and distant flagship intel carries its last sighting round when one exists. Zoom, pan, map fit and the paged **Course** list give access to crowded places.
- **Flagship and fleet orders.** Bot figures sit over **Hold**, **Engine**, **Crane** and **Guns**, in that order across the cutaway. A fitted sonar dome has its own control. Lit keys mark active systems. A wrench and countdown mark damage. The ceasefire tag names the round when the guns can fire. Selecting a rival opens intel in the same space. Aiming there exposes each target system’s salvage and possible return fire. **Crew** transfers bots and **Home port** shows buildable pieces.
- **Upgrades.** Seven columns show the paths. Each has three levels, with checkmarks on fitted upgrades and a brighter fill on affordable next levels. **Browse** opens one path at a time with larger level controls. The selected level shows its effect, weight and price.
- **Energy and Ready.** Print planned energy and available energy above the hatched gauge. The weight readout shows the full-speed limit. The **Orders** button beside the lever opens the full private order list. Pulling or tapping the brass lever commits that captain’s orders. Over sound, flags and checkmarks show whose orders have arrived.
- **Teaching and replay.** The skippable pointing hand names the place to act, then moves to the Ready lever. The first mate fills in editable orders. After the reveal, the map plays repairs, movement, turns with visible actions and end-of-round events. A short report line accompanies tracers, sinking craft, a colored lighthouse beam and floating gains. Score awards travel toward the ranked flags. **Speed up** and **Skip** control playback. The paged **Battle report** includes **Replay round**. The results show finishing order, awards, a points-by-round chart and **Rematch**.

## Do's and Don'ts

### Do

- **Do** keep the selected Fleet piece recognizable across the map, dock and order panel.
- **Do** show the turn, weight limit and energy cost while a Fleet captain can still change their orders.
- **Do** pair each drag action with a labeled tap control and keep keyboard focus visible.
- **Do** repeat the four island silhouettes wherever a captain needs to recognize a place.

### Don't

- **Don't** use color alone to identify a captain in the reveal.
- **Don't** shrink a crowded chart until the islands lose their tap areas.
- **Don't** expose private orders on the pass-the-phone handoff.
