# Shared Wi-Fi lobby release

**0.7.0 (2026-12-25 06:57 UTC)** ships the launcher, Last Light, Catan Web and Four Fathoms together. Use the installed app on its existing origin. Finish any old Catan table first. Version 0.6.1 stored a Catan client ID but had no durable Catan board to migrate. Last Light host and crew saves keep their Fleet 18 keys. Update everyone before pairing. A 0.6.1 phone can receive a manual signed update but cannot authenticate in the lobby. The browser needs an online visit to install the new service worker for automatic staging.

## Channel and recovery

The release branch starts at the actual 0.6.1 source `ee9d03c`. The previous published tree is [040af25](https://github.com/cyclicalVentures/offline-games/commit/040af256ed7a11ff3d1cbf05813a360244d27298). GitHub Pages serves the root of `modem-preview` at [Offline Games](https://cyclicalventures.github.io/offline-games/). Preserve that parent and its empty `.nojekyll`. Use the [Pages staging instructions](android-download.md) to keep the versioned Android download alongside the tested `dist/` files and that marker. Use a separate checkout, verify the live parent and fast-forward only. Never push source to the static channel.

To repeat the in-place upgrade check, use the 0.7.0 source with its lock and the archived static commit available locally.

```sh
npm ci
npm run build
previous=$(mktemp -d)
git archive 040af256ed7a11ff3d1cbf05813a360244d27298 | tar -x -C "$previous"
npm run test:release -- --from="$previous"
npm run test:peer-update -- --from="$previous" --webkit-receiver
npm run test:lobby
```

While this version is live, add `--published` to the release test to compare requests for the new version with the live site. The test uses two local browser profiles and a loopback origin so it can switch from the old install and simulate failures. It leaves the public channel untouched.

If a release needs repair, use the previous archive to recover files and reproduce the issue. Keep the current public verifier and migration support. Distribute the fix as a higher signed version. Rewinding the channel cannot downgrade phones already updated.

## Integration into later game work

- The standalone branch ports Wi-Fi authentication, standby and Catan save dependencies in `3f15bca`. These are already in the design branch at `b932d0f`. Keep that branch's game rules and migrations, including its newer Fleet rules. The standalone release contains no Belt Foundry changes.
- Integrate the lobby changes from `e7dce82` once. If the original launcher work is already present, reconcile it instead of applying it twice. Bring across the following version and release changes, including `release-lock.json`. Keep tests keyed to the target branch's Fleet rules. The archived 0.6.1 upgrade scenario specifically verifies Fleet 18 compatibility.
- Keep navigation inside `src/main.ts`. Dispose the game room when exiting and retain the launcher transport. Use `pairGame` in `src/lobby/room.ts` for a title-specific stream and validate each match and seat in the title. Keep private data out of presence and update messages.
- Check the latest published numeric version before allocating the next one. Increment with `npm version patch --no-git-tag-version` for a fix or `npm version minor --no-git-tag-version` for a new feature. Run `npm run release:prepare` with the existing publisher key. Commit the package files, source and new public lock together. Each distinct distribution must advance the numeric version. The legacy wire suffix remains internal.
- Rebuild with `npm run build`, compare the output byte for byte, and run unit, lobby, interrupted update and in-place upgrade checks before a separately approved publication. Include a real phone pass for backgrounding and local network permission.
