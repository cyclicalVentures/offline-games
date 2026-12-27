# Colony on the screens: who draws what, and where it is called

| Place | Owner | What |
| --- | --- | --- |
| `figures.ts` | Screens | Works out from the view who is seen where, facing where and doing what. No drawing, no rules of the game |
| `art/` | Astra (`belt-foundry/colony-art`) | The originals. They come with that branch |
| `placeholder/` | Nobody for long | Stand-ins, so that the game can be played and tested until the originals are joined up. Delete a file as soon as nothing imports it |

## What takes the place of what

The names on the right are those of the README in `art/` on `belt-foundry/colony-art` at `19436b4`. Swapping one is one import and one call.

| Placeholder | Called from | Original |
| --- | --- | --- |
| `goods.ts` `goods` | `atlas.ts`, the table of goods | `colonyGoods` |
| `rooms.ts` `drawings` | `machinery.ts`, drawings of rooms without a workshop look | `colonyDrawings` |
| `rooms.ts` `looks` | `workshops.ts`, looks of oxygen, greenhouse and dense storage | `colonyDrawings` too, these rooms then leave `workshops.ts` |
| `furnish.ts` `furnish` | `cutaway.ts` `readout`, once for each room of your own | `drawColonyDetails` |
| `people.ts` `drawPerson` | `belt.ts`, for `figures()`, `waitingAt()` | `drawColonist` |
| `town.ts` `townArt` | `belt.ts`, instead of `depotArt` at the station with `colony: true` | `drawColony` |
| `glyphs.ts` `glyphs.people` | `icons.ts`, the folder "Living" of the builder | none named yet |

## What the drawings get

- `Figure` in `figures.ts` has everything about one person: `x`, `y`, `face` and `lying` in cells of the ship, or in the world when
  `ship` is null. The room is already turned, so a person must not be turned with it again.
- `furnish(c, m, s, tick, suits)` draws in the box of the room as it lies on the ship. `suits` says for each bed whether its suit is out.
- `tick` is the smooth clock of the picture. It stands still when the match does. There are no animation loops of their own.
- 100 units a cell in every `Shop`. Places come from `shared/modules.ts`: `service.places`, `BED_SPOTS`, `CELL_SPOTS`, `LOCKER_SPOTS`, `LIFT_SPOTS`.

`rooms.ts`, `goods.ts` and `glyphs.ts` are read while `atlas.ts`, `icons.ts`, `machinery.ts` and `workshops.ts` are still loading. What takes their
place must not import those files, or `stacks.ts`. The bays of a store are in `ui/bays.ts` for that reason.

See all of it at once: `BELT_SHOTS=/tmp/colony npx tsx scripts/belt-foundry-colony-art.ts`.

## At the hand-over

This was seen to work in a colony match with the real host: the map with the town, the panel of the colony, the order book, inventory
and recipes with the goods of that match, all rooms in the builder with their folders and descriptions, and the end of the clock with
cash as the reason. The host does not send people yet, so those who wait, walk and cross in suits were seen only in tests and on the
sheet above, like the new storage rooms, the lift, and a town that has grown. Lists always come from
`goodsIn(view.mode)`, `buildableIn(view.mode)` and `foldersIn(mode)`. Looping over `GOODS` or `BUILDABLE` would show a warp match what it does not have.

Still to be made, by the lane of the screens:

1. The choice of mode and of 30, 40 or 50 minutes in `launcher.ts` and `index.ts`, only to be read by guests, and the mode on saved matches. Until
   then `colonyGame()` in `scripts/belt-foundry-play.ts` starts colony matches for the tests.
2. The clock at the top in place of `0/3`, and no "Race to a warp drive" or "How to win" of the other mode.
3. Health and happiness, needs, and how long air, food and water last. Only with beds aboard.
4. Resources as one page with Inventory, Transfer and Market. Passengers belong to Transfer: `board`, `disembark`, `rescue`. Buying and
   selling at the colony with `deal`, from `town.quotes`. "Transfer" in the bar of a ship still knows only depots and ships.
5. Panels of cabins, cafeterias, bathrooms and halls with beds, queue and wait, the lift, and `setFirst`.
6. What people aboard need as advice in the builder, and a warning for Blueprints of the other mode (`strangersIn`).
7. The rest of the results of a colony match, and "20 more minutes" for the host, `{ type: 'extend' }`. `view.result` goes back to null then, and
   `ended` in `bridge.ts` has to follow. The host cannot go on after the end yet, that is with the integration lane.
8. Words for the new codes of notices in `match.ts`.
9. The introduction, inside a running match. When `practice` is set, `mode` selects the solo Warp or Colony lesson.
10. Long names in the row under the drawing of the builder. "Advanced oxygen generator" and four others do not fit on screens up to 780 wide:
   `npx tsx scripts/e2e-belt-foundry-delete.ts --colony` lists them. Shorter names are for the integration lane to decide.
