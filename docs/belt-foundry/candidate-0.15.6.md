# Belt Foundry 0.15.6, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/candidate-0.15.6` on the `cyclicalVentures` fork. It contains the signed 0.15.5 (`22688f3`), which stays as it is.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux, with touches made by the browser, or in the game's own code without a screen.

Only screens change. Rules, network, saves, prices, map and rivals are the same files as in 0.15.5.

## What is new

**The map goes along with your ship when you are close to it.** Zoom in until your ship fills the screen, and it stays in the middle while it flies and turns.

| You do this | The map does this |
|---|---|
| Zoom in on your ship, with fingers, the plus or a wheel | From the size at which Center shows the whole ship it holds the ship. Under your fingers it only goes along, and when you let go it glides to the middle |
| Zoom in closer, on a few rooms | It holds the place you zoomed to, also when the ship turns |
| Zoom out | Lets go once the ship no longer fills the screen. A little smaller is not enough, so nothing flickers at the edge |
| Push the map with one or two fingers | Lets go at once and does not come back by itself. Zooming in or Center brings it back |
| Tap a rock, a depot or another ship | Lets go. It goes on when you tap your own ship again, unless you pushed the map |
| Move or Attack | Stands still while you point. After the order, or Cancel, it goes on with the ship if it was held before, also if the ship turned or flew out of the window meanwhile |
| Open a panel, or turn the phone | The ship glides to the middle of what is still free |

**Center** works as before. It is only on your own phone: nothing is sent, and everybody in a match has their own view.

While the map holds your ship, a panel does not cover the room you tapped: the ship moves just far enough beside it. After you pushed the map it stands still when a panel opens, as before.

**How to win is a list now.** The race panel behind 0/3 in the top bar (also "How to win" in the menu), the first page of "How to play" and the first page of the tutorial show the same three conditions, as the game checks them:

- Build three rooms on **one ship**: Warp energy core, Hyperspace manifold and Warp GNC.
- Each one finished and switched on, with **energy** and **2 bots** at their posts.
- All three running **at the same time**. The first company to do that wins at once.

Above the list the race panel has one line for each company: its name, how far each of its three rooms is, and how many run.

Below that the race panel says that destroying rivals does not win and that a company that loses every ship gets a new one. Your own rooms list what they need in this match, with the pictures of the goods. The four versions of these amounts are the same as in 0.15.5.

On the smallest phones (320 points high) the zoom buttons hide while the first page of the tutorial is open, because the list needs their room.

## Matches that are already running

- Every match of 0.15.5 goes on as it is. `RULES_VERSION` stays 23, `SCHEMA` 10, `CONTRACT` 11.
- Phones with 0.15.5 and 0.15.6 can be in one match, by those numbers. One match with a 0.15.5 host and a 0.15.6 guest, and one the other way round, were played in Chromium: joined, started, and an order of the guest confirmed.

## What was checked

The code is `cc2aad1`. After it only these notes changed. Three commits were checked one after the other, and the later ones only changed the screens named here, so not everything was repeated:

| What | On which commit | Result |
|---|---|---|
| Type check and all unit tests | `cc2aad1` | 858 pass, 48 skipped as before (they need a slow real network or a study) |
| Browser checks: tutorial and solo match, all panels in 3 sizes, 208 phone layouts, goal, limits, resume, two phones, attack and others, Chromium and WebKit | `cc2aad1` | 53 of 53 |
| Browser checks: camera alone and with host and guest, both engines and 3 sizes, moving, shops, rooms, turning the phone and others | `81e51f8` (before `cc2aad1`, which changes one panel and its styles) | 38 of 38 |
| Drag and paint in the ship editor | `d4da874` (its code is the same since) | 8 of 8 |
| Four players: draft | `cc2aad1` | both engines pass |
| Four players: away, orders, pause, reload, again, blueprints, what they can afford, sound | `d4da874` (rules, network and saves are the same since) | 16 of 16 |
| A shot from host to guest | `cc2aad1` | passes. At the first try the page did not open within 11 seconds on the busy computer, before the game had started |
| 0.15.5 and 0.15.6 in one match, both ways round | `cc2aad1` | 2 of 2 |

**Real faults that these checks found, corrected before this version:** the map did not come back to a ship that had turned while an order was given; the first page of the tutorial pushed the zoom buttons off the smallest screen; the list pushed the standings below the edge of the race panel.

## What was not checked

- A signed build, the update from an installed 0.15.5, and any real phone. How the glide feels in a hand is for a real phone to say.
- `release-lock.json` and the signature are left to whoever signs. The lock still names 0.15.5.

What else is planned is in [remaining-work.md](remaining-work.md).
