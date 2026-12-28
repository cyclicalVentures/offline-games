/** Fault injection lives only in these Playwright pages. The production iframe,
 * hash-pinned package, store, localStorage and WebRTC channels are used throughout. */
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import type { Table, GameAction } from '../src/library/saves';
import { background, exchangeCodes } from './wifi-pair';

type Hand = Record<string, number>;
type Vertex = {
  id: number;
  adjacentVertexIds: number[];
  adjacentEdgeIds: number[];
  adjacentHexIds: number[];
  building?: { playerId: string };
};
type Hex = { id: number; type: string; numberToken: number; hasRobber: boolean };
type Board = {
  status: string;
  phase: string;
  turnOrder: string[];
  currentPlayerId: string;
  winnerId: string | null;
  players: {
    id: string;
    resources: Hand;
    isConnected: boolean;
    devCards: string[];
    hasLargestArmy: boolean;
    knightsPlayed: number;
    settlementsBuilt: number;
    citiesBuilt: number;
  }[];
  bank: Hand;
  hexes: Hex[];
  vertices: Vertex[];
  log: { text: string; playerId: string }[];
  settings: { victoryPoints: number };
  lastDiceRoll: number[] | null;
  lastDistribution: { resources: { resource: string; amount: number; playerId: string }[] } | null;
};
type Store = {
  getState(): {
    gameState: Board;
    startOnlineGame(): { valid: boolean; error?: string };
    dispatchAction(id: string, action: GameAction): { valid: boolean; error?: string };
  };
};
type Sent = { id: string; base: number; client: string; action: GameAction };
declare global {
  interface Window {
    testStore: Promise<Store>;
    sentMoves: Sent[];
    replies: { type: string; id: string; revision?: number }[];
    fault?: { key: string; mode: 'before' | 'after'; base: number; candidate?: Table; dropped: number };
  }
}
export async function installActionChecks(p: Page) {
  // Reimport the already evaluated adapter module in this frame only.
  // Keep test access out of the shipping sandbox and the parent window.
  await p.addInitScript({
    content: `
    if (window!==top) {
      window.replies=[];
      const post=MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage=function(message,...args) {
        if(message?.actionId && (message.type==='applied' || message.type==='rejected'))
          window.replies.push({type:message.type,id:message.actionId,revision:message.revision});
        return post.call(this,message,...args);
      };
      const revoke=URL.revokeObjectURL;
      URL.revokeObjectURL=function(url){
        window.testStore=import(url).then(m=>m.tableStore);
        revoke.call(URL,url);
      };
    }
  `,
  });
  await p.addInitScript(() => {
    if (window !== top) return;
    window.sentMoves = [];
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      const f = window.fault;
      if (f && key === f.key) {
        const { table } = JSON.parse(value);
        if (table.revision > f.base) {
          f.candidate = table;
          if (f.mode === 'before') throw new DOMException('Interrupted before commit', 'QuotaExceededError');
        }
      }
      put.call(this, key, value);
    };
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: unknown) {
      if (ArrayBuffer.isView(data)) {
        const part = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        if (part[0] === 0xbd) {
          const f = window.fault;
          if (f?.mode === 'after' && f.candidate) {
            f.dropped++;
            return;
          }
          // Each small guest command fits in a single frame.
          if (part[1] && part[2] === 123 && part.length < 1024) {
            let packet;
            try {
              packet = JSON.parse(new TextDecoder().decode(part.subarray(2)));
            } catch {
              return Reflect.apply(send, this, [data]);
            }
            const msg = packet.data?.payload;
            if (msg?.type === 'PLAYER_ACTION')
              window.sentMoves.push({
                id: packet.actionId,
                base: packet.revision,
                client: msg.clientId,
                action: msg.action,
              });
          }
        }
      }
      Reflect.apply(send, this, [data]);
    };
  });
}
const prefix = 'offline-games.catan.v1.';
const button = (p: Page, role: string) => p.locator('[data-role="' + role + '"]');
const automatic = (p: Page) => button(p, 'auto-roll');
const countdown = (p: Page) => p.frameLocator('iframe').locator('button[data-auto-roll]');
const current = (p: Page) => p.frames().find((f) => f.parentFrame() === p.mainFrame())!;
const raw = (p: Page, id: string) => p.evaluate((k) => localStorage.getItem(k)!, prefix + id);
const saved = async (p: Page, id: string): Promise<Table> => JSON.parse(await raw(p, id)).table;
const board = (t: Table) => t.state!.gameState as unknown as Board;
async function waitBoard(p: Page, id: string, revision: number) {
  await p.waitForFunction(
    ({ key, revision }) => {
      const t = JSON.parse(localStorage.getItem(key)!).table;
      return !t.pendingAction && t.revision >= revision && !!t.state.gameState;
    },
    { key: prefix + id, revision },
  );
}
async function leave(p: Page) {
  await button(p, 'leave').click();
  await button(p, 'choose').click();
  await button(p, 'host').waitFor();
}
async function resume(host: Page, guest: Page, id: string) {
  const open = (p: Page) => p.locator('[data-save="' + id + '"] [data-role=resume]').click();
  await open(host);
  await open(guest);
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
}
const paired = (p: Page) =>
  p.locator('.lib-bar [role=status]').filter({ hasText: '1 phone paired' }).waitFor();
async function act(p: Page, action: GameAction) {
  await current(p).evaluate(async (action) => {
    const state = (await window.testStore).getState();
    const result = state.dispatchAction(state.gameState.currentPlayerId, action);
    if (!result.valid) throw Error(action.type + ' ' + result.error);
  }, action);
}
// Choose two legal intersections beside the inputs needed for development cards.
// Leave their production numbers clear of competing settlements.
function placements(g: Board) {
  const tiles = (v: Vertex) => g.hexes.filter((h) => v.adjacentHexIds.includes(h.id));
  const apart = (a: Vertex, b: Vertex) => a !== b && !a.adjacentVertexIds.includes(b.id);
  for (const a of g.vertices)
    for (const b of g.vertices) {
      if (!apart(a, b)) continue;
      const owned = [...tiles(a), ...tiles(b)];
      if (!['field', 'mountain', 'pasture'].every((t) => owned.some((h) => h.type === t))) continue;
      const free = g.vertices.filter(
        (v) =>
          apart(a, v) &&
          apart(b, v) &&
          tiles(v).every((h) => !owned.some((x) => x.numberToken === h.numberToken)),
      );
      const c = free[0],
        d = c && free.find((v) => apart(c, v));
      if (c && d) return { order: [a, c, d, b], owned };
    }
  throw Error('No suitable initial intersections');
}
async function dice(host: Page, total: number) {
  await current(host).evaluate((total) => {
    const first = Math.floor(total / 2),
      second = total - first;
    let next = false;
    Math.random = () => ((next = !next) ? first - 0.5 : second - 0.5) / 6;
  }, total);
}
async function fault(host: Page, id: string, base: number, mode: 'before' | 'after') {
  await host.evaluate(
    ({ key, base, mode }) => {
      window.fault = { key, base, mode, dropped: 0 };
    },
    { key: prefix + id, base, mode },
  );
}
function verifyPayout(before: Board, after: Board, client: string, total: number) {
  const awards = after.lastDistribution!.resources;
  assert.ok(awards.some((a) => a.playerId === client && a.amount > 0));
  const expected = structuredClone(before);
  for (const { playerId, resource, amount } of awards) {
    expected.players.find((p) => p.id === playerId)!.resources[resource] += amount;
    expected.bank[resource] -= amount;
  }
  assert.equal(
    after.lastDiceRoll!.reduce((a, b) => a + b),
    total,
  );
  assert.deepEqual(after.bank, expected.bank);
  assert.deepEqual(after.players, expected.players);
  assert.equal(after.log.filter((e) => e.playerId === client && e.text.startsWith('rolled a ')).length, 1);
}

export async function checkGuestMoves(host: Page, guest: Page) {
  await paired(guest);
  const id = await host.evaluate(() =>
    Object.keys(localStorage)
      .find((k) => k.startsWith('offline-games.catan.v1.'))!
      .split('.')
      .pop()!,
  );
  const guestId = (await saved(guest, id)).client;
  const hostId = (await saved(host, id)).client;
  // Control only shuffle draws. The publisher performs its usual deck and
  // turn-order shuffles. Five point cards and three knights come out first.
  await current(host).evaluate(async () => {
    const state = (await window.testStore).getState();
    const random = Math.random;
    let remaining = 25;
    Math.random = () => {
      const n = remaining--;
      return n >= 21 ? (14 + 25 - n + 0.5) / n : n >= 18 ? (20 - n + 0.5) / n : 0.01;
    };
    try {
      const result = state.startOnlineGame();
      if (!result.valid) throw Error(result.error);
    } finally {
      Math.random = random;
    }
  });
  await waitBoard(guest, id, 1);
  const initial = await saved(host, id);
  await automatic(guest).click();
  assert.equal(await automatic(host).getAttribute('aria-pressed'), 'true');
  assert.equal(await automatic(guest).getAttribute('aria-pressed'), 'false');
  assert.equal(board(initial).currentPlayerId, guestId);
  assert.deepEqual(initial.state!.devCardDeckOrder.slice(-8), [
    ...Array(3).fill('knight'),
    ...Array(5).fill('victory_point'),
  ]);
  const { order, owned } = placements(board(initial));
  let rev = initial.revision;
  for (const [i, v] of order.entries()) {
    const player = i === 0 || i === 3 ? guest : host;
    await act(player, { type: 'PLACE_INITIAL_SETTLEMENT', vertexId: v.id });
    await waitBoard(guest, id, ++rev);
    await act(player, { type: 'PLACE_INITIAL_ROAD', edgeId: v.adjacentEdgeIds[0] });
    await waitBoard(guest, id, ++rev);
  }
  const before = await saved(host, id);
  assert.equal(board(before).phase, 'roll');
  assert.equal(board(before).currentPlayerId, guestId);
  const total = owned.find((h) => h.type === 'mountain')!.numberToken;
  await leave(guest);
  await leave(host);

  // Make a second live match through the same UI on the same installations.
  await button(host, 'host').click();
  await button(guest, 'join').click();
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
  await paired(guest);
  const other = await host.evaluate(
    (id) =>
      Object.keys(localStorage)
        .find((k) => k.startsWith('offline-games.catan.v1.') && !k.endsWith(id))!
        .split('.')
        .pop()!,
    id,
  );
  await guest
    .frameLocator('iframe')
    .getByRole('button', { name: /^ready$/i })
    .click();
  await host
    .frameLocator('iframe')
    .getByRole('button', { name: /start game/i })
    .click();
  await waitBoard(guest, other, 1);
  await leave(guest);
  await leave(host);
  const originalB = await Promise.all([raw(host, other), raw(guest, other)]);
  const unchanged = async () =>
    assert.deepEqual(await Promise.all([raw(host, other), raw(guest, other)]), originalB);
  await guest.reload();
  await resume(host, guest, id);
  await paired(guest);
  const uncommittedTotal = owned.find((h) => h.numberToken && h.numberToken !== total)?.numberToken ?? total;
  await dice(host, uncommittedTotal);
  await fault(host, id, rev, 'before');
  assert.equal(await automatic(guest).getAttribute('aria-pressed'), 'false');
  await automatic(guest).click();
  await countdown(guest).waitFor();
  assert.equal(await countdown(host).count(), 0);
  await background(guest, true);
  await countdown(guest).waitFor({ state: 'hidden' });
  await guest.waitForTimeout(2100);
  assert.equal((await saved(host, id)).revision, rev);
  await background(guest, false);
  await paired(guest);
  await countdown(guest).waitFor();
  console.log('Guest countdown paused while away and resumed on the verified seat.');
  await host.waitForFunction(() => !!window.fault?.candidate);
  const uncommitted = await host.evaluate(() => window.fault!.candidate!);
  verifyPayout(board(before), board(uncommitted), guestId, uncommittedTotal);
  const first = await guest.evaluate(() => window.sentMoves.at(-1)!);
  assert.equal(first.action.type, 'ROLL_DICE');
  assert.equal(first.base, rev);
  assert.equal(first.client, guestId);
  assert.equal(uncommitted.receipts?.[guestId]?.id, first.id);
  assert.equal((await saved(host, id)).revision, rev);
  assert.deepEqual((await saved(host, id)).receipts, before.receipts);
  assert.deepEqual(board(await saved(host, id)), board(before));
  assert.equal((await saved(guest, id)).revision, rev);
  assert.equal((await saved(guest, id)).pendingAction?.id, first.id);
  assert.deepEqual(await current(guest).evaluate(() => window.replies), []);
  await unchanged();
  console.log(
    'Interrupted the host write after roll evaluation. Original revision and pending guest move retained.',
  );

  await Promise.all([host.reload(), guest.reload()]);
  await host.locator('[data-save="' + id + '"] [data-role=resume]').click();
  await button(host, 'pair').waitFor();
  await dice(host, total);
  await fault(host, id, rev, 'after');
  await guest.locator('[data-save="' + id + '"] [data-role=resume]').click();
  await button(host, 'pair').click();
  await exchangeCodes(host, guest);
  await host.waitForFunction(() => !!window.fault?.dropped);
  const committed = await saved(host, id);
  assert.equal(committed.revision, rev + 1);
  assert.equal(committed.receipts?.[guestId]?.id, first.id);
  verifyPayout(board(before), board(committed), guestId, total);
  assert.equal((await saved(guest, id)).revision, rev);
  assert.equal((await saved(guest, id)).pendingAction?.id, first.id);
  assert.deepEqual(await guest.evaluate(() => window.sentMoves), [first]);
  assert.deepEqual(await current(guest).evaluate(() => window.replies), []);
  await unchanged();
  console.log(
    'Same move retried at its original revision. Dropped the response after the host committed one roll and payout.',
  );

  await Promise.all([host.reload(), guest.reload()]);
  await resume(host, guest, id);
  await paired(guest);
  await waitBoard(guest, id, rev + 1);
  assert.deepEqual(await guest.evaluate(() => window.sentMoves), [first]);
  assert.deepEqual(await current(guest).evaluate(() => window.replies), [
    { type: 'applied', id: first.id, revision: rev + 1 },
  ]);
  const replay = await saved(host, id),
    view = await saved(guest, id);
  assert.equal(replay.revision, committed.revision);
  assert.deepEqual(board(replay), board(committed));
  assert.deepEqual(replay.state!.devCardDeckOrder, committed.state!.devCardDeckOrder);
  assert.equal(view.revision, replay.revision);
  assert.equal(view.state!.localPlayerId, guestId);
  assert.deepEqual(board(view).lastDistribution, board(committed).lastDistribution);
  assert.deepEqual(board(view).lastDiceRoll, board(committed).lastDiceRoll);
  assert.deepEqual(
    board(view).players.find((p) => p.id === guestId),
    board(committed).players.find((p) => p.id === guestId),
  );
  assert.deepEqual(board(view).bank, board(committed).bank);
  await unchanged();
  console.log(
    'Replayed the identical action on a fresh channel. Dice, payout, log, hands, bank, deck and revision were unchanged.',
  );
  assert.equal(await automatic(guest).getAttribute('aria-pressed'), 'true');
  await longGame(host, guest, id, guestId, hostId, owned);
  await unchanged();
  console.log('Independent match B remained byte-for-byte unchanged on both phones.');
}
async function longGame(host: Page, guest: Page, id: string, guestId: string, hostId: string, owned: Hex[]) {
  const start = await saved(host, id);
  let rev = start.revision;
  assert.deepEqual(board(start).turnOrder, [guestId, hostId]);
  assert.equal(board(start).settings.victoryPoints, 10);
  const numbers = ['mountain', 'pasture', 'field'].map((t) => owned.find((h) => h.type === t)!.numberToken);
  const move = async (player: Page, action: GameAction) => {
    await act(player, action);
    await waitBoard(guest, id, ++rev);
  };
  const nextTurn = async (i: number) => {
    const [outgoing, incoming] = i % 2 ? [host, guest] : [guest, host];
    await move(outgoing, { type: 'END_TURN' });
    await dice(host, numbers[i % numbers.length]);
    await move(incoming, { type: 'ROLL_DICE' });
  };
  // Use the real End Turn controls on both phones. A double tap on
  // the native button during the second countdown must still roll once.
  for (const i of [0, 1]) {
    const [outgoing, incoming] = i ? [host, guest] : [guest, host];
    await dice(host, numbers[i]);
    await outgoing.frameLocator('iframe').locator('button[title="End Turn"]').click();
    await waitBoard(guest, id, ++rev);
    await countdown(incoming).waitFor();
    assert.equal(await countdown(outgoing).count(), 0);
    const sent = await guest.evaluate(() => window.sentMoves.length);
    if (i)
      await countdown(guest).evaluate((b: HTMLButtonElement) => {
        b.click();
        b.click();
      });
    await waitBoard(guest, id, ++rev);
    if (i) {
      await guest.waitForTimeout(2100);
      assert.equal(await guest.evaluate(() => window.sentMoves.length), sent + 1);
    }
    const rolled = await saved(host, id);
    assert.equal(rolled.revision, rev);
    assert.equal(board(rolled).phase, 'action');
    assert.equal(board(rolled).currentPlayerId, i ? guestId : hostId);
    assert.equal(board(rolled).log.filter((e) => e.text.startsWith('rolled a ')).length, 2 + i);
  }
  console.log('Automatic host roll and rapid guest double tap each committed exactly once.');
  for (const p of [guest, host]) await automatic(p).click();
  // 201 complete two-player rounds. The 200-entry activity log must wrap
  // many times while both seats continue taking real turns over the wire.
  for (let i = 2; i < 402; i++) {
    await nextTurn(i);
    if (i % 100 === 99) console.log(i + 1, 'legal turns completed');
  }
  const long = await saved(host, id);
  assert.equal(long.revision, start.revision + 804);
  const g = board(long);
  assert.equal(g.status, 'playing');
  assert.equal(g.phase, 'action');
  assert.equal(g.currentPlayerId, guestId);
  assert.equal(g.log.length, 200);
  const hand = g.players.find((p) => p.id === guestId)!.resources;
  assert.ok(hand.ore >= 11 && hand.wheat >= 10 && hand.wool >= 8);
  console.log('Still playing after 402 legal turns (201 rounds), with a rolling 200-entry log.');

  // Two settlements, five victory point cards, Largest Army and a city
  // upgrade. Every purchase and each knight uses the normal rules.
  for (let i = 0; i < 8; i++) await move(guest, { type: 'BUY_DEV_CARD' });
  for (let i = 0; i < 3; i++) {
    await nextTurn(0);
    if (i === 0) await move(host, { type: 'END_TURN' });
    else await nextTurn(1);
    const now = board(await saved(host, id));
    const empty = now.hexes.find(
      (h) => !h.hasRobber && !now.vertices.some((v) => v.building && v.adjacentHexIds.includes(h.id)),
    )!;
    if (i === 0) {
      assert.equal(now.phase, 'roll');
      const frame = guest.frameLocator('iframe');
      await guest.waitForTimeout(2100);
      assert.equal((await saved(host, id)).revision, rev);
      await frame.getByRole('button', { name: 'Dev Cards' }).click();
      await frame.getByRole('button', { name: /^Knight/i }).click();
      await frame.getByRole('button', { name: 'Play Knight' }).click();
      const targets = frame.locator('.robber-targets > g');
      await targets.first().waitFor();
      await automatic(guest).click();
      await guest.waitForTimeout(2100);
      assert.equal(await countdown(guest).count(), 0);
      assert.equal((await saved(host, id)).revision, rev);
      await automatic(guest).click();
      const index = now.hexes.filter((h) => !h.hasRobber).findIndex((h) => h.id === empty.id);
      await targets.nth(index).dispatchEvent('click');
      await waitBoard(guest, id, ++rev);
      const moved = board(await saved(host, id));
      assert.equal(moved.phase, 'roll');
      assert.equal(moved.players.find((p) => p.id === guestId)!.knightsPlayed, 1);
      await dice(host, numbers[1]);
      await frame.getByRole('button', { name: /^roll$/i }).click();
      await waitBoard(guest, id, ++rev);
      assert.equal(board(await saved(host, id)).phase, 'action');
      console.log(
        'Manual mode waited for a legal pre-roll Knight and a manual roll. No roll while targeting.',
      );
    } else await move(guest, { type: 'PLAY_KNIGHT', hexId: empty.id });
  }
  const nine = board(await saved(host, id));
  assert.equal(nine.status, 'playing');
  const settlement = nine.vertices.find((v) => v.building?.playerId === guestId)!;
  await move(guest, { type: 'BUILD_CITY', vertexId: settlement.id });
  const win = await saved(host, id);
  const finished = board(win);
  assert.equal(finished.status, 'finished');
  assert.equal(finished.winnerId, guestId);
  assert.equal(finished.log.at(-1)?.text, 'won the game!');
  const winner = finished.players.find((p) => p.id === guestId)!;
  assert.equal(winner.knightsPlayed, 3);
  assert.ok(winner.hasLargestArmy);
  assert.equal(winner.settlementsBuilt, 1);
  assert.equal(winner.citiesBuilt, 1);
  assert.deepEqual(winner.devCards, Array(5).fill('victory_point'));
  assert.equal(
    await current(host).evaluate(async () => {
      const state = (await window.testStore).getState();
      return state.dispatchAction(state.gameState.currentPlayerId, { type: 'END_TURN' }).valid;
    }),
    false,
  );
  const guestWin = await saved(guest, id);
  assert.deepEqual(board(guestWin), finished);
  await leave(guest);
  await leave(host);
  await Promise.all([host.reload(), guest.reload()]);
  await resume(host, guest, id);
  await paired(guest);
  await waitBoard(guest, id, rev);
  for (const [p, prior] of [
    [host, win],
    [guest, guestWin],
  ] as const) {
    const restored = await saved(p, id);
    assert.equal(restored.revision, rev);
    assert.equal(restored.state!.localPlayerId, prior.client);
    assert.deepEqual(restored.bindings, prior.bindings);
    assert.deepEqual(restored.state!.devCardDeckOrder, prior.state!.devCardDeckOrder);
    assert.deepEqual(board(restored), finished);
    assert.deepEqual(
      await current(p).evaluate(async () => (await window.testStore).getState().gameState),
      finished,
    );
  }
  console.log(
    'Guest won normally at 10 VP. Further play was refused. Reloaded both exact boards, winner, seats and deck.',
  );
}
