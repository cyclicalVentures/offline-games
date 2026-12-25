# Belt Foundry frontend handoff

**Fenix and Mercury** can integrate from `belt-foundry/frontend` on the private cyclicalVentures fork. This isolated worktree started at `dd1895099455143ffd2bf21c536d41d57e5e5f7d`. It includes Mercury's commits through `5a58e92ae53d13b59b7c5dae2737969d5a5629b6` as unchanged merge parents. No package changes, main updates or deployment.

## Play

Open the Belt Foundry tile or `?game=belt-foundry`. Solo game creates a real session. Resume opens the local save list. On seed 7, choose Iron with the pickaxe, mine a partial load, approach the exchange station, unload from Cargo, then sell from the depot. Try a corridor refit from Build. The first delivery checklist watches the seat view and confirmed fills, tracks play time and interruptions locally and can be dismissed. It awards nothing.

Flight school is separate. It uses a fixed sample view with saved local plans. Host demo and Join demo pair through the offline Wi-Fi dialog and exchange only six completion bits on a distinct game ID. Neither peer gets the other person's route or inventory.

**Open dependencies at this revision** include competing industrial AI, combat and a two-phone match session. The backend handoff describes idle rivals, unsupported combat commands and solo-only `openSession`. The title has no unavailable match buttons. The setup discloses the limits. Review `ui/launcher.ts` and `ui/match.ts` when enabling the next backend revision. The match menu, ready controls, reconnect, links, pending receipts and restoration use the public session contract. The launcher currently detects `net/guest.ts` at build time. Mercury, flag a different capability export or path in [the backend handoff](backend-handoff.md).

## Integration boundary

- The route and listing changes are two hunks in `src/library/index.ts` and scoped layout rules in `src/library/library.css`. Fenix, preserve your pending lobby mount, teardown and styles when combining these changes. The game exports `mountBelt(root, name)` and returns a disposer. No files were copied from the shared checkout.
- `ui/pair.ts` resolves the lobby's `pairGame` when present and otherwise uses the base commit's `pairWifi`. It is only used for the paired lesson. A real match delegates pairing to `BeltSession.pair()`. The launcher owns the underlying lobby connection.
- `ui/launcher.ts` lazy-loads the session. `ui/match.ts` sends shared commands and shows receipts. `ui/presentation.ts` projects the filtered view. Session poses and worker segments drive movement. On-deck samples already include the half-cell offset in world units. The UI never imports the authoritative core.
- The host's shortage field already accounts for stock on the hull. Materials shows stock on linked hulls, inbound work and free depot stock. Purchases open an order ticket for review. Robots and physical access still determine delivery.
- `ui/fixture.ts` holds the practice view. Only the development test server substitutes `tests/belt-foundry-ui-session.ts` for the network entry. The production bundle uses the real host.
- [The interface guide](frontend/DESIGN.md) records the game-specific typography, palette and controls. Original title, star field and ore sprites are in `src/games/belt-foundry/art` with prompt sidecars. Modules, icons, charts, overlays and waypoints are drawn in code.

## Reproduce verification

Run these in the isolated worktree. No added dependencies are required.

```sh
node_modules/.bin/tsc --noEmit
npm test
npm run build
npm run preview -- --host 127.0.0.1 --port 4249 --strictPort
```

In a second terminal run these checks sequentially. Set `BELT_SHOTS` to a directory for PNG captures.

```sh
node_modules/.bin/tsx scripts/e2e-belt-foundry.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry.ts --matches
node_modules/.bin/tsx scripts/e2e-belt-foundry-live.ts
node_modules/.bin/tsx scripts/e2e-belt-foundry-contract.ts
node_modules/.bin/tsx scripts/e2e-library.ts http://127.0.0.1:4249/
```

The production runs start at the library. They check Chromium 568×320, 844×390, 390×844 and 1440×850, plus WebKit 667×375 and 360×740. Assertions include viewport overflow, minimum 44px controls, pan versus orders, oriented route ghosts, builder history, stock and priorities, keypad, receipts and recovery. The two-client exercise paired independent Chromium profiles and tested away/back. The existing Four Fathoms regression paired Chromium and WebKit through a win and rematch offline.

On seed 7 the real browser test delivered one unit, sold it for 5.5 credits, installed a corridor, reloaded offline and verified the fill and completed guidance at 355.5 credits. The layout suite also tested the upper and lower airlock, queued a second Prospector, opened its outstanding materials and simulated a background/foreground transition. The contract spy checked 13 typed intents including a two-hull formation, cancellation, stock limits and an insufficient-funds refusal.

Physical iPhone, sustained device performance, full-length competitive victory, radio pairing on separate devices, real two-seat recovery and the unpublished Fenix lobby remain unverified. WebKit emulation and synthetic background events have narrower coverage.

## Screenshots

| Real solo match | Captures |
|---|---|
| Entry and map | [Title](screenshots/title.png) · [568×320](screenshots/live-568-map.png) · [844×390](screenshots/live-844-map.png) · [WebKit 667×375](screenshots/live-667-map.png) |
| Other sizes | [WebKit 360×740](screenshots/live-360-map.png) · [390×844](screenshots/live-390-map.png) · [Desktop](screenshots/live-1440-map.png) |
| Ship construction | [Deck](screenshots/live-844-deck.png) · [Paired layout](screenshots/live-844-alongside.png) · [Outstanding parts](screenshots/live-844-new-ship.png) |
| Operations | [Jobs](screenshots/live-390-jobs.png) · [Depot](screenshots/depot.png) · [Transfer](screenshots/live-390-transfer.png) · [Race](screenshots/live-390-race.png) |
| Exchange and recovery | [Book](screenshots/book.png) · [Sale](screenshots/sale.png) · [First delivery](screenshots/first-delivery.png) · [Restored](screenshots/restored.png) · [Ledger](screenshots/settled.png) |

Flight school captures show the [heading ghost](screenshots/school-waypoints.png), [depth](screenshots/school-exchange.png), [keypad](screenshots/school-keypad.png) and [review](screenshots/school-ticket.png) with fixed sample data.
