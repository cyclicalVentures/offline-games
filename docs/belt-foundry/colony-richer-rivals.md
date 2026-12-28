# Colony mode: can rivals build richer ships?

A study on the separate branch `belt-foundry/colony-richer-rivals`, on top of the passenger branch `belt-foundry/colony-settlers` (`262d201`). Colony only. Nothing here
is released, and the passenger branch does not wait for it.

Kenneth: "Also the AI never ended up building fab III ... ending ship is quite basic", "Also it didn't even make a drill II or more than one drill I" and "Can't the AI be a bit more complex?"

## Outcome

- **Rivals can now think of richer ships, and still do not build them, because they do not pay.** In 12 matches 3 of 48 rivals built a third Drill I. None built a Drill II, a Fabricator II or a Fabricator III. They earn as much as before (−30 ± 407 credits a rival) and bring as many people (16.2 a match, was 17.2).
- **That is not caution.** Rivals that were made to begin with a Drill II ended 942 credits behind the same companies without it. With a Fabricator II it was 1,136.
- **What limits them is selling and flying, not digging.** For all four together the exchanges want less than one hold of ore at a fair price, and ships fly 60 to 70 % of the time.
- **I would not release this branch now.** It changes nothing that a player sees. It is ready for the day when something pays for bigger machines.

## Why the ships are basic

**1. The list was short.** Rivals chose from 28 fixed steps (`CHOICES` in `design.ts`), each with a fixed place on the ship. There was no Drill II, no third drill and no Fabricator III on it, and the
second drill came only after more bunks. So Kenneth is right that they could not even think of most of this.

**2. A Fabricator III is out of reach.** Its parts cost about 6,700 credits at usual prices, 4,160 of that for 8 lattice, and a rival ends a match of 30 minutes with a profit of about 2,900. The exchanges do have lattice, 38 units at 575 credits. But they never had enough of
everything else at once: 24 trusses, 16 motors and 20 control units, at none of 39 saved moments.

**3. A longer list alone changes nothing, because the rest does not pay.** That is what most of this page is about.

One thing did not turn out as reported. On the passenger branch every one of 44 rivals in 11 matches bought a second Drill I, half of them by minute 2 and the last one in minute 6. 37 of them still had it at the end. The other seven had lost it. I could not see
Kenneth's match itself, so I do not know why no rival had one there.

The look ahead of 600 seconds was not the reason either. The yard already counted what rooms bring until the end of the match and not until the end of the look. A test holds that now, with Kenneth's numbers: rooms for 400 credits that bring 75 a minute from
the fifth minute on are worth +350 with 15 minutes left, −175 with 8, and −25 if only 10 minutes counted. Letting rivals think seven moves ahead instead of three changed their estimates by less than 1 %.

## What is new on this branch

- **Rivals think of 16 packages beside their plan** (`packages.ts`): one or two more Drills I, one or two Drills II, a Drill II with a bigger engine, Fabricator I, II and III, small and medium engines, passenger rooms with a
  bigger engine, bunks, two kinds of storage, and a second gun with a second shield.
- **They find places by themselves** (`places.ts`), on any ship: beside a corridor, with new corridor if it takes some, nothing in front of drills, guns, nozzles and airlocks, near the middle so that the ship still turns, and never where the passenger
  rooms of the plan go. The same check that players have says whether the ship can be built.
- **Power and bunks come along as needed.** Reactors while energy would be short, bunks while the drills would cut more than the bots bring in, three rooms at most.
- **The same accounts as for everything else.** Parts at the offers of the moment, the time to fetch and build, less turning, more weight, energy, hands, what the exchanges still take, and the time that is left. Nothing is free and nothing is known that a player does not see.
- **The plan comes first.** Only if none of its steps is worth it, a rival thinks about five packages, then about its plan again. With so many packages one always looks good by chance, so it takes only the best of all, if it brings a quarter of its price on top, and if it still does when
  weighed a second time.
- **The forecast of digging was measured anew**, with whole ships at real rocks. A Drill II was never in it before.

Rooms that a rival found are saved by their names and places. Old saves need nothing new.

## What limits a rival

Where the time of four rivals goes in 30 minutes, seeds 1 to 3: 60 to 70 % flying, 14 to 31 % at a rock. Their drills cut 5 to 20 % of the time and their fabricators run 4 to 27 %; most of the rest the fabricators have nothing to make that sells.

### Digging

Units a second that whole ships bring in at a rock, three rocks each, in the real game:

| Ship | Units a second |
|---|---|
| One Drill I | 1.4 |
| Two | 1.6 to 2.2 |
| Three | 1.8 to 2.5 |
| Four | 2.5 to 3.3 |
| Two and a Drill II, low at the back | 1.7 to 2.7 |
| Two and a Drill II, in a good place, with bunks | 2.7 to 3.4 |
| Two Drills II and one Drill I, with bunks | 4.4 to 5.4 |

So a Drill II does dig. Two of them fill the ship in a minute, where two small drills take two to three. But a trip is mostly flying, and what comes home has to be sold.

### The market

- **Ore.** At 80 % of the usual price or better the exchanges want about 100 units of iron and 70 of ice at a typical moment after minute 3. Carbon and copper they want hardly or not at all at half of the moments, and silica never (45 saved moments). That is less than one full hold of 250 to 300 units, for four rivals together, while rocks keep 250 to 585
  units each.
- **Goods.** A company with endless money that bought ore and sold what fabricators make of it, whenever that paid and with nobody else trading, got this much out of the whole market, on three saved matches:

  | Credits a minute | First 6 minutes | Over 16 minutes |
  |---|---|---|
  | Fabricator I goods | 75 to 100 | 28 to 39 |
  | and Fabricator II goods | 101 to 214 | 42 to 118 |
  | and Fabricator III goods | 109 to 234 | 43 to 125 |

  Most of it is offers that are there once. Most of what a Fabricator II adds is control units and batteries, up to 73 a minute, and next to nothing in one of the three. Over 16 minutes a Fabricator III adds −15 to +7. Four rivals have to share that.
- A rival digs 17 to 45 units of ore a minute over a match. One Fabricator I works through 40 to 80. A better machine has nothing to do as long as the first one waits for ore, and it needs what the first one makes.

## What each package is worth

What rivals reckon at 51 saved moments of three matches, for all that could decide just then. "Pays" means 30 credits or more over the price until the end of the match.

| Rooms, once the second drill stands | Price | More a minute | Worth until the end: middle, best | Pays | Pays at half the price | Parts not to be had |
|---|---|---|---|---|---|---|
| Third Drill I | 274 | +8 | −211, +451 | 5 of 29 | 9 of 29 | 6 of 39 |
| Third and fourth Drill I | 418 | +11 | −336, +442 | 3 of 20 | 5 of 20 | 15 of 39 |
| Drill II | 770 | +35 | −358, +1,272 | 4 of 20 | 11 of 20 | 15 of 39 |
| Two Drills II | – | – | – | – | – | 24 of 39, no place in the others |
| Drill II and medium engine | 1,612 | +26 | −1,229, −344 | 0 of 17 | 2 of 17 | 18 of 39 |
| One more Fabricator I | 258 | −5 | −338, +1,499 | 4 of 34 | 6 of 34 | 5 of 39 |
| Fabricator II | 1,020 | −15 | −1,301, −285 | 0 of 22 | 1 of 22 | 17 of 39 |
| Fabricator III | – | – | – | – | – | 39 of 39 |
| Medium engine | 737 | +4 | −723, −269 | 0 of 19 | 1 of 19 | 16 of 39 |

Prices are the middle of what the offers of the moment came to, with corridor, reactors and bunks. For this table drills could stand anywhere. In the game rivals keep the places of the passenger rooms free, and then a Drill II has no good place at about half of the moments.

- **The first extra drill pays, the next one does not.** In minute 1 a second Drill I brings 49 to 120 credits a minute more, for about 820 credits with its bunks. A Drill II in its place would bring 107 to 147, for about 1,335. After that the market is the limit, and a third
  drill brings 8.
- **Steel is what is missing, not trusses or motors.** A Drill II takes 28 steel. At a typical moment 19 units are for sale, and 18 of 39 rivals had no fabricator to make any. At all 15 moments where a rival could not have a Drill II it was for want of steel. The same goes for a Fabricator II (60 steel) and a medium engine. Only for two Drills II, and for a Fabricator III, are there too
  few trusses and motors as well.
- **A Fabricator II earns less than nothing.** It uses energy and hands, it has to be set up anew for each good, and there is hardly any ore left for it. With three times the demand for everything it paid at 1 of 22 moments, and at a quarter of its price also at 1 of 22.

## Do rivals reckon right?

Yes, as far as these matches can say. All four rivals were made to buy the rooms, with their own money and as soon as they had it, on seeds 1 to 3. They are compared with the same companies that chose for themselves (3,640 credits a rival).

| Made to buy | Built it | A rival that built it, against the same company | All rivals of a match | People a match |
|---|---|---|---|---|
| A Drill II first, instead of the second Drill I | 11 of 12, minute 3.3 to 8.9 | −942 | −896 ± 937 | 18.7, was 18.7 |
| A Drill II in minute 6 | 2 of 12, minute 9.8 and 11.8 | −1,970 | −757 ± 823 | 16.0 |
| A Fabricator II in minute 6 | 7 of 12, minute 9.7 to 13.8 | −1,136 | −262 ± 733 | 14.7 |

- With the Drill II first, a rival sold goods for 5,820 credits instead of 5,008, and spent 4,624 instead of 3,442. So it does earn more, but less than it costs. Rivals had reckoned with a gain, so they are too hopeful about it and not too careful.
- With the Fabricator II it was 5,888 sold and 4,219 spent.
- The others could not get the parts, or had no place for the room.
- This is only 12 companies each, and one company is easily 1,500 credits better or worse from match to match. The direction is the same everywhere, the size is not certain.

## The matches

Four standard rivals and nobody else. Seeds 1 to 6 were used while working on this, seeds 7 to 12 were not.

| Version | Matches | Profit of a rival | Difference | People a match | Rivals with a third Drill I | Drill II | Fab II, III | Drills at the end | Fabricators I at the end | Rooms without corridor | Without enough energy, % of the time |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Passenger branch, 30 min | 12 | 2,943 | – | 17.2 | 0 of 48 | 0 | 0 | 1.8 | 1.2 | 23 | 6 |
| **This branch, 30 min** | 12 | 2,913 | −30 ± 407 | 16.2 | 3 of 48 | 0 | 0 | 1.8 | 0.9 | 22 | 5 |
| of those, seeds 7 to 12: passenger branch | 6 | 2,745 | – | 14.7 | 0 of 24 | 0 | 0 | 1.8 | 1.2 | 23 | 5 |
| of those, seeds 7 to 12: **this branch** | 6 | 2,784 | +40 ± 647 | 13.7 | 3 of 24 | 0 | 0 | 1.8 | 0.8 | 22 | 4 |
| Passenger branch, 50 min | 4 | 4,919 | – | 51.0 | 0 of 16 | 0 | 0 | 1.8 | 1.0 | 26 | 10 |
| **This branch, 50 min** | 4 | 5,045 | +126 | 49.5 | 0 of 16 | 0 | 0 | 1.6 | 1.1 | 25 | 9 |

Bots are at work 39 % of the time in both. No unit and no cent was ever wrong. The matches of 50 minutes are seeds 1, 2, 7 and 8.

A match of 30 minutes takes 94 seconds of a processor here instead of 92. One decision takes 6.7 ms instead of 5.3 in minutes 5 to 8, the slowest 34 ms instead of 45, and 2.6 instead of 3.4 in minutes 12 to 14. Both were measured side by side on a busy computer. No phone was measured.

## What did not work

Per rival, against the passenger branch on the same seeds 1 to 6, 30 minutes. ± is two standard errors of the mean of the pairs, about a 95 % range.

| Version | Profit | People a match | Ships | Why not |
|---|---|---|---|---|
| Passenger branch | 3,142 | 19.7 | never more than two drills | |
| Packages weighed together with the plan, seven moves ahead, digging as fast as in the lab | −381 ± 477 | 10.0 | third drill in 6 of 24, Drill II in 4 of 24 | Half the passengers. Money for a Drill II is not there for berths |
| Plan first, digging as fast as in the lab | −233 ± 590 | 16.7 | 1.2 drills instead of 1.8 | They thought that one drill is enough |
| Plan first, careful forecast, packages after every round | −238 ± 449 | 19.3 | nothing but one engine | Took what looked good by chance |
| The same, and half the price of rooms still counts at the end | −362 ± 402 | 16.7 | no more drills either | Pays with money that is gone when the match is over |

## Other ideas from the order

- **An escort or a supply ship of its own.** A rival steers one ship, and so does everybody's planner. A second one needs a crew, reactor, engine and command room (about 1,200 credits without corridor) and a second pilot in the computer player. With the trades above it has nothing to carry that the first
  ship cannot. Not built, and not measured. A second gun and a second shield on the same ship are among the packages.
- **Buying ingredients for idle fabricators.** All of that trade together brings 28 to 39 credits a minute, see above, so 7 to 10 for each of four rivals. Not built.

## What would make richer ships worth it

I tried seven changes, each on seeds 1 to 3 with this branch's rivals. They are switches of the test tools (`reserve-knobs.ts`) and in no game. **None of them made a single rival choose a Drill II or a Fabricator II.**

| Change | Profit of a rival | Against 3,640 without it | People a match (18.7) | Third Drill I | Medium engine |
|---|---|---|---|---|---|
| Drill II, Fabricator II and medium engine at half the price | 3,138 | −502 ± 875 | 20.7 | 0 of 12 | 1 of 12 |
| Exchanges want three times as much ore | 3,365 | −275 ± 1,075 | 8.7 | 0 | 0 |
| Both of these | 3,584 | −56 ± 2,271 | 6.7 | 3 | 1 |
| Half the price of rooms still counts at the end | 3,020 | −620 ± 345 | 14.7 | 0 | 0 |
| Drill II of steel and wire, at the usual price | 3,128 | −512 ± 872 | 14.7 | 0 | 0 |
| Three times as much steel at the exchanges | 2,164 | −1,476 ± 1,072 | 16.0 | 1 | 2 |
| Three times as much steel, and half the price | 2,840 | −800 ± 961 | 28.0 | 0 | 2 |

With a Drill II of steel and wire at half the price, matches went exactly as without it: rivals lacked steel for it at the same moments.

The last row says most. There rivals could have a Drill II for 435 credits, and in 31 looks it paid once. What it would bring until the end was worth about 110 credits. So it is not the price and not the caution of rivals. A ship that flies most of the time and
cannot sell another load gets next to nothing out of cutting faster.

**What I would do:**

1. **Leave the prices alone.** Cheaper rooms do not make richer ships. More demand for ore even costs passengers: 7 to 9 a match instead of 19.
2. **If ships should grow, somebody has to go on paying for what big machines make.** The colony is the one with money: 37,000 to 49,000 of its 50,000 credits were left at the end of the matches in the passenger report that lasted 30 or 40 minutes. It could order parts for its own rooms as it grows, a few at a time until the end. I did not try that here. An earlier study of demand for parts was ended
   and switched off, so this needs Kenneth's word first.
3. **Do not count rooms as profit at the end.** At half of their price it cost profit and people and brought no bigger ship.

## Limits

- Three seeds for each trial and each forced purchase, twelve for the main comparison. A difference below about 400 credits a rival would not show in the main one, and below about 1,000 not in the trials.
- Rivals only count on parts that are on offer at that moment, or that they can make. One that buys steel bit by bit could have a Drill II more often: those that were made to buy it had it by minute 3 to 9. They did not earn by it.
- They keep places free for passenger rooms. At about half of the moments a Drill II then has no good place.
- The forecast for a Drill II is too hopeful early in a match, see above.
- Only standard rivals among themselves, no player. Relaxed rivals are only covered by the tests.
- Kenneth's own match was not available.

## Checks

On the game source of `b596942`, which this branch still has. Only study tools and this page came after it.

- All 36 test files in `tests/belt-foundry/colony`, among them the new `rivals-packages.test.ts` with 12 tests, and `difficulty` and `colony-practice`. Types are clean.
- A warp race of four rivals goes tick for tick as before: `ab52e530885394e188cfbe74`.
- Matches that the passenger branch saved in minutes 5, 10 and 14 go on without a fault, and saving and opening them every half minute changes nothing.
- No fault in the accounts of goods and money in any match on this page.
- Not run: the other tests of the repository, a browser, a phone, a match over the network.

To play one of the matches: `node --import tsx tests/belt-foundry/colony/rival-ships.ts seed=7 minutes=30`, with `set=steel:300,big:50` for a trial or `force=0:6:fabricator_II` for a purchase.
