## Catan Web source and integration

Offline Games pins the two browser files in `src/library/publisher.json`. They match the names in the publisher's [Pages entry point](https://sergeykrasilnikov1.github.io/catan-web/) and the verified local downloads. The [Pages deployment](https://api.github.com/repos/sergeykrasilnikov1/catan-web/deployments/8781182517) identifies [commit dda0565e2340a9facb0f4940c595f03cf7a09651](https://github.com/sergeykrasilnikov1/catan-web/tree/dda0565e2340a9facb0f4940c595f03cf7a09651), tree `7154f4518c1fd21ac91ed72f53f73be5fe81e9d9`. Its package reports 1.0.0. The [MIT license](https://github.com/sergeykrasilnikov1/catan-web/blob/dda0565e2340a9facb0f4940c595f03cf7a09651/LICENSE) credits Dillen Lim and matches `public/licenses/catan-web.txt` byte for byte. Keep this notice with any adapted source. The deployment ties the files to the commit. A reproducible local rebuild remains unverified.

The source entry points for integration are `src/store/gameStore.ts` for action dispatch and the private deck, `src/lib/game-logic/actions.ts` for the reducer, `src/lib/sanitize.ts` for player views, and `src/App.tsx` for the board and action controls. Keep the verified package, opaque frame, player identities, saved revisions and host receipts in Offline Games. A source build can expose a typed store, room and scenario interface at those entry points. The pinned build uses internal names for these bindings, so verify their mapping whenever its hash changes.

The publisher's manifest lists React 18, Zustand, Tailwind, Framer Motion, Lucide and PeerJS. The original [deployment workflow](https://github.com/sergeykrasilnikov1/catan-web/blob/dda0565e2340a9facb0f4940c595f03cf7a09651/.github/workflows/deploy.yml) uses Node 22. The publisher's lockfile includes install hooks for esbuild and fsevents. No upstream script, lifecycle hook or package install was run.

## Current migration

The [game store](https://github.com/sergeykrasilnikov1/catan-web/blob/dda0565e2340a9facb0f4940c595f03cf7a09651/src/store/gameStore.ts) and [room manager](https://github.com/sergeykrasilnikov1/catan-web/blob/dda0565e2340a9facb0f4940c595f03cf7a09651/src/lib/multiplayer/roomManager.ts) define the action path. Scenario tables use the publisher's Zustand store. The source adaptation in `scenarios/store.js` connects local dispatch and the host's bound guest callback to one reducer. It commits the board and private deck before sending views and resolves shared-phone handoffs. Guests use the original network dispatch. Classic retains the publisher's store actions.

The publisher still applies its hand filter. On both admission and play, the local-tabs transport removes the scenario's private random stream, chart and piles from the filtered message before it leaves the sandbox. The adapter adjusts public hand totals for City Watch. The desktop tests exercise the actual browser files. No save version, package digest, service worker or Wi-Fi protocol changes are required.

`scenarios/bindings.js` isolates the remaining pinned React root, target overlay and tile substitutions. It reads the publisher's component and base action bindings. In a reviewed source build, export those modules by name and give the board an optional tile renderer and interaction layer. Install the same store extension when creating a scenario room. Preserve the current host receipts and guest view checks. Verify the older digest and schema when adding a migration for any newly built package.

The scenario footer now uses the original [BuildMenu](https://github.com/sergeykrasilnikov1/catan-web/blob/dda0565e2340a9facb0f4940c595f03cf7a09651/src/components/game/BuildMenu.tsx), hand, trade, cards and dice. The [mobile player strip](https://github.com/sergeykrasilnikov1/catan-web/blob/dda0565e2340a9facb0f4940c595f03cf7a09651/src/components/game/MobileInfoDrawer.tsx) layout and the command bar are adapted to render scenario scores and route controls. Scenario setup and choices still have dedicated React views. The common outer lobby, status, save and recovery controls remain shared with Classic.

## Verified file hashes

| File | SHA-256 |
| --- | --- |
| index-Dm7YDaKw.js | 5817bf5d51ca5ed17226e9e7ef1fabd47ba9fb01d1e27e0e178d976ab0a1ee88 |
| index-Bb2TRFSc.css | cc9d84994118420b1c4f4a1ff2d81fcc163b5adb74763c458d7dd33e33094758 |
| LICENSE and public/licenses/catan-web.txt | a58688e97ba67845ec1a845029d59a3f3efae6c3fecbf4aad302501c4097135e |
