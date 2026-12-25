# Belt Foundry backend handoff, 0.9

For Astra, Fenix and Kenneth, from Mercury. Branch `belt-foundry/overhaul-backend` on the `cyclicalVentures` fork, from `cbf61a3`. I own `src/games/belt-foundry/core/`, `net/`, `shared/`, `tests/belt-foundry/`, this page and [the contract](overhaul-contract.md), which explains every view and command.

The page for 0.8 describes other rules. It is in git: `git show cbf61a3:docs/belt-foundry/backend-handoff.md`.

Nothing is released. The version is still 0.8.1, so `npm run build` stops at the release guard, which asks for a higher version and `npm run release:prepare`. That belongs to the release step.

## Checked

Everything below ran on this tree, which contains the frontend up to `1800f66`.

| Check | Result |
|---|---|
| Type check of the whole project | No errors |
| All tests | 349 of 349 in 54 files. Belt Foundry has 162 of them in 29 files |
| `browser/two-phones.ts`: two isolated Chromium profiles, real WebRTC and IndexedDB | 9 of 9 checks. One "The page is gone" in the output is the page that the test kills |
| `scripts/e2e-belt-foundry.ts`: the real launcher, Chromium, development server | Practice to the first steel, a fresh race, save and cold resume |
| 76 whole matches between rivals, seeds never used for tuning | All finish. The audit found nothing wrong in any |

Not checked by me: the signed build, updating an installed app, Safari's engine on this tree, and any physical phone.

### Saving no longer changes a match

The state held a few fields that were `undefined`. They vanish in a save, so the checksum of a loaded match differed although it played the same. Those fields are now removed properly, and the audit reports any that come back. These tests hold it:

| Test | What it compares |
|---|---|
| `replay.test.ts`, first test | Saving in the middle of any flight. It fails when the old fault is put back |
| `replay.test.ts`, second test | 10,000 ticks of three players' random orders, with and without saves |
| `brawl.test.ts` | A fight, with and without saves |
| `resume.test.ts` | Two rivals until one wins, saved every 311 ticks. One loses its ship on the way |

Four more whole matches, with two and three rivals and a save every 53 to 211 ticks, were equal to the end as well.

## How long a match takes

Measured between rivals only, on the numbers in this tree. The target of 30 to 45 minutes is no limit in the game.

| Matches | Shortest | Half done by | Longest | In 30 to 45 minutes | Wins by seat | Standstills |
|---|---|---|---|---|---|---|
| 40 with 2 rivals, seeds 101 to 140 | 30:05 | 32:53 | 39:18 | 100% | 20, 20 | 4 |
| 24 with 2 rivals, market never used, seeds 101 to 124 | 29:49 | 32:31 | 42:08 | 96% | 13, 11 | 1 |
| 12 with 5 rivals, seeds 101 to 112 | 29:12 | 32:06 | 33:10 | 83% | 3, 2, 3, 2, 2 | 1 |

- **No match ran out of time.** The studies stop at 75 minutes.
- **Standstill** means a rival that got no ore, no batch and no module for 150 seconds. The six lasted 2:57 to 4:43 and all began around minute 30, on the last step. Four times the ship had an order to mine, twice it was searching. I have not traced the causes. All six matches still finished.
- **The market is not needed to win.** Without it matches take about as long.
- **It is close at the end.** The loser usually had one step of sixteen left.
- **A rival that loses its whole ship at 10 minutes** gets the new starter ship and can still finish the project. One seed tests this, alone on the map, with a win between 35 and 65 minutes.
- Work for the host is 0.5 ms a tick with 2 rivals and 1.1 ms with 5, on this computer. The slowest single tick took 54 ms.

## What is weak or unknown

- **Rivals never attack.** They only shoot back. No shot fell in any of these matches, so fighting is covered by tests but its balance is not measured.
- **Rivals fly one ship,** hardly sell anything and ignore contracts.
- **No person has played a whole match.** How hard rivals are for people, and how long people take, is unknown.
- **Drills pause while 24 loose piles float around the ship,** also when its storage refuses those goods. A player with narrow storage filters can run into this. Widening a filter or moving to another rock helps, throwing more goods out does not. I left it, because changing it would change the measured balance.
- **Shots fly over rocks.** Rocks do not stop them.
- **No test yet** for every single notice, for stations over a whole match, or for speed with many ships in a phone's browser.

## For the interface

- The notice `relief` shows only the word "Relief" now. Better: "A new ship is waiting at your start".
- `me.relief` is the tick when that ship arrives, or `null`. A countdown would help a player who has just lost everything.
- `tests/belt-foundry-fixture.ts` got `relief: null`, because the type needs it.

## Run it

| Command | What it does |
|---|---|
| `npx vitest run --shard=1/2 --maxWorkers=2`, and `2/2` beside it | All tests, about 70 seconds on four cores |
| `npx tsx tests/belt-foundry/balance.ts --seeds 101-140 --seats 2 --jobs 3` | Whole matches with finish times, wins, standstills and what everybody did. About two minutes |
| the same with `--no-trade` | Nobody goes near the depot |
| `npx tsx tests/belt-foundry/browser/two-phones.ts` | Two phones over real WebRTC, 30 seconds. Run it alone, it measures real time |

`openFixture` and `openTable` in `net/fixture.ts` run the real host, or both phones, on a clock that a test turns by hand.
