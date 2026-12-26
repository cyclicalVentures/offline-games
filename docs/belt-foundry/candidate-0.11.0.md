# Belt Foundry 0.11.0, candidate

For Kenneth, Fenix and whoever signs it. Branch `belt-foundry/crew-and-battery` on the `cyclicalVentures` fork. It starts from the frozen 0.10.1 (`a944e5e`), which stays as it is. The commit to sign is in the report that comes with this page.

**No real phone was used for anything here.** Everything ran in Chromium and WebKit on Linux.

## What is new

| For players | |
|---|---|
| No bots are kept back for carrying | [Bots go where they are needed](#bots-go-where-they-are-needed) |
| A battery room that keeps energy close to where it is used | [The battery room](#the-battery-room) |
| Thrust to weight as a third number above the grid of the ship builder | [Three numbers in the builder](#three-numbers-in-the-builder) |

`CONTRACT` is 8 and `RULES_VERSION` 15, so phones with 0.10.1 and 0.11.0 refuse each other with a message that asks for the update. Saved matches of 0.10.x open and go on, from then on with the new rules.

## Bots go where they are needed

Kenneth: "Don't explicitly reserve bots for hauling." Until 0.10.1 a ship kept 35 percent of its bots away from posts, and at least two, whatever there was to do. That rule is gone, and no other fixed number took its place.

Now posts and carrying are measured by the same thing: what stands still without it.

- A module that works keeps its bot until the batch is done. Nobody runs back and forth.
- Something that is needed and has waited for 3 seconds counts as much as an open post: a module whose energy falls under a quarter, a machine without ingredients, one that is full of finished goods, steel for a gun in a fight.
- A machine that only could start waits as long as another one stands still for want of something.
- The priorities that players set still come first.

The same ships did the same work with the old and the new rule:

| | Old rule | New rule |
|---|---|---|
| 4 fabricators, 10 bots, wire made in 4 minutes | 680 | 776 |
| 8 fabricators, 10 bots | 472 | 616 |
| 8 fabricators, 30 bots | 1808 | 1848 |
| 4 fabricators II, 10 bots, motors | 148 | 144 |
| 4 heavy cannons, 10 bots, shots in 90 s | 44 | 56 |
| 9 light beams, 10 bots, shots in 90 s | 205 | 235 |
| Fight and factory at once, goods made | 128 | 152 |
| 6 fabricators II with too little power | 80 | 88 |
| Mining, flying, first ship, enough bots for everything | the same | the same |

- Ships with too few bots gain most. With enough bots nothing changes.
- With too few bots they take up a new post up to 3.7 times a minute each. It was up to 1.7 times.
- Goods and energy add up to the last unit in all of these runs, and no ship came to a standstill for want of a bot.
- While it was measured, an old mistake came up: two bots could be promised the same goods from a machine that gives things away. Nothing was ever made twice, the second one walked for nothing. It is corrected here.

## The battery room

| | |
|---|---|
| Size | 2 × 2, a room that bots walk through |
| Holds | 3,000 energy, as 30 packets that can be counted |
| Materials | 8 steel, 4 batteries |
| Mass | 10, a reactor has 16 |
| Bots | None at a post |

- It makes nothing. Bots fill it from reactors and take from it.
- "Make sure bots draw from it with priority": whoever needs energy gets it from the nearest charged battery room that can be reached. Only when there is none, a reactor is used.
- It is filled last, with what modules do not need right now, and never from another battery room.
- If it is destroyed, the energy in it is gone, like in a reactor. One that is switched off or badly damaged still gives what it holds, but is not filled.
- The panel of a ship says what the battery rooms hold apart from what the reactors make each second.

What it is worth, in a long ship with one reactor and 20 bots at the back and the guns 18 cells in front. Shots in a fight of 90 s:

| Added to the ship | 4 heavy beams, need 147 energy a second | 8 light beams, need 133 | Worth in ingredients | Mass |
|---|---|---|---|---|
| Nothing | 90 | 334 | | |
| Battery room with 2,000 beside the guns | 95 | 363 | 204 | 10 |
| **Battery room with 3,000 beside the guns** | **99** | **380** | **204** | **10** |
| Battery room with 4,000 beside the guns | 106 | 405 | 204 | 10 |
| Two with 3,000 | 112 | 443 | 408 | 20 |
| Second reactor beside the guns | 112 | 446 | 248 | 16 |
| Second reactor at the back | 92 | 331 | 248 | 16 |

- In the first 30 s nothing makes a difference, because every module has energy of its own.
- A battery room beside the guns is worth more than a second reactor far away, because the way is what takes the time. A reactor beside the guns is still better, but it is heavier, costs more and needs a bot.
- 3,000 was chosen because it is useful in a long fight and does not replace a reactor.

## Three numbers in the builder

Bots and power are as in 0.10.1. The third number is thrust to weight, for flying ahead.

- It is the push of all thrusters that push ahead, divided by the mass of everything: rooms and what is aboard now. It comes from the same calculation the ship flies by, in cells a second gained every second. It has nothing to do with the gravity of Earth.
- The higher it is, the faster the ship gets going and stops. There is no number it has to reach, and nothing is forbidden because of it.
- A tap shows all four directions and the mass, empty and as it is now.
- On phones narrower than 700 points the word "advised" is left out, because three numbers do not fit otherwise. The bars and the signs say the same, and a tap opens the full text.
