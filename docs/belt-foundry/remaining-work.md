# Belt Foundry: what is left

Kept up to date with every candidate. Last changed on 2026-12-27 with the 0.21.0 candidate.

No real phone was used for any number here. Numbers for rules that are not published come from matches between rivals and from test ships without a screen.

## Published

0.20.0, faster rivals, is live, signed `85b20f7`. Its notes are in [candidate-0.20.0.md](candidate-0.20.0.md), those of the versions before it in [candidate-0.19.0.md](candidate-0.19.0.md), [candidate-0.18.0.md](candidate-0.18.0.md), [candidate-0.17.0.md](candidate-0.17.0.md), [candidate-0.16.1.md](candidate-0.16.1.md) and [candidate-0.16.0.md](candidate-0.16.0.md). Still open from 0.17.0: whether claims make a leader stronger still. No rival claimed a ship in any whole match so far.

## 0.21.0, rivals look after themselves

Built on the signed 0.20.0, with `RULES_VERSION` 30, `SCHEMA` 13 and `CONTRACT` 13. See [candidate-0.21.0.md](candidate-0.21.0.md). It corrects a rival that let the quasar shoot its ship to pieces, which is in every version from 0.16.0 to 0.20.0. Open: signature, signed build and update from 0.20.0, with whoever signs.

## Next, in this order

Kenneth, 2026-12-26: the map comes first, with a basic balance only. Deeper balance follows after it is out.

| Version | What | State |
|---|---|---|
| next | Matches in the middle still take about 50 minutes, not 30 to 45. After about minute 30 one Fabricator III works alone, and a second one costs a rival as much as it saves (210 ore). Either it costs less or the warp drive needs more of its work, which Kenneth decides. Use of the middle. Companies that trade with each other | Measured for 0.20.0 and 0.21.0, see their notes. Reserves of ore, other orders of work, Drill II, medium thrusters and a second Fabricator III were all tried in the rivals' plan and made them slower or changed nothing |

## Small things for a later version

| Part | What is known |
|---|---|
| A tap right after a flick is lost in Chromium | Measured, see the notes of 0.15.5. A correction would touch every button, so it needs its own round of checks |
| A ship cut in two, one case | All bots in one half, the only steel in the other, and no ship or depot beside it |
| A ship that is lost without being destroyed | Also in the published version: a ship with its command room whole, but without reactor, steel and airlock, stays like that for good, and the company gets no replacement. Corrected in 0.16.0 |

## Balance version, separate from the small ones

The way to win stays as it is. **This table is from before 0.16.0.** What was decided and measured since then is in [candidate-0.16.0.md](candidate-0.16.0.md), [map-0.16.md](map-0.16.md) and [balance-economy.md](balance-economy.md). It is kept for its measurements.

| Part | Decided | Measured so far | Still open |
|---|---|---|---|
| Map | Start in the belt, richer middle, stations reachable without the middle, more rock around better ore | 54 of 54 old matches open. Two stations trade more than four at 12 minutes (130 against 53 units, 5 seeds), over a whole match about the same (211 against 199). A first look at 6 matches: 33.8 minutes on the new map, 31.9 on the old one, and winners built 14 of 18 warp rooms in the open, 5 of 18 before | The same again with 0.15.3 and straight bolts. Rivals hardly use the chance to attack a winner in the open |
| Richer middle | It should pay more than ordinary fields | Better ore in the same rocks: 1.7 times with three shields, 1.5 with one, 1.0 without. More ore in a rock hardly helps | It doubles the stellium that is brought home. What that does to its price and to the length of matches |
| Stations | One account and one order book, goods stay where they are | Rivals never used a shared stock. It saved a person 30 to 39 seconds of flight. It is left out | |
| Quasar | Frequent bolts in random directions with limited range, a shield is needed, nothing in protected zones | Straight bolts, 14 a second, 55 damage, 150 cells. One ship for 20 minutes in the middle, 24 starts: 5 of 24 ships lost without a shield, 1 with one light shield, none with three. **The credits a minute that were named before (244, 338, 390) are ore at reference prices, not money earned:** a first single try that really sold it got 22 a minute from the middle and 14 from ordinary fields, because the stations soon have enough. Eight tries are running. A starter ship that crosses at 80 cells took 11 hits and lost 0.6 rooms, no ship was lost in 48 crossings of it. One bolt cannot destroy a room | Whole matches. Time for one step on a quiet computer |
| Trading | Must pay for both sides, also after hauling | In the matches so far no company bought from another. A sale to the station is not counted as success | Cost of making against buying, one lot at a time, 300 and 450 cells apart |
| Drill II, better power core | Drill I 2 bots, Drill II 4 bots, more range, more power | All 56 flights arrive. In one corner a ship with a single large thruster goes round once more, with ordinary rooms too (261 to 266 cells, 283 to 294 with the new ones), so it is the ship | Joined checks |
| Fabricators II and III | Cost, energy, size (III is 4×3) and looks | Rules and drawings are done on their branches | Old matches with old recipes after joining |
| Rivals: number of orders | 15 a minute, 4 at once, for now | Two companies, 6 pairs, and four companies, 16 pairs: no loss against no limit that can be shown. Attack, mine and stop never waited over 2 seconds. 10 a minute clearly costs: 4 of 6 won. A version that changes recipes only for a reason left 3 of 6 matches open after 75 minutes and is not used. Switching guns and shields first helps heavy ships in duels, 33 of 48 won, and changes nothing for the others | Time for one step on a quiet computer |
| Rivals: fighting | Strong and adaptive, may wipe out a company outside protected zones, the same rules for every company, no cheating. Nobody is protected for being weak, unarmed or human | Four companies: about 2 fights a match, 32 minutes, 2 of 32 matches under 30. A quiet company, played by the 0.13.0 rival (a light beam at first, a cannon and a shield after 11 to 21 minutes, and it never attacks), is attacked about twice a match and won 0 of 8. The same 8 matches without any attack on it: 1 of 8, so its older planning is the larger reason. The attacks cost it about one warp room. When nobody may attack it, the others fight each other more, 1.2 instead of 0.5 times a match. A first sum of what a raid is worth did not make raids rarer (16 in 8 matches, 17 before): a robbed company has 400 to 580 ore again after 5 to 9 minutes | Raids that are weighed against own progress: what is left to take, raids before, distance, the threat of the leader and the risk of an answer. Armed companies must go on fighting each other |
| Rivals: looking for ore | They should not fly about without work | On the new map 7 of 12 companies searched over a minute once, the published rivals 0 of 12 | Correction is written, to be counted |
| Screens for all this | | | Two stations, offers with their place, make or buy, danger area of the quasar |
| Smaller packets, smaller quarters | Yes | Built. **Packets of 75 weaken shields on a ship with ten bots**, 8 starts a case, same ship, attacker and moment. First shot through a light shield: cannon 47 s with 100 and 15 s with 75, beam never and 69 s. Heavy shield against a cannon: 102 s and 73 s. With twenty bots hardly any difference against light guns, with the reactor right beside the shield almost none | How to go on: 100 a trip for shields, a larger store, or 80 to 90 for everything. Shields are not changed before that is decided |
