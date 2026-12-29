import {
  CELL,
  PRACTICE_TARGET,
  STARTER,
  type OwnShipView,
  type View,
  GOOD_INFO,
  MADE,
  RECIPES,
  type Stock,
  type Good,
  MODULES,
  type ModuleType,
  units,
  isRaw,
  isProtected,
} from '../shared';
import { distance, type Point } from './gestures';
import { button, esc } from './icons';
import { winning } from './winning';

/** What the match is about, before anything else. */
const goal: [string, string][] = [
  // With the conditions themselves instead of a text.
  ['Build a warp drive', ''],
  [
    'Follow the race',
    'Tap 0/3 to see what each room needs. All three at once on one ship win. In a match, check rivals here too.',
  ],
  [
    'Start mining',
    'Drill ore. Fabricators make parts. Bots build the rooms.',
  ],
];
const walk: [ModuleType, string][] = [
  [
    'command',
    'A bot at the controls steers your ship. Move lets you set a destination and drag to aim the bow.',
  ],
  ['thruster', 'The rear thrusters push the ship forward. You can edit in flight.'],
  ['plating', 'Plating protects rooms. Bots can’t walk through it.'],
  ['quarters', 'Your bots live here. They return between jobs. Build quarters to add more bots.'],
  ['corridor', 'Bots walk along corridors. Put one beside every room, and its door appears by itself.'],
  ['reactor', 'The reactor makes energy packets. Watch for yellow bolts as bots refill machines.'],
  ['storage', 'These stacks pay for new rooms. Bots also bring ingredients from here.'],
  ['airlock', 'Bots leave through this hatch to fetch floating ore. Keep Auto collect on.'],
];
const phases = ['intro', 'tour', 'drill', 'mining', 'collect', 'fab', 'recipe', 'output', 'done', 'target', 'finish'] as const;
type Phase = (typeof phases)[number];
export function firstRecipe(stock: Stock) {
  return MADE.find((k) => {
    const r = RECIPES[k];
    return (
      r.tier === 1 &&
      Object.entries(r.inputs).every(([g, n]) => (stock[g as Good] ?? 0) >= n)
    );
  });
}
export function nextBatch(s: OwnShipView) {
  for (const [id, m] of Object.entries(s.modules)) {
    const f = m.fab;
    if (f?.good && !f.batch && !f.rate && f.limit !== null && f.have >= f.limit)
      return { module: +id, good: f.good, limit: f.have + RECIPES[f.good].output };
  }
}
/** The practice target, in sight or where it was last seen. Practice games from before 0.14 have none. */
function targetOf(v: View) {
  const [near] = Object.values(v.ships).filter((t) => !t.own);
  return near ?? Object.values(v.contacts)[0];
}
/** Close enough for the beam, and outside the safe zone. */
const SPOT = 32 * CELL;
export function firingSpot(v: View, s: OwnShipView): Point | undefined {
  const t = targetOf(v);
  if (!t) return;
  const far = distance(s, t);
  if (far <= SPOT * 1.2 && !isProtected(v.map, s)) return;
  return { x: Math.round(t.x + ((s.x - t.x) * SPOT) / far), y: Math.round(t.y + ((s.y - t.y) * SPOT) / far) };
}
const drill = STARTER.modules.find((m) => m.type === 'drill')!;

export class Lesson {
  phase: Phase = 'intro';
  index = 0;
  private mined = false;
  private collected = false;
  private startOre: number;
  private key: string;
  private readonly store: ModuleType;
  constructor(v: View, ship: OwnShipView) {
    this.key = 'belt-foundry.practice.' + v.match;
    this.startOre = this.ores(ship);
    this.store = Object.values(ship.modules).find((m) => MODULES[m.type].storage)?.type ?? 'storage';
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (
        saved &&
        Number.isInteger(saved.index) &&
        walk[saved.index] &&
        phases.includes(saved.phase) &&
        Number.isSafeInteger(saved.startOre) &&
        saved.startOre >= 0 &&
        typeof saved.mined === 'boolean' &&
        typeof saved.collected === 'boolean'
      ) {
        this.phase = saved.phase;
        this.index = saved.index;
        this.startOre = saved.startOre;
        this.mined = saved.mined;
        this.collected = saved.collected;
      }
    } catch {}
  }
  private save() {
    const { phase, index, mined, collected, startOre } = this;
    try {
      localStorage.setItem(this.key, JSON.stringify({ phase, index, mined, collected, startOre }));
    } catch {}
  }
  private ores(s: OwnShipView) {
    return Object.entries(s.cargo.stock).reduce((n, [g, q]) => n + (isRaw(g as Good) ? q : 0), 0);
  }
  next(tour = false) {
    if (this.phase === 'intro') {
      if (goal[this.index + 1]) this.index++;
      else {
        this.phase = tour ? 'tour' : 'drill';
        this.index = 0;
      }
    } else if (this.phase === 'done') this.phase = 'target';
    else if (this.phase === 'tour') {
      if (this.index === walk.length - 1) this.phase = 'drill';
      else this.index++;
    }
    this.save();
  }
  /** The first batch is made. What comes after that is up to the player. */
  get made() {
    return this.phase === 'done' || this.phase === 'target' || this.phase === 'finish';
  }
  /** The button at the top that this step talks about. */
  get points() {
    return this.phase === 'intro' && this.index === 1 ? 'race' : undefined;
  }
  get suggested() {
    if (this.phase === 'drill') return drill;
    if (this.phase === 'fab') return { type: 'fab1' as const, x: -5, y: 3, rot: 0 as const };
  }
  get focus(): ModuleType | undefined {
    switch (this.phase) {
      case 'tour':
        return this.tourRoom;
      case 'mining':
        return 'drill';
      case 'collect':
        return 'airlock';
      case 'output':
      case 'recipe':
        return 'fab1';
    }
  }
  update(v: View, s: OwnShipView) {
    if (this.phase === 'target') {
      const t = Object.values(v.ships).find((t) => !t.own);
      const rooms = t && Object.values(t.modules);
      // One room out of order is enough. The whole target can be gone before the next look at it.
      if (rooms ? rooms.length < PRACTICE_TARGET.modules.length || rooms.some((m) => m.health < 30) : !targetOf(v)) {
        this.phase = 'finish';
        this.save();
      }
      return;
    }
    if (this.phase === 'intro' || this.phase === 'tour' || this.made) return;
    const old = this.phase;
    const mods = Object.values(s.modules);
    const fab = mods.find((m) => m.fab)?.fab;
    const drill = mods.find((m) => MODULES[m.type].drill);
    const bots = Object.values(v.bots);
    this.mined ||= Object.keys(v.piles).length > 0 || bots.some((b) => b.task === 'collect');
    this.collected ||= this.ores(s) > this.startOre;
    if (!drill) this.phase = 'drill';
    else if (!this.mined && !this.collected) this.phase = 'mining';
    else if (!this.collected) this.phase = 'collect';
    else if (!fab) this.phase = 'fab';
    else if (!fab.good) {
      this.phase = 'recipe';
    } else if (fab.rate > 0 || mods.some((m) => m.fab && units(m.output ?? {}))) this.phase = 'done';
    else this.phase = 'output';
    if (old !== this.phase) this.save();
  }
  private get tourRoom() {
    const type = walk[this.index][0];
    return type === 'storage' ? this.store : type;
  }
  html(v: View, s: OwnShipView, editing: boolean) {
    const title = walk[this.index];
    const brake = title[0] === 'thruster' && Object.values(s.modules).some((m) => MODULES[m.type].thrust && m.rot === 0);
    const fab = Object.values(s.modules).find((m) => m.fab)?.fab;
    const drill = Object.values(s.modules).find((m) => MODULES[m.type].drill);
    const suggestion = firstRecipe(s.cargo.stock);
    const blocked = this.phase === 'output' ? nextBatch(s) : undefined;
    const approach =
      !editing &&
      !s.route.length &&
      (this.phase === 'mining' || (this.phase === 'recipe' && !suggestion && !drill?.drill));
    const beam = Object.values(s.modules).find((m) => m.type === 'beam');
    const spot = this.phase === 'target' ? firingSpot(v, s) : undefined;
    const next = s.route[0];
    const fights = next?.kind === 'attack';
    const mining = next?.kind === 'mine';
    // A mine order can keep the ship busy long after the first batch. Only
    // describe a trip when its next stop is actually at the practice target.
    const target = spot && targetOf(v);
    const flying = target && next?.kind === 'move' && distance(next, target) <= SPOT * 1.2 && !isProtected(v.map, next);
    const choice = this.phase === 'intro' && this.index === goal.length - 1;
    const instructions: Record<Phase, [string, string]> = {
      intro: goal[this.index] ?? goal[0],
      tour: [MODULES[this.tourRoom].name, brake ? 'The rear thrusters push you forward. The front thruster brakes. You can edit in flight.' : title[1]],
      drill: [
        'Add a drill',
        editing ? 'Use Place at the bow, then Apply.' : 'Open Build. The drill fits at the bow.',
      ],
      mining: [
        'Power the drill',
        drill?.drill
          ? 'Watch the drill cut the surface. Ore breaks off and floats.'
          : 'Bots deliver energy and take the post. Mine here brings the drill closer to the rock.',
      ],
      collect: [
        'Gather the ore',
        s.collect
          ? 'Follow the bot carrying ore through the airlock to storage.'
          : 'Turn on Auto collect so a bot can retrieve the ore.',
      ],
      fab: [
        'Add Fabricator I',
        editing
          ? 'Tap Place, then Apply.'
          : 'Open Build to add a fabricator. It turns ore into parts, the first step to a warp drive.',
      ],
      recipe: [
        suggestion ? 'Choose a recipe' : 'Gather ingredients',
        suggestion
          ? 'Tap Fabricator I and select ' +
            GOOD_INFO[suggestion].name +
            '. You have the ingredients for a batch.'
          : 'Gather 6 iron and 2 carbon for steel. Keep Auto collect on.',
      ],
      output: [
        'Make ' + (fab?.good ? GOOD_INFO[fab.good].name : 'parts'),
        blocked
          ? 'You have reached the stock target. Raise it by one batch to start production.'
          : 'Watch bots supply the ingredients and power. Your first batch goes to storage.',
      ],
      done: [
        'First batch complete',
        'Fabricators II and III make advanced parts. Later, an Automation Core can queue jobs. Make and Maintain are free in Resources.',
      ],
      target: fights
        ? [
            'Watch the beam',
            beam?.status.state === 'running'
              ? 'It burns for as long as the target is in front of it, and bots keep bringing energy.'
              : 'A bot takes the post at the beam and others bring energy. The ship turns its bow to the target.',
          ]
        : spot
          ? [
              'Try the light beam',
              flying ? 'Course set for the target outside the safe zone.'
                : mining ? 'Still mining. Fly out of the safe zone to practice.'
                : 'The target waits outside the safe zone. Fly there to practice.',
            ]
          : ['Pick a room', 'Tap Attack, then a room of the target.'],
      finish: ['That room is out', 'Rival ships are attacked the same way, and they shoot back. Plating and shields protect your own rooms.'],
    };
    const [name, body] = instructions[this.phase] ?? instructions.intro;
    return `<div class="coach" data-step="${esc(this.phase)}"><div><b>${esc(name)}</b> ${body ? `<span>${esc(body)}</span>` : winning}</div>
      ${choice ? button('lessonTour', 'Ship tour') + button('nextLesson', 'Start', 'next', 'go')
        : ['intro', 'tour'].includes(this.phase) ? button('nextLesson', 'Next', 'next', 'go') : ''}
      ${approach ? button('lessonMine', 'Mine here', 'mine', 'go') : ''}
      ${blocked ? button('lessonTarget', 'Set ' + blocked.limit, undefined, 'go') : ''}
      ${this.phase === 'done' && beam && targetOf(v) ? button('nextLesson', 'Try the beam', 'aim', 'go') : ''}
      ${spot && !flying && !fights && !editing
        ? button('lessonFly', mining ? 'Stop mining & fly' : next ? 'Replace route & fly' : 'Fly there', 'move', 'go') : ''}
      ${button('skip', this.made ? 'Finish' : 'Skip', undefined, 'plain')}</div>`;
  }
}
