# Colony art for the Mercury renderer

Astra owns only this directory, `tests/belt-foundry/colony/art-*` and `scripts/belt-colony-art*`. Mercury owns the adapters, atlas and machinery registrations, screens, routing, camera, hit tests and all other UI files. The renderer consumes observations. It never advances the world. Keep the signed Warp drawing path as it is.

## Mercury handoff at `48d1784`

Switch the import prefix from `colony/placeholder/` to `colony/art/` in the UI and its two drawing tests. Keep all existing calls and the stack and battery passes. In particular, keep the four workshop registrations. The modules below match the names and arguments of the stand-ins.

| Import | Use |
| --- | --- |
| `goods.ts` → `goods`, `glyphs.ts` → `glyphs.people` | Four supplies and the Living folder. |
| `rooms.ts` → `drawings`, `looks` | Eight rooms and four workshop looks. These and the preceding two files can load during atlas initialization. Use the individual files there to avoid import cycles. |
| `furnish.ts` → `furnish` | Takes ship-frame module coordinates and suits. Adds equipment and the moving lift after the existing stack pass. |
| `people.ts` → `drawPerson` | Accepts Mercury's Figure. Heading already includes the room angle. The two racket swings use the room clock. Private complaints require `own`. |
| `town.ts` → `townArt` | Accepts the town and then the clock. The small settlement crowd illustrates population and activity. Passengers in transit stay in the figure pass. |

Mercury controls distant hull colours. To show individual silhouettes below 6 px per cell, the optional `drawColonySilhouette` hook uses the same unscaled room axes as the stamp. Keep the hull and its openings above all static art.

## Standalone drawing primitives

| Import from `./colony/art` in ui | Call site |
| --- | --- |
| `colonyGoods` | Spread the four 24-unit path tuples into the existing atlas goods table. The data-only import is `./colony/art/goods`. |
| `colonyDrawings` | Spread the twelve `(p: Shop) => void` functions into machinery drawings. Static empty decks, 100 units per cell. The import for stamps alone is `./colony/art/rooms`. |
| `isColonyRoom(type)`, `colonyRooms[type]`, `drawColonySilhouette(c, type, s)` | Room key guard and unrotated `[w, h, distantColour]`. Draw the silhouette below 6 px per cell, in the rotated room's top-left frame. |
| `drawColonyDetails(c, type, s, tick, room, turn = 0)` | After the static stamp, in the rotated room's **top-left** frame. CSS px per cell, interpolated game tick, owner module view, total angle of ship + room in radians. Includes the new storage stacks and lift. Leave walls, doors, damage, battery charge, energy bars and actual bots to the existing passes. |
| `drawColonist(c, x, y, s, tick, person, face = 0, turn = 0)` | On the person's actual path or spot in CSS px. `face` is local heading in radians from +X, `turn` the angle of the canvas for upright cues. Pass PersonView or StrangerView, never private data for rivals. Place diners facing up, sleepers to the right, players right, left, up, up in the room's local frame. |
| `drawColony(c, x, y, r, tick, town)` | At the colony station centre and radius in CSS px, with TownView. Mirror depotArt's caller. Continue painting real transfer bots and people separately. |

The integration catalogue at `579b592` specifies rotation zero as 8 across by 4 for recHall and 2 across by 1 for bathroom. Service, queue and lift locations are in those axes. `manifest.ts` lists the small read-only projections. Omit uncertain data. `suitsAway` is indexed by berth. `level` is the visible shelf from 0 to 4 when known. Advance animation with the game's interpolated tick, frozen on pause. No animation loop, network requests, CSS or fonts are installed by art.
