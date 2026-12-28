# Rivals that leave limit orders in Colony

Branch `belt-foundry/colony-rival-limit-orders`, on the signed 0.22.11. Off by default, not published. **No variant passed the confirmation, so none is
ready to be merged.**

## What was compared

Colony, 30 minutes, four standard rivals. The first round used seeds 31 to 42 to choose a variant, the second seeds 55 to 66 to confirm it. The rules for both were
written down before their results were looked at.

- **Today**: the rivals of 0.22.11, which only trade at once.
- **Today with orders**: the same, and they may also leave limit orders for what they plan to use and for what is left over.
- **New planner**: rivals that make up their own trips and ships.
- **New planner with orders**: both together.

The first round had two more, which value whole loads by the depth of the book: with orders they brought fewer people, and without them they earned a
little less. They were dropped there.

## Results

Per company: gain. Per match of four companies: people brought to the colony, companies with a large storage room, with another advanced room (Drill II, Thruster
II and the like) and with a fabricator, and units traded from company to company.

| Seeds 55 to 66 | Gain | People | Large storage | Other advanced room | Fabricator | Company to company |
|---|---|---|---|---|---|---|
| Today | 2,971 | 20.7 | 2.6 | 0.1 | 4.0 | 0 |
| Today with orders | 3,310 | 22.0 | 3.1 | 0.3 | 3.9 | 130 |
| New planner | 3,647 | 8.8 | 0.4 | 1.0 | 2.8 | 0 |
| New planner with orders | 3,574 | 7.0 | 0.4 | 0.6 | 2.1 | 150 |

Differences on the same seeds, with one standard error:

| | Seeds 31 to 42: gain | people | Seeds 55 to 66: gain | people | All 24: gain | people |
|---|---|---|---|---|---|---|
| Orders on today's planner | −69 ± 208 | −4.2 ± 2.8 | +339 ± 300 | +1.3 ± 2.4 | +135 ± 183 | −1.4 ± 1.9 |
| Orders on the new planner | +139 ± 217 | +0.7 ± 1.7 | −73 ± 226 | −1.8 ± 1.1 | +33 ± 155 | −0.6 ± 1.0 |
| New planner against today | +647 ± 162 | −12.0 ± 1.5 | +676 ± 222 | −11.8 ± 1.7 | +661 ± 135 | −11.9 ± 1.1 |

There were no faults in the books in any match.

## What follows

- **Not confirmed.** The first round had chosen the new planner with orders. It had to be no more than one standard error below the new planner without
  them, in gain and in people. Gain is within that, people are not (1.8 fewer, error 1.1).
- **The orders make trade between companies, and no measurable profit.** Without them companies never trade with each other, with them about 130 units a match change hands.
  A bit under half of what they offer is taken. On neither planner is the difference in gain clearly above zero.
- **The new planner earns more and brings less than half of the people.** That held in both rounds. It also builds fewer fabricators and large storage rooms, though
  somewhat more of the other advanced rooms. That is a different game for the colony, and no small change.
- **Today's planner with orders is the one to look at next**, for it keeps the passengers and the storage rooms. It was played in the second round only for information and
  had failed on people in the first, so picking it now would be picking by the result. It needs seeds that nobody has looked at.

## Limits

- The base is 0.22.11 and not 0.22.13, whose simulation is the same.
- In the first round trapped ships were not repaired. The second round has the first version of the airlock recovery (`9a4ff9a`), which has two faults. The corrected one
  is on `belt-foundry/airlock-recovery-0.22.13` and has to replace it before anything here is merged.
- Four standard rivals and no people at the table.
- The focused tests of this branch pass: offers, planner, depth, passengers and airlocks. The whole suite has not been run on it.
