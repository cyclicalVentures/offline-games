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
        `Bring ${target} rubies home. Capture an island and tap Mine to leave a bot ashore. Ships load the pile there and unload at home. At the end of the round, the rubies in your vault decide who wins.`,
        campaign ? 'Play three games and count wins. If wins are tied, the captain who brought home the most rubies across all three wins.' :
          `Everyone holds fire for the first ${ceasefire} rounds. If nobody reaches ${target} by round ${cap}, the fullest vault wins. Tied captains count their outposts, then share the win if still tied.`,
      ],
      picture: 3,
    },
    {
      heading: 'What should I do first?',
      paragraphs: [
        'Your flagship starts selected. Tap the power station in your bay to sail there. Tap Capture at your destination. Send your landing craft to your second scrapyard and order that craft to Capture too.',
        'Tap Home port, choose a bot and tap Build. Pull Ready to commit your orders. If you take both outposts, their bots will start making energy and titanium for you this round.',
      ],
      picture: 'landing',
    },
    {
      heading: 'How do we move our ships?',
      paragraphs: [
        'The gold ring marks your ship. Tap a numbered destination to move one or two spaces. Tap another number to change course, or Hold to stay put. All ships sail together when everyone is ready.',
        'Fleet energy powers all your ships. The bar above the dock shows the selected ship’s cost. A ship weighing 20 uses 20 energy for one space or 60 for two. Holding position is free.',
      ],
      picture: 'cutter',
    },
    {
      heading: 'Who acts first?',
      paragraphs: [
        'After sailing, ships act in order from 1st to 4th. A flagship that holds position with four bots aboard acts 1st. Sail one space and it acts 2nd. Leave one of those bots ashore as well and it acts 3rd.',
        'On the same turn, ships defending their own port, outpost or lighthouse fire first. Surviving attackers fire next. On neutral waters, both sides fire together. Crews land after the shooting stops.',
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
        'Put a bot ashore at a scrapyard you own and it makes 8 titanium each round. At a power station it makes 4 energy instead. Frontier and inner-sea outposts pay double.',
        'Home and flagship each have six berths. Landing craft carry two bots. Keep one aboard your flagship. Its generator supplies 16 energy a round. Tap an income symbol to inspect an outpost.',
      ],
      picture: 2,
    },
    {
      heading: 'How do I build my fleet?',
      paragraphs: [
        'Tap Home to build a bot or vessel each round. A new bot boards your flagship if there’s room at home. To free a fleet slot, select a vessel at home and tap Salvage vessel. You get half its titanium back.',
        'Tap Upgrades to pick one flagship upgrade. Your crew fits it at the end of the round if your flagship finishes at a place you own. Each path has three levels. Buy them in order.',
      ],
      picture: 0,
    },
    {
      heading: 'Where do I find rubies?',
      paragraphs: [
        'Capture an island or light the lamp, then tap Mine. One spare bot stays behind as a miner. It earns 2 rubies a round on an island or 1 at the lighthouse. One bot is enough to run a mine.',
        'Your ships load the pile at the end of each round. At a reef, tap Send ROV. A spare bot dives for 1 ruby and returns it to the hold. Sail home to unload.',
      ],
      picture: 'rov',
    },
    {
      heading: 'How do I take a rival’s rubies?',
      paragraphs: [
        'Sink a vessel to take every ruby aboard, or capture an island to take its pile. Hitting a flagship earns titanium for the damage. Its cargo stays aboard.',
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
