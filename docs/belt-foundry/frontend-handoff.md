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
