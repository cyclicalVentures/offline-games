import { isPort } from '../chart';
import type { NavalGame } from '../game';
import type { Order, TenderOrder } from '../model';
import { planFleet, tenderName, tenderOrder, tenderRoutes, tenderCargo, setTenderOrder } from '../tenders';
import { button, safe } from './kit';

export function tenderPanel(game: NavalGame, slot: number, order: Order, index: number) {
  const boat = game.tenders.find((t) => t.slot === slot && t.id % 2 === index)!;
  const action = tenderOrder(order, boat.id),
    routes = tenderRoutes(game, boat),
    dest = game.sites[routes[action.route]],
    origin = game.sites[boat.site],
    cargo = tenderCargo(game, boat.id);
  const loads = (['berths', 'flagship'] as const)
    .map((withPlace) => {
      if (
        origin.owner !== slot ||
        (withPlace === 'berths' ? !isPort(origin) : game.ships[slot].site !== boat.site)
      )
        return '';
      return `<h3>${withPlace === 'berths' ? 'Pier' : 'Flagship'} transfer</h3><div class="ll-segments">${[
        1, 2, -1, -2,
      ]
        .map((count) => {
          const transfer = { with: withPlace, count },
            trial = { ...action, transfer };
          return button('tender-transfer', (count > 0 ? 'Load ' : 'Unload ') + Math.abs(count), {
            value: withPlace + ',' + count,
            selected: action.transfer?.with === withPlace && action.transfer.count === count,
            disabled: !!planFleet(game, slot, setTenderOrder(order, index, trial)).error,
          });
        })
        .join('')}</div>`;
    })
    .join('');
  const guards = dest.owner === null ? 0 : game.berths(dest.id).length;
  return `<p class="ll-intro">${safe(origin.name)} · ${cargo.length}/2 bots aboard${cargo.length ? ' · ' + cargo.map((b) => safe(b.name)).join(', ') : ''}</p>
    <h3>Course</h3><div class="ll-choices">${routes.map((id, i) => button('tender-route', i ? game.sites[id].name : 'Stay here', { value: i, selected: action.route === i, style: 'll-choice' })).join('')}</div>
    ${button('tender-lift', 'Lift at ' + dest.name, { glyph: 'lift', selected: action.lift, disabled: !isPort(dest) || dest.owner === slot, style: 'll-choice', test: 'tender-lift' })}
    ${action.lift ? `<p>${3 + guards > 4 ? 'Too many defenders to finish this round.' : 'Capture on beat ' + (3 + guards) + ' if the landing remains clear.'} No energy cost.</p>` : ''}
    ${loads}${action.transfer ? button('tender-transfer', 'Cancel transfer', { value: 'none', style: 'll-secondary' }) : ''}
    ${button('close-sheet', 'Back to orders', { style: 'll-primary ll-full' })}`;
}
export function tenderButtons(game: NavalGame, slot: number, order: Order) {
  return game.tenders
    .filter((t) => t.slot === slot)
    .map((t) => {
      const a = tenderOrder(order, t.id),
        site = game.sites[tenderRoutes(game, t)[a.route]];
      return button(
        'tender',
        tenderName(t.id) +
          ' · ' +
          site.name +
          (a.lift ? ' · Lift' : '') +
          (a.transfer
            ? ' · ' + (a.transfer.count > 0 ? 'Load ' : 'Unload ') + Math.abs(a.transfer.count)
            : ''),
        { value: t.id % 2, glyph: 'ship', end: 'arrow', style: 'll-choice', test: 'tender-' + (t.id % 2) },
      );
    })
    .join('');
}
export function changeTender(
  game: NavalGame,
  slot: number,
  order: Order,
  index: number,
  command: string,
  value: string,
): Order {
  const boat = game.tenders.find((t) => t.slot === slot && t.id % 2 === index);
  if (!boat) return order;
  const a = { ...tenderOrder(order, boat.id) };
  if (command === 'tender-route') {
    const route = Number(value),
      site = game.sites[tenderRoutes(game, boat)[route]];
    if (!site) return order;
    a.route = route;
    if (!isPort(site) || site.owner === slot) a.lift = false;
  } else if (command === 'tender-lift') a.lift = !a.lift;
  else if (value === 'none') a.transfer = null;
  else {
    const [place, num] = value.split(',');
    a.transfer = { with: place as NonNullable<TenderOrder['transfer']>['with'], count: Number(num) };
  }
  return setTenderOrder(order, index, a);
}
