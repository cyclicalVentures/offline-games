# Last Light

<!-- impeccable:product-schema 1 -->

## Platform

Offline-first mobile web PWA for iOS and Android.

## Users

Two to four friends around a cruise dining table. Each captain commands a flagship, named bots and the vessels built at their home port. The table can pass one phone or play on separate phones over an acoustic link.

## Product purpose

Last Light uses the Reaches. The map grows from 21 places for two captains to 31 for three and 41 for four. Captains put bots ashore for energy and titanium, build vessels and fit upgrades. Landing craft take outposts, patrol boats hunt vessels, submarines carry torpedoes and ROVs mine rubies. Seven upgrade paths give the four starting flagships different ways to contest the lighthouse. [Fleet rules](docs/naval-game-rules.md) · [Upgrades and vessels](docs/naval-ship-modules.md)

Short plays 10 rounds, Standard 14 and Long 18, about five minutes a round. After the opening ceasefire, captains race for cards and score 10 points each round for every complete region outside their own bay. Tied card winners each earn its full points. A three-game campaign rotates home ports and adds the scores across fresh starts.

## Game surface

A portrait-first illustrated naval game. Captains read the ranked flags, round, cargo and current card from two strips above the map. They plot courses on the water, choose vessels from the dock and work the systems on a side-on flagship. Tap the bot count to see where each bot is working and what each outpost earns. The **Orders** button, planned energy and **Ready** lever stay in reach while choosing crew, builds, upgrades or targets. A first mate supplies editable orders for a new captain. [Game screen](docs/naval-game-screen.md) · [Player-facing words](docs/naval-words.md)

Plans stay private through the handoff. The reveal shows ships sailing together, actions from 1st to 4th and the points earned. Close rivals have readings for crew, cargo, upgrades and damage. Distant readings carry their sighting round. A shared-phone replay shows what every captain could see.

## Constraints

All artwork, fonts and game code must be cached for offline use. Resolution must be deterministic and orders compact. A foregrounded phone must show when its captain is ready, when delivery is confirmed and when it is waiting for the table. Support reduced motion, device safe areas and keyboard controls. Pair color with numbers, symbols or text.

## Table radio

The separate lab measures two-way delivery on the actual phones. The host hears one to three guest uplinks. Each guest listens on two shared frequencies for receipts and numbered reveals. Both directions can change carrier and baud after missing a receipt, down to 75-baud BPSK. **Menu → Connections** shows each peer’s last received signal and attempted send. Fleet sends compact flagship orders plus a byte per vessel position in the table’s largest fleet. Each phone then plays the reveal locally.

The live build number is visible on the title screen so friends can compare installations before going offline. The cover and menu show the update check, download count, any failed file and a retry button. A captain in a match chooses when to restart. Smooth packet boundaries and a high operating band target low audibility for older adults. Local self-test and an acknowledgment from a different phone have separate results.
