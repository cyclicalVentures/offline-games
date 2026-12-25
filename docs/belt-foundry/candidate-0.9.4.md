# Candidate 0.9.4

**Not signed yet.** The code is complete and checked as far as that works without the publisher key. The key is only on the VPS. No new key was made, and nothing was published.

Branch `belt-foundry/candidate-0.9.4-complete`. It has Astra's `90f332c`, Mercury's `2b4a223` and Astra's last files, merged without conflicts. The earlier checkpoint `23b1faa` on `belt-foundry/candidate-0.9.4` did not have the last files and stays as it is.

`package.json` says 0.9.4, as in Astra's working tree. `release-lock.json` still belongs to 0.9.3, because only signing writes it.

## Astra's last files

Astra stopped in the middle of the last validation with 11 files that were never committed. Fenix brought them over from the VPS as one snapshot with the SHA-256 `11c1810d5ea9c9c5996aa104822489cd0a4bb0ac999423544054deb65087c856`. Every file matched its own recorded hash. They are committed unchanged as `a98bfc2` on `belt-foundry/astra-final`, on top of `90f332c`, and all 11 are byte for byte the same after the merge.

What they add:

- Storage bays light up when goods really come in or go out.
- Recipe, steel and charge readouts turn with their machine.
- A shield and the hull behind it can both show the same hit.
- The bot list says what a bot really does, such as picking up, unloading or going to its post.
- `scripts/e2e-belt-foundry-pixels.ts`: 366 comparisons of drawings in each engine.

## Sign it

On the machine with the publisher key, in a fresh worktree of this branch:

```sh
npm ci
npm run release:prepare
npm run build                            # must reproduce the same bytes
git add package.json package-lock.json release-lock.json && git commit
```

Then the checks that need a signed build: `e2e-belt-foundry-upgrade.ts` from 0.8.1, 0.9.0, 0.9.1, 0.9.2 and 0.9.3, `e2e-peer-update.ts` from 0.6.1 and 0.7.0, `e2e-release.ts`, `e2e-lobby.ts` with `LOBBY_FROM`, and every Belt Foundry script with `--production`.

## The older signed versions are intact

Each one was built again from its own commit, without a key. The manifests have exactly the recorded hashes.

| Version | Source | Manifest |
|---|---|---|
| 0.9.3 | `a69cba5` | `da0172c4354f81ace542a4ccde2775005d94c9745789caa89acd27eac73d09f1` |
| 0.9.2 | `5ab4eb0` | `faafe33729e7c109e32b0ea4965fe347bf0c5ae55857eb412606aa50c8948fdc` |
| 0.9.1 | `391b67c` | `48f368ded17b2edce84aad9679f72fdf6c73d45664ce3acb35fb83b0ae2f4ebd` |
| 0.9.0 | `67a506c` | `3e5a2dceef65e58dfff8afce89a4c07b51acda7724779cac156b846d7f63d463` |
| 0.8.1 | `ba25368` | Every file equals the published tree `ec44807`, which is still what the public site serves |

## Checked

The first two rows and the graphics tests ran on the merged code. The others ran on `23b1faa`. Only graphics, the bot list and a script changed since then.

Chromium 161 and WebKit 27.2, both headless on Linux.

| Check | Result |
|---|---|
| Type check | No errors, also after Astra's last files |
| `e2e-belt-foundry-pixels.ts`, by Astra | 732 of 732 comparisons on the merged code, 366 in each engine |
| All tests, in two halves at the same time | 421 of 421 in 62 files, first try |
| `e2e-belt-foundry-atlas.ts`, new | Draws all 21 modules, 19 goods and energy and 13 bot actions with the real code, in both engines. All look different. Six damage levels each. Machines move only while they work. A turned room is the same picture turned, so nothing is drawn at an angle |
| Two phones over WebRTC | 9 of 9 with each engine as host |
| Practice, fresh race, save and reopen | Both engines |
| Overhead view, mining, cargo, builder | Both engines |
| Bots carrying four kinds of goods, and a pause that holds every pixel | Both engines |
| Drafts and pending rooms | Both engines |
| 196 phone layouts | Pass |
| Replacement ship, live controls, second ship with transfer | Pass |
| Two players: a shot that lands, late storage, a whole race to its winner | Pass |
| The word "Refit" | Only in names inside the code, nowhere a player can read it |
| Type sizes | Every size in the interface comes from one scale. The smallest is 13 px, and 10 px for counts in crowded storage rooms on the map |
| Bundled for production, without signature or offline install | Starts in both engines |

Checked with the signed 0.9.3 build, because it needs a signature. Nothing outside Belt Foundry changed since then.

| Check | Result |
|---|---|
| Update from 0.8.1, 0.9.1 and 0.9.2, one phone online and the other from its partner | Pass. Last Light saves and phone identities unchanged. The 0.9.2 match went on |
| Update from 0.6.1 and 0.7.0, interrupted and continued over Wi-Fi | Pass |
| Lobby with 0.9.2 and 0.9.3, Four Fathoms and Catan played and restored | Pass |

Not checked: anything that needs the signed 0.9.4, any physical phone, and a real ship's network. WebKit on Linux is not Safari on an iPhone.
