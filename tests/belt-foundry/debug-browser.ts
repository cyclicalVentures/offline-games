// Browser-only tests. The host and guest deliberately share one page so the
// guest is tested with a real, readable host log already in the origin.
import { setLobby } from '../../src/lobby/role';
import { openTable } from '../../src/games/belt-foundry/net/fixture';
import { BrowserStore } from '../../src/games/belt-foundry/net/store';
import { Bridge } from '../../src/games/belt-foundry/ui/bridge';
import { debugMenu } from '../../src/games/belt-foundry/ui/debug';
import { decode, KEEP_LOGS, MAX_BYTES } from '../../src/games/belt-foundry/debug/format';
import { append, listLogs, readLog, removeLog, setEnabled, settled, type Batch } from '../../src/games/belt-foundry/debug/store';

function check(ok: unknown, reason: string): asserts ok {
  if (!ok) throw Error(reason);
}
const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const shell = document.querySelector<HTMLElement>('.bf')!;
  const life = new AbortController();
  setEnabled(true);
  const table = openTable({ host: 'Test Étoile', guest: 'Test & Moon' });
  await table.start({ mode: 'colony', seed: 11, rivals: 0, minutes: 30 });
  await table.advance(45);
  table.road.cut();
  await table.advance(70);
  table.road.mend();
  await table.advance(35);
  await settled();
  const logs = await listLogs();
  check(logs.length === 1 && logs[0].writer === table.host.debugWriter, 'Expected one host recording');
  const log = logs[0], text = await readLog(log);
  const { header, events } = decode(text);
  check(header.role === 'host' && header.mode === 'colony', 'Wrong recording');
  check(text.includes('Test Étoile') && text.includes('Test & Moon') && !text.includes(table.phones.guest.id), 'Missing display names or raw device ID');
  const link = events.filter(e => e[2] === 'network').map(e => e[3]);
  check(link.includes('reconnecting') && link.at(-1) === 'connected', 'Missing network events');
  check(!('recordDebug' in table.guest) && !('debugWriter' in table.guest), 'Guest has host control');
  debugMenu(shell, life.signal, table.guest);
  check(!shell.querySelector('.bf-debug'), 'Guest entered Debug');
  debugMenu(shell, life.signal, table.host);
  for (let i = 0; i < 50 && !shell.querySelector('.debug-list button'); i++) await delay(30);
  check(!shell.querySelector('[data-do=upload],.debug-info'), 'Debug preselected a recording');
  shell.querySelector<HTMLButtonElement>('.debug-list button')!.click();
  check(shell.querySelector('.debug-info')?.textContent?.includes('Recording'), 'Host cannot see active log');
  check(shell.querySelector('.bf-debug [data-do=upload]'), 'Missing synthetic upload control');
  check(!shell.querySelector('.bf-debug input'), 'Upload asks for credentials');
  shell.querySelector<HTMLButtonElement>('.bf-debug [data-do=upload]')!.click();
  await delay(30);
  check(!(await listLogs())[0].pending, 'Scripted click started an upload');
  setLobby('guest', 'Centre', 'belt-foundry');
  check(!shell.querySelector('.bf-debug'), 'Role change left private data visible');
  check(shell.querySelector<HTMLButtonElement>('.turn-debug')?.hidden, 'Portrait debug exposed');
  const home = shell.querySelector<HTMLElement>('.menu-bg [data-do=debug]')!;
  check(!home.getClientRects().length, 'Guest home exposes Debug');
  home.click();
  check(!shell.querySelector('.bf-debug'), 'Guest home re-opened Debug');
  const stage = shell.querySelector<HTMLElement>('.stage')!;
  stage.onclick = null;
  new Bridge(stage, life.signal, () => {}, table.guest);
  stage.querySelector<HTMLButtonElement>('[data-do=menu]')!.click();
  check(stage.textContent?.includes('Local recording includes') &&
    stage.textContent.includes('Only the host can export or upload manually'), 'Missing recording disclosure');
  check(stage.querySelector('[data-do=save]'), 'Guest menu did not open');
  check(!shell.querySelector('[data-do=debug], [data-do=export], [data-do=upload], .bf-debug'), 'Guest has export or upload');
  life.abort();
  setLobby();
  table.host.recordDebug(false);
  await settled();
  setEnabled(false);
  const saves = new BrowserStore();
  const game = await table.phones.host.store.load(table.host.match);
  check(game?.checkpoint, 'Missing host save');
  await saves.commit(table.host.match, { slot: game.slot, checkpoint: game.checkpoint, journal: game.journal });
  check(await saves.load(table.host.match), 'Missing browser save');
  await saves.remove(table.host.match);
  check(!(await saves.load(table.host.match)) && (await readLog(log)) === text, 'Save deletion changed recording');

  const line = JSON.stringify([20, 1744000011122, 'timing', 50, 1000, 100, 5000, 1]) + '\n';
  const batch: Batch = { header, writer: 'test', first: true, initial: true, text: line, tick: 20,
    confirmed: 20, checkpoint: 0, last: [0,0], previous: [0,[0,0]], closed: true };
  for (let i = 0; i < KEEP_LOGS + 1; i++) {
    await delay(5);
    await append('limit-' + i, batch);
  }
  const kept = await listLogs();
  check(kept.length === KEEP_LOGS && kept.every(l => l.id !== log.id && l.id !== 'limit-0'), 'Oldest logs not evicted');
  check(await readLog(log).then(() => false, () => true), 'Evicted log readable');
  const id = kept[0].id;
  const near = await append(id, { ...batch, first: false, text: line.repeat(Math.floor((MAX_BYTES - 600) / line.length)) });
  check(!near.full && near.bytes > MAX_BYTES - 600, 'Log did not reach near capacity');
  const full = await append(id, { ...batch, first: false, text: line.repeat(128), tick: 999 });
  check(full.full && full.bytes > near.bytes && full.bytes <= MAX_BYTES && full.tick === near.tick, 'Non-atomic limit');
  const limited = await readLog(full);
  check(limited.endsWith('"limit",999]\n') && new TextEncoder().encode(limited).length === full.bytes, 'Missing omitted tail');
  await removeLog(id);
  check(await append(id, { ...batch, first: false }).then(() => false, () => true), 'Late write resurrected log');
  const corrupt = await append('corrupt', { ...batch, text: '[0,0,"error","PRIVATE"]\n' });
  check(await readLog(corrupt).then(() => false, () => true), 'Tampered local log exported');
  return { link, mode: header.mode, retained: kept.length, stoppedAt: near.bytes, max: MAX_BYTES };
}
