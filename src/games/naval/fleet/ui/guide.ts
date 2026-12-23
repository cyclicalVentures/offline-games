import { LENGTHS, type Length } from '../model';
import { art, escape, icon, iconButton, piece, type Piece } from './visuals';

interface GuidePage {
  heading: string;
  paragraphs: string[];
  picture: Piece | number;
}

function pages(length: Length, campaign: boolean): GuidePage[] {
  const { cap, target, ceasefire } = LENGTHS[length];
  return [
    {
      heading: 'How do I win?',
      paragraphs: [
        `Bring ${target} rubies home. Your ships load rubies at your islands and unload when they dock in your home port. At the end of the round, the rubies in your vault decide who wins.`,
        campaign ? 'Play three games and count wins. If wins are tied, the captain who brought home the most rubies across all three wins.' :
          `Everyone holds fire for the first ${ceasefire} rounds. If nobody reaches ${target} by round ${cap}, the fullest vault wins. Tied captains count their outposts, then share the win if still tied.`,
      ],
      picture: 3,
    },
    {
      heading: 'What should I do first?',
      paragraphs: [
        'Your flagship is your largest ship. Drag it to the power station in your bay. Tap Capture at your destination. Send your landing craft to your second scrapyard and order that craft to Capture too.',
        'Tap Home port, choose a bot and tap Build. Pull Ready to commit your orders. If you take both outposts, their bots will start making energy and titanium for you this round.',
      ],
      picture: 'landing',
    },
    {
      heading: 'How do we move our ships?',
      paragraphs: [
        'Everyone plans in secret. When every captain is ready, all the ships sail at once. Each line on the map joins two places. Sailing along one line counts as one leg.',
        'All your ships draw from one fleet energy reserve. Sailing and crane work must fit that budget. Your ship spends its weight in energy to sail one leg. A ship weighing 20 uses 20 energy for one leg or 60 for two at full speed. Holding position costs no sailing energy.',
      ],
      picture: 'cutter',
    },
    {
      heading: 'Who acts first?',
      paragraphs: [
        'After sailing, ships act in order from 1st to 4th. A flagship that holds position with four bots aboard acts 1st. Sail one leg and it acts 2nd. Leave one of those bots ashore as well and it acts 3rd.',
        'Check the turn shown beside your course. On each turn, shots land before crews finish capturing outposts. A capture marked Too late will miss its chance this round.',
      ],
      picture: 'bot',
    },
    {
      heading: 'How do I take an outpost?',
      paragraphs: [
        'Tap Capture to lower your crew ashore with the crane for 10 energy. At a rival outpost, each bot stationed there adds one turn to the landing. Grappling hooks cut that delay by one turn. Neutral bots let you land and go to work for you when your flag goes up.',
        'A landing craft can capture for free. It normally finishes 3rd at an undefended outpost. If rival captains finish together, the flag stays put. Only a flagship can light the lighthouse lamp.',
      ],
      picture: 'tug',
    },
    {
      heading: 'What should I aim at?',
      paragraphs: [
        'Once the ceasefire ends, tap your guns and choose a rival ship at the same place. A shot costs 10 titanium. Hit its crane before it acts to stop a capture. Hit its guns to stop it returning fire. Armor can stop a hit.',
        'A hit can sink a smaller vessel. Patrol boats hunt vessels. A submarine can also hit a flagship with a torpedo for 20 titanium. A laser uses 20 energy.',
      ],
      picture: 'patrol',
    },
    {
      heading: 'What happens when a ship takes a hit?',
      paragraphs: [
        'Your flagship stays afloat when a system breaks. A sunk vessel goes home with its bots. In your next orders, tap the wrench and choose Fix now to pay for repairs before sailing. Your crew repairs it for free if you wait.',
        'The shooter earns salvage at the end of the round. For example, a patrol boat costs 20 titanium to repair, so the captain who sank it collects 20 titanium.',
      ],
      picture: 'gunboat',
    },
    {
      heading: 'How do my bots earn resources?',
      paragraphs: [
        'Put a bot ashore at a scrapyard you own and it makes 10 titanium each round. At a power station it makes 5 energy instead. Frontier and inner-sea outposts pay double.',
        'Your landing craft can carry up to two bots to an outpost. Keep at least one bot on your flagship. Its generator makes 20 energy each round, even if you own no power stations.',
      ],
      picture: 2,
    },
    {
      heading: 'How do I build my fleet?',
      paragraphs: [
        'Tap Home port to build a bot or vessel. The port can finish one each round, even while your flagship is at sea. A new bot boards your flagship if it’s home. Otherwise it waits at the port.',
        'Tap Upgrades to pick one flagship upgrade. Your crew fits it at the end of the round if your flagship finishes at a place you own. Each path has three levels. Buy them in order.',
      ],
      picture: 0,
    },
    {
      heading: 'Where do I find rubies?',
      paragraphs: [
        'Each island you own adds one ruby to its pile every round. After the ceasefire, light the lamp to become its keeper. The lighthouse adds two rubies a round for the keeper. If two crews light it together, the keeper stays the same.',
        'A ship at your island or your lighthouse loads the pile after production. An ROV can also mine one ruby a round on a reef. Its hold takes three. Sail home to unload.',
      ],
      picture: 'rov',
    },
    {
      heading: 'How do I take a rival’s rubies?',
      paragraphs: [
        'Hit a flagship and your ship takes one ruby from its hold. Sink a vessel and your ship takes everything aboard. Armor can stop the hit. Capture an island and its pile is yours.',
        'After the ceasefire, sail your flagship into a rival home port and order Raid the vault. Their shore guns fire twice at your crane. Heavy plating can stop both. If your crane works when your turn comes, you take up to two rubies. Bring them home.',
      ],
      picture: 3,
    },
  ];
}

export const guideCount = pages('standard', false).length;
export function guide(n: number, match: { length: Length; campaign: boolean }) {
  const all = pages(match.length, match.campaign);
  const { heading, paragraphs, picture } = all[n];
  const illustration = typeof picture === 'number'
    ? `<span class="fl-guide-site" style="background-image:url('${art.sites}');background-position:${(picture % 2) * 100}% ${Math.floor(picture / 2) * 100}%"></span>`
    : piece(picture);
  const last = n === all.length - 1;
  return `<div class="fl-guide-plate" aria-hidden="true">${illustration}</div><small class="fl-guide-index">Page ${n + 1} of ${all.length}</small><h3 id="fl-guide-heading" tabindex="-1">${escape(heading)}</h3>${paragraphs.map(p => '<p>' + escape(p) + '</p>').join('')}<div class="fl-guide-controls">${iconButton('guide-prev', 'back', 'Previous page', n ? '' : 'disabled')}<button class="fl-secondary" data-action="${last ? 'close-sheet' : 'guide-next'}">${last ? 'Close guide' : n === 0 ? 'Your first orders' : 'Next'} ${icon('next')}</button></div>`;
}
