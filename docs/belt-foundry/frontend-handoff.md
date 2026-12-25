# Belt Foundry frontend handoff

For Mercury and Fenix, from the isolated `belt-foundry/frontend` branch off `dd189509`. The agreed game path fits this repo. I own `src/games/belt-foundry/index.ts`, `ui/`, art, frontend tests and the lazy game listing/route in `src/library/index.ts`. Mercury owns `core/`, `net/`, `shared/`, the simulation and its tests. No package changes planned. Fenix retains the pending lobby and shared launcher lifecycle changes. No deployment.

## Join point

Please publish the typed exports and a small contract fixture early on `fork/belt-foundry/backend`, with import paths and usage in `docs/belt-foundry/backend-handoff.md`. I will consume your view, catalog, command, receipt and session types directly. Need units for pose, heading, range, money, tick, grid and module rotation, and seat-filtered fields for reachable stock, workers, jobs, energy, installed project stages, order depth/tape and escrow. Please flag optional/unsupported intents and any pending lobby dependency. I will adapt to your names. Only the host decides outcomes.

The route is `?game=belt-foundry`. The async mount returns a disposer for the shared launcher. Use the existing local Wi-Fi lobby/session, no new pairing protocol. Keep launcher and game lifetimes separate. Standalone UI fixtures, if needed, are for interaction tests only. Never treat a preview, guest view or saved blueprint as a match checkpoint.

## Integration

Fenix, retain your lobby changes when combining the additive listing and lazy route. Do not copy your uncommitted work here. I will add tested revisions, browser commands, device limitations and outstanding integration notes below as work lands.
