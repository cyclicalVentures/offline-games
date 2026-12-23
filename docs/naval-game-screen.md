# The game screen

Last Light should feel like a game, not a form. Everything happens on the map and on your flagship. You drag, tap and watch, and the only text is short and says what's going on. Nobody should need to read a rules page to play round one.

These games show what we're after:

- **FTL:** your ship side-on, powering systems, aiming at an enemy system.
- **Subterfuge:** giving orders by dragging on a map and seeing where things will end up.
- **Risk:** territory in your color spreading across a map.
- **Cosmoteer and ONI:** little crew going about their jobs, and building onto your ship.

Wording follows [Words](naval-words.md).

## Layout: portrait, split in two

The phone is held upright, and nothing ever scrolls.

```
┌──────────────────────────┐
│ ♦ Blue 6+2  Red 5  ...   │  scoreboard: rubies home, plus aboard
│ R9  ▮120 ⚡48   ♦14 wins   │  round, your titanium and energy, the target
├──────────────────────────┤
│                          │
│                          │
│          THE MAP         │  square, full width
│     drag your ships,     │  pinch to zoom, drag to pan
│     pinch to zoom        │
│                          │
│ [LC] [PB] [SUB]          │  fleet dock: vessels ready to drag
├──────────────────────────┤
│  YOUR FLAGSHIP, SIDE-ON  │  engine · hold · crane · guns (+ sonar dome)
│ [ENG]-[HOLD]-[CRANE]-[GUNS]
│  weight 26/30   [UPGRADES]  │  weight against the full-speed limit
│  ⚡=====---    [ READY ]  │  energy, with this round's cost shaded
└──────────────────────────┘
```

Why portrait:

- You can play it one-handed, and it's easy to pass one phone around the table.
- Nobody has to rotate, and hands stay clear of the speaker and mic while the phones talk.
- The map is roughly square, so it fills the width and comes out as big as it would in landscape.
- The ship is a long side-on strip, which fits the bottom half.

The two halves change with what you're doing:

- **Aiming:** the bottom half shows the enemy ship you're aiming at.
- **Upgrades:** the bottom half becomes the upgrade paths.
- **Replay:** the map grows and your flagship shrinks to a strip along the bottom, so you can still see your systems take hits.

On a small phone like an iPhone SE, the ship strip gets shorter, but nothing should scroll or overlap.

## The scoreboard

A strip across the very top shows every captain's flag and the rubies in their vault, in rank order, all game long. A smaller "+2" beside it counts the rubies aboard that captain's ships that you can see. It's how everyone knows who to chase.

- The leader's flag has a small crown. A captain who could win with what they have aboard gets a pulsing gem, so the table knows to go after them.
- After each replay, rubies fly from docking ships into the vault and the flags slide into their new order.
- Tap the strip and it drops down to show each captain's rubies: mined, taken, lost and spent. Tap again to close it.
- Under it, a second line shows the round, your titanium and energy, and how many rubies win.

## Planning a round

**Sailing.** Drag your flagship along a route. A ghost ship waits where you'll end up, with a badge showing when you'll act: **1st**, **2nd**, **3rd**, **4th**, or **Too late** in red. Drag on for a second leg and the engine glows for **Full speed**. To hold position, tap your ship and the ghost goes back. If you're too heavy for full speed, the second leg won't stick and the weight gauge flashes "Too heavy for full speed".

**Energy.** The energy bar shows what you have, with this round's cost shaded in as you give orders: each leg, the crane and every vessel's course. If an order costs more than you have, the shaded part turns red and the order springs back.

**Capturing.** When your ghost ship is at an outpost you can capture, a flag pops up over it. Tap it and your crane lights up. The badge shows when the capture finishes, like "Captured 3rd". You can see the enemy bots on the outpost bracing, one for each turn they'll hold you off. At the lighthouse the flag is a lamp. While the rubies are still there, a small chest sits beside the lamp with "♦2".

**Firing.** Tap your guns and a crosshair appears. Drag it onto a rival ship on the map, and the bottom half flips to show that ship side-on, as you last saw it. Drop the crosshair on its engine, crane, guns or sonar dome. Each system shows the salvage it would pay. If they'll return fire, their guns swing toward you and glow. Aim at their guns and they stay still. To fire at a vessel, drop the crosshair on it on the map. Drag the crosshair away to hold fire. During the ceasefire your guns are covered, with a tag that says "Guns free in round 4".

**Crew.** Your bots are little figures at their stations. An empty station shows as a dark gap. At a place you own, drag a bot between your flagship, a landing craft and the outpost. The turn badge updates straight away, since fewer crew means you act later.

**Your fleet.** Vessels sit in the fleet dock along the bottom of the map until you drag them, and on the map once they're out. Each type has its own silhouette: a flat landing craft with a ramp, a sleek patrol boat, a submarine's periscope and a small yellow ROV. Drag each one like your flagship. A small switch on patrol boats and submarines flips between **Weapons free** and **Hold fire**. Your own submarines and ROVs are drawn half-transparent, so you remember rivals can't see them.

**Building.** Tap your home port and a tray slides up with a bot and the four vessels, each with a picture, a cost and one line on what it does. Tap **Build** or drag one onto the port. The queue names what the port will build at the end of the round. Cancel the queued build to choose another.

**Upgrades.** Tap **Upgrades** and the bottom half shows the seven paths side by side, each a column of three. Levels you have are lit, the next one in each path glows if you can afford it, and the rest are dim. Tap one to see what it does and its weight, then drag it onto your ship. Away from your own places the Upgrades button shows a lock.

**Repairs.** A disabled system goes dark, and a sunk vessel sits at your home port with smoke. Each shows a wrench with the rounds left until your crew finishes it for free. Tap it for **Fix now**, with the titanium it costs.

**Sonar.** If you have Sonar, faint rings show its range around your flagship and patrol boats. A rival submarine or ROV inside them shows with a ping.

**First mate.** A small portrait of your first mate. Tap it and the suggested orders play into place: the ghost ship slides over, vessels move and the systems power up. New captains see what a good move looks like, and they can change any of it.

**Orders.** Tap **Orders** beside **Ready** to see every ship’s course and action, crew transfers, builds, repairs and flagship upgrade. Tap a row to change the order. The cargo strip shows expected income. Tap the bot count for crew names, locations and income by outpost.

**Ready.** A big brass lever, like a ship's engine telegraph. Pull it to lock in your orders. When everyone's ready, the phones talk.

**Warnings** are a small red marker right where the problem is, never a list. A crosshair on a ship that won't be there says "Not in range". A capture flag that can't finish in time turns red and says "Too late".

## Reading the map

- **Territory.** Each outpost and the water around it is tinted in its owner's color, like Risk. Regions have a thin outline.
- **Rubies.** Islands show their mine and a little heap of gems with a count for what's waiting there. The lighthouse beam shines in its keeper's color, with its own heap. Any ship you can see that's carrying rubies has a red gem and a number riding on it. Your home port shows your vault, and a rival's shows theirs.
- **Places.** Every place has its own name and an icon for what it makes. Double outposts show a gold ×2. Up to three little bots stand at each outpost in their owner's color. Reefs show as a ring of coral with a red gem.
- **Ships.** Flagships are the biggest ships on the map, each flying its flag. A rival you can't currently see up close is drawn faded, labeled "Seen round 3".
- **The sea.** Draw coastlines, islands, reefs and the gold straits, so it reads as a sea and not a diagram.
- **Tapping.** Tap a place for a small card with its name, owner, bots, what it makes and any rubies waiting. Tap a rival ship to see it side-on in the bottom half. Ships sharing a place have a count. Tap that group to pick the place or an individual ship.

## The replay

This is where the game pays off, so it should be fun to watch.

- **Start.** It starts by itself when the reveal arrives. Paid repairs spark back to life, then all ships sail at once.
- **Turns.** Turns 1st to 4th play out with a marker across the top, and turns where nothing happens are skipped.
- **Shots.** A tracer streaks from ship to ship and the system that's hit flashes and sparks. When it's your system, it goes dark and smokes in the bottom half. Return fire streaks back. A torpedo leaves a wake from nowhere, and the submarine that fired it appears.
- **Sinking.** A sunk vessel tips and slides under, then reappears at its home port with smoke.
- **Captures.** Bots jump ashore, the old flag comes down and the new one runs up. A failed capture shakes and drops back.
- **The lighthouse.** The lamp lights and its beam swings round to the new keeper's color. Its heap of rubies now belongs to them.
- **Rubies changing hands.** A hit on a loaded ship knocks a gem across to the shooter. A sinking spills everything aboard into the ship that sank it. A captured island's heap changes color with its flag.
- **Shore guns.** Flashes along the harbor wall, then the hits on the raider. A raid that gets through shows two gems lifting out of the vault.
- **End of round.** Production floats up over each outpost ("+20") and flies into your hold. Island mines and the lighthouse each add a gem to their heap, and ROVs on reefs flash a red gem into their hold. Ships at your heaps scoop them up, and ships docking at home pour their gems into the vault, which ticks up on the scoreboard. Salvaged titanium flies from each wreck to whoever hit it. A bot with a wrench works on each dark system.
- **Controls.** Tap to speed up, or Skip to jump to the end. A single line along the bottom says what's happening, like "Red fires on your crane. Direct hit."
- **Sound.** Short effects for guns, torpedoes, hits, splashes, captures, the lamp and rubies. They only play while the phones aren't sending or listening, so they can't interfere with the sound link. There's a mute switch in the menu.
- **Vibration.** A short buzz on Android when you're hit. iPhone web apps can't vibrate, so skip it there.

## First game

Round 1 shows a pointing hand, once, and players can skip it:

1. "Drag your flagship to the power station."
2. "Tap the flag to capture it."
3. "Drag your landing craft to the scrapyard."
4. "Tap your home port and build a bot."
5. "Pull Ready."

After the round 1 replay, it adds one line: "Islands mine rubies. Bring 14 home to win. Nobody can attack you until round 4." That's all the teaching. Everything else is learned by playing. The How to play page holds the ten rules with pictures.

## Starting a game

The host picks a length with three big buttons: **Short** (12 rubies to win, about 55 minutes), **Standard** (14 rubies, about 70 minutes, marked as the one to play) and **Long** (16 rubies, about 85 minutes).

**Choosing your flagship.** The four flagships sit side by side as big side-on pictures, with their starting upgrade drawn on. Each has a name and one line on how it plays. The Gunboat gets a "Good first ship" ribbon.

## End of the game

The final scoreboard has the fleets sailing into port in finishing order. Then come the awards:

- **Admiral:** the winner.
- **Privateer:** most rubies taken from rivals.
- **Quartermaster:** most rubies brought home.
- **Sharpshooter:** most hits.
- **Harbor master:** most outposts.
- **Silent service:** most hits by submarines.
- **Comeback:** biggest climb in the last three rounds.
- **Iron hull:** took the most hits and kept fighting.

A rubies-by-round chart shows how the game swung, and a **Rematch** button starts the next one.

## What to build first

We have about six days. Build in this order, and test each step on a real iPhone and Android before moving on:

1. The split layout, the scoreboard strip, dragging to sail with the energy bar, the ship view and the Ready lever.
2. The crosshair, the enemy ship view, the repair wrench and Fix now.
3. The home port tray, the fleet dock and dragging vessels.
4. The upgrade paths.
5. The replay: sailing, shots, sinking, captures, skipping empty turns.
6. Territory colors, place names, reefs and bigger ships. Rubies: heaps on the islands and at the lighthouse, gems riding on loaded ships, the vault on the scoreboard, and gems changing hands in the replay.
7. Hidden submarines and ROVs, and the sonar rings.
8. Sound, vibration, the first-game pointing hand, the flagship picker and the end-of-game awards.
