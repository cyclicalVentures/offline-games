# Sonar Link

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Three to six friends on a cruise use a mix of iPhones and Android phones around one dining table. One phone hosts the session. Every player, including the host, captains a flagship.

## Product purpose

Play a competitive naval strategy game in one 35–45 minute sitting. Captains develop regions over several turns, read each other's ships and look for the move that breaks a rival's advantage. Changing public objectives award most of the victory points. At the end of the final round, the captain with the most victory points wins. A captain who outmaneuvers the whole table can win peacefully, though the strongest routes to victory usually bring ships into conflict.

The current PWA lets the group test two-way acoustic communication between their actual phones. It opens offline after an initial online visit.

## Constraints

Prioritize reliable close-range reception on a high carrier that most people aged 65 and over are unlikely to hear. Packet boundaries and symbol changes should be smooth. A local self-test and a reply from a different phone are distinct results.

## Design direction

Original cartoon naval art and a functional crew interface. The references are War.app and Subterfuge for the shared map, Cosmoteer for crew work, FTL for reading a ship's systems, Oxygen Not Included for understanding why work is waiting, and StarCraft for the outpost economy.

## Bots and outposts

Each captain has one roster of individual worker bots. First resolve who captures the outpost. Only after the capture succeeds do its available bots join that captain's roster. The captain can then assign them to a job at the outpost or bring them aboard the docked flagship. Each bot assigned to production occupies one berth and stays there between rounds. Its captain sails away with one fewer bot available to operate, supply or repair the ship.

**Titanium** supplies material for construction, refits and repairs. At a titanium yard, each bot assigned to salvage produces titanium. **Energy** powers equipment such as the winch and engine boost. At a tidal station, each bot assigned to a generator charges energy cells. For the first playtest, each staffed production berth yields one unit of its site's resource at round end. An empty outpost yields zero. A docked flagship can load the outpost's production. One charged cell holds one energy.

### Work aboard the flagship

In Cosmoteer, crew operate stations and physically carry supplies to them. The walk between rooms can limit how quickly a system runs. [Cosmoteer designer's notes](https://waltdestler.com/games/cosmoteer/)

For our flagship, rooms request concrete jobs. An empty winch requests a cell delivery. A damaged winch requests titanium and a repair. A ready winch requests an operator. Each bot claims an available job according to its standing priorities, travels to the room and does the work. One bot can carry a cell from the hold while a second brings titanium to a repair. Travel takes time even if all the materials are already aboard. Tapping a stalled room should give a specific reason, such as *Winch waiting for energy. Mica is taking a cell to the engine.*

## The first titanium and energy decisions

For the paper test, start round four at a two-berth titanium yard. Two bots working for two rounds have earned four titanium. The flagship also has two energy in its hold. Nearby, a neutral tidal station has two bots and a submerged landing platform. On this chart, raising the platform with the winch lets a captain dock and claim the station. A replacement lens arrives at the lighthouse in round six. The first crew to hoist it that round earns five victory points. A prepared winch could be meant for either destination.

For a capture example, Blue first takes control of the neutral tidal station. Its two bots, Pip and Rivet, now belong to Blue. Blue leaves Pip at the generator to earn one energy on the next full production round and brings Rivet aboard to keep the winch supplied. Taking both aboard would leave the station idle.

If Red later captures the station from Blue, try using the bots' physical locations for that second transfer. Red gains Pip at the station. Rivet is already on Blue's ship and continues working there. For this playtest the station contributes two distinct bots across both captures.

- **Add a salvage berth for three titanium.** Moving a third bot to the yard adds one titanium per staffed round, paying back the investment in three rounds. You could take a bot off the ship now or try to capture the tidal station and bring one of its bots back.
- **Fit a cell rack beside the winch for four titanium.** A bot can stock it with one energy before an encounter. The operator can start the lift immediately on arrival. After use, another cell has to make the trip from the hold. A nearby captain sees the loaded rack and has to guess your destination.
- **Reopen the tide gate for four titanium.** Post a bot to the controls and supply one energy per opening. The gate turns a two-move trip to the lighthouse into one. Moving one of your two salvage bots to the gate drops production from two titanium per round to one. A rival who takes the port can staff the gate and use the shortcut.
- **Stage a repair kit for two titanium.** Assign a bot to the vulnerable room before orders are revealed. If a rival disrupts it, the bot can use the kit to keep that room working through the first interruption. If the rival goes elsewhere, you keep the kit but the bot has spent that shift on watch. The winch still needs its energy and operator.

These are playtest prices. A permanent upgrade takes the ship's action in port that round.

For this first playtest, an ordinary lost engagement costs position or leaves a system needing repair. Both captains plan again next round. If Blue leads Gold nine points to seven and Gold forces Blue off the lighthouse, Blue still leads. If Gold then hoists the lens, Gold takes the lead twelve to nine. The points come from completing the announced objective.

## First match to playtest

Try simultaneous planning with one course, one ship action and any changes to bot assignments or job priorities. Nearby rivals can see clues from the last round, such as an active winch or a damaged engine. Their upcoming orders are hidden until everyone locks in. The host distributes a numbered set of orders. Each phone uses the same work steps to resolve bot movement, deliveries, production and scoring locally. Each capture and payout takes effect once, even if the host repeats the round.

Start the three-captain decision test on the coast described above. One captain starts at the staffed titanium yard. A second is within one move of the yard and the tidal station, and the third is within one move of the station and the lighthouse. Reveal the captains' orders together. Would the yard owner leave it exposed to gain bots and access to energy production? If two ships race for the station, who has a clear run at the five-point objective? Repeat with one rival's winch visibly damaged and see whose choice changes.

For this station, try awarding control to the first ship whose bots power and operate a working winch to finish the lift. An exact tie leaves the station contested for the round and its bots ashore. This rewards preparation and gives a rival something to anticipate. Also try six captains sending a pair to each of the three sites. All three outcomes should come from the same reveal.

The first playable rules still need to settle whether stations replenish bots between captures, what rivals can see, how long a damaged system takes to repair, and when production and scoring happen relative to an encounter. Use the table tests to tune costs, chart size and round count.

The first phone playtest needs a shared chart, a view of each captain's bots and queued jobs, a way to lock in orders, and a round report showing which ship gained ground, which job stalled and who scored. A phone that rejoins mid-match must recover the same bot locations, resource stocks and score as the host.
