import { LENGTHS, type Length } from '../model';
import { art, escape, icon, iconButton, piece, title, type Piece } from './visuals';

interface GuidePage {
  heading: string;
  paragraphs: string[];
  picture: Piece | number;
}

function pages(length: Length, campaign: boolean): GuidePage[] {
  const { rounds, ceasefire } = LENGTHS[length];
  return [
    {
      heading: 'How do I win?',
      paragraphs: [
        campaign
          ? `You play three games of ${rounds} rounds each. The captain with the most points across all three wins. You earn points by meeting the goal on a card or holding a whole region outside your home bay.`
          : `The captain with the most points after ${rounds} rounds wins a ${title(length)} game. You earn points by meeting the goal on a card or holding a whole region outside your home bay.`,
        `The first ${ceasefire} rounds are a ceasefire. Everyone holds fire, and you can capture outposts with no captain’s flag. In round ${ceasefire + 1} you can attack rivals, and the first card gives everyone a goal, such as being first to light the lighthouse lamp.`,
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
        'Your ship spends its weight in energy to sail one leg. A ship weighing 20 uses 20 energy for one leg or 60 for two at full speed. Holding position costs no sailing energy.',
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
        'Tap Capture at your destination to send your crane crew ashore for 10 energy. Each defending bot delays your capture by one turn. Neutral bots let you land and go to work for you when your flag goes up.',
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
        'An ROV is a small underwater mining vessel. Send one to a reef and it earns one ruby every round it ends there. When the ceasefire ends, two rubies also appear at the lighthouse. The first flagship to light the lamp claims them.',
        'Captains who light it together split the rubies evenly and leave any remainder at the lamp. You spend rubies on submarines, level 3 upgrades and the New lens card.',
      ],
      picture: 'rov',
    },
    {
      heading: 'How many points can I score?',
      paragraphs: [
        'If round 6 brings Light the beacon, the first captain to light the lamp earns 60 points. Captains who tie each get all 60. Holding every outpost in a region outside your home bay earns another 10 points every round.',
        `Last light is the final card. Be first to light the lamp with 10 titanium and 10 energy left after paying for the crane. You spend both to score ${rounds * 5} points.`,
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
