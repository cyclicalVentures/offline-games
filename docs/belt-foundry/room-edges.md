# Rooms, doors and stores

Kenneth's notes on 0.10.0: room boundaries are hard to see, so are doors, and so is the floor bots can walk on. Storage rooms look like a wide empty hall with goods along the edge, and their counts are too loud.

This only changes the drawing. Rules, walking, storage slots and capacity are as before.

![The same ship before and after](screenshots/room-edges/rooms.png)

## Walls and doors

Every edge between two modules has a dark wall. It opens in two cases:

- Two corridors side by side have no wall at all, so a hall is one floor.
- A door is a gap 0.6 cells wide. Everything about it runs along the wall: a sill as wide as the wall, a thin dark line on both faces and one bright threshold in the middle. A door in a part that is cut off has a grey threshold. A module that is served from outside has a closed hatch in the wall: a dark plate with one yellow bar.

Kenneth on 0.10.0: "Need to be able to distinguish modules better like in cosmoteer. And doorways should be collinear to the wall not perpendicular. Like cosmoteer." The first version of these walls still had a bright mark at each end of a door, across the wall. Those marks are gone. Left is that version, right the present one, near and at the usual distance:

![Doors along the wall and darker stores, before and after](screenshots/room-edges/doors.png)

Bots cross at the middle of an edge. Along 209 different walks with 1,132 crossings they never came more than 0.28 cells to the side of it, so they stay inside the gap.

A room along a hall joins it on every cell, so it has a door on every cell. That is how the game works, not decoration.

Where it comes from: `doorsOf` in `shared/layout.ts` lists every join, and bots walk by the same list. `ui/partitions.ts` turns it into walls and gaps, `ui/hull-skin.ts` draws them. There is one drawing for the builder, the live game, new ships before they are placed and rival ships.

The hull and its bright edge are as they were. Corridors are lighter than rooms. Storage rooms have a floor of their own, darker than every way to walk along, so each reads as one shape and its goods stand out. Floor that nobody can walk to from the bunks is dark.

| Pixels per cell | What shows |
| --- | --- |
| under 3 | nothing inside |
| 3 to 6 | walls, thinner as the ship gets smaller |
| from 6 | dark floor in parts that are cut off |
| from 8 | sills, thresholds, hatches with their yellow bar |
| from 16 | a light edge along the walls, the dark lines on both faces of a door |

Walls are 0.2 cells wide and at least 1.4 pixels from 7 pixels per cell on.

Contrast of the wall against the floor beside it:

| Floor | Bot paths off | Bot paths on, wall tinted too |
| --- | --- | --- |
| corridor | 7.2 : 1 | 4.1 : 1 |
| room | 5.6 : 1 | 3.4 : 1 |
| selected room | 8.7 : 1 | |
| storage room | 3.2 : 1 | |

The goal was 3 : 1. These are worked out from the colors. In between two plates of armor the wall is seen against the plates, whose base is as dark as 2.0 : 1. The light edge beside the wall helps from 16 pixels on.

## Bot paths

Off until switched on. The switch is a button beside the parts button in the builder, and the first row in Systems in the live game. There is one switch for both, and the device remembers it.

- Blue with a solid line: bots walk here.
- Dark with stripes and a broken line: cut off. The pattern tells it apart without color.

In the live game it is on the selected ship only. In the builder it follows a part while it is dragged, even when the ship cannot be built like that. `ui/paths.ts` draws it from the same areas as above.

![Bot paths in the builder](screenshots/room-edges/builder-paths.png)

In this picture the reactor has a red outline although bots get to it through the hall. The outline comes from the layout check and is wrong. The blue is right. See the last section.

![A small phone, before, after and with bot paths](screenshots/room-edges/phone.png)

## Storage rooms

The twelve slots now fill the room from wall to wall. Each has its own bay round the spot where bots pick up and put down.

- One piece for every five units, which is one bot load, so a stack of 20 has four pieces. An empty slot is only a faint mark on the floor. The plate under a full stack is darker.
- Goods first, counts second: 10 pixels, a little see-through, and only from 38 pixels per cell on. Goods are drawn from 10 pixels per cell on. Smaller than that, a bar in the color of the good is as long as the stack is high.
- Goods lie on the floor and bots walk over them, as they do in the simulation. Bots, signs and the short light on a changed stack are on top.
- What a rival has in store is not known, so those rooms only show the bays.
- Tap the room for the exact numbers.

`ui/stacks.ts` draws it from the slots the host sends.

![A bot puts wire down in a mixed store, above a full one](screenshots/room-edges/hauling.png)

## Checks

- `tests/belt-foundry/partitions.test.ts`: on 19 known hulls, 200 random ones and 200 drafts with overlapping parts, gaps are exactly the joins of the layout. Bots in three ships walk for 2,500 ticks and never cross a drawn wall. The areas and the tint are the same as what the walking code in `core/` reaches, cell by cell.
- `tests/belt-foundry/stacks.test.ts`: the drawn stacks are the slots of the view, for full, mixed, empty and turned rooms. Bots at work in a store are drawn exactly where the simulation has them. At least four in five of them stand at a slot, and the others were in the room already.
- `scripts/e2e-belt-foundry-rooms.ts`: plays both at 956 × 440 and 568 × 320 in Chromium and WebKit, takes pictures, drags a corridor with bot paths on, opens the game again to see that the switch is remembered, compares the numbers in the storage panel with the match, and waits for real bots at a store.
- No expectation in an older test had to change.
- The contrast of the storage floor is tested too. The drawing times below are from before the change of the doors and the storage floor. A door now takes fewer pieces than before.

## Drawing time

Six large ships on the screen at once, 0.10.0 against this, turn about, middle of seven runs. The first pair is the time in script, the second with the pixels read back. In milliseconds.

| Pixels per cell | Chromium, script | Chromium, with pixels | WebKit, script | WebKit, with pixels |
| --- | --- | --- | --- | --- |
| 8 | 2.9 → 2.7 | 33 → 32 | 7.8 → 6.2 | 107 → 126, see below |
| 15 | 14.4 → 11.2 | 89 → 70 | 38 → 19 | 300 → 176 |
| 24 | 10.6 → 8.6 | 27 → 23 | 21 → 15 | 173 → 130 |
| 41 | 4.4 → 3.3 | 7.7 → 6.8 | 9.0 → 6.0 | 70 → 72 |
| 74 | 3.8 → 3.1 | 5.6 → 4.7 | 9.8 → 5.6 | 66 → 62 |

- Three longer WebKit runs at 8 pixels gave 186 → 233, 254 → 211 and 173 → 175, so there is no clear difference at that size. The computer was busy with other work and WebKit draws without a graphics chip here. Only compare the two sides of an arrow.
- Bot paths on instead of off: at most 0.2 ms more script in Chromium and 1.4 ms in WebKit, up to 4 percent with pixels.
- `scripts/e2e-belt-foundry-profile.ts`, four runs each in a real match: both builds draw 30 frames a second in Chromium. The slow frames (95th percentile) take 1.2 → 2.2 ms in the first seconds after opening, then 1.1 → 1.2 ms near and 0.6 → 0.5 ms with the whole ship in view. Repeated once the page is warm, the first view gives 0.9 to 1.2 ms in both.

Walls, doors and areas are worked out once per layout and kept with the hull outline. The deck picture that was already kept for a ship at rest now includes the walls. Goods are drawn once per kind and size, then copied.

## Limits

- Nothing was tried on a real phone.
- At 568 × 320 the key to the bot paths covers a corner of the drawing in the builder. Touches go through it.
- On a large ship at 568 × 320 a cell is about 13 pixels, so a gap is about 8 pixels wide and its threshold a line of 1.3 pixels.
- Two faults in `shared/layout.ts`, left alone because it is shared with the simulation:
  - `inspect` says that bots cannot reach a machine when a room that is cut off also touches it and comes first in the list. The builder then outlines the machine in red.
  - A module at the right end of the grid (x = 31) counts as a neighbour of one at the left end (x = -32) a row further. Only a ship as wide as the whole grid can have that.
