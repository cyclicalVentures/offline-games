# Attack orders apart from the route

An attack used to replace the route of the ship. Now the route waits, and Move steers the ship during the fight without dropping the target. It is the same in Warp and Colony, for every seat with a person. Rivals and pirates keep the plain orders.

Base: `9b38577af5cba2a7bb92ca24f2cdb8d80280ce31` (0.22.85, rules 35.69).

## Orders

Every order takes `ship`, and the host checks the seat and the ship.

| Order | What it does | Refused with |
|---|---|---|
| `attack` (as before) | Pauses the route and any running mining or freight job, keeps the module as target, starts the chase. During an attack it only changes the target. | as before |
| `move` during an attack | The ship flies to that pose, holds there and goes on firing at the target. The paused route stays. With `queue: true` the first pose takes over at once, and later ones follow it. | as before |
| `pursue` | Back to the chase. | `nothingToDo` (no attack, or it already chases), `noWeapon`, `noTarget`, and the flight reasons |
| `endAttack` | Drops the target. A chase stops. A pose the player chose is still flown to. The route stays paused. | `nothingToDo` |
| `resumeRoute` | Takes up the paused route and starts the paused jobs again. It replaces what the ship flies at that moment. | `attackOn` (new: "End the attack first."), `nothingToDo`, and the flight reasons |

Other orders:

- `mine` and `visitDepot` with `queue: true` during an attack go to the end of the paused route. Without it they end the attack and fly there at once, and the paused route stays. The same goes for `claim` and `rescue` when the ship has to fly for them.
- `undoWaypoint` takes back manual poses. During a chase it answers `emptyRoute`.
- `setStance` with `hold` ends the attack like `endAttack`.
- `stop` clears everything: target, poses and the paused route. **It is the only way to throw the paused route away, so End attack must send `endAttack` and not `stop`.**

## What the owner sees

`OwnShipView.combat`, typed as `CombatView` in `shared/combat.ts`. It is missing when there is nothing to say. Other seats never get it.

```ts
combat?: {
  attack?: { ship; module; helm: 'pursue' | 'manual'; visible: boolean; armed: boolean };
  paused?: { route: WaypointView[]; jobs: number[] };
  ended?: { why: 'destroyed' | 'lost'; ship; module; at: Tick };
}
```

`route` is still what the ship flies now: one `attack` waypoint during a chase, the poses during manual control, nothing while it holds.

| Show | When |
|---|---|
| Target marker | `combat.attack`. `aimedAt` in `ui/controls.ts` looks for an attack waypoint, which is not there during manual control. |
| Pursue | `attack.helm === 'manual'`, greyed when `!attack.armed` |
| End attack | `combat.attack` |
| Resume route | `combat.paused && !combat.attack`. `paused.route` can be empty when only jobs wait. |
| Paused route on the map | `combat.paused.route` |
| "Target destroyed" or "Target lost" | `combat.ended`. It stays until the next attack, flight order, Resume or Stop, also after a reload. Use `at` to fade it. |
| "Target out of sight" | `attack && !attack.visible` |

The notice `targetGone` comes once when a target is destroyed or lost, now also during manual control.

## Rules worth knowing

- Nothing starts by itself after an attack.
- A target out of sight is not lost yet. A chase goes to its last known place. It is lost once the company sees that place without it. The host never says what happened to it out of sight.
- When nothing aboard can harm the target any more, the chase stops and the target stays, with `armed: false`. Before, the order vanished.
- A new attack while an older route is still paused puts what the ship did in between in front of that route, up to 16 stops. Poses from a fight never get into it.
- A job that the player starts by hand during an attack waits for its end.
- End attack does not change the stance. `attack` still turns Hold into Defend, so guns can go on answering fire.

## Rules, saves and merging

- `RULES_VERSION` is 72 here, because 70 is for the split mining order and 71 for production. `CONTRACT` is 42. `SCHEMA` stays 35.
- Journals up to 71 replay under `withRoutes71`. After that `adoptAttacks` gives a running attack its new state, and what was queued behind it becomes the paused route.
- `goesBack` lists 35.69. **The merge has to add 35.70 and 35.71 there if a build with those numbers was ever saved.** Without that, such a save goes back to its last full copy.
- If the final number is not 72, change it in `shared/units.ts`, in the three lines of `net/authority.ts` that say 71 or 72, and in `auto-mine-saves.test.ts`.
- A 0.22.85 phone can still open a save from this version. It then ignores the paused route and a manual fight. Raise `SCHEMA` in the merge if it must refuse instead.
- Shared files with small changes: `automation-movement.ts` (one condition in `decide`), `purchases.ts` (one condition), `orders.ts`, `combat.ts`, `drill-attack.ts`, `seat.ts`, `state.ts`, `step.ts`, `debug/format.ts`, `authority.ts`, `commands.ts`, `receipts.ts`, `units.ts`, `view.ts`. The rest is in `core/engagement.ts` and `shared/combat.ts`.
