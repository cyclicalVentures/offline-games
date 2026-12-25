import {
  STARTER,
  type OwnShipView,
  type View,
  GOOD_INFO,
  type Good,
  MODULES,
  type ModuleType,
  units,
  isRaw,
} from '../shared';
import { button, esc } from './icons';

export const objective =
  'Power the Warp Energy Core, Hyperspace Manifold and Warp GNC on the same hull before your rivals do.';
const walk: [ModuleType, string][] = [
  [
    'command',
    'A bot at the controls steers your ship. Move lets you set a destination and drag to aim the bow.',
  ],
  ['thruster', 'The two rear thrusters push and turn the ship. Let it stop before refitting.'],
  ['plating', 'Plating protects rooms. Bots can’t walk through it.'],
  ['quarters', 'Your bots live here. They return between jobs. Build quarters to add more bots.'],
  ['corridor', 'Bots walk through connected rooms and corridors. Doors appear along shared walls.'],
  ['reactor', 'The reactor makes energy packets. Watch for yellow bolts as bots refill machines.'],
  ['storage', 'These stacks pay for new rooms. Bots also bring ingredients from here.'],
  ['airlock', 'Bots leave through this hatch to fetch floating ore. Keep Auto collect on.'],
];
type Phase = 'intro' | 'tour' | 'drill' | 'mining' | 'collect' | 'fab' | 'recipe' | 'output' | 'done';
const drill = STARTER.modules.find((m) => m.type === 'drill')!;

export class Lesson {
  phase: Phase = 'intro';
  index = 0;
  private mined = false;
  private collected = false;
  private startOre: number;
  private baseline: Partial<Record<Good, number>> = {};
  private key: string;
  constructor(v: View, ship: OwnShipView) {
    this.key = 'belt-foundry.practice.' + v.match;
    this.startOre = this.ores(ship);
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (saved && walk[saved.index]) {
        this.phase = saved.phase;
        this.index = saved.index;
        this.startOre = saved.startOre;
        this.baseline = saved.baseline;
        this.mined = saved.mined;
        this.collected = saved.collected;
      }
    } catch {}
  }
  private save() {
    const { phase, index, mined, collected, baseline, startOre } = this;
    try {
      localStorage.setItem(this.key, JSON.stringify({ phase, index, mined, collected, baseline, startOre }));
    } catch {}
  }
  private ores(s: OwnShipView) {
    return Object.entries(s.cargo.stock).reduce((n, [g, q]) => n + (isRaw(g as Good) ? q : 0), 0);
  }
  next() {
    if (this.phase === 'intro') this.phase = 'tour';
    else if (this.phase === 'tour') {
      if (this.index === walk.length - 1) this.phase = 'drill';
      else this.index++;
    }
    this.save();
  }
  get suggested() {
    if (this.phase === 'drill') return drill;
    if (this.phase === 'fab') return { type: 'fab1' as const, x: -3, y: -4, rot: 0 as const };
  }
  get focus(): ModuleType | undefined {
    switch (this.phase) {
      case 'tour':
        return walk[this.index][0];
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
    if (this.phase === 'intro' || this.phase === 'tour') return;
    const old = this.phase;
    const mods = Object.values(s.modules);
    const fab = mods.find((m) => m.fab)?.fab;
    const drill = mods.find((m) => m.type === 'drill');
    const bots = Object.values(v.bots);
    this.mined ||= Object.keys(v.piles).length > 0 || bots.some((b) => b.task === 'collect');
    this.collected ||= this.ores(s) > this.startOre;
    if (!drill) this.phase = 'drill';
    else if (!this.mined && !this.collected) this.phase = 'mining';
    else if (!this.collected) this.phase = 'collect';
    else if (!fab) this.phase = 'fab';
    else if (!fab.good) {
      this.phase = 'recipe';
      this.baseline = { ...s.cargo.stock };
    } else if (
      (s.cargo.stock[fab.good] ?? 0) > (this.baseline[fab.good] ?? 0) ||
      fab.rate > 0 ||
      mods.some((m) => m.fab && units(m.output ?? {}))
    )
      this.phase = 'done';
    else if (this.phase !== 'done') this.phase = 'output';
    if (old !== this.phase) this.save();
  }
  html(s: OwnShipView, editing: boolean) {
    const title = walk[this.index];
    const fab = Object.values(s.modules).find((m) => m.fab)?.fab;
    const drill = Object.values(s.modules).find((m) => m.type === 'drill');
    const instructions: Record<Phase, [string, string]> = {
      intro: ['Win the race', objective],
      tour: [MODULES[title[0]].name, title[1]],
      drill: [
        'Add a drill',
        editing ? 'Use Place at the bow, then Apply.' : 'Open Build. The drill fits at the bow.',
      ],
      mining: [
        'Power the drill',
        drill?.drill
          ? 'Watch the drill clear rock. Ore breaks off and floats.'
          : 'A bot must take the post and another must deliver energy. Tap the drill to see what it needs.',
      ],
      collect: [
        'Gather the ore',
        s.collect
          ? 'Follow the bot carrying ore through the airlock to storage.'
          : 'Turn on Auto collect so a bot can retrieve the ore.',
      ],
      fab: [
        'Add Fabricator I',
        editing ? 'Tap Place, then Apply.' : 'Open Build to add a fabricator. It turns ore into parts.',
      ],
      recipe: ['Choose a recipe', 'Tap Fabricator I. Select a recipe that uses the ore in storage.'],
      output: [
        'Make ' + (fab?.good ? GOOD_INFO[fab.good].name : 'parts'),
        'Watch bots supply the ingredients and power. Your first batch goes to storage.',
      ],
      done: [
        'First batch complete',
        'Use + New Ship for a second hull. Fabricators II and III make advanced parts for your three project rooms.',
      ],
    };
    const [name, body] = instructions[this.phase] ?? instructions.intro;
    return `<div class="coach" data-step="${esc(this.phase)}"><div><b>${esc(name)}</b> <span>${esc(body)}</span></div>
      ${['intro', 'tour'].includes(this.phase) ? button('nextLesson', 'Next', 'next', 'go') : ''}
      ${button('skip', this.phase === 'done' ? 'Finish' : 'Skip', undefined, 'plain')}</div>`;
  }
}
