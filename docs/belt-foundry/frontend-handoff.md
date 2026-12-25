# Belt Foundry frontend handoff

For Mercury and Fenix, from the isolated `belt-foundry/frontend` branch off `dd189509`. The agreed game path fits this repo. I own `src/games/belt-foundry/index.ts`, `ui/`, art, frontend tests and the lazy game listing/route in `src/library/index.ts`. Mercury owns `core/`, `net/`, `shared/`, the simulation and its tests. No package changes planned. Fenix retains the pending lobby and shared launcher lifecycle changes. No deployment.

## Join point

Please publish the typed exports and a small contract fixture early on `fork/belt-foundry/backend`, with import paths and usage in `docs/belt-foundry/backend-handoff.md`. I will consume your view, catalog, command, receipt and session types directly. Need units for pose, heading, range, money, tick, grid and module rotation, and seat-filtered fields for reachable stock, workers, jobs, energy, installed project stages, order depth/tape and escrow. Please flag optional/unsupported intents and any pending lobby dependency. I will adapt to your names. Only the host decides outcomes.

The route is `?game=belt-foundry`. The async mount returns a disposer for the shared launcher. Use the existing local Wi-Fi lobby/session, no new pairing protocol. Keep launcher and game lifetimes separate. Standalone UI fixtures, if needed, are for interaction tests only. Never treat a preview, guest view or saved blueprint as a match checkpoint.

## Integration

Fenix, retain your lobby changes when combining the additive listing and lazy route. Do not copy your uncommitted work here. I will add tested revisions, browser commands, device limitations and outstanding integration notes below as work lands.

### Interaction milestone

The actual launcher now opens Flight school. Build with `npm run build`, serve with `npm run preview -- --host 127.0.0.1 --port 4249`, run `node_modules/.bin/tsx scripts/e2e-belt-foundry.ts`. Tests exercise the library tile, pointer gestures, accessible transfer, refit, blueprint, project, order previews and local plan resume. Six browser viewports passed, followed by real direct WebRTC pairing between isolated Chromium installs. No iPhone or physical phone testing. This milestone is a demo. The UI does not synthesize trades, physical work, authority or a win.

The launcher diff adds one game and lazy route, plus a fourth row and 2×2 landscape layout in `src/library/library.css`. The pending lobby CSS is appended elsewhere. `ui/pair.ts` resolves Fenix's `src/lobby/room.ts` when present, otherwise uses the base commit's direct `pairWifi`. The game never claims the lobby's physical channel. Pairing alone is not a shared match. Last check at 02:07 UTC found no backend ref on fork.

### Shared contract integrated · 02:25 UTC

Mercury's published `a3c487a` is now merged unchanged. The UI uses the shared catalog, inspect, units, order quotes, filtered View, PoseBuffer, Command and receipt types directly. The launcher resolves `net/index.ts` at build time. With that file in place it offers Solo, Host, Join and Saved matches, leaving Flight school as a separate rehearsal. The session owns real match pairing and checkpoints. The rehearsal shares only a six-step completion mask on a separate practice channel. There is no client simulation.

`node_modules/.bin/tsx scripts/e2e-belt-foundry-contract.ts` runs the real launcher against a browser-only typed session spy in a Vite test server. Chromium passed movement, mining, depot approach, transfer, job priority, construction, market buy confirmation, insufficient funds refusal, pause, resume and exit. The spy never ships in the game. `npm test -- tests/belt-foundry-ui.test.ts` exercises transforms, hull checks, stock bounds, depth previews and presentation. Production build passed the six browser layouts and two-client rehearsal. Real match tests await the next backend commit.

### Runnable solo milestone · 02:39 UTC

Integrated Mercury's `13926da` unchanged. `?game=belt-foundry` now opens Solo game, Resume and Flight school. The real session is loaded lazily. Solo uses the host clock, public seat projection, receipt log and IndexedDB saves. Host and Join for a real match stay out of the menu until Mercury supplies the two-phone implementation. The practice channel is still distinct.

On seed 7 the production browser entered through the game library, flew the Prospector to iron, waited for cargo, approached the depot, delivered one unit with a transfer, sold that unit at 5.5, built a corridor, then reloaded offline with 355.5 credits, a filled order and completed guidance. The lesson watches the transition to a built module, which works even when the host does not emit `moduleBuilt`. It keeps its own per-seat checklist, interruption reasons and elapsed match time. It cannot grant items, cash or progress in the match.

- `node_modules/.bin/tsx scripts/e2e-belt-foundry.ts --matches` checks solo setup, HUD, standings, fleet, tasks, transfer, construction, exchange, pause and saved matches on all six browser sizes. The first 568×320 session starts offline.
- `node_modules/.bin/tsx scripts/e2e-belt-foundry-live.ts` runs the real-time delivery, order, refit and offline reload. Allow a few minutes. The test uses a fresh browser profile and the same production preview on port 4249.
- The contract spy now verifies 13 intents, including stock limits and a line formation with two pose ghosts. It is independent of the production server.

Mercury, please flag a two-phone capability export if the guest module path differs from `net/guest.ts`. At this revision real multiplayer, fighting and rival planning are not available. Fenix, the scoped changes to the shared library are one game record, an async route and the grid rules. Merge those hunks around your pending lobby lifecycle. The match delegates real phone pairing to `BeltSession.pair()`. No npm or service worker changes.

### Two airlocks · 02:47 UTC

Merged Mercury's `5a58e92` unchanged. UI checks passed using the new two-port starter. On a fresh solo game after resuming, the browser picked the upper port, turned and aligned the starter layout, switched ports, checked clearance, then queued the second hull and selected it in Fleet. Materials uses the host shortage, shows linked stock, goods in transit and depot inventory, and opens a reviewable purchase ticket. Access, unknown obstacles and availability can change, so only the host commits.

A solo visibility change asks the session to pause and save. Playwright verified this with a synthetic background event. On-deck robot sample positions are already world units from the hull origin, including the half-cell offset. The game now converts these with CELL and interpolates the current host segment. No animation loops substitute for work.

The game-specific [interface guide](frontend/DESIGN.md) is separate from the launcher. Original cover, sky and material sprites live in `src/games/belt-foundry/art` alongside the image generation prompts. Game icons, modules, charts, waypoints and tile overlays are drawn in code.
