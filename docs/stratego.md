# Signal Ridge

This is a two-phone hidden-rank game for the Stratego option in Offline Games. The map, mountain signal posts, badges, battle presentation and player guide are original. There are no vendor images, services, builds or runtime dependencies.

## Engine review

Reviewed against the signed 0.22.57 source at `a28bd18eedf63aa43553e02b282713faf8bb03db`.

* Selected [benletchford/stratego.io at c4de75b](https://github.com/benletchford/stratego.io/tree/c4de75b84f3361102e3154fe47d8b39521f1b8b3), tree `36039fe588d5fb6462a699346290fad0cd77fe95`. The [license](https://github.com/benletchford/stratego.io/blob/c4de75b84f3361102e3154fe47d8b39521f1b8b3/LICENSE) is MIT, copyright (c) 2015 Ben Letchford. The [verbatim notice](../src/games/stratego/Ben-Letchford-MIT.txt) also ships in the offline field guide. The README excludes the third-party piece graphics. No client assets, artwork, build scripts, server or storage code were imported.
* Reviewed the library exports in `src/lib.rs`, board and inventory in `constants.rs` and `models.rs`, masking in `board_utils.rs` and [move checks, combat, scout traversal, two-square rule and 16 tests](https://github.com/benletchford/stratego.io/blob/c4de75b84f3361102e3154fe47d8b39521f1b8b3/src/game_logic.rs). The TypeScript port in `src/games/stratego/rules.ts` uses a flat signed board, contemporary rank numbers and the existing browser toolchain. It needs neither Axum nor a WASM build. The Rust model only recognizes flag capture as terminal and its board utility exposes all ranks after play. This port checks mobility and continues masking after the result.
* Compared [jsdev/stratego at dca6a5d](https://github.com/jsdev/stratego/tree/dca6a5d335fe26532a31c16f620dba8e5ebf1360), tree `fc953ac7d9059b86a8abb4fc2233b384f3091cc6`. Its [license](https://github.com/jsdev/stratego/blob/dca6a5d335fe26532a31c16f620dba8e5ebf1360/LICENSE) is MIT, copyright (c) 2015 Thomas Brekelmans. The server's SetOfPieces lists the army, but Game.start and Board.reset are empty. Board marks only one lake and Cell defaults false to true. The examined piece constructors supply ranks without a move or combat resolver. No rules tests appeared in the tree. No code taken.
* SHA-256 of reviewed raw files, in order, for reproduction without executing either project

```
85724e7eed3bbe6df52459ff5562c1706a62ceac7afed79dd0c12a2ba52c376f  stratego.io/LICENSE
e4aa4b981629195f5456e13b0edae94ddc11437f65dca814ff4220cce6f5d7c3  stratego.io/src/game_logic.rs
83b4713c4ab064a18f01b0e29122bb6043748f0726fb602703a2bd0c56e1d840  stratego.io/src/models.rs
3f07771e305c570bc5ffd38b61e094bcced212a2ca65c6f215fba542da0e6e67  stratego/LICENSE
```

## Edition

[PlayMonster Original](https://www.playmonster.com/wp-content/uploads/2018/06/StrategoOriginal_Rules.pdf), pp. 3–6, specifies the 40-piece game, red first, 10 high, distance attacks by scouts, three crossings and an anti-pursuit rule. No Infiltrator. [International Stratego Federation game rules](https://isfstratego.kleier.net/docs/rulreg/isfgamerules.pdf), articles 5 and 10–13, resolve the edge cases.

* Each side counts its own consecutive moves. The fourth crossing of the same two squares by one piece is illegal even on attack. Scout paths count the squares passed through.
* Threats are orthogonal neighbors. The piece must flee on the very next move. A continuous pursuer cannot threaten a fleeing piece again by repeating an earlier board position. Immediate reversals still obey the two-square limit. Board identity follows physical pieces by their setup squares, independent of hidden rank.
* Capturing the flag wins immediately. Otherwise the only side with legal moves wins. If neither can move the result is a draw. No tournament clock or arbiter.

## Private play and recovery

The host chooses a lobby phone before starting. The lobby announces only a title and a match UUID. The launcher opens that title on connected guests. Existing MatchPort and GameRoute streams check the match and carry the game messages. QR, pasted codes, sound pairing, standby, revocation and signed update transfer remain lobby functions.

The authority binds blue to the chosen verified phone ID and client. Additional phones receive a watch view. Orders have no player field. Each order must match the current match, private revision, phase, turn and board. Revisions count committed moves and that player's own setup changes, so simultaneous edits do not invalidate one another. Private reshuffles are acknowledged only to the editing player. All views hide the opposing pieces, even after combat or a win. The most recent battle and the ranks of losses are public. Quiet moves carry coordinates only.

Each match uses its own local save. The host saves before announcing a change. A guest saves its projected view and any pending order, checks the fresh view after reconnect and resends only an outstanding order at the original revision. Spectators have no match save. The host browser is trusted. Its private storage contains both armies. Losing that save prevents recovery from the guest view.

## Local checks

With the repository dependencies and Playwright Chromium already present, run these from the project root.

```sh
node_modules/.bin/tsc --noEmit
node_modules/.bin/vitest run tests/stratego.test.ts tests/lobby*.test.ts tests/wifi*.test.ts tests/library.test.ts tests/four-drop.test.ts tests/peer-update.test.ts tests/fleet-rules.test.ts tests/session.test.ts tests/sound-pairing.test.ts
node --import tsx scripts/e2e-stratego.ts
```

The browser script starts a loopback development preview and opens three separate browser profiles. It exercises QR image reading and pasted codes, guest auto-open, forged order rejection, rank masking on the actual stream, mobile target sizes, setup, rotation, standby promotion, a cold reload, both save roles, special attacks, a flag win and a return to Four Fathoms. It prints the temporary screenshot directory. It does not prepare or sign a release.
