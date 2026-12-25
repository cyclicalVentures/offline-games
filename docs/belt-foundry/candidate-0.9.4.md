# Candidate 0.9.4

**Not signed yet.** The code is complete and checked as far as that works without the publisher key. The key is only on the VPS. No new key was made, and nothing was published.

Branch `belt-foundry/candidate-0.9.4`: Astra's `90f332c` and Mercury's `2b4a223` merged without conflicts, plus one new check and these pages. `package.json` and `release-lock.json` still say 0.9.3, because the version, the lock and the signature belong in one commit.

## Missing: Astra's uncommitted files

Astra stopped in the middle of the last validation. Only commits up to `90f332c` were pushed. **Work that was not committed on the VPS is not in this branch**, and Mercury has no access to that machine. These are the files that Kenneth or Fenix named, and what this branch has instead:

| File | Here |
|---|---|
| `ui/cutaway.ts` | As of `73f0764` |
| `ui/effects.ts` | As of `90f332c` |
| `ui/belt.ts` | As of `9a7505e` |
| `ui/inspection.ts` | As of `7af52a4`, unchanged since 0.9.2 |
| `scripts/e2e-belt-foundry-yard.ts` | As of `0e24be8` |
| `package.json` | Still 0.9.3. **If Astra already gave the number 0.9.4 to a signed build, take the next one** |
| `docs/belt-foundry/overhead-animation.md` | As of `227183e` |
| `tests/belt-foundry-overhead.test.ts` | As of `90f332c` |
| New scripts or tests that compare pixels | Not here at all |

Astra's 366 image comparisons and 87 tests ran on that tree, so they do not count for this branch.

To bring the files over without losing anything, on the VPS in Astra's working tree:

```sh
git switch -c belt-foundry/astra-uncommitted
git add -A && git status --short      # look first, no keys and no build output
git commit -m "Save the uncommitted 0.9.4 work as it was"
git push cv HEAD:belt-foundry/astra-uncommitted
```

## Sign it

On the machine with the publisher key, in a fresh worktree of this branch, after Astra's files are merged:

```sh
npm ci
npm version 0.9.4 --no-git-tag-version   # the next free number if 0.9.4 is taken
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

## Checked on this branch

Chromium 161 and WebKit 27.2, both headless on Linux.

| Check | Result |
|---|---|
| Type check | No errors |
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
