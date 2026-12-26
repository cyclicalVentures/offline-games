# Belt Foundry 0.15.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.0` on the `cyclicalVentures` fork. It contains the signed 0.14.0 (`1cf6069`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

`CONTRACT` is 11, `RULES_VERSION` 20 and `SCHEMA` still 10. Phones with 0.14.0 and 0.15.0 refuse each other with a message that asks for the update.

## Medium and large thrusters

Three sizes instead of one. Bigger ones push more for each cell they take, but cost more, use more energy, steer worse and need more free room behind the nozzle: 2, 3 and 4 cells. None is best at everything. The old one keeps its number and all its values and is called Small thruster now. Values and test flights are in [thrusters.md](thrusters.md).

## The core of a new ship comes first

- A design can still be drawn and saved with nothing at all.
- **To place it, the parts for its core have to be in reach of bots:** command module, airlock, quarters, reactor, a thruster if it has one, and the corridors that join them. Placing it sets these parts aside once. Nothing is bought by itself.
- The rest of the ship can come later. The list of parts shows both, **To place it** and **The whole ship**, each with Needed, Available, Owned and Missing. For the Courier that is 62 and 74 steel.
- Bots build the core first and finish one room after the other, outwards from what stands.
- Rivals follow the same rule.

The exact rule is in [decisions.md](decisions.md#a-new-ship-and-its-core).

## Paint any part, and move several rooms at once

- Every part can be painted by dragging, edge to edge and without holes. A tap lays one.
- **Select several** in the ship editor: tap rooms or draw a box around them, then drag them together. All move or none. Moving costs nothing.
- One stroke or one move is one step of Undo. Nothing is spent before Apply.

More in [controls.md](controls.md#paint).

## Found and mended on the way

While this was built, a room that was shot away, put back and shot away again could exist twice. A test for whole fights found it. **It was never in a published version.** It is mended and has its own test.

## Saves

- Matches, ships, blueprints and unfinished designs stay as they are.
- A new ship that was begun before the update keeps everything that was brought to it and is finished. It is not asked for its core again. If the parts for the core are there, they are set aside from then on.
- A match with a medium or large thruster cannot be opened by older versions. They say so.

## What was checked

| Checked | Result |
|---|---|
| Types | no errors |
| All unit tests | 772 passed, none failed. 48 long sound tests were left out as usual. Tests that came later are only about moving a group and passed as well |
| The core rule | 24 tests: one unit short is refused and changes nothing, the exact stock is set aside once, a save in the middle of a delivery goes on the same and finishes the core first |
| Browser checks of every screen, one, two and four phones, over real connections | 64 passed in Chromium and WebKit. The three that did not are below |
| Painting, selecting, kept designs and damaged rooms by touch, 844 and 568 wide | passed in both engines |
| All three thrusters in the builder, turned each way, two screen sizes | passed in both engines |
| Four people: leaving, orders, pausing, reloading, playing again, blueprints | 6 runs passed in Chromium |
| 36 ships that 0.14.0 left half built, one or two at once, with 30, 70 and 100% of their parts | open unchanged, lose nothing, and every one was finished |
| 36 whole matches saved by six versions, 0.10.1 to 0.14.0 | open unchanged and went on for 9 minutes each or to the win, with all goods accounted for |
| 32 whole matches between rivals | half were over after 36.3 minutes, 36.2 with 0.13.0. All took between 32 and 45 minutes, and all had a winner |

**The three that did not pass at first**

- The check of room edges failed once in Chromium. It put a rival ship into a save and looked at it before the game had. It now waits, and passed four times.
- The new stress check with 380 rooms ran out of time twice in Chromium, on a processor slowed down six times while the computer was busy. By itself it passed in both engines and sizes. In the picture everything was as it should be. Choosing a part with a design that large may be slow on an old phone.

## What was not checked

- Put off until after the release: the four-phone parts for shortages and sound in Chromium and all of them in WebKit, buying and building a second ship in WebKit, and the layout with a made-up match in WebKit.
- A signed build, the update from an installed 0.14.0, and any real phone. That goes for painting and selecting above all: how it feels under a finger is not known from here.
- Catan Web and Last Light from start to finish. Nothing outside of Belt Foundry was changed.
- A fixture named "Dreamer" was asked for. Nothing with that name is in any branch, test or note that could be searched here, so it was not run.
- Fights with medium and large thrusters between people. Rivals do not build them.

## Not in this version

The new rivals. They are worked on and measured apart from this.
