import { expect, it } from 'vitest';
import { FleetGame } from '../src/games/naval/fleet/game';
import { frame } from '../src/games/naval/fleet/visibility';
import {
  bySite,
  chartLayout,
  plannedArrivals,
  visibleFleets,
} from '../src/games/naval/fleet/ui/chart-layout';
import { mapScreen } from '../src/games/naval/fleet/ui/map';
import { freshSettings, type Play } from '../src/games/naval/fleet/ui/view';

function planning(): Play {
  const game = new FleetGame();
  game.start(
    ['Blue', 'Gold', 'Coral', 'Jade'].map((name, slot) => ({ name, slot })),
    { seed: 5 },
  );
  const draft = game.idle(0);
  return {
    game,
    state: game.state,
    slot: 0,
    draft,
    preview: game.preview(0, draft),
    ui: freshSettings(),
    replay: false,
  };
}

it('offers every visible ship at a crowded place and the place itself, without revealing a hidden rival', () => {
  const v = planning(),
    site = v.state.places.length - 1;
  for (const s of v.state.ships) s.site = site;
  for (const b of v.state.vessels) b.site = site;
  v.state.vessels.push(
    { slot: 0, id: 1, site, kind: 'patrol', damage: null, rubies: 0 },
    { slot: 1, id: 7, site, kind: 'sub', damage: null, rubies: 0 },
  );
  v.draft = v.game.idle(v.slot);
  const units = visibleFleets(v);
  expect(bySite(units).get(site)).toHaveLength(9);
  expect(units.some((u) => u.vessel === 7)).toBe(false);
  v.ui.groupSite = site;
  const html = mapScreen(v);
  expect(html).toContain('9 ships here');
  expect(html).toContain('data-action="flagship" data-id="0"');
  expect(html).toContain('data-action="map-ship" data-id="3"');
  expect(html).toContain('data-action="map-vessel" data-id="1"');
  expect(html).not.toContain('data-action="map-vessel" data-id="7"');
  expect(html).toContain(`data-action="place" data-id="${site}"`);
  expect(chartLayout(v, 320, 286, units).berths.size).toBe(1);
});

it('uses the private or shared replay frame for both contact counts and their travel tracks', () => {
  const v = planning(),
    site = 5;
  v.state.vessels.push({ slot: 1, id: 7, kind: 'sub', site, damage: null, rubies: 0 });
  v.replay = true;
  v.frame = frame(v.state);
  v.previous = frame(v.state);
  const sub = v.frame.vessels.find((b) => b.id === 7)!;
  const old = v.previous.vessels.find((b) => b.id === 7)!;
  sub.viewers = 3;
  old.viewers = 2;
  old.site = 9;
  expect(visibleFleets(v).find((u) => u.vessel === 7)?.prior).toBeUndefined();
  v.shared = true;
  expect(visibleFleets(v).find((u) => u.vessel === 7)).toBeUndefined();
  sub.viewers = 15;
  expect(visibleFleets(v).find((u) => u.vessel === 7)?.site).toBe(site);
  old.viewers = 15;
  expect(visibleFleets(v).find((u) => u.vessel === 7)?.prior).toBe(9);
  sub.damage = { worth: 90, due: 8 };
  expect(visibleFleets(v).find((u) => u.vessel === 7)).toBeUndefined();
});

it('keeps planned arrivals separate from berthed ships and from replay fleets', () => {
  const v = planning();
  v.draft.path = [2];
  v.draft.vessels[0].path = [2];
  const fleet = visibleFleets(v);
  const map = chartLayout(v, 390, 380, fleet);
  expect(map.fleet.get(0)).toHaveLength(2);
  expect(map.arrivals.get(2)).toHaveLength(2);
  expect(map.ghosts.size).toBe(1);
  v.ui.groupSite = 2;
  expect(mapScreen(v)).toContain('0 ships here · 2 arrivals planned');
  v.replay = true;
  expect(plannedArrivals(v, fleet)).toEqual([]);
});

it('opens the wide view with distinct marks and readable labels, then restores painted landmarks where space permits', () => {
  const v = planning(),
    units = visibleFleets(v);
  const small = chartLayout(v, 320, 282, units);
  expect(small.illustrated).toBe(false);
  expect(small.sizes.every((s) => s >= 14)).toBe(true);
  expect(small.labels.size).toBeLessThan(7);
  for (const [id, dock] of small.berths) {
    const site = small.centers[id];
    if (small.anchored.has(id)) expect([dock.x, dock.y]).toEqual([site.x, site.y]);
    else expect(Math.hypot(dock.x - site.x, dock.y - site.y)).toBeGreaterThan(small.sizes[id]);
  }
  v.ui.camera = { x: 38, y: 66, zoom: 1.8 };
  const close = chartLayout(v, 390, 380, units);
  expect(close.illustrated).toBe(true);
  expect(close.shipSize).toBeGreaterThan(small.shipSize);
  expect(close.labels.size).toBeGreaterThan(small.labels.size);
});

it('separates every visible fleet touch target when all 28 ships spread across a short phone', () => {
  const v = planning();
  for (let slot = 0; slot < 4; slot++) {
    for (let i = 1; i < 6; i++) {
      v.state.vessels.push({ slot, id: slot * 6 + i, site: 0, kind: 'patrol', damage: null, rubies: 0 });
    }
  }
  v.draft = v.game.idle(0);
  for (const stride of [1, 3, 7]) {
    [...v.state.ships, ...v.state.vessels].forEach((u, i) => {
      u.site = (i * stride) % 41;
    });
    const layout = chartLayout(v, 320, 232, visibleFleets(v));
    const marks = [...layout.berths.values()];
    expect(marks).toHaveLength(28);
    expect(layout.anchored.size).toBeGreaterThan(0);
    marks.forEach((a, i) => {
      for (const b of marks.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2).toBe(true);
      }
    });
  }
});

it('only offers a mine with legal access and crew, and shows a registered shot by name', () => {
  const p = planning();
  expect(mapScreen(p)).not.toContain('data-action="mine"');
  p.state.ships[0].site = 7;
  expect(mapScreen(p)).not.toContain('data-action="mine"');
  p.draft.crane = 'capture';
  expect(mapScreen(p)).toContain('data-action="mine"');
  p.state.round = 4;
  p.draft = p.game.idle(0);
  p.draft.fire = {slot:1,system:'guns'};
  expect(mapScreen(p)).toContain('Fire at Gold');
  expect(mapScreen(p)).toContain('data-action="hold-fire"');
  p.state.ships[0].site = 9;
  p.draft.crane = 'off';
  expect(mapScreen(p)).toContain('Send ROV');
});
