# Belt Foundry: what is left

Kept up to date with every candidate. Last changed on 2026-12-26 with the 0.15.5 candidate.

No real phone was used for any number here. Numbers for rules that are not published come from matches between rivals and from test ships without a screen.

## Published

0.15.4 is live, signed `5bce51e`. Its notes are in [candidate-0.15.4.md](candidate-0.15.4.md).

## 0.15.5, next small version

Built on the signed 0.15.4. `RULES_VERSION` 23, `SCHEMA` 10.

| Part | State |
|---|---|
| Bots mend a ship that was cut in two | done, see [candidate-0.15.5.md](candidate-0.15.5.md). One case stays: all bots in one half, the only steel in the other, and no ship or depot beside it |
| Signature, signed build and update from 0.15.4 | with whoever signs |

## Small things for a later version

| Part | What is known |
|---|---|
| A tap right after a flick is lost in Chromium | Measured, see the notes of 0.15.5. A correction would touch every button, so it needs its own round of checks |
| A panel can cover the room that was tapped | The view would have to move |

## Balance version, separate from the small ones

`RULES_VERSION` 24, `SCHEMA` 11. The way to win stays as it is. No date yet: it depends on the open measurements in this table.

| Part | Decided | Measured so far | Still open |
|---|---|---|---|
| Map | Start in the belt, richer middle, stations reachable without the middle, more rock around better ore | 54 of 54 old matches open. Two stations trade more than four at 12 minutes (130 against 53 units, 5 seeds), over a whole match about the same (211 against 199). A first look at 6 matches: 33.8 minutes on the new map, 31.9 on the old one, and winners built 14 of 18 warp rooms in the open, 5 of 18 before | The same again with 0.15.3 and straight bolts. Rivals hardly use the chance to attack a winner in the open |
| Richer middle | It should pay more than ordinary fields | Better ore in the same rocks: 1.7 times with three shields, 1.5 with one, 1.0 without. More ore in a rock hardly helps | It doubles the stellium that is brought home. What that does to its price and to the length of matches |
| Stations | One account and one order book, goods stay where they are | Rivals never used a shared stock. It saved a person 30 to 39 seconds of flight. It is left out | |
| Quasar | Frequent bolts in random directions with limited range, a shield is needed, nothing in protected zones | Straight bolts, 14 a second, 55 damage, 150 cells. One ship for 20 minutes in the middle, credits a minute after losses, 24 starts: no shield 244 and 5 of 24 ships lost, one light shield 338 and 1 lost, three shields 390 and none lost. Ordinary fields 329. A starter ship that crosses at 80 cells took 11 hits and lost 0.6 rooms, no ship was lost in 48 crossings of it. One bolt cannot destroy a room | Whole matches. Time for one step on a quiet computer |
| Trading | Must pay for both sides, also after hauling | In the matches so far no company bought from another. A sale to the station is not counted as success | Cost of making against buying, one lot at a time, 300 and 450 cells apart |
| Drill II, better power core | Drill I 2 bots, Drill II 4 bots, more range, more power | All 56 flights arrive. In one corner a ship with a single large thruster goes round once more, with ordinary rooms too (261 to 266 cells, 283 to 294 with the new ones), so it is the ship | Joined checks |
| Fabricators II and III | Cost, energy, size (III is 4×3) and looks | Rules and drawings are done on their branches | Old matches with old recipes after joining |
| Rivals: number of orders | 15 a minute, 4 at once, for now | Two companies, 6 pairs, and four companies, 16 pairs: no loss against no limit that can be shown. Attack, mine and stop never waited over 2 seconds. 10 a minute clearly costs: 4 of 6 won. A version that changes recipes only for a reason left 3 of 6 matches open after 75 minutes and is not used. Switching guns and shields first helps heavy ships in duels, 33 of 48 won, and changes nothing for the others | Time for one step on a quiet computer |
| Rivals: fighting | Strong and adaptive, may wipe out a company outside protected zones, the same rules for every company, no cheating. Nobody is protected for being weak, unarmed or human | Four companies: about 2 fights a match, 32 minutes, 2 of 32 matches under 30. A company without guns, played by the 0.13.0 rival, is attacked about twice a match and won 0 of 8. The same 8 matches without any attack on it: 1 of 8, so its older planning is the larger reason. The attacks cost it about one warp room | Raids that are weighed against own progress: what is left to take, raids before, distance, the threat of the leader and the risk of an answer. Armed companies must go on fighting each other |
| Rivals: looking for ore | They should not fly about without work | On the new map 7 of 12 companies searched over a minute once, the published rivals 0 of 12 | Correction is written, to be counted |
| Screens for all this | | | Two stations, offers with their place, make or buy, danger area of the quasar |
| Smaller packets, smaller quarters | Yes | Built. **Packets of 75 weaken shields on a ship with ten bots**, 8 starts a case, same ship, attacker and moment. First shot through a light shield: cannon 47 s with 100 and 15 s with 75, beam never and 69 s. Heavy shield against a cannon: 102 s and 73 s. With twenty bots hardly any difference against light guns, with the reactor right beside the shield almost none | How to go on: 100 a trip for shields, a larger store, or 80 to 90 for everything. Shields are not changed before that is decided |
