// In-frame presentation only. No game scripts, random rolls or extra network events.
const sheep = `<g fill="none" stroke="none">
  <path d="M6 15v6m8-6v6" stroke="#b8e684" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M6 15v6m8-6v6" stroke="#25324a" stroke-width="1.6" stroke-linecap="round"/>
  <path fill="#fffce1" d="M2 12a4 4 0 0 1 2-6 4 4 0 0 1 6-2 4 4 0 0 1 7 2 6 6 0 0 1 1 9 4 4 0 0 1-6 2 4 4 0 0 1-6 0 4 4 0 0 1-4-5Z"/>
  <path fill="#cedab3" d="M3 13q6 4 12-2l2 5q-2 3-5 1a4 4 0 0 1-6 0q-3 0-3-4"/>
  <path fill="#1e293b" stroke="#d2fa98" stroke-width="1.3" d="M14 7Q9 4 10 8q0 2 3 2l2 4q4 4 6-1l1-4q4-4-2-3-3-3-6 1Z"/>
  <path fill="#fffce1" d="M13 7a3 3 0 0 1 4-4q4-1 4 4-2-1-4 1-2-1-4-1Z"/>
  <circle fill="#fff" cx="17" cy="10" r="1.1"/>
</g>`;

const icons = {
  paper: '<path fill="#fff2cc" d="M5 2h11l4 4v16H5z"/><path stroke="#765132" stroke-width="2" d="M8 9h9M8 13h9M8 17h6"/>',
  coin: '<circle cx="12" cy="12" r="10" fill="#ffc247" stroke="#995e18" stroke-width="2"/><path fill="#fff4a4" d="M12 4l5 8-5 8-5-8z"/>',
  cloth: '<path fill="#bc93ff" d="M3 6l11-4 7 3v13l-11 4-7-3z"/><path fill="#7852ad" d="M10 9l11-4v13l-11 4z"/><path stroke="#e7d6ff" stroke-width="2" d="M6 9v9m7-7 6-2"/>',
  wool: sheep,
  wood: '<path fill="#a3693a" d="M10 13h4v10h-4z"/><path fill="#48d2a2" d="M12 1 4 11h4l-6 8h20l-6-8h4Z"/><path fill="#178470" d="M12 1v18h10l-6-8h4Z"/>',
  brick:
    '<path fill="#ffb69a" d="m1 10 13-6 9 4-13 6Z"/><path fill="#db5939" d="M10 14 23 8v7l-13 6Z"/><path fill="#ff8256" d="m1 10 9 4v7l-9-4Z"/>',
  wheat:
    '<path d="m6 22 10-15" fill="none" stroke="#f8ba42" stroke-width="2.4"/><path fill="#ffd568" d="M15 8q-2-6 6-7 0 7-6 7m-2 3Q6 9 11 3q5 4 2 8m0 1q4-6 10-2-4 6-10 2m-4 5q-7-2-3-9 6 4 3 9m0 1q5-6 10-2-3 5-10 2"/>',
  ore: '<path fill="#b6c4db" d="m1 16 6-11 9-2 7 11-6 6H6Z"/><path fill="#eef6ff" d="m1 16 6-11 9-2-6 9Z"/><path fill="#7384a9" d="m10 12 13 2-6 6H6Z"/>',
};
const icon = (resource) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[resource] + '</svg>';

// The pinned Local Tabs client and Hotseat both render the same public board.
// Isolate that version-specific lookup here, inside the opaque frame. Read
// committed props only. A different renderer can still run its normal UI.
function boardState(root) {
  const key = Object.keys(root).find((k) => k.startsWith('__reactContainer$'));
  const current = root[key]?.stateNode?.current;
  if (!current) return;
  const queue = [current];
  for (let i = 0; i < queue.length && i < 300; i++) {
    const node = queue[i];
    const state = node.memoizedProps?.gameState;
    if (state?.players && state?.hexes && Array.isArray(state.log)) return state;
    for (let n = node.child; n; n = n.sibling) queue.push(n);
  }
}

// Only the published roll and distribution describe a payout. Hand changes
// can also be trades or discards, and other players' hands are private.
export function rollEvent(state) {
  if (state.phase === 'raid_choice') return; // Production waits for the final decision.
  const dice = state.lastDiceRoll;
  if (!Array.isArray(dice) || dice.length !== 2 || !dice.every((n) => Number.isInteger(n) && n > 0 && n < 7))
    return;
  const total = dice[0] + dice[1];
  const log = state.log
    .slice()
    .reverse()
    .find((e) => /^rolled a \d+$/.test(e.text));
  if (!log || log.text !== 'rolled a ' + total) return;
  const players = new Map(
    Object.values(state.players).map(({ id, name, color }) => [id, { id, name, color }]),
  );
  const roller = players.get(log.playerId);
  if (!roller) return;
  const awards = [];
  const hexes = Object.values(state.hexes);
  if (total !== 7)
    for (const item of state.lastDistribution?.resources ?? []) {
      const player = players.get(item.playerId);
      const kind = item.resource === 'grain' ? 'wheat' : item.resource;
      if (!player || !Object.hasOwn(icons, kind) || !Number.isInteger(item.amount) || item.amount <= 0)
        continue;
      const index = hexes.findIndex((h) => h.id === item.hexId);
      if (index < 0 || hexes[index].numberToken !== total || hexes[index].hasRobber) continue;
      awards.push({ index, player, kind, amount: item.amount });
    }
  const note = ['watch','knights','cities-knights'].includes(state.scenario) && total === 7 && !state.attacks ? 'The robber waits'
    : state.scenario === 'land-ho' && total === 7 ? 'No robber or pirate'
    : state.vessels && total === 7 ? 'Move the pirate'
    : state.scenario === 'voyage' && total === 7 ? 'Move the pirate'
    : (state.scenario === 'twin-isles' || state.settings?.routes) && total === 7 ? 'Robber or pirate'
    : state.gold?.length ? 'Choose resources' : undefined;
  return { key: log.timestamp + '/' + log.playerId, dice, total, roller, awards, note };
}

const el = (parent, tag, cls, text) => {
  const node = document.createElement(tag);
  node.className = cls;
  if (text !== undefined) node.textContent = text;
  parent.appendChild(node);
  return node;
};

function dressWool(root) {
  for (const svg of root.querySelectorAll('svg.lucide-cloud:not([data-wool])')) {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('transform', 'translate(-1.44 -1.44) scale(1.12)');
    group.innerHTML = sheep;
    svg.appendChild(group);
    svg.setAttribute('data-wool', '');
    svg.removeAttribute('aria-hidden');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Wool');
  }
}

function playerName(parent, player) {
  const name = el(parent, 'strong', 'og-player', player.name);
  name.style.setProperty('--seat', player.color);
  return name;
}

function fly(layer, node, target, award, delay) {
  const start = node.getBoundingClientRect();
  const end = target.getBoundingClientRect();
  const x0 = Math.max(18, Math.min(innerWidth - 18, start.left + start.width / 2));
  const y0 = Math.max(18, Math.min(innerHeight - 18, start.top + start.height / 2));
  const dx = end.left + end.width / 2 - x0,
    dy = end.top + end.height / 2 - y0;
  const bend = (dx < 0 ? -1 : 1) * Math.min(54, Math.abs(dy) * 0.16);
  const coin = el(layer, 'span', 'og-flight');
  coin.innerHTML = icon(award.kind);
  coin.dataset.resource = award.kind;
  if (award.amount > 1) el(coin, 'b', '', String(award.amount));
  const keys = Array.from({ length: 17 }, (_, i) => {
    const t = i / 16,
      arch = Math.sin(Math.PI * t);
    const x = x0 + dx * t + bend * arch,
      y = y0 + dy * t - 26 * arch;
    const scale = 0.68 + 0.6 * arch;
    return {
      transform: 'translate3d(' + x + 'px,' + y + 'px,0) translate(-50%,-50%) scale(' + scale + ')',
      opacity: i === 0 || i === 16 ? 0 : 1,
    };
  });
  coin.animate(keys, { duration: 625, delay, fill: 'both', easing: 'cubic-bezier(.27,.02,.35,1)' });
}

function payouts(layer, board, event, reduced) {
  const row = el(layer, 'div', 'og-receipts');
  const strip = document.querySelector('header button .lucide-package')?.closest('button')?.parentElement;
  const mobile = strip?.getBoundingClientRect();
  const area = board.getBoundingClientRect();
  const top = mobile?.height ? mobile.top - 1 : area.top + 6;
  row.style.top = Math.max(0, top) + 'px';
  row.style.left = area.left + area.width / 2 + 'px';
  row.style.width = area.width - 4 + 'px';
  const people = new Map();
  const destinations = new Map();
  for (const { player, kind, amount } of event.awards) {
    if (!people.has(player.id)) {
      const box = el(row, 'div', 'og-recipient');
      playerName(box, player);
      people.set(player.id, el(box, 'div', 'og-resources'));
    }
    const key = player.id + '/' + kind;
    if (!destinations.has(key)) {
      const gain = el(people.get(player.id), 'span', 'og-gain');
      gain.dataset.resource = kind;
      gain.innerHTML = icon(kind);
      destinations.set(key, { gain, count: el(gain, 'b', ''), amount: 0 });
    }
    const entry = destinations.get(key);
    entry.amount += amount;
    entry.count.textContent = '+' + entry.amount;
  }
  const columns = Math.min(people.size, Math.floor(area.width / 96) || 1, people.size === 4 ? 2 : 3);
  row.style.setProperty('--cols', String(columns));
  const tiles = board.querySelectorAll('.hex-tile');
  const pulses = new Set();
  let last = 0;
  for (const [i, a] of event.awards.entries()) {
    const { gain } = destinations.get(a.player.id + '/' + a.kind);
    const tile = tiles[a.index];
    const delay = Math.min(i * 72, 360);
    const motion = !reduced && tile && layer.animate;
    if (motion) {
      const token = tile.querySelector('text') ?? tile;
      if (!pulses.has(tile)) {
        pulses.add(tile);
        const r = token.getBoundingClientRect();
        const ping = el(layer, 'span', 'og-ping');
        ping.style.left = r.left + r.width / 2 + 'px';
        ping.style.top = r.top + r.height / 2 + 'px';
      }
      fly(layer, token, gain, a, delay);
    }
    const delivery = motion ? delay + 595 : 0;
    last = Math.max(last, delivery);
    gain.style.animationDelay = delivery + 'ms';
  }
  return last;
}

function play(root, board, event, announce, throwDice) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer = el(document.body, 'div', 'og-show');
  layer.setAttribute('aria-hidden', 'true');
  const timers = [];
  const after = (ms, fn) => timers.push(setTimeout(fn, ms));
  const stop = () => {
    if (layer.dataset.phase === 'toss') settle();
    timers.forEach(clearTimeout);
    layer.remove();
    delete root.dataset.ogRoll;
  };
  const rect = board.getBoundingClientRect();
  const stage = el(layer, 'div', 'og-stage');
  stage.style.left = rect.left + rect.width / 2 + 'px';
  stage.style.top = rect.top + rect.height / 2 + 'px';
  stage.style.setProperty('--rest', Math.max(0, rect.height / 2 - 48) + 'px');
  const tag = el(stage, 'div', 'og-name');
  playerName(tag, event.roller);
  const verb = el(tag, 'span', '', 'rolls');
  const pair = el(stage, 'div', 'og-pair');
  const settle = throwDice(pair, event.dice, reduced);
  root.dataset.ogRoll = 'toss';
  layer.dataset.phase = 'toss';
  after(reduced ? 0 : 1000, () => {
    settle();
    root.dataset.ogRoll = 'land';
    layer.dataset.phase = 'land';
    layer.dataset.dice = event.dice.join(',');
    verb.textContent = 'rolled';
    el(pair, 'strong', 'og-sum', String(event.total));
    const detail = event.awards.map((a) => a.player.name + ' gets ' + a.amount + ' ' + a.kind).join('. ');
    announce.textContent =
      event.roller.name + ' rolled ' + event.total + '. ' + (detail || 'No resources this roll.');
    if (!event.awards.length) {
      el(stage, 'span', 'og-none', event.note ?? (event.total === 7 ? 'The robber moves' : 'No resources this roll'));
      after(920, stop);
      return;
    }
    after(reduced ? 0 : 300, () => {
      layer.dataset.phase = 'payout';
      root.dataset.ogRoll = 'payout';
      const last = payouts(layer, board, event, reduced);
      after(last + 1150, () => {
        layer.dataset.phase = 'end';
        after(160, stop);
      });
    });
  });
  return stop;
}

export function watchTable(root, throwDice) {
  const announce = el(document.body, 'div', 'og-announcement');
  announce.setAttribute('role', 'status');
  announce.setAttribute('aria-atomic', 'true');
  let current, last, stop;
  function cancel() {
    stop?.();
    stop = undefined;
  }
  function refresh() {
    dressWool(root);
    const board = root.querySelector('.board-svg-root');
    if (!board) {
      current = last = undefined;
      cancel();
      return;
    }
    const state = boardState(root);
    if (!state || state === current) return;
    if (current && current.currentPlayerId !== state.currentPlayerId) cancel();
    const event = rollEvent(state);
    // A join, resync or remount can arrive with the last turn already in it.
    // The first snapshot is a baseline. Subsequent rolls have a fresh log ID.
    if (current && event && event.key !== last && !document.hidden) {
      cancel();
      stop = play(root, board, event, announce, throwDice);
    }
    if (event) last = event.key;
    current = state;
  }
  const observer = new MutationObserver(refresh);
  observer.observe(root, { childList: true, characterData: true, subtree: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });
  window.addEventListener('resize', cancel);
  window.addEventListener('pagehide', cancel);
  refresh();
}
