# The new map in 0.16.0

Set means chosen by us, calculated means counted without playing, played means it happened in the running game. Lengths are in cells.

| What | 0.15.5 | 0.16.0 |
|---|---|---|
| From the middle to the edge (set) | 1000 | 750 |
| Start to the middle (set) | 600 | 540 |
| Protected zone around a start (set) | 110 | 75 |
| Edge of a protected zone to the nearest other rock (set) | no rule | at least 40, so nobody can mine there from inside the zone |
| Sight of a working command module (set) | 110 | 150 |
| Depots (set) | one, in the middle, protected as far as 100 | two, opposite each other, 270 from the middle, each protected as far as 50 |
| Start to the nearest and to the other depot (calculated) | 600 | 2 companies: 604 and 604. 4 companies: 398 and 755 |
| In the middle (set) | the depot | the quasar and the best ore |
| Stellium with 2 and with 4 companies, average of 10 maps (calculated) | 566 and 588 | about 1570 and 1880. Of that about 580 and 590 lie outside, where no bolt comes, and the rest in the middle |
| Ore in the protected zones with 4 companies, all kinds together (calculated) | 6404 | 2138 |
| Bare rock around ore (set) | none | carbon 1, copper 2, ore with some stellium 3, rich stellium 4. A Drill I gets through all of it, a Drill II three times as fast |
| Quasar (set) | none | 14 bolts a second in random directions, each takes 55 strength from the room it strikes, reach 150. It is solid as far as 12 |

**How goods are bought and fetched.** Goods lie at one depot and stay there. An order trades only with the offers at the depot you choose, and your bots fetch the goods from there. You can order from anywhere, and money and storage space count for both depots together. Goods get to the other depot only aboard a ship. No depot is in reach of the bolts.

**Comes in a later version.** 0.16.0 has a separate book of offers at each depot. It is decided that there will be one order book for both, and that neutral freighters bring bought goods to the depot you choose. That is not in 0.16.0.

**Shields.** A shield that is staffed, has energy and faces the middle stops bolts. Without one, a stay in the middle costs rooms and sometimes the ship.

## Matches that are already going

They keep their map: 1000 cells, one depot in the middle, no quasar, their rocks and zones as they were. The wider sight applies there too. All 66 saved matches from 0.10.1 to 0.15.5 were opened, played on for 3 minutes, saved and opened again with nothing lost (played, by the economy helper). The practice game keeps the old map. All phones of one match need the same version.

## What was checked

- Matches of computer rivals with the map, the new economy and the new rivals together all ended with a winner (played): with two companies after 45 to 63 minutes, with four after 49 and 55. In 0.15.5 two companies took 32 to 37.
- 85 starts, with 2, 3, 4 and 8 companies, 5 maps each (played, bolts switched off, nobody else moving). Each one got iron, copper, carbon and silica aboard with the first ship and a Drill I, got Stellium with a Drill II, and reached both depots without coming near the bolts. No ship started in a rock. This was before six Stellium rocks were put back outside the middle, which also moved some other rocks. With the final map it was repeated for 2, 3 and 4 companies: 45 of 45 starts reach everything.
- One trading ship on 8 maps (played, before the new prices and before shields were corrected). Ordinary ore brought 17 credits a minute. Ore from the middle with three shields brought 20 after repairs. Without shields it brought 20 before repairs and lost 7 a minute after them, and one ship of 8 was destroyed.
- 47 whole matches of four computer rivals (played, before the new economy was joined and with most of the Stellium in the middle). All had a winner, on average after 31.4 minutes on the old map and 34.0 on the new one with the quasar. No ship was lost to bolts.

## What is not known

- How long people take, how long a match with 3 or with more than 4 companies takes, and whether some start wins more often.
- With 3, 5, 6, 7 and 8 companies the ways to the nearest depot are not equal. With 3 they are 270, 468 and 468 (calculated). How much that matters was not played.
- Whether the middle is worth the danger. Computer rivals hardly go there now: a rock in reach of the bolts counts only a quarter for them, and there is enough Stellium outside. Raw ore earns little anywhere: traders take only so much, and in every trial the store at the depot was full, with about 400 units unsold.
- Bolts, damage and the ore in the middle are first values. No real phone was used.
