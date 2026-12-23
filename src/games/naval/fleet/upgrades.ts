import { PATHS, type Build, type Path, type Ship, type System, type VesselKind } from './model';
export const UPGRADES: Record<Path, readonly (readonly [string, number, string])[]> = {
  gunnery: [
    ['Quick loaders', 2, 'Your guns act one turn earlier.'],
    ['Rangefinder', 2, 'Your guns reach one leg away.'],
    ['Laser', 2, 'With four bots aboard, the laser fires on a landing craft or patrol boat for 20 energy.'],
  ],
  engineering: [
    ['Turbine', 2, 'Adds 20 thrust. Going full speed no longer delays your turn.'],
    ['Bigger generator', 2, 'Gain 20 thrust and make 30 energy each round.'],
    ['Damage control', 2, 'Your crew fixes damage in half the time, rounded up.'],
  ],
  armor: [
    ['Armor plating', 6, 'Stop the first hit on your flagship each round.'],
    ['Heavy plating', 6, 'Stops the first two hits on your flagship each round.'],
    ['Hardened hulls', 0, 'Each vessel stops its first hit each round.'],
  ],
  marines: [
    ['Grappling hooks', 2, 'Your crew boards rival outposts one turn sooner if bots are stationed there.'],
    ['Assault boats', 0, 'Your landing craft can capture on the second turn. Bots at a rival outpost still delay the landing.'],
    ['Garrison', 0, 'Your outposts hold off captures one turn longer.'],
  ],
  industry: [
    ['Better tools', 0, 'Each bot ashore makes 5 extra titanium or energy per round.'],
    ['Bigger outposts', 0, 'Four bots can work each outpost.'],
    ['Second slipway', 0, 'Your home port can build twice each round.'],
  ],
  sonar: [
    ['Sonar', 2, 'Your flagship and patrol boats find hidden vessels one leg away.'],
    ['Long-range sonar', 2, 'Your sonar reaches two legs away.'],
    ['Listening posts', 2, 'Your outposts find hidden vessels one leg away.'],
  ],
  submarines: [
    ['Quiet running', 0, 'Submarines may sail two legs.'],
    ['Torpedo factory', 0, 'A torpedo costs 10 titanium.'],
    ['Wolfpack', 0, 'Your submarines always fire 1st.'],
  ],
};
export const FLEET: Record<
  VesselKind,
  { name: string; titanium: number; rubies: number; weight: number; description: string }
> = {
  landing: {
    name: 'Landing craft',
    titanium: 30,
    rubies: 0,
    weight: 6,
    description: 'Carries two bots and captures outposts.',
  },
  patrol: {
    name: 'Patrol boat',
    titanium: 60,
    rubies: 0,
    weight: 8,
    description: 'Sails up to two legs and fires at rival vessels.',
  },
  sub: {
    name: 'Submarine',
    titanium: 90,
    rubies: 1,
    weight: 12,
    description: 'Hidden. Fires torpedoes at flagships or vessels.',
  },
  rov: {
    name: 'ROV',
    titanium: 30,
    rubies: 0,
    weight: 4,
    description: 'Hidden. Mines one ruby per round on a reef.',
  },
};
export const HULL_PATH = {
  gunboat: 'armor',
  cutter: 'engineering',
  tug: 'marines',
  trader: 'industry',
} as const;
export const vesselNoun = (kind: VesselKind) => (kind === 'rov' ? 'ROV' : FLEET[kind].name.toLowerCase());
export const upgradePrice = (level: number) => ({
  titanium: [0, 20, 40, 70][level] ?? Infinity,
  rubies: level === 3 ? 1 : 0,
});
export const buildPrice = (kind: Build) => (kind === 'bot' ? { titanium: 30, rubies: 0 } : FLEET[kind]);
export const weight = (s: Ship) =>
  PATHS.reduce((w, p) => w + UPGRADES[p].slice(0, s.levels[p]).reduce((v, u) => v + u[1], 0), 20);
export const thrust = (s: Ship) => 60 + 20 * Math.min(2, s.levels.engineering);
export const travelEnergy = (weight: number, legs: number) => weight * ([0, 1, 3][legs] ?? Infinity);
export const bill = (worth: number) => 10 * Math.ceil(worth / 30);
export const repairTime = (s: Ship, worth: number) =>
  Math.ceil((worth <= 60 ? 1 : worth <= 120 ? 2 : 3) / (s.levels.engineering >= 3 ? 2 : 1));
export function systemWorth(ship: Ship, system: System) {
  const path = ({ guns: 'gunnery', engine: 'engineering', crane: 'marines', sonar: 'sonar' } as const)[
    system
  ];
  // Assault boats and Garrison fit the fleet and outposts. Only Grappling hooks upgrade the crane.
  const level = system === 'crane' ? Math.min(1, ship.levels[path]) : ship.levels[path];
  return (system === 'sonar' ? 0 : 30) + [0, 20, 60, 130][level];
}
export const roomExists = (s: Ship, key: System) => key !== 'sonar' || s.levels.sonar > 0;
