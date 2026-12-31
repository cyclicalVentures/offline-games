import { afterEach, expect, it, vi } from 'vitest';
import { pairButton, refreshWifiControls, wifiControls } from '../src/lobby/controls';
import { setLobby } from '../src/lobby/role';
import { linkState, linkStatus } from '../src/lobby/state';
import { setupScreen, lobbyScreen, newSetup } from '../src/games/naval/fleet/ui/setup';
import { connectionRows } from '../src/games/naval/fleet/ui/connections';

afterEach(() => {
  setLobby();
  vi.unstubAllGlobals();
});

const hooks = {
  launcher: ['data-lobby="host"', 'data-lobby="join"'],
  four: ['data-role="host"', 'data-role="join"'],
  stratego: ['data-role="host"', 'data-role="join"'],
  'catan-web': ['data-role="host"', 'data-role="join"'],
  'last-light': ['data-action="host-setup"', 'data-action="join-setup"'],
  'belt-foundry': ['data-do="host"', 'data-do="guest"'],
};
for (const screen of Object.keys(hooks) as (keyof typeof hooks)[]) {
  it(screen + ' shares the same controls and follows role and game changes in place', () => {
    const [host, join] = hooks[screen];
    const html = wifiControls(screen);
    expect(html).toContain(host + '>Host over Wi-Fi</button>');
    expect(html).toContain(join + '>Join over Wi-Fi</button>');
    const controls = [{ disabled: false }, { disabled: false }];
    const hint = { textContent: '' };
    const group = {
      dataset: { wifiControls: screen },
      querySelector(key: string) {
        return key.includes('host') ? controls[0] : key.includes('join') ? controls[1] : hint;
      },
    };
    const root = { querySelectorAll: () => [group] } as unknown as ParentNode;
    for (const [side, disabled] of [
      ['restoring', [true, true]], ['host', [false, true]], ['guest', [true, screen !== 'four']],
      [undefined, [false, false]],
    ] as const) {
      setLobby(side, 'Bo <b>', 'four');
      refreshWifiControls(root);
      expect(controls.map(c => c.disabled)).toEqual(disabled);
      if (side === 'guest') {
        expect(hint.textContent).toContain('Bo <b>');
        expect(wifiControls(screen)).toContain('Bo &lt;b&gt;');
      }
    }
    refreshWifiControls(root, true);
    expect(controls.every(c => c.disabled)).toBe(true);
  });
}

it('distinguishes transport loss from a pending seat or an interrupted game update', () => {
  expect(linkState(false, [])).toBe('unpaired');
  expect(linkState(false, [], 'Lost')).toBe('lost');
  expect(linkState(false, [{ up: true }, null])).toBe('lost');
  expect(linkState(true, [])).toBe('pairing');
  expect(linkState(false, [{ up: true }, { up: false }])).toBe('reconnecting');
  expect(linkState(false, [{ up: true, synced: false }])).toBe('syncing');
  expect(linkState(false, [{ up: true, synced: true }])).toBe('connected');
  expect(pairButton('four', { full: true })).toBe('');
  expect(pairButton('belt-foundry', { state: 'pairing' })).toContain('disabled>Pairing…');
  expect(pairButton('catan-web', { state: 'reconnecting' })).toContain('>Pair again');
});

it('Last Light keeps sound-only setup independent and displays the current Wi-Fi seat', () => {
  const s = newSetup();
  s.step = 'sound';
  const setup = () => setupScreen(s, { resumeHost: true, resumeCrew: false, resumeLocal: false }, false, '');
  setLobby('guest', 'Bo', 'last-light');
  expect(setup()).not.toContain('data-wifi-role');
  expect(setup()).toContain('Host a game');
  s.transport = 'wifi';
  expect(setup()).toContain(wifiControls('last-light'));
  expect(setup()).toContain('Resume as host');
  const wifi = { state: 'connected', full: true, seatState: () => 'connected' as const } as const;
  const lobby = lobbyScreen(false, [], s, false, '', wifi);
  expect(lobby).not.toContain('data-wifi-pair');
  const rows = connectionRows([{ slot: 0, name: 'Bo', status: 'lost', attempts: 1, confirmed: 0 }], false, wifi);
  expect(rows).toContain(linkStatus(wifi.state));
  expect(rows).not.toContain('Lost contact');
  expect(rows).toContain('0 of 1');
});
