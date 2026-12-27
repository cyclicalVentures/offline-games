# Belt Foundry 0.20.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.20.0` on the `cyclicalVentures` fork. It contains the signed 0.19.0 (`c054564`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **rivals work faster, so matches are shorter.** No rule, price, room or recipe is different, and the way to win is the same.

## What is new

1. **Rivals stay at a rock as long as it gives ore.** They used to leave nearly every rock after about 45 seconds and kept away from it for five minutes, with hundreds of units still in it. They took it for empty when the ore aboard stopped growing, though their own machines were using that ore up. Now they look at the rock itself.
2. **They also dig what later steps need**, as long as there is room for it aboard. So they fly less.
3. **They know what a Fabricator II and III cost today**: 131 and 210 units of ore. They still reckoned with the prices of 0.15, 48 and 93, when they weighed a fight and how much to spend on guns.

## What was tried and left out

One rival all alone, the same eight starts each time, so that nothing but its own work counts. A start without a win after 60 minutes counts as 60:

| | Minutes until it wins, on average |
|---|---|
| 0.19.0 | 56.4 |
| It stays at good rocks | 49.4 |
| **And ore for later counts in full. This is 0.20.0** | **47.4** |
| Ore for later counts twice | 52.9 |
| A Fabricator III changes its recipe only for longer work | 49.0 |
| Medium thrusters instead of small ones | 54.8 |
| A Drill II instead of the second Drill I, with ore for later at half | 51.6 |
| That and a second Fabricator III with a third reactor | 59 or more, 6 of 8 had not won after 60 |

- **A second Fabricator III does not pay for a rival at today's price.** It costs 210 ore and nearly four minutes of work on a Fabricator II. That is as much as it saves at the end, and it comes just when ore is short. It was wanted that a strong industrial player has three or four of them. For that they have to cost less, or the warp drive has to need more of their work. That is a decision about the rules, so it is not made here.
- What a match waits for now: ore until about minute 30, and after that one Fabricator III, which has about ten minutes of work for the reactor cores alone.

## Matches that are already running

- `RULES_VERSION` is 29. `SCHEMA` stays 13 and `CONTRACT` stays 13. **Everybody in a match needs 0.20.0.** A phone with 0.19 is told to update when it joins.
- **Every saved match from 0.10.1 on still opens**, and one from 0.19.0 opens exactly as it was. Once 0.20.0 has saved it, older versions cannot open it any more.
- Rivals in a match that is already running work the new way at once, but for those that began with 0.15.0 or before.

## What was checked

| What | Result |
|---|---|
| Type check | passes |
| Unit tests, all games in this project | 1,277 pass, 0 fail. 48 are skipped, as in 0.19.0: they only measure how long pairing by sound takes. One of the 1,277 had to be brought up to date first: it waited for a rival to have no destination, and one that stays at its rock always has one. The rest ran once, on the code of this candidate |
| Whole matches between rivals | 24, from the same starts as for 0.19.0: all have a winner within 75 minutes. Goods and money add up, looked at every minute |
| Three matches of rivals, closed and opened again in the middle of things | they end exactly like the ones without a break. So do two matches with the rivals of 0.15.0, against numbers written down for 0.19.0 |
| Saved matches from 0.10.1 to 0.18.0: open, play 3 minutes, save, open again | 104 of 104 open and go on |
| Eight saved matches of 0.19.0, with factories and with freighters under way, the same | open the same to the last unit, and go on |
| 0.19.0 and 0.20.0 in one lobby, both ways round | neither can start the match, and both say that the phones have different versions and what to do |
| Browser: a first game and the race with a cold start in between, the live world, Wi-Fi with lobby and race to the end, two phones that save, leave and come back, closing and opening again with one phone and with four | all pass. Chromium: all but the two phones. WebKit: the first game, the two phones and opening again with one phone. Nothing about the screens is different from 0.19.0, so its other browser checks were not done again |

## The same 24 starts with 0.19.0 and with 0.20.0

16 with two rivals and 8 with four, no people in them, both on the code as it was signed or is to be signed:

| | 0.19.0 | 0.20.0 |
|---|---|---|
| Have a winner within 75 minutes | 24 of 24 | 24 of 24 |
| Length in the middle | 53.8 min | 50.8 min |
| With two rivals, with four | 54.3, 52.4 | 51.8, 48.6 |
| Done within 50 minutes | 1 | 12 |
| Longer than 60 minutes | 4 | 6 |
| Shortest and longest | 49.5 to 68.2 | 46.1 to 71.5 |
| Units a company bought, sold on average | 44, 38 | 33, 32 |

- **Pair by pair 15 of 24 got shorter, by 1.8 minutes on average, give or take 1.6.** That is much less than the 9 minutes for a rival all alone. Fights make up for the rest: whoever is ahead gets raided, and repairs take long.
- **None ends within 45 minutes yet.**
- In one of the longer ones, 13001, the later winner lost four rooms in a raid at minute 40 and needed 24 minutes more. That long end after a raid is what the next version is about.
- Rivals trade a little less, since they dig more of what they need themselves.
- No company traded with another company, as before.

## Not checked, and known

- A signed build, the update from an installed 0.19.0, and any real phone.
- Matches are still longer than the 30 to 45 minutes that are wanted, and a raid near the end still makes them much longer.
- Companies still do not trade with each other on purpose.

What else is planned is in [remaining-work.md](remaining-work.md).
