import { expect, it } from 'vitest';
import { Contact, helm, stances } from '../src/games/belt-foundry/ui/controls';
import { sample } from '../src/games/belt-foundry/ui/fixture';
import type { OwnShipView, RivalShipView } from '../src/games/belt-foundry/shared';
function scene() {
  const v = structuredClone(sample);
  const ship = v.ships[1] as OwnShipView;
  ship.x = 850;
  const cabin = Object.values(ship.modules).find((m) => m.type === 'cabin')!;
  ship.modules[990] = { ...cabin, type: 'lightCannon' };
  const rival: RivalShipView = {
    owner: 1,
    name: 'Rival',
    own: false,
    x: 880,
    y: 120,
    heading: 0,
    at: 0,
    pivot: { x: 0, y: 0 },
    radius: 2,
    docked: [],
    sighting: 4,
    modules: {
      9: { type: 'smallHold', health: 82, built: true, x: 0, y: 0, rot: 0 },
      11: { type: 'cabin', health: 0, built: false, x: 0, y: 1, rot: 0 },
    },
  };
  v.ships[91] = rival;
  const contact = new Contact(91, 4, 1);
  return { contact, v, rival, ship, cabin };
}
it('only confirms a selected visible module and treats stances separately', () => {
  const { v, contact, ship } = scene();
  expect(stances(ship)).toContain('Auto');
  expect(stances(ship)).toContain('Hold');
  const html = contact.panel(v, 1, false).body;
  expect(html).toContain('aim:9');
  expect(html).not.toContain('aim:11');
  contact.pick(v, 11);
  expect(contact.review(v, 1).order).toBeUndefined();
  contact.pick(v, 9);
  expect(contact.review(v, 1).order).toEqual({ type: 'attack', ships: [1], target: 91, module: 9 });
  ship.route = [{ kind: 'attack', x: 0, y: 0, target: 91, module: 9, heading: 0, eta: 10 }];
  expect(contact.panel(v, 1, false).body).toContain('marked');
});
it('drops a stale module when replaced, lost, or seen again under a new sighting', () => {
  const { v, contact, rival } = scene();
  contact.pick(v, 9);
  rival.modules[9].type = 'airlock';
  expect(contact.review(v, 1).order).toBeUndefined();
  contact.pick(v, 9);
  const part = rival.modules[9];
  delete rival.modules[9];
  expect(contact.review(v, 1).order).toBeUndefined();
  rival.modules[9] = part;
  expect(contact.review(v, 1).order).toBeUndefined();
  contact.pick(v, 9);
  rival.sighting++;
  expect(contact.sync(v, 1)).toBe(false);
  expect(contact.review(v, 1).order).toBeUndefined();
  delete v.ships[91];
  expect(contact.review(v, 1).order).toBeUndefined();
});
it('protects both zones and truces without disabling a working armed station', () => {
  const { v, contact, ship, rival } = scene();
  contact.pick(v, 9);
  for (const m of Object.values(ship.modules)) if (m.type === 'thruster') m.on = false;
  expect(helm(ship)).toMatchObject({ state: 'Station', flight: false, disabled: false });
  expect(contact.review(v, 1).order).toBeDefined();
  v.corps[1].truce = 5000;
  expect(contact.review(v, 1).order).toBeUndefined();
  v.corps[1].truce = null;
  rival.x = v.map.depot.x;
  expect(contact.review(v, 1).order).toBeUndefined();
  rival.x = 880;
  ship.x = 224;
  expect(contact.review(v, 1).order).toBeUndefined();
});
it('counts redundant controls, offers reactivation and prevents disabled hull orders', () => {
  const { v, contact, ship, cabin } = scene();
  const spare = (ship.modules[991] = { ...cabin });
  cabin.status = 'broken';
  expect(helm(ship)).toMatchObject({ active: 1, total: 2, flight: true });
  spare.on = false;
  expect(helm(ship)).toMatchObject({ flight: false, offline: '991' });
  spare.on = true;
  expect(helm(ship).flight).toBe(true);
  spare.status = 'broken';
  expect(helm(ship)).toMatchObject({ flight: false, disabled: true, state: 'Derelict' });
  contact.pick(v, 9);
  expect(contact.review(v, 1).order).toBeUndefined();
  ship.activity = 'underConstruction';
  expect(helm(ship).state).toBe('Building');
});
