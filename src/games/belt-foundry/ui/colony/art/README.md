# Belt Foundry Colony art

Astra art owns this directory, `tests/belt-foundry/colony/art-*` and `scripts/belt-colony-art*`. Astra UI owns the screens, atlas and machinery registrations, camera and hit tests. Mercury owns data adapters and integration. These drawings consume observations. They never advance the world.

## Mercury handoff at `3c807408`

The UI at `aa446ac` switches the placeholder imports to `colony/art/` in the UI and its two drawing tests. Keep the four workshop registrations and the existing stack and battery passes. These exports match the names and arguments of the stand-ins.

| Import | Use |
| --- | --- |
| `goods.ts` → `goods`, `glyphs.ts` → `glyphs.people` | Four supplies and the Living folder. |
| `rooms.ts` → `drawings`, `looks` | Eight rooms and four workshop looks. These and the preceding two files can load during atlas initialization. Use the individual files there to avoid import cycles. |
| `furnish.ts` → `furnish` | Takes ship-frame module coordinates and suits. Adds equipment and the moving lift after the existing stack pass. |
| `people.ts` → `drawPerson` | Accepts Mercury's Figure. Heading already includes the room angle. The two racket swings use the room clock. Private complaints require `own`. |
| `town.ts` → `townArt` | Accepts the town and then the clock. The small settlement crowd illustrates population and activity. Passengers in transit stay in the figure pass. |

The UI uses `drawColonySilhouette` below 6 px per cell in the same rotated top-left frame as the stamp. Keep the hull and its openings above all static art.

## Standalone drawing primitives

| Import from `./colony/art` in ui | Call site |
| --- | --- |
| `colonyGoods` | Spread the four 24-unit path tuples into the existing atlas goods table. The data-only import is `./colony/art/goods`. |
| `colonyDrawings` | Spread the twelve `(p: Shop) => void` functions into machinery drawings. Static empty decks, 100 units per cell. The import for stamps alone is `./colony/art/rooms`. |
| `isColonyRoom(type)`, `colonyRooms[type]`, `drawColonySilhouette(c, type, s)` | Room key guard and unrotated `[w, h, distantColour]`. Draw the silhouette below 6 px per cell, in the rotated room's top-left frame. |
| `drawColonyDetails(c, type, s, tick, room, turn = 0)` | After the static stamp, in the rotated room's **top-left** frame. CSS px per cell, interpolated game tick, owner module view, total angle of ship + room in radians. Includes the new storage stacks and lift. Leave walls, doors, damage, battery charge, energy bars and actual bots to the existing passes. |
| `drawColonist(c, x, y, s, tick, person, face?, turn = 0)` | On the person's actual path or spot in CSS px. `face` is local heading in radians from +X, `turn` the angle of the canvas for upright cues. Pass PersonView or StrangerView, never private data for rivals. Place diners facing up, sleepers to the right, players right, left, up, up in the room's local frame. |
| `drawColony(c, x, y, r, tick, town)` | At the colony station centre and radius in CSS px, with TownView. Mirror depotArt's caller. Continue painting real transfer bots and people separately. |

The integration catalogue at `579b592` specifies rotation zero as 8 across by 4 for recHall and 2 across by 1 for bathroom. Service, queue and lift locations are in those axes. `manifest.ts` lists the small read-only projections. Omit uncertain data. `suitsAway` is indexed by berth. `level` is the visible shelf from 0 to 4 when known. Advance animation with the game's interpolated tick, frozen on pause. No animation loop, network requests, CSS or fonts are installed by art.

## Visual checks

Run from the repository root with the project Playwright browsers installed.

```sh
node_modules/.bin/tsx scripts/belt-colony-art.ts --checks-only
BELT_SHOTS=/tmp/belt-colony-art node_modules/.bin/tsx scripts/belt-colony-art.ts
```

The full run captures 17 landscape views at 2× pixel density and prints timing percentiles. It uses the game's deck cache, hull, door and bot renderers. An isolated test page supplies fixtures for occupied rooms, the lift, passengers and settlement growth. On the signed base only, the test supplies the missing room dimensions in that page. When the integrated catalogue is available it checks the actual dimensions.

The pixel checks cover 12 near and 12 distant stamps, 30 poses or cues with a common appearance, 14 moving poses, four cargo marks and three town stages. They also check halted equipment, paused clocks, empty suit hooks, private complaints, and visibility of the lift queue lamps and five floor gauges beneath the bot pass.

### Headless Linux results from 27 December

The control draws the cached deck and 23 bots. Stress adds live room details and 122 people. Each run warms for 25 frames and samples 100. The table gives the median and 95th percentile in milliseconds. Draw time measures synchronous canvas calls. Frame intervals also reflect browser rasterization, presentation and scheduling.

| Engine and viewport | Resolution | Control frame interval | Stress frame interval | Stress draw time |
| --- | --- | --- | --- | --- |
| WebKit 27.2 at 844×390 | 2× | 94 / 178 | 126 / 156 | 8 / 23 |
| WebKit 27.2 at 844×390 | 1× | 39 / 51 | 49 / 58 | 6 / 7 |
| Chromium 161 at 640×360 | 2× | 16.7 / 16.8 | 18.6 / 23.3 | 2.6 / 4.7 |
| Chromium 161 at 640×360 | 1× | 16.7 / 16.8 | 16.7 / 16.8 | 2.2 / 3 |

The additional 2× stress run forces synchronous pixel readback. Its draw times were 101 / 112 ms in WebKit and 16.4 / 18.1 ms in Chromium. WebKit was slow even in the control. Check on physical devices with the game's adaptive canvas before drawing conclusions about device frame rates.

In an isolated copy with the UI caller patch at `aa446ac`, TypeScript and 102 UI and Colony tests passed. The original `scripts/e2e-belt-foundry-colony.ts` host checks passed at 844×390 in WebKit and 568×320 in Chromium for the map, settlement, 24 goods and 36 rooms. That host starts directly in Colony and has no live passengers. Boarding, occupied rooms from a live match and delivery still need a populated host.
