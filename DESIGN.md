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
  command-coral: "#ff9b62"
  command-ink: "#292e27"
  gold: "#f5c370"
  course-gold: "#ffe2a1"
  deep: "#082e36"
  order-panel: "#153f43"
  order-key: "#234e4e"
  selected-key: "#ead098"
  parchment: "#f3d9a5"
  paper-ink: "#223b38"
  cream: "#fff0c9"
  flag-blue: "#65b4ee"
  flag-gold: "#f4bc55"
  flag-coral: "#fa8467"
  flag-jade: "#67c8a6"
  flag-violet: "#bb98df"
  flag-azure: "#73d8de"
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
  display:
    fontFamily: '"Last Light Display", Georgia, serif'
    fontSize: "clamp(69px, 19vw, 114px)"
    fontWeight: 400
    lineHeight: 0.85
    letterSpacing: "-0.035em"
  headline:
    fontFamily: '"Last Light Display", Georgia, serif'
    fontSize: "clamp(26px, 7vw, 46px)"
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: "-0.035em"
  title:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.16
  body:
    fontFamily: '"Trebuchet MS", system-ui, sans-serif'
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.4
  label:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "15px"
    fontWeight: 700
  control:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "19px"
    fontWeight: 700
    lineHeight: 1.05
  command:
    fontFamily: '"Last Light Condensed", "Trebuchet MS", sans-serif'
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.05
rounded:
  fleet-control: "6px"
  fleet-field: "4px"
  label: "3px"
  field: "5px"
  key: "7px"
  outline: "8px"
  command: "10px"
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
  button-primary:
    backgroundColor: "{colors.command-coral}"
    textColor: "{colors.command-ink}"
    typography: "{typography.command}"
    rounded: "{rounded.command}"
    padding: "8px 13px"
  button-secondary:
    backgroundColor: "transparent"
    typography: "{typography.control}"
    rounded: "{rounded.outline}"
    padding: "8px 13px"
  captain-name:
    backgroundColor: "#ffebbd"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.field}"
    padding: "8px 11px"
    width: "100%"
  chart-navigation:
    backgroundColor: "#123b3d"
    textColor: "#e7d8a8"
  action-key:
    backgroundColor: "{colors.order-key}"
    textColor: "#f1e2b5"
    typography: "{typography.control}"
    rounded: "{rounded.key}"
    padding: "6px"
  action-key-selected:
    backgroundColor: "{colors.selected-key}"
    textColor: "#24453e"
    typography: "{typography.control}"
    rounded: "{rounded.key}"
    padding: "6px"
  objective-card:
    backgroundColor: "#f1d49b"
    textColor: "#29443d"
    width: "100%"
    padding: "9px 15px 10px 12px"
  captain-flag:
    width: "32px"
    height: "34px"
  beat-key:
    width: "44px"
    height: "44px"
  order-rail:
    backgroundColor: "#0c333b"
---

# Design System: Last Light

## Overview

**Creative North Star: "Secret orders at sea"**

Last Light opens like a painted maritime adventure poster. The ivory cutter crosses the foreground under an orange pennant. The Lighthouse beam cuts through the space beneath the title. Keeping the lettering and launch button separate from the painting lets both stay readable as the crop changes.

The default Fleet game on the Reaches puts a painted map above an open-sided flagship. A captain drags a vessel across the water, sees its ghost at the destination, then checks the crew and energy it will take to get there. The same nine painted pieces depict the four flagships, four vessel types and bot in the flagship picker, dock, map, guide and orders.

The **Earlier rules** entry (`?classic=1`) opens the earlier game. Roofs mark Home, a gantry marks the Yard, a waterwheel marks the Tidal Station, and the striped Lighthouse anchors the center. The same four illustrations appear on the chart, in site inspection, and during the reveal. Both editions use parchment for reading and dark teal for orders. Tokens prefixed `fleet-` describe the default game. The unprefixed tokens document Earlier rules. The Audio lab has its own design file. [Audio lab design](src/station-view/DESIGN.md)

**Key Characteristics:**

- Hand-painted gouache, ink contours, and warm lights against deep water.
- A numbered flag follows each captain through setup, orders, and the reveal.
- In Fleet, the dock and the painted map lead to the same vessel orders. A ghost and turn badge mark its destination.
- In Earlier rules, a gold wake and a TO pennant identify the plotted course.
- The flagship opens sideways so crew and system state can be read in place.

## Colors

### Primary

Fleet uses coral for **Pass one phone**, **Set sail** and **Take command**. **Play over sound** is outlined on teal. The planning screen gives the private commitment its own material, a brass **Ready** lever with a red handle.

Earlier rules use command coral and dark command ink for the prominent action on each screen, from **Set sail** to **Seal orders**. The inset highlight keeps the edge visible against sea and paper.

### Secondary

Fleet distinguishes the pale dashed course from gold straits and dotted open-water legs. Brass stripes show planned energy against a green bar. The gauge flashes red when a proposed order exceeds the available energy. A silver bar, yellow bolt, red ruby and gold star identify titanium, energy, rubies and points. A rust-red warning points to the affected place on the map.

In Earlier rules, brass gold picks out navigation marks. The paler course gold draws the plotted wake. Order keys lift from dark teal to warm parchment when pressed. In setup, where the field itself is parchment, the selected option fills with dark teal.

### Tertiary

Two to four numbered flags follow seat order. Blue is 1, Gold is 2, Coral is 3 and Jade is 4. These swatches travel with the seat even when a captain has a custom name.

Fleet repeats the captain’s color on ship pennants, outpost crews, tinted shallows and region outlines. The scoreboard pairs the numbered flag with a name and score. A crown marks the first flag in rank order.

**The Numbered Flag Rule.** In Earlier rules, keep the same number and swatch on a captain’s badge, ownership marks, and public reveal flag. Pair the number with the captain’s name in the reveal key.

### Neutral

Deep teal surrounds the painted water. The order panel sits one shade lighter. Cream letters carry commands on teal. Dark green ink carries explanations on parchment. Fine olive and brass rules group neighboring rows.

## Typography

### Fleet

Fugaz One, bundled as Fleet Display, sets the two-line tilted cover title, setup headings and public handoff. Barlow Condensed Bold, bundled as Fleet Condensed, sets ship names, commands, ordinal turns and tabular scores. Stroked lettering holds the tiny place names against painted water. Zoom brings names back on busier maps. Trebuchet MS carries the guide and report copy.

### Earlier rules

The bundled Fugaz One face, registered as Last Light Display, gives the title and headings their forward lean. The cover stacks LAST above LIGHT, rotates the pair four degrees, and uses an ivory face with warm printed edges. Section headings use the same face at normal rotation. Objective and dialog titles have smaller, contextual sizes.

Bundled Barlow Condensed Bold, registered as Last Light Condensed, fits ship names, station names, buttons, and counts in tight spaces. It supplies the standard control (19px), primary command (22px), and secondary label (15px). Trebuchet MS carries the body text (15px) and explanatory sheet copy (14px with 1.45 line height). Resource values use tabular numerals.

## Layout

### Fleet

The portrait bridge fills the visible browser viewport. The installed game paints edge to edge. Only the controls leave room for the status bar and home indicator. In reading order it shows the scoreboard, round and cargo strip, map, dock, ship panel and energy rail. At 390 × 844 the painted map is 390px square with a 34px dock directly beneath it. On short phones the map and cutaway yield height to keep **Ready** in view. Course and target lists use pages of four. Opening a build, crew, refit or intel panel replaces the ship panel in place.

On screens at least 740px wide and at least as wide as tall, both top strips span the bridge. The map and dock sit to the left of the ship and lever, in two columns (1.17fr and 0.83fr) within a 1400px frame. Short landscape (up to 480px tall) uses a compact two-column layout. During replay the map takes the dock’s space and the flagship becomes a narrow status strip.

**The Private Orders Rule.** On a shared phone, show the next captain’s flag and Take command between private maps. Limit the shared replay and Battle report to events visible to every captain.

### Earlier rules

In portrait, the captain and resources share the top bar. The objective and its next-card preview sit directly above the map. Ship intel and standings sit just below it. Course, action, and crew controls follow in reading order. The bottom rail has safe-area padding and reserved space in the scrolling page.

Each chart fits the phone width. The Reaches fits 19, 28 or 37 sites around a shared Lighthouse. Each bay gives its captain four sheltered outposts to develop. Gold routes join the two ends of a scoring strait. Double-yield ports carry a 2× label. The two-captain chart bends the Inner Isle link around the Lighthouse so the two destinations can be distinguished. Tern Sound also uses tinted shallows for its home economies. **Available routes** lists the same choices as the map. Short phones (up to 680px tall and under 740px wide) condense the objective to a tappable summary. The opening summary includes the chart’s twist. The sheet shows both full cards. In short landscape (up to 430px tall and under 740px wide), the order rail returns to the page flow.

From 740px wide, a shared header spans the chart and an orders column. The chart takes the larger share (1.75fr to 0.95fr) of a frame up to 1200px wide. The rail sits at the foot of the orders column. With at least 650px of height, the crew control shows the illustrated flagship above its label. Parchment dialogs become centered from 620px wide.

**The Seal Orders Rule.** Keep the predicted beat and energy cost beside Seal orders. Leave the home island, its label, and the approach to the destination visible above the fixed portrait rail.

## Elevation & Depth

In Fleet, a translucent oval anchors an outpost to the water. Dotted and solid rings distinguish reachable and selected places. The planned course has a dark under-stroke. The lever’s top highlight, bottom bevel and round handle give it a direction to pull. The parchment scoreboard opens immediately below its strip. Menus and the field guide appear on centered, double-ruled parchment over a dark scrim.

### Earlier rules

Elliptical bases and a short shadow lift the island pieces above the water. A dark stroke beneath the wake separates it from the dotted connections. The primary button has inset light and dark edges plus a small diffuse shadow. Setup and results use double brass rules and a soft page shadow. A modal dims the chart and casts a shadow upward from its parchment edge.

## Shapes

Fleet’s flags wave from a pole and have a notched fly. On the map, roofs, cranes, waterwheels and the tall striped lighthouse identify places. Reefs have a low coral ring and a ruby. The landing craft’s flat ramp, patrol boat’s narrow bow, submarine’s periscope and ROV’s yellow body distinguish vessels even at dock size. The ship system keys and refit levels have small, square-set corners. An outlined dash marks an empty crew position.

### Earlier rules

A captain’s shield tapers to a point. On the replay boat it becomes a flag on a mast, with space for a large seat number. A short pennant sits inside the selected destination label. Circular beat markers, clock discs, and berth lights carry counts or timing. The mostly rectangular order controls have gently rounded corners. Bottom sheets round their upper corners (17px) and keep the lower edge flush with the phone.

## Components

### Fleet

- **Setup.** Show **Short**, **Standard** and **Long** together with rounds and minutes. The chosen button fills with dark teal on parchment. Each captain chooses one of four illustrated hulls. Their larger portrait, starting upgrade and one sentence explain the choice. A **Good first ship** ribbon marks the Gunboat.
- **Scoreboard and cards.** A single tap on the row of ranked flags opens the cards, regions, last-round and total points table. Beneath it, the captain sees the round, three cargo counts and the current card’s points. Tapping the card opens its condition and the next card. During the ceasefire it gives the round when guns are free.
- **Map and dock.** Drag a flagship or vessel to plot its course. The dashed wake ends at a translucent copy of that piece with an ordinal turn badge. Other planned courses stay visible as finer lines and smaller ghosts. The capture flag becomes a lamp at the lighthouse. The dock anchors the flagship selector at the left and **Home port** at the right. The selected vessel gains a brass underline. Hidden craft are translucent to their owner, sonar covers places with faint rings, and distant flagship intel carries its last sighting round when one exists. Zoom, pan, map fit and the paged **Course** list give access to crowded places.
- **Flagship and fleet orders.** Bot figures sit over **Hold**, **Engine**, **Crane** and **Guns**, in that order across the cutaway. A fitted sonar dome has its own control. Lit keys mark active systems. A wrench and countdown mark damage. The ceasefire tag names the round when the guns can fire. Selecting a rival opens intel in the same space. Aiming there exposes each target system’s salvage and possible return fire. **Crew** transfers bots and **Home port** shows buildable pieces.
- **Refit.** Seven columns show the paths. Each has three levels, with checkmarks on fitted upgrades and a brighter fill on affordable next levels. **Browse** opens one path at a time with larger level controls. The selected level shows its effect, weight and price.
- **Energy and Ready.** Print planned energy and available energy above the hatched gauge. The weight readout shows the full-speed limit. Pulling or tapping the brass lever commits that captain’s orders. Over sound, flags and checkmarks show whose orders have arrived.
- **Teaching and replay.** The skippable pointing hand names the place to act, then moves to the Ready lever. The first mate fills in editable orders. After the reveal, the map plays repairs, movement, turns with visible actions and end-of-round events. A short report line accompanies tracers, sinking craft, a colored lighthouse beam and floating gains. Score awards travel toward the ranked flags. **Speed up** and **Skip** control playback. The paged **Battle report** includes **Replay round**. The results show finishing order, awards, a points-by-round chart and **Rematch**.

### Earlier rules

- **Objective card.** Keep the current title, VP value and next objective on the same parchment strip. Show the chart’s actual round count. Last light pays 12 in round ten on the Reaches and 10 in round eight on other charts. Tapping anywhere on the strip opens the full cards.
- **Sea chart.** The Reaches and Tern Sound stay north-up for the whole table. Zoom in centers on the planning captain’s ship and allows panning. Compact charts rotate the current captain’s Home into the lower-left corner. Available destinations have light oval bases. Regional chart sites have a 44px phone hit area. Compact chart sites use 46px. Sail changes the course. Inspect opens the region name, ownership, berths, flagships and tender crews.
- **Orders.** Stay and Boost sit next to the course in words. Lift and Fire are independent room choices. A pressed key changes fill, ink, and border. Fire opens a list of rival flagships and their rooms, plus named tender targets on the Reaches. A tender has no room selector. Each tender opens its own order sheet for a one-route course, a free Lift and a bot transfer. An outlined button handles secondary actions. The name field uses a pale fill and an external label. Keyboard focus uses a light ring on teal and a dark teal ring on paper.
- **Flagship stations.** Engine, Hold, Winch and Guns run from left to right on the cutaway. The three deck slots sit between adjacent rooms. A solid bot marker and the name below it identify a staffed room. A dashed marker and the word Empty identify a vacancy. Reserve names have their own row.
- **Setup and field guide.** Show the installed build on the cover. Give one-phone tables a 2, 3 or 4 captain choice. An acoustic host can start as soon as a second captain has joined. Offer Tern Sound only at four. The guide explains the opening flagship and tender captures together and links to the offline chart explorer.
- **Handoff.** The next captain’s large numbered flag sits on a compass rose. The captain opens their own orders from this screen. Sealed and waiting screens show delivery or table status.
- **Round reveal.** Reuse the island illustrations and place each boat on its reported route. Group shared arrivals in rows of up to three. Highlight the actor and site for the selected beat, with the fleet key beneath the chart. Four numbered stops and a result flag allow direct review. Reduced motion opens at the result.

**The Course Rule.** Bow each plotted leg around the island art. Give the gold dashed wake an arrowhead and put the TO pennant beside the destination name.

## Do's and Don'ts

### Do

- **Do** keep the selected Fleet piece recognizable across the map, dock and order panel.
- **Do** show the turn, weight limit and energy cost while a Fleet captain can still change their orders.
- **Do** pair each drag action with a labeled tap control and keep keyboard focus visible.
- **Do** repeat the four island silhouettes wherever a captain needs to recognize a place.
- **Do** keep a written course, beat, and cost alongside their visual marks in Earlier rules.
- **Do** update both the station markers and the named roster when the planned crew changes in Earlier rules.

### Don't

- **Don't** use color alone to identify a captain in the reveal.
- **Don't** shrink a crowded chart until the islands lose their tap areas.
- **Don't** expose private orders on the pass-the-phone handoff.
