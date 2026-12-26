# Belt Foundry: what is left

Kept up to date with every candidate. Last changed on 2026-12-26 with the 0.15.4 candidate.

No real phone was used for any number here. Numbers for rules that are not published come from matches between rivals and from test ships without a screen.

## 0.15.4, next small version

Built on the signed 0.15.3 (`ce62ff5`). `RULES_VERSION` 22, `SCHEMA` 10.

| Part | State |
|---|---|
| Ships between rocks keep to one way | done, `belt-foundry/pilot-rocks` |
| Small screens: whole room name while building, goods card gone while a panel is open | done, `belt-foundry/small-screens` |
| Full round of checks on the joined commit | done, see [candidate-0.15.4.md](candidate-0.15.4.md) |
| Signature, signed build and update from 0.15.3 | with whoever signs |

## 0.15.5, the small version after it

`RULES_VERSION` 23, `SCHEMA` 10.

| Part | State |
|---|---|
| Bots mend a ship that was cut in two | written, `belt-foundry/bugfix-0.15.5`, 12 tests pass. Whole matches, old saves, new ships and the full round are to do. One case stays: all bots in one half, the only steel in the other, and no ship or depot beside it |
| A tap right after a quick swipe can be lost in Chromium | seen in a check, in 0.15.3 too. To find out: does it depend on the time between the two, and can buttons act without the browser's click |

## Balance version, separate from the small ones

`RULES_VERSION` 24, `SCHEMA` 11. The way to win stays as it is. No date yet: it depends on the open measurements in this table.

| Part | Decided | Measured so far | Still open |
|---|---|---|---|
| Map | Start in the belt, richer middle, stations reachable without the middle, more rock around better ore | 54 of 54 old matches open. Two stations trade more than four at 12 minutes (130 against 53 units, 5 seeds), over a whole match about the same (211 against 199). A first look at 6 matches: 33.8 minutes on the new map, 31.9 on the old one, and winners built 14 of 18 warp rooms in the open, 5 of 18 before | The same again with 0.15.3 and straight bolts. Rivals hardly use the chance to attack a winner in the open |
| Stations | One account and one order book, goods stay where they are | Rivals never used a shared stock. It saved a person 30 to 39 seconds of flight. It is left out | |
| Quasar | Frequent bolts in random directions with limited range, a shield is needed, nothing in protected zones | An earlier form with curved bolts went beyond what was asked and is not used. First numbers with straight bolts, 3 seeds, credits a minute: no shield 142, one light shield 359, ordinary fields 329 | 8 seeds, a short crossing without a shield, richer ore in the middle |
| Trading | Must pay for both sides, also after hauling | In the matches so far no company bought from another. A sale to the station is not counted as success | Cost of making against buying, one lot at a time, 300 and 450 cells apart |
| Drill II, better power core | Drill I 2 bots, Drill II 4 bots, more range, more power | 56 of 56 flights arrive, 3 go round a corner once more than the flight test allows | The same corner with ordinary rooms, which decides it |
| Fabricators II and III | Cost, energy, size (III is 4×3) and looks | Rules and drawings are done on their branches | Old matches with old recipes after joining |
| Rivals: number of orders | 15 a minute, 4 at once, for now | 6 paired matches per kind: no loss against no limit that can be shown. 10 a minute clearly costs: 4 of 6 won and 7.3 minutes longer. Attack, move and stop never waited over 2 seconds. A version that changes recipes only for a reason needs a third of the orders, but it left 3 of 6 matches open after 75 minutes and is not used | Four companies. Switching guns and shields waits 28 seconds on average and should go first |
| Rivals: fighting | They contest each other, without cheating | 6 of 6 won against the published ones, 1.3 fights a match. Among themselves 0.8, and 3 of 6 without a shot. They mostly leave a leader alone because of the peace after a fight, not out of fear | Shorter peace when somebody is about to win, peace for a quiet player |
| Rivals: looking for ore | They should not fly about without work | On the new map 7 of 12 companies searched over a minute once, the published rivals 0 of 12 | Correction is written, to be counted |
| Screens for all this | | | Two stations, offers with their place, make or buy, danger area of the quasar |
| Smaller packets, smaller quarters | Yes | Built. With smaller packets a light shield let one of seven cannon shots through that it stopped before | How much shields lose, and what would restore it |
