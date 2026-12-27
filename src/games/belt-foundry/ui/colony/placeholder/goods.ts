/** PLACEHOLDER by Mercury until the original of Astra in `../art` takes its place, see `../README.md`. Do not polish. */
import type { SupplyGood } from '../../../shared';

/** Colour, shape in 24 by 24, and a second shape on top, as for every other good in `atlas.ts`: a drop, a bowl of greens, a flask and a crystal. */
export const goods: Record<SupplyGood, [string, string, [string, string]?]> = {
  water: ['#4a93ff', 'M12 1Q21 11 21 15.5A9 7.5 0 0 1 3 15.5Q3 11 12 1Z', ['#d9f2ff', 'M8 11Q5.5 15 8.5 18Q8 14.5 10 11Z']],
  food: ['#f7dcae', 'M1 12H23Q22 20 16 22H8Q2 20 1 12Z', ['#79dc5a', 'M2 12Q2 6 7 7Q9 1 13 5Q18 2 18 7Q23 7 22 12Z']],
  cultures: ['#38d6c2', 'M8 1H16V4H15V9L22 20Q22 23 19 23H5Q2 23 2 20L9 9V4H8Z', ['#ff9ddd', 'M7.5 14.5H16.5L19.6 20.4H4.4Z']],
  lattice: ['#6f7dff', 'M12 1 23 12 12 23 1 12Z M6.5 6.5 17.5 17.5M17.5 6.5 6.5 17.5', ['#eafcff', 'M12 8.6 15.4 12 12 15.4 8.6 12Z M12 1.6 14 3.6 12 5.6 10 3.6Z M12 18.4 14 20.4 12 22.4 10 20.4Z M3.6 10 5.6 12 3.6 14 1.6 12Z M20.4 10 22.4 12 20.4 14 18.4 12Z']],
};
