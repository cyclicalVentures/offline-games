# Last Light

<!-- impeccable:product-schema 1 -->

## Platform

Offline-first mobile web PWA for iOS and Android.

## Users

Two to four friends around a cruise dining table. Each captain commands a flagship, named bots and the vessels built at their home port. The table can pass one phone or play on separate phones over an acoustic link.

## Product purpose

The default Fleet game uses the Reaches. The map grows from 21 places for two captains to 31 for three and 41 for four. Captains put bots ashore for energy and titanium, build vessels and fit upgrades. Landing craft take outposts, patrol boats hunt vessels, submarines carry torpedoes and ROVs mine rubies. Seven upgrade paths give the four starting flagships different ways to contest the lighthouse. [Fleet rules](docs/naval-game-rules.md) · [Upgrades and vessels](docs/naval-ship-modules.md)

Short plays 10 rounds, Standard 14 and Long 18, about five minutes a round. After the opening ceasefire, captains race for cards and score 10 points each round for every complete region outside their own bay. Tied card winners each earn its full points. A three-game campaign rotates home ports and adds the scores across fresh starts.

## Game surface

A portrait-first illustrated naval game. Captains read the ranked flags, round, cargo and current card from two strips above the map. They plot courses on the water, choose vessels from the dock and work the systems on a side-on flagship. The planned energy and **Ready** lever stay in reach while choosing crew, builds, upgrades or targets. A first mate supplies editable orders for a new captain. [Game screen](docs/naval-game-screen.md) · [Player-facing words](docs/naval-words.md)

Plans stay private through the handoff. The reveal shows ships sailing together, actions from 1st to 4th and the points earned. Close rivals have readings for crew, cargo, upgrades and damage. Distant readings carry their sighting round. A shared-phone replay shows what every captain could see.

## Earlier rules

The cover and menu link to the previous game at `?classic=1`. Its Reaches chart adds nine sites per captain around a common Lighthouse and plays ten rounds. An empty tender can capture the Expansion Yard while its flagship captures the Station. Tenders ferry up to two bots to exposed 2× ports, and a single shot tows them Home. Captains can buy a second tender. A region card rewards holding an entire reach, the Inner Sea or a rival bay. Last light pays 12 VP on that chart. Tern Sound for four and four scalable compact charts play eight rounds without tenders. A three-chart campaign opens on the Reaches, rotates Homes and adds VP across three fresh starts.

## Constraints

All artwork, fonts and game code must be cached for offline use. Resolution must be deterministic and orders compact. A foregrounded phone must show when its captain is ready, when delivery is confirmed and when it is waiting for the table. Support reduced motion, device safe areas and keyboard controls. Pair color with numbers, symbols or text.

## Table radio

The separate lab measures two-way delivery on the actual phones. The host hears one to three guest uplinks. Each guest listens to the host for receipts and numbered reveals. Fleet sends compact flagship orders plus a byte per vessel position in the table’s largest fleet. Each phone then plays the reveal locally. Earlier rules use seven-byte Reaches orders for the flagship and its two tenders.

The live build number is visible on the title screen so friends can compare installations before going offline. Smooth packet boundaries and a high operating band target low audibility for older adults. Local self-test and an acknowledgment from a different phone have separate results.
