# Guns, beams and shields after the follow-up version

Plan and results for the version in which cannons, beams and shields change. Kenneth's words are in [decisions.md](decisions.md). Nothing here is in 0.10.1 or in the version right after it.

## Values to test first

| | Light cannon | Heavy cannon | Light beam | Heavy beam |
|---|---|---|---|---|
| Damage | 40 every 2 s | **180** every 4 s (was 150) | **16 a second, without gaps** | **40 a second, without gaps** |
| Damage a second | 20 | **45** (was 37.5) | 16 | 40 |
| Takes | 1 steel, 5 energy a shot | 3 steel, 15 energy a shot | 16.7 energy a second | 36.7 energy a second |
| Range in cells | **55** (was 45) | **55** (was 70) | **50** (was 38) | **50** (was 54) |
| Materials | 16 steel, 4 motors | 40 steel, 8 trusses, **12 motors** (was 8) | 8 steel, 4 control, 4 batteries | 16 steel, **12 control** (was 8), **20 batteries** (was 12) |
| Worth, next to the light one | 336 | **1136, 3.4 times** (was 2.9) | 312 | **1080, 3.5 times** (was 2.4) |

| | Light shield | Heavy shield | Interceptor |
|---|---|---|---|
| Covers | 6 cells, **180°** (was all round) | 12 cells, **120°** (was all round) | **47 cells** (was 14) |
| Energy for each damage | 6 | **6** (was 5) | 1 steel and 5 energy a shot |
| Ready again after | | | **2.5 s** (was 1.5) |
| Materials | 6 steel, 4 coolant, 4 batteries | 18 steel, 12 coolant, **14 batteries** (was 10) | 8 steel, 2 motors, 2 control |

What the change of materials means, worked out with the recipes of the game:

| | Ore | Fabricator I | Fabricator II |
|---|---|---|---|
| Light cannon | 48 | 45 s | 22 s |
| Heavy cannon, now and tuned | 100, 124 | 87, 114 s | 54, 76 s |
| Light beam | 36 | 39 s | 24 s |
| Heavy beam, now and tuned | 76, 102 | 87, 121 s | 62, 100 s |
| Light shield | 28 | 33 s | 14 s |
| Heavy shield, now and tuned | 62, 78 | 70, 91 s | 42, 56 s |

What firing takes, next to what a ship makes and uses anyway:

| | Steel a minute | Energy a second | One reactor (90 a second) feeds | One Fabricator I (at most 60 steel a minute) feeds |
|---|---|---|---|---|
| Light cannon | 30, as much as 7.5 armor plates | 2.5 | 36 | 2 |
| Heavy cannon | 45, as much as 11 armor plates | 3.75 | 24 | 1.3 |
| Light beam | 0 | 16.7 | 5.4 | |
| Heavy beam | 0 | 36.7 | 2.5 | |
| Small thruster at full push | 0 | 20 | 4.5 | |
| Shield under one light cannon | 0 | 120 | 0.75 | |
| Shield under one heavy cannon | 0 | 270 | 0.33 | |

- One unit of steel is 40 damage in a light cannon, 60 in a heavy one, and 50 strength in armor.
- A shield pays 6 energy for one damage. A beam pays about 1. So shields hold through a store, never through a reactor alone.

## Known before any match

- **180 damage stops a command module with one hit.** A module stops below 30% of its strength. The command module has 220, so 154 is the most it survives in working order. A Fabricator I goes the same way. A light cannon (160) is not only stopped but gone. To compare: 150 damage every 3.3 s is also 45 a second and does not do that.
- Beams without gaps can no longer stop a light gun with one hit, and nothing of a big hit is lost on a weak module.

## How it is built

**Beams.** `damage`, `energy` and `reload` stay as they are in the catalogue, 24, 25 and 1.5 s and 120, 110 and 3 s. For a beam they say what it does over that time, spread evenly: after n ticks it has done `floor(n * damage / ticks)`. The gun remembers n in `timer`, which every save has already. While it fires there is one entry in `shots` with the same number, and only its end and its last tick change. Every gun still decides before anything is harmed.

**Shields.** A shot that crosses the drawn line from outside is stopped there. What counts is the point where it crosses, seen from the shield. A shot that comes in through the open side goes through. Shields are asked in the order in which the shot meets them, and each takes only what is left, so overlap never costs twice. Only the shields of the ship that is aimed at or struck count, never those of a bystander. Own shots pass own shields.

**Pictures.** The ray pulses in width and brightness, with a bright core and flickering sparks where it hits, heavier for the heavy one. Cannons get a flash, recoil, a shell one can follow, sparks and a short puff of smoke where it really hit. Damaged rooms smoke a little. Less of it from far away. All of it is worked out from the tick and the number of the shot, so nothing plays twice after a pause or coming back.

**Coverage on the map.** Kenneth wants to see it while flying, not only in the builder. For the selected own ship: where each gun can fire, what each shield covers, and how far the ship sees.

- Straight from the rules: the same `reachOf` that the builder draws and the same sight that the host uses, so the picture cannot say something else than the match does.
- Guns, shields and sight differ in line as well as in color. Guns that cover the same share one outline. Nothing is filled solid.
- What a module covers by design is a thin line. If it is off, empty, without its bots or damaged too far, the line is dimmed and broken, and only for the own ship, because only its owner knows that.
- One switch, and the phone remembers it, like the bot paths. No list of settings.
- While Move is dragged, the same lines lie around the ghost at the target, turned the way the ship will face there. It is only drawn: the order that is sent, collisions and the host stay as they are.
- Nothing is shown for ships of others.

**A light beam on the first ship.** Kenneth: "Intro / starter ship should start with a small beam weapon as well."

- The same light beam at the same place on every ship a match starts with, for people and rivals and in solo practice. It takes one bot and about 17 energy a second, but only while it fires.
- It is part of the first ship like the drill is, so nobody pays for it and it counts in the balance of goods from tick 0.
- The tutorial keeps its order: mine, make parts, build, how to win. **Try the beam** comes after that as an extra that can be left out (since 0.14.0). The practice game has a safe zone of 40 cells instead of 110, and a target without crew, engines or guns waits 85 cells away, with nothing in between. The steps are: fly out, tap Attack, tap a room, watch a bot take the post and others bring energy. It belongs to practice only. The target is not in the race and never does anything.
- Saved matches keep the ships they have. Only new matches start with it.

## To test

- Equal money, equal width, equal crew, each gun against each, with and without shields and interceptors, at four distances, three headings and both sides.
- Interceptor with 14, 30 and 47 cells, on its own.
- 180 every 4 s against 150 every 3.3 s for the heavy cannon.
- Shield arcs of 180 and 120 against others, and attacks from the side and from behind.
- Whole matches for pace: when heavy guns appear, how long a race takes, how much steel goes into firing.
- Saves in the middle of a beam, guests, pause, coming back, tick time and bytes.
- Coverage on the map: pictures at several zooms on both phone sizes, the angles measured in the picture against `bears` and the shield rule, a drag by touch with the ghost turned, the order that is sent compared with the switch on and off, and the time it takes to draw.
- The first ship with a beam: joined, staffed and supplied, the same for all seats, the first ten minutes and whole matches against the start without it, early attacks by rivals, old saves unchanged, practice target used and skipped, saved and resumed in the middle.
