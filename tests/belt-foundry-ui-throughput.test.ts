import { expect, it } from 'vitest';
import { RATE_TICKS, TICK_RATE } from '../src/games/belt-foundry/shared';
import { recordGoods } from '../src/games/belt-foundry/core/throughput';
import { owned } from '../src/games/belt-foundry/ui/controls';
import { actual, nominal, shipRates } from '../src/games/belt-foundry/ui/throughput';
import { Scene, g } from './belt-foundry/scene';

it('labels real elapsed time, production, consumption and mining separately and reports a delivery shortfall', () => {
  const scene = new Scene(), h = scene.hull();
  scene.drain(scene.part(h, 'thruster'));
  const html = () => shipRates(scene.view(), scene.own(h), h.id, owned(scene.view()));
  const start = html();
  expect(start).toContain('Warm-up · 0 of 60 s');
  expect(start).toContain('1 room short · 75 energy unassigned');
  expect(start).toContain('Rated 90/s');
  expect(start).toContain('Generated</small><b class="">—');
  scene.run(30 * TICK_RATE);
  for (const [kind, units] of [['made', 1], ['used', 3], ['mined', 8]] as const)
    recordGoods(scene.state, h, kind, g('iron'), units);
  const row = () => html().split('data-key="rate-iron"')[1].split('</tr>')[0].split('</th>')[1].replace(/<[^>]+>/g, ' ').trim().split(/\s+/);
  expect(html()).toContain('Warm-up · 30 of 60 s');
  expect(row()).toEqual(['2', '6', '−4', '16']);
  scene.run(RATE_TICKS / 2);
  expect(html()).toContain('Last 60 s');
  expect(row()).toEqual(['1', '3', '−2', '8']);
  scene.run(RATE_TICKS / 2);
  expect(row()).toEqual(['0', '0', '0', '0']);
});

it('keeps ingredient and product rates distinct from per-batch counts', () => {
  expect(nominal('wire')).toBe('Max per min · 80 wire from 40 copper ore');
  expect(actual({ ticks: 30 * TICK_RATE, made: { wire: 8 }, used: { copper: 4 } })).toContain('16 wire from 8 copper ore');
  expect(actual({ ticks: 0, made: {}, used: {} })).toContain('Measuring');
  expect(actual({ ticks: 10, made: {}, used: {} })).toContain('No batches finished');
});
