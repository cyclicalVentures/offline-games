# Belt Foundry 0.16.1, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.16.1` on the `cyclicalVentures` fork. It contains the signed 0.16.0 (`2cfacf4`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

One thing is new: **the end of a match fills the whole screen.** Map, prices, rooms, rivals, the way to win and everything else in a match are as in 0.16.0.

## What is new

When a match is over, its summary comes by itself over the whole screen, for everybody at the table. It has five pages:

| Page | What it shows for every company |
|---|---|
| Overview | The winner first, then the others by how close they came. A picture of the largest ship, the three warp rooms, and what money, goods and ships are worth together |
| Goods | Ore brought in, everything made, parts picked up in space |
| Trade | Units bought and sold with the money for them, how much of it was with other companies, the goods traded most, and the profit from goods that were bought and sold again |
| Fights | Damage to rivals, damage taken (the quasar counts too), rooms destroyed and lost, ships lost, new ships after losing all |
| Ships | A picture of every ship at the end, and of every ship that was lost, with when and to whom |

**Map** leads back to the belt, and the menu opens the summary again. A finished match can be opened later from the saved matches. A guest can do that too, without the host.

**While a match runs, nobody gets to see the numbers of others.** They are sent when it is over.

**Profit counts only goods that were bought and sold again.** What a company mined or made itself has no price it was bought at, so its sale is under Sold and not in the profit. Goods are sold at the depot where they lie, and what got there first is sold first. Goods that a ship carries from one station to the other keep what they had cost.

## Matches that are already running

- `RULES_VERSION` stays 25, `SCHEMA` 11, `CONTRACT` 11. Every match of 0.16.0 goes on as it is.
- **A match that began before 0.16.1 was not counted.** Its summary shows the overview and the ships at the end, and says "Not recorded" for the rest, instead of zeros.
- **Phones with 0.16.0 and 0.16.1 can play together.** If the host still has 0.16.0, a guest with 0.16.1 sees the winner and the warp rooms, and reads that the host's version does not send more.

## What was checked

| What | Result |
|---|---|
| Type check | passes |
| Unit tests | 1,223 pass, none fails, 48 are left out on purpose. A whole match that is saved again and again goes on to the same win |
| The same matches between rivals in 0.16.0 and in this version, compared every 5 minutes: 2 companies for 25 minutes, 4 for 20 | the same to the last number, so counting changes nothing in a match |
| Two whole matches written down with 0.16.0, played again to their end | the same tick, winner and state, apart from what is counted |
| 6 saved matches of 0.16.0: open, play 3 minutes, save, open again | open unchanged, and go on exactly as in 0.16.0 |
| 6 saved matches of 0.15.6, the same | open and go on |
| Known deal: 80 steel bought at 10, 30 of them sold at 14, saved and opened on the way, once also carried to the other station | 420 earned, 120 profit, 500 still in goods, 380 less money. No unit is counted twice |
| Browser: the summary alone and with two phones, won and lost, 2 to 5 companies, 568, 844 and 956 wide, a match from before, turning the phone, opened again later, Chromium and WebKit | 9 of 9 |
| One match with 0.16.0 and 0.16.1 together, both ways round, to its end | 2 of 2 |
| Browser: practice and a new match, two phones, the way to win, the technology tree, 104 phone layouts | 8 of 8, Chromium and WebKit |

Found by these checks and corrected before this version: a guest of a 0.16.0 host read "No ship left" for everybody, and a loss could be one credit less than the sums above it.

## Not checked

- A signed build, the update from an installed 0.16.0, and any real phone.
- A whole match that people played.

What 0.16.0 lacks is still open: one order book with freighters, neutral factories, taking over abandoned ships, and the balance of the length of matches. See [remaining-work.md](remaining-work.md).
