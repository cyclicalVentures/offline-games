# Belt Foundry backend handoff

For Astra, Fenix and Kenneth, from Mercury. I own `src/games/belt-foundry/core/`, `net/`, `shared/`, `tests/belt-foundry/`, this page, [the contract](overhaul-contract.md), which explains every view and command, and [what the screen may show](presentation-contract.md).

Nothing is released from here. Versions, signing and `npm run release:prepare` belong to the release step. The signed candidates 0.9.0 to 0.9.3 stay as they are.

## Newest: heavy modules, the parts tree, signs on rooms and bots that go at once

Branch `belt-foundry/heavy-and-tree` on the `cyclicalVentures` fork. It contains the whole 0.9.4 source from `belt-foundry/candidate-0.9.4-complete`, with Astra's last graphics changes, and everything here on top. It is not signed and not released. `package.json` says 0.10.0, because new modules are a new feature. No branch and no signed build used that number before. `release-lock.json` still belongs to 0.9.3, because only signing writes it. To sign it, follow [the steps for 0.9.4](candidate-0.9.4.md#sign-it) on this branch.

What was decided, all values and the open questions are in [decisions.md](decisions.md).

| Commit | What it does |
|---|---|
| `081f306`, `bdd9779` | A bot that is done gets its next job in the same tick |
| `b2e221c` | The complete 0.9.4 source merged in |
| `d5cebf4` | Light and heavy cannons, beams and shields, arcs drawn from the rules, the parts list as a file tree, signs on every room that lacks something |
| `20a268d` | An empty shield says so. The test of what the way to a shield does to a fight |
| `95f4a2b` | Taps in the parts list work in WebKit. Reasons are drawn once, not twice. Version 0.10.0 |

`CONTRACT` is 6, because views name the new modules, and `RULES_VERSION` is 14. A match saved by 0.9.2 to 0.9.4 goes on. Its cannons, beams and shields are the light ones, and a cannon now turns all the way round and reaches 45 cells, not 50.

What bots do between two jobs, old and new code on the same ships:

| | Small ship | Full ship | Four ships |
|---|---|---|---|
| Ticks a job waits for a free bot, before | 0.42 | 0.93 | 0.93 |
| After | 0.03 | 0.00 | 0.00 |
| Host work in a tick, before | 0.034 ms while quiet | 0.062 ms | 0.24 ms |
| After | 0.025 ms | 0.068 ms | about 0.35 ms |

A whole match with four rivals went from 0.90 to 0.93 ms a tick. A tick may take 100 ms. Measured with `tests/belt-foundry/crew-bench.ts` on this computer, not on a phone.

Matches between rivals, on the same seeds as before. The rules for light cannons changed, so fights go differently:

| Matches | Shortest | Half done by | Longest | In 30 to 45 minutes | Wins by seat | Standstills | With shots |
|---|---|---|---|---|---|---|---|
| 24 with 2 rivals, seeds 801 to 824 | 29:17 | 34:48 | 46:15 | 88% | 11, 13 | 1 | 13% |
| 8 with 4 rivals, seeds 701 to 708 | 30:29 | 34:16 | 35:35 | 100% | 2, 1, 2, 3 | 1 | 88%, before 50% |
| 12 with 2 rivals, market never used, seeds 701 to 712 | 30:13 | 31:48 | 36:06 | 100% | 5, 7 | 0 | none |

All 44 finish and the audit found nothing wrong. Eight matches with four rivals are too few to say if there really are more fights. Rivals build light guns only, so these matches say nothing about heavy ones.

**An old problem that is fixed here only.** In WebKit a tap on a part in the builder's list did nothing. "Use" on its info page worked. The untouched 0.9.4 source has it too, and the code was the same since 0.8. No check ever tapped a part in WebKit. If Safari on an iPhone does the same as this WebKit, 0.9.4 needs `manipulate.ts` from here before it goes to phones.

Checked on this branch:

| Check | Result |
|---|---|
| Type check | No errors |
| All tests | 454 of 454 in 66 files, in one go |
| Every Belt Foundry browser check, 29 runs, most of them in Chromium and WebKit | All pass on `95f4a2b`: practice, fresh race, save and reopen, builder, drafts, logistics, a replacement ship, 196 phone layouts, two players over WebRTC with a landed shot, and a whole race to its winner |
| `e2e-belt-foundry-pixels.ts`, by Astra | 732 of 732 on the complete 0.9.4. Here 810 of 810, because there are three more modules. One import changed, since the signs moved to `signs.ts` |
| `e2e-belt-foundry-atlas.ts` | 24 modules, 19 goods and energy and 13 bot actions, all told apart, in both engines |
| `e2e-belt-foundry-tree.ts`, new | The folders, every part reachable, touch sizes and no cut text on three phone sizes, a tap on every gun and shield, in both engines |
| `e2e-belt-foundry-shortage.ts`, new | On a phone every room that lacks something shows it at the zoom the game starts with, healthy rooms show nothing, and a tap on each of 6 and 18 rooms gives the exact reasons, in both engines |
| `supply-line.test.ts`, new | The way to a shield decides when the hull is first hit. See [decisions.md](decisions.md#the-way-to-a-module-decides-a-fight) |
| Matches played for 22 minutes by the signed 0.9.2 and 0.9.3 code | Go on with this code to their end, nothing wrong in the audit. So does a fight saved by 0.9.3 with a shell in the air |
| Bundled for production, without signature or offline install | Starts in both engines |

Not checked: anything that needs a signature, such as the offline install and updating an installed app. No physical phone. WebKit on Linux is not Safari. Dragging a part out of the list was tried with touches in Chromium, but in WebKit only with a mouse.

What is weak or unknown here:

- **Heavy guns are not balanced.** No person and no rival has fought with them. Their values come from the 0.6 catalogue.
- **Rivals count a heavy shield like a light one.** They may start a fight they do not win, and then break it off after 40 seconds without harm done.
- **A ship with light and heavy guns goes as close as its shortest gun needs.** The heavy one could fire from farther away.
- **Two neighbouring rooms of one cell can have their signs almost on top of each other** when the ship is very small on the screen. Then only the first is drawn. Zooming in shows both.

## Before that: what shots hit, and what bots do

Branch `belt-foundry/rock-cover` on the `cyclicalVentures` fork, from `39d458b`, with Astra's work up to `6d2ddec` merged. It is not in any signed candidate.

What Kenneth decided:

- All graphics use one frame of reference, seen straight from above. The game's own geometry is the picture.
- Nobody shoots through an asteroid.
- A shot damages the first thing it hits, for example a module in front or another ship, whatever it was aimed at.
- It must be clear what a bot carries and does, and every action and state has its own look.

| Commit | What it does |
|---|---|
| `d074c85` | The shared geometry of a line through rock, and the first fields for it |
| `36d74be` | Rock and wrecks stop shots. Holes let them through. Attackers fly round to a clear line |
| `faf6d00` | Bots keep their last action with exact ticks. Events say why modules come and go. Shots name their gun and shield |
| `a18e62f` | The first thing on the line takes the hit |
| `a1fc102`, `73f0764` | A fight between two phones as a test, and Astra's work merged |

How shots work now:

| Case | What happens |
|---|---|
| Rock, ore or a wreck comes first | The shot ends there. The rock takes no damage |
| Another module of the target comes first | That module takes the damage |
| A ship of a third company comes first | It takes the damage, its shields and interceptors work, and it may fight back |
| The shooter's other ship comes first | The gunner holds fire and the pilot looks for a clear line. If it gets in the way of a shell already flying, it is hit |
| A protected ship comes first | It stops the shot and takes no harm. Gunners do not fire into it on purpose |
| The ship that fires | Its own deck never stops its shots, as before |
| Something moves while a shell flies | The shell is checked every tick against where everything is, and how it moved |

Rules that did not change: steel and energy for each shot, ranges, damage, zones, truces, shields and interceptors. `RULES_VERSION` is 13 and `CONTRACT` is 5.

Checked on `73f0764`:

| Check | Result |
|---|---|
| Type check of the whole project | No errors |
| All tests, in two halves side by side | 417 of 417 in 62 files, but not in one go. In the first run one test of the game Fleet, `fleet-duration.test.ts`, ran into its 30 second limit. It passed in the repeat of that half and in 15 runs of its own, 12 of them under the same load. I do not know why it stalled. Nothing here touches Fleet |
| `first-hit.test.ts`, `cover.test.ts`, `signs.test.ts` | Who gets hit, for shells and beams, what rock does, and what bots show |
| `fight-phones.test.ts` | Both phones name the same struck module and spot. A break freezes everything, and a phone that comes back or reloads gets the same picture |
| Two matches with fights, saved every 997 or 1499 ticks | Equal to the end to the same match without saves |
| A fight saved by the code of 0.9.3 with a shell in the air | Goes on with this code. The shell hits, the audit finds nothing |
| `browser/two-phones.ts` | 9 of 9 |
| `scripts/e2e-belt-foundry.ts`, `e2e-belt-foundry-wifi.ts --encounter`, `e2e-belt-foundry-overhead.ts` | Pass, in Chromium with the development server |
| Data for the guest | The same in peace. In a fight 1.18 KB a second, before 1.11 |

Matches between rivals, on the same seeds as before:

| Matches | Shortest | Half done by | Longest | In 30 to 45 minutes | Wins by seat | Standstills | With shots |
|---|---|---|---|---|---|---|---|
| 24 with 2 rivals, seeds 801 to 824 | 30:10 | 34:18 | 46:04 | 96% | 14, 10 | 1 | 8% |
| 8 with 4 rivals, seeds 701 to 708 | 32:06 | 33:22 | 39:31 | 100% | 2, 1, 3, 2 | 0 | 50% |
| 12 with 2 rivals, market never used, seeds 701 to 712 | 29:36 | 33:06 | 38:58 | 92% | 7, 5 | 3 | none |

The audit found nothing wrong in any. Work for the host is 0.4 to 0.9 ms a tick. Few of these matches have fights, so they show that matches still end well and say little about how fair fights are.

Not checked: a signed build, updating an installed app, Safari's engine on this tree, and any physical phone. In the browser a shot was seen to end on the outermost module. Shots that hit a rock or a third ship were checked in the simulation and on the test phones, not in a browser.

What is weak or unknown here:

- **A gun can still fire over its own ship.** That is the old rule. If the first module on the line should count there too, existing ships and the rivals' plans have to change.
- **Pilots do not look for the side where a module lies open.** They fire at what is in front of it until that is gone.
- **Rivals do not reckon with hitting a stranger.** With four of them it can start another fight.
- **Interceptors fire past other ships.** Only rock is in their way.

## The overhaul, 0.9

Branch `belt-foundry/overhaul-backend`, from `cbf61a3`. The page for 0.8 describes other rules. It is in git: `git show cbf61a3:docs/belt-foundry/backend-handoff.md`. The signed 0.9.2 candidate, `5ab4eb0`, has exactly the game code and tests described from here on. Signed 0.9.1 has the first version of the fighting rivals, without `7c7ed04`.

The last checkpoint before rivals learned to fight is `dbe2aea`. Everything after it is in separate commits:

| Commit | What it does |
|---|---|
| `87d4770` | Drills go on past ore the ship turns away. No more than 500 loose piles on the map |
| `664614f` | Rivals fight, retreat, sell leftovers and may build a second ship. Shields cost more energy |
| `7c7ed04` | They stock up on steel before a fight and take parts off for the last ore. Tests for all of it |

`RULES_VERSION` was 11. A match from before 0.9 cannot go on, and its save says so.

### How rivals fight

A rival decides from the view of its own seat, fog included, and gives the commands a player gives. It pays for every shot with steel and energy that its bots carried.

| Decision | Rule |
|---|---|
| The odds | Damage a second of all guns in sight, after shields, times what the hulls can still take. Its ships against theirs, within 90 cells |
| It attacks over ore | Somebody drills at the rock it mines, and the odds are 1.3 or better. 1.1 is enough when hardly any other rock has that ore |
| It attacks a leader | They have about one project module more than itself. Odds of 1.1, or 0.8 when they have two or more. It also flies to where it last saw them |
| It shoots back | Odds of 0.9 or better |
| Before it starts | A gun, 40 steel in storage and no badly damaged module. At least 4 minutes of peace after the last fight |
| What it aims at | Guns first, then the drills or one project module. Then it stops and picks up what floats about |
| It breaks off | Odds under 0.55, 40% of the ship lost, no harm done for 40 seconds, or 3 minutes gone. It goes home if it is in danger |
| Somebody stronger shoots at it | It goes home, repairs with its own goods, and stays away from the rocks around them for 3 minutes |

Nobody can fight in home zones, near the depot or during a truce, as before.

**Second ship.** It is the starting ship plus a cannon and a shield, 220 units of materials and 40 steel for the gun. A rival builds one once it has a Fabricator III and was shot at, met somebody armed who is as far as itself, or needs an ore that no known rock has. It does without when the rocks it knows do not hold enough for both the ship and the project. The ship guards the main one, does the fighting, looks for missing ore and takes over if the main ship is lost.

**Selling.** What it will never need goes to the depot when that is worth the trip, and is sold for no less than 60% of the usual value.

**The last few units.** If a little ore is missing for the last project module and no known rock has any, it takes plating, a second drill or a gun off its ship.

### Checked

Everything below ran on that tree, which contains the frontend up to `5ab4eb0`.

| Check | Result |
|---|---|
| Type check of the whole project | No errors |
| All tests | 370 of 370 in 56 files. Belt Foundry has 183 of them in 31 files |
| `browser/two-phones.ts`: two isolated Chromium profiles, real WebRTC and IndexedDB | 9 of 9 checks. One "The page is gone" in the output is the page that the test kills |
| `scripts/e2e-belt-foundry.ts`: the real launcher, Chromium, development server | Practice to the first steel, a fresh race, save and cold resume |
| `scripts/e2e-belt-foundry-wifi.ts --encounter`: two players | Steel carried to an empty cannon, a shot, and the damage seen on the other phone |
| 84 whole matches between rivals, seeds never used for tuning | All finish. The audit found nothing wrong in any |
| Three matches with fights, saved every 53, 97 or 211 ticks | Equal to the end to the same match without saves |

Not checked by me: a signed build of this tree, updating an installed app, Safari's engine on this tree, and any physical phone.

What the new tests hold:

| Test | What it shows |
|---|---|
| `conflict.test.ts` | A rival decides on its own to attack, does real damage, picks up what breaks off, backs off from somebody stronger and repairs |
| `strategy.test.ts` | It sells what is left over, builds and arms a second ship, does without when ore is short, and takes parts off for the last units |
| `mining.test.ts` | Drills go on when storage refuses the ore, nothing is lost or doubled, and the map stays at 500 piles or fewer |
| `resume.test.ts` | Whole matches saved again and again end the same |

### How long a match takes

Measured between rivals only. The target of 30 to 45 minutes is no limit in the game.

| Matches | Shortest | Half done by | Longest | In 30 to 45 minutes | Wins by seat | Standstills | With shots |
|---|---|---|---|---|---|---|---|
| 64 with 2 rivals, seeds 701 to 724 and 801 to 840 | 29:22 | 34:24 | 47:47 | 95% | 29, 35 | 2 | 19% |
| 12 with 2 rivals, market never used, seeds 701 to 712 | 29:36 | 33:06 | 38:58 | 92% | 7, 5 | 3 | none |
| 8 with 4 rivals, seeds 701 to 708 | 32:06 | 33:30 | 39:31 | 100% | 2, 1, 3, 2 | 0 | 50% |

- **No match ran out of time.** The studies stop at 75 minutes.
- **Matches got a little longer.** With 2 rivals half were done by 32:53 at `dbe2aea`, now by 34:24. Two of 64 went past 45 minutes, 47:16 and 47:47.
- **The market is not needed to win,** and neither is a fight. Four of five matches between two rivals stay peaceful.
- **Fights are mostly about the lead.** In the table above, rivals attacked 26 times to stop a leader, 9 times over ore and 4 times in answer.
- **Second ships are rare.** About one company in ten builds one with 2 rivals, one in five with 4.
- **Standstill** means a rival that got no ore, no batch and no module for 150 seconds. The five lasted 2:33 to 3:51, four of them on the last step. All five matches still finished.
- **Seats look even.** The first 24 seeds went 7 to 17, so I played 40 more, which went 22 to 18.
- **Loose piles** reached 370 at most, below the limit of 500.
- Work for the host is 0.6 ms a tick with 2 rivals and 1.3 ms with 4, on this computer. The slowest single tick took 57 ms.

### What is weak or unknown

- **No person has played a whole match.** How hard rivals are for people, and how long people take, is unknown.
- **Fighting is balanced between rivals only.** A person who builds many guns early may be too strong or too weak.
- **Without the market almost nobody fights.** No shot fell in those 12 matches.
- **Rivals ignore contracts.**
- "Modules lost" in the balance study also counts parts that a rival took off itself.
- **No test yet** for every single notice, for stations over a whole match, or for speed with many ships in a phone's browser.

### For the interface

- No new fields, commands or notices since `dbe2aea`.
- A pile can hold hundreds of units now, where ore was left in a heap.
- A shield takes 6 energy for a point of damage. Read it from the catalogue.
- Players will be attacked now. `attacked` is urgent and names the seat.

## Run it

| Command | What it does |
|---|---|
| `npx vitest run --shard=1/2 --maxWorkers=2`, and `2/2` beside it | All tests, about 70 seconds on four cores |
| `npx tsx tests/belt-foundry/balance.ts --seeds 101-140 --seats 2 --jobs 3` | Whole matches with finish times, wins, standstills and what everybody did. About two minutes |
| the same with `--no-trade` | Nobody goes near the depot |
| `npx tsx tests/belt-foundry/browser/two-phones.ts` | Two phones over real WebRTC, 30 seconds. Run it alone, it measures real time |

`openFixture` and `openTable` in `net/fixture.ts` run the real host, or both phones, on a clock that a test turns by hand.
