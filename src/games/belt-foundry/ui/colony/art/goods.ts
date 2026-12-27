// Same 24-unit silhouettes in the order book, stack, bot's grippers and room.
// Spread into atlas.ts's table. A barrel has hoops, a ration has a leaf,
// cultures have paired colonies in a flask, lattice has a suspended core.
type Mark = [string, string, [string, string]];
export const colonyGoods = {
  water: [
    '#36baff',
    'M4 3Q12 0 20 3V21Q12 24 4 21ZM3 6H21M3 18H21',
    ['#e0fcff', 'M12 7Q8 12 8 14A4 3 0 0 0 16 14Q16 12 12 7Z'],
  ],
  food: [
    '#ff9951',
    'M2 7H22L20 21H4ZM1 4H23V8H1Z',
    ['#c2fc72', 'M8 18Q5 9 18 9Q18 20 8 18ZM8 18L13 14'],
  ],
  cultures: [
    '#8cf5af',
    'M8 2H16V5H15V9L22 19L20 22H4L2 19L9 9V5H8ZM7 12H17',
    ['#ffed8a', 'M12 17A3 3 0 1 1 6 17A3 3 0 1 1 12 17M18 16A2 2 0 1 1 14 16A2 2 0 1 1 18 16'],
  ],
  lattice: [
    '#c197ff',
    'M12 1L22 7V17L12 23L2 17V7ZM2 7L12 13L22 7M12 13V23M2 17L12 11L22 17M12 1V11',
    ['#acffff', 'M12 5L18 12L12 19L6 12Z'],
  ],
} satisfies Record<string, Mark>;
export type Supply = keyof typeof colonyGoods;
export const isSupply = (id: string): id is Supply => Object.hasOwn(colonyGoods, id);
export { colonyGoods as goods };
