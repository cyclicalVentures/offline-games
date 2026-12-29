# Belt Foundry release notes

For each published app version, add one entry at the top of
`src/games/belt-foundry/release-notes.ts`. Use the numeric package version.
Keep every published entry. Omit candidates that did not ship.
The Vite build checks the list before it signs the app.

## Write for a player

1. Compare the changes with the last public version. Verify each statement in the
   shipped source, a release record or a repeatable game test.
2. Use the ASD-STE100 writing principles in the
   [Simplified Technical English specification](https://www.asd-ste100.org/assets/files/ASD-STE100_ISSUE9.pdf).
   Write one idea per sentence. Use active verbs and positive statements where
   possible. Use the same name for the same control or part. Use the names in the game.
3. Use at most 20 words per sentence. Say what changed or what the player can do.
   Include a mode or a new-match restriction if it affects the statement.
4. If only another game changed, state that Belt Foundry did not change in this
   release. Do not add a guessed feature, a commit ID, a date suffix or filler.
5. Run `npx vitest run tests/belt-foundry/release-notes.test.ts` and
   `node --import tsx scripts/e2e-belt-foundry-release-notes.ts solo`.
   Repeat the phone check with `warp` and `colony`. Inspect the text on a phone-sized screen.
   The automatic checks cover order, length, version and common placeholder text.
   A reviewer must check technical accuracy, vocabulary and sentence structure.

## Historical scope

The first-parent Pages history and each published version file identify the 50
builds from 0.8.1 to 0.22.30. Compare the matching source revisions, the
`candidate-*.md` files in this directory and the Colony release records.
The published list skips 0.9 and 0.22.9, 0.22.12 and 0.22.16. The catalogue
contains selected player-facing changes from each published version.

## Recording play

The running app supplies the version. A local player ID selects the Belt Foundry
record on this device. Setup shows the changes after the last new match through
the running version. Without that record, it identifies the previous version as
unknown and offers the older entries separately. Earlier builds did not record
this information.

**Got it** hides the card for this version. Only a new match that reaches play
advances the separate play record. Downloads, practice, saved matches, an
interrupted seat, Ready and failed starts leave that record intact. No record
enters a match save or a network message. If storage fails, the tab keeps the
record until it closes.
