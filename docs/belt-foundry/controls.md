# Touch, lists, questions and panels

What changed in how Belt Foundry is held, touched and read after 0.10.0. The rules of the game are the same.

**No phone was used for any of this.** Everything ran in Chromium and WebKit on Linux. The parts that only an iPhone can answer are marked below.

## Drag parts and rooms

- One finger drags a part out of the list, sideways or as soon as it leaves the list. A finger that starts up or down scrolls the list.
- Above the grid the part snaps to the cells above the finger. Red means it does not fit there. A red part can still be put down and moved later, and Apply stays off until it fits.
- A room that is there already moves the same way. It keeps its number and costs nothing again. A damaged one stays, and says that it has to be repaired first.
- Dropped outside the grid or back on the list, nothing changes. One drag is one step of Undo, and so is one stroke of corridors.
- Two fingers only move and zoom the view. A second finger during a drag or a stroke takes it back, and so do a call, another app or a turned phone.
- The builder for blueprints outside of a match does all of this too.

### Paint

Since 0.15.0 every part can be painted, not only corridors and plating.

- Choose a part. **A tap lays one. A drag moves the view**, with a part in the hand as without one.
- **Hold still for a third of a second, then drag, to paint.** A gold ring around the finger says that it paints now, and an Android phone gives a short buzz. The parts lie one after the other along the way of the finger, edge to edge and turned as chosen, without holes however quick it is.
- Lifting the finger ends it. The next drag moves the view again, there is no switch that stays on.
- A finger that moved before the ring came stays a drag, also when it rests later. A second finger, another app, a lost touch or turning the phone ends everything, and nothing is laid.
- Places that are taken, outside of the grid, or in front of a nozzle, a muzzle or an airlock are left out and shown in red. If nothing at all fits, the line below says why.
- That line also counts what the stroke lays, what it takes, and what nobody owns yet.
- One stroke is one step of Undo. Nothing is spent before Apply.

### Select several

- The button with the dashed frame turns it on, and **Done** turns it off. Then a tap adds a room or takes it out, and a drag over empty cells draws a box around rooms. They get a frame together.
- Drag one of them and all move by the same cells. They keep their numbers, how they are turned and what is in them, and cost nothing again.
- It is all or none. If one would lie on another room, would leave the grid, or is damaged, none moves, and the line below says which one and why.
- Rooms that come loose from the corridors, or stand in front of a nozzle, may be put down, as with a single room. They are red, the line says what is wrong, and Apply stays off until it is put right.
- The whole move is one step of Undo, and what was selected stays selected.

![A new part above the grid](screenshots/controls/drag.webp)

`scripts/e2e-belt-foundry-paint.ts` checks painting and selecting, and `scripts/e2e-belt-foundry-drag.ts` the rest, at 844 × 390 and 568 × 320. The fingers are touch points sent to the browser itself, so it makes the pointer events and decides where they go. In WebKit these touch points never scroll a page and never make a click. The script therefore imitates the moment at which a browser takes a finger away for scrolling. A real iPhone may be quicker to do so than the script.

## Hold it sideways

**When the ship changes while you draw.** Rooms get shot off, plans are cancelled, or an order arrives after its answer got lost. The builder then goes on from the ship as it is now and keeps what you changed: rooms you added, moved or took away. A room that is gone from the ship does not come back, and one that you already ordered is not ordered twice. The line under the title says "Ship changed · your draft is kept". Looking at the ship and going back stores no draft. If there is a draft but nothing to undo, for example after a reload, **Reset draft** is in the bottom bar in the place of Undo.

An upright phone shows a turning phone and "Turn your phone sideways" over the whole game, in the menus too. The game behind it stays as it is: open panels, half typed numbers, the draft in the builder and a match that is running. Turned back, everything is where it was. An open keyboard does not count as an upright phone. The game picker, its Wi-Fi lobby and the pairing windows work both ways.

When a phone of the match is missing, the card about it lies below the request, and both can be read. All its buttons work on an upright phone.

![Upright: the game, a missing phone, the game picker and its pairing window](screenshots/controls/upright.webp)

`[data-turn-status]` in that notice is empty and hidden. Text put there shows below the sentence. Checked by `scripts/e2e-belt-foundry-portrait.ts`.

## Lists and questions of our own

- Every list is drawn by the game (`ui/picker.ts`): recipe, order type, transfer partner and what to throw out. Recipes show what goes in, what comes out and how long it takes. Orange amounts are not on the ship.
- Every question is, too (`ui/ask.ts`). Cancel has the focus, and a tap beside it cancels. The match goes on behind it.
- The pairing windows have the look of the game or of the game picker, whichever they opened from.

![Recipes](screenshots/controls/recipe.webp)

![Order types at 568 × 320](screenshots/controls/order-type.webp)

`scripts/e2e-belt-foundry-controls.ts` walks through all of it and fails on a `<select>`, on a window of the browser and on any control with a look from the browser.

| For tests | |
| --- | --- |
| The closed list | `[data-do="pick:recipe"]`, `pick:kind`, `pick:peer`, `pick:discardKind`. `data-value` is what is chosen |
| The open list | `.picker [role=option][data-value="steel"]`, closed by `[data-do="unpick"]` |
| A question | `.ask` with `[data-do="yes"]` and `[data-do="no"]` |
| Both steps at once | `choose(page, 'recipe', 'steel')` in `scripts/belt-foundry-input.ts` |

Saved games of Catan Web ask in the same way before they are deleted, and for a new name (`src/library/sure.ts`). Nothing in the library opens a window of the browser any more. What is left belongs to the phone: the keyboard, and its questions about the camera and the microphone.

## The strip at the bottom of the screen

Kenneth's iPhone shows a teal strip below the game when it is opened from the home screen. The same strip appears here if the page is made 59 points shorter than the screen, which is what others report for installed apps. The game took its height from `100dvh`, which follows the short page, and below it the colour of the game picker showed.

- An installed app now takes `100vh`, the whole screen. A browser tab keeps `100dvh`, because there the bars come and go.
- While the game is open, everything around it has its dark colour, and `theme-color` does too. Both go back when it closes.
- The buttons keep their distance from the home bar.
- The manifest is unchanged. It is shared by all games, and a phone may keep the colours it had when the app was installed. Nothing here depends on it.

**This is not proven on a phone.** The known cause is gone. Whether it was the only one shows on Kenneth's iPhone. If a strip is still there, `?phones=1` (Remembered phones) lists under Screen what the phone measured when the game opened, came back and was turned. `game … to …` below the height of the screen is the strip. The numbers stay on the phone.

`scripts/e2e-belt-foundry-screen.ts` makes the page too short in both engines, opens everything as an app and as a tab, and looks at the last rows and the corners of 160 pictures. With `BEFORE=1` on the old code, the last 59 rows were teal from edge to edge.

![Before and after, with a page that is 59 points too short](screenshots/controls/strip.webp)

## What comes first in a panel

First what is going on and what is wrong, then the thing a player opens the panel for, then the rest. Settings that most players never need are at the very end below a quiet "Advanced". Nothing was taken away, and all defaults are the same.

![Fabricator, drill, reactor, gun and storage room. Before above, now below](screenshots/controls/panels.webp)

| Panel | Came first before | Comes first now |
| --- | --- | --- |
| Fabricator | Reasons on two lines each, batch, recipe, then stock limit, priority and switch | Reasons, staff and energy, recipe, batch, goods. Stock limit, priority and switch are under Advanced |
| Drill, thruster, command module | Priority and switch right below the state | State, staff and energy, what the room is for, who is there. Priority and switch are under Advanced |
| Reactor | Priority and switch right below the state | State, energy a second, staff, what it is for. The rest is under Advanced |
| Guns, shields, interceptor | Priority and switch before what the gun does | Reasons, damage, staff and energy, what it does, what is loaded. The rest is under Advanced |
| A room that is switched off | "Switch on" below the priority | "Switch on" directly below the reason |
| Quarters, airlock | Priority and switch | What it is for and who is inside |
| Storage room | The filter | How full it is and with what. The filter is under Advanced, goods that wait to be moved stay on top |
| Planned room | What is on site | What is still needed |
| Corridor, plating, wedge | State and what it is for | Fine as it was. There is nothing to set |
| Systems | Rooms in the order in which they were built. Rename beside Construction | Rooms that need the player on top, chosen when the panel opens so that nothing moves below a finger. Bot paths and Rename at the end |
| Construction | The table. How to read it stood before what to do and the Buy buttons | The table, what to bring, buy or make, the Buy buttons. How to read it comes last. Build and Cancel stay in sight |
| Bots | How many posts are staffed, then each bot | Fine as it was |
| Cargo | Reserved and inbound goods | What is on board, then transfers, then storage rooms. Reserved, inbound and Jettison at the end |
| Transfer | Two tables. Amount and Send were below them, out of sight | Partner, range, Send or Receive, amount. The button to send stays in sight, and so does Fly to depot when it is too far |
| Jettison | Cargo, amount, warning | Fine as it was, only shorter |
| Storage filter | The goods, with Save always in sight | Fine as it was |
| Flight orders | The route. Queue, Move, Stop | The route. Move, Stop, Queue. How to react to attacks stays below the route |
| Asteroid | What it has. Queue, Mine here | What it has. Mine here, Queue |
| Depot | Approach stood out even right beside it, Market below all goods | Market on top. Approach stands out when it is far, Transfer when it is near |
| Resources | New | Fine: what can be mined, then what each fabricator makes. The way to the depot stays in sight |
| A made good | New | Fine: how many and where, the recipe. Ore, other uses and rooms follow. The market stays in sight |
| An ore | New. What it is stood before where it is | How many and where, then the nearest rocks to tap, then what it is |
| Your ships, Rename | One thing each | Fine as it was |
| Project race | The goal, then your own progress | Fine as it was |
| Alerts | The newest first | Fine as it was |
| Target module | Why Attack is off was below the whole list | It is above the list |
| Depot account | Money, goods, more space, orders | Money, goods, orders, more space |
| Market, order book | Prices, with Buy and Sell always in sight | Fine as it was |
| Order ticket | Amount and price, with the result beside them and Review always in sight | Fine as it was |
| Number pad | One thing | Fine as it was |
| Part in the builder | What it does, all numbers, notes, then what it is for | What it does and what it is for, power and crew first among the numbers, notes, price. Choose stays in sight |
| Construction parts in the builder | Power, crew and size, then what was moved, then the table | Power, crew and size, the table, what to do, the Buy buttons. What was moved or comes back stands at the end, and only if there is any |
| Blueprints: name and list beside the builder | New | Fine: name, save, then the others to open |
| Blueprints: the list on its own | New | Fine: work that is not saved yet first, New blueprint always in sight. The question before deleting stands in the same place |
| Builder | The tree of parts, the grid, and what to do with the chosen part | Fine as it was |
| Pause card | New | Fine: why it waits, who is there, Resume |
| Flight menu | New order: Pause first | What is wrong with the connection stands above Pair again. The rest is fine |
| A phone is missing | New | Fine: who, what to do, how far it is, the buttons |
| Lobby of a match | Who is there, what is missing, rivals, map seed | Fine: Ready and Start stay in sight, the map seed is last |
| Solo setup, guide, title | The start button, the lesson | Fine as it was |
| Saved matches | New: each has a name and Rename beside it | Fine: the newest first, with its name, who plays and when it was. Rename is beside it. Delete only appears below a match that can no longer be opened |
| Rename a saved match | New | Fine: one field and two buttons, above the keyboard too |
| Practice card | The next step | Fine as it was |
| Match result | Who won and why | Fine as it was |
| Buttons of a ship at the bottom | Systems, Move, Stop, Build, Cargo, Transfer, then Auto collect and combat | Fine as it was |

The game has no settings of its own yet.

`scripts/e2e-belt-foundry-panels.ts` opens the panels on a filled match at 956 × 440, 844 × 390 and 568 × 320 in both engines. It checks the order and what is in sight without scrolling, then uses every button that moved. On the smallest size only the first thing has to be in sight, because a panel there has room for about five lines.
