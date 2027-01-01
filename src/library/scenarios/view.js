function scenarioTable(api, store, scenario, mode, start) {
  const { createElement: h, useMemo, useState, useEffect, Fragment } = api.React;
  const local = mode === 'local', onlineHost = mode === 'host';
  const {watch, voyage, ocean} = api;
  const fishing = scenario.id === 'fishing';
  const trains = scenario.id === 'merchant-trains';
  const rivers = scenario.id === 'rivers';
  const traders = scenario.family === 'Traders & Barbarians';
  const cities = scenario.id === 'cities-knights';
  const patrol = cities || scenario.id === 'knights';
  const coast = api.coast;
  const cargo = api.cargo;
  const explorer = api.explorer;
  const coins = !!explorer || rivers || !!coast || !!cargo;
  const market = patrol || coins;
  const archipelago = scenario.routes === 'archipelago';
  const fog = scenario.routes === 'fog';
  const desert = scenario.routes === 'desert';
  const tribe = scenario.routes === 'tribe';
  const cloth = scenario.routes === 'cloth';
  const world = scenario.routes === 'world';
  const monuments = scenario.routes === 'wonders';
  const pirates = scenario.routes === 'fleet';
  const chart = pirates || monuments || world || archipelago || fog || desert || tribe || cloth || scenario.routes === 'shores';
  const portName = (type) => type === 'generic' ? '3:1' : type + ' 2:1';
  const titleFor = (seats) => archipelago && seats > 4 ? 'Six Islands' : scenario.name;
  const button = (text, onClick, props = {}) => h('button', { type: 'button', className: 'sc-btn', onClick, ...props }, text);
  const primary = (label, click, disabled = false) =>
    button(label, click, { disabled, className: 'sc-btn sc-main gold-btn font-outfit' });
  const dot = (p) => h('i', { style: { background: p.color }, className: 'sc-dot' });
  const size = api.tileSize;
  const center = (hex) => api.center(hex.q, hex.r);
  const location = (v) => [v.x * size, v.y * size];

  function Lobby() {
    const { onlineLobby: lobby, localPlayerId, updateOnlineProfile, updateOnlineSettings } = store();
    const [seed, setSeed] = useState(mapSeed);
    const [backs, setBacks] = useState('');
    const [setup, setSetup] = useState('fixed');
    const [localOptions, setOptions] = useState({});
    const [edit, editTile] = useState(null);
    const [count, setCount] = useState(3);
    const [names, setNames] = useState(Array(6).fill(''));
    const seats = local ? names.slice(0, count).map((name, i) => ({
      name: name.trim() || 'Player ' + (i + 1), color: api.colors[i].hex, isBot: false,
    })) : lobby?.players ?? [];
    const roster = pirates ? fleetRoster(seats,api.colors) : seats;
    const [variable,setVariable] = useState(false);
    const choice = explorer && roster.length<=4 && !!api.layout.alternate;
    const mixed = choice && (local ? variable : !!lobby?.settings.variableIsland);
    const layout = useMemo(()=>api.boardFor(roster.length,mixed,backs),[roster.length,mixed,backs]);
    const tokens = explorer && (local || onlineHost) ? layout?.lairCount : 0;
    const values = tokens ? explorer.readLairs(layout,backs) : [];
    const value = local ? seed : lobby?.settings.mapSeed;
    const options = boardOptions(api.layout,roster.length);
    const requested = local ? setup : lobby?.settings.boardSetup;
    const boardSetup = options.includes(requested) ? requested : options[0];
    const choices = local ? localOptions : lobby?.settings.boardChoices ?? {};
    const changeChoices = (boardChoices) => local ? setOptions(boardChoices) : updateOnlineSettings({boardChoices});
    const changeSetup = (boardSetup) => local ? setSetup(boardSetup) : updateOnlineSettings({boardSetup});
    const preview = useMemo(() => {
      const board = {
        pirate:null, ...scenarioMap(roster.length, value, ocean, !!voyage, layout, boardSetup, choices), players: [], status: 'lobby', turnOrder: [],
      };
      voyage?.prepare(board, shuffled);
      return board;
    }, [roster.length, value, layout, boardSetup, choices]);
    if (!local && !lobby?.settings.scenario) return null;
    const me = roster.find((p) => p.id === localPlayerId);
    const problem = world && worldProblem(preview,roster.length > 4);
    const ready = options.length > 0 && !problem && canStartScenario(scenario,roster) && (local || roster.every((p) => p.isConnected && p.isReady));
    const fixed = boardSetup === 'fixed';
    const starts = layout?.chooseDesert ? preview.hexes.filter(h=>h.type==='desert') :
      robberStarts(api.layout,roster.length,boardSetup,preview.hexes);
    const shuffle = (local || onlineHost) && !layout?.starts && !(cities && fixed) &&
      !(chart && fixed && (fog || archipelago && roster.length<5 ||
        scenario.routes==='shores' || desert && roster.length<5 || tribe && roster.length>4)) &&
      button(mixed?'Printed':'Shuffle', () => {
        if (local) {
          if (choice) setVariable(!mixed);
          if (chart || layout?.chooseDesert) setOptions({});
          setSeed(mapSeed());
        } else updateOnlineSettings({mapSeed:mapSeed(),...(chart ? {boardChoices:{}} : {}),...(choice ? {variableIsland:!mixed} : {})});
      }, {className:'sc-btn sc-shuffle'});
    const editing = world && edit != null && preview.hexes[edit];
    const tiles = world && worldTiles(preview.hexes);
    function replaceTile(token) {
      changeChoices({tiles:tiles.map((t,i) => i === edit ? token : t)});
    }
    function swapTile(index) {
      if (index !== edit) {
        [tiles[index],tiles[edit]] = [tiles[edit],tiles[index]];
        changeChoices({tiles});
      }
      editTile(null);
    }
    return h('div', { className: 'sc-lobby glass-dark rounded-2xl' },
      h('div', { className: 'sc-heading' },
        h('div', null, h('small', null, scenario.family +
          (explorer ? layout.lairCount ? ' · 2025 · Printed tokens' : ' · 2025' : cargo || layout?.traders ? ' · 2025 · Variable setup' : chart || cities ? ' · 2025 · ' + (fixed ? 'Fixed terrain' : 'Variable setup') :
            scenario.routes ? ' · 2025 · Custom map' : ocean || watch ? ' · Custom' : ' · Variant')),
          h('h1', null, titleFor(roster.length))),
        h('strong', null, scenario.target + ' points', (chart || explorer) && shuffle)),
      h('p', null, scenario.hint),
      scenario.pending && h('small',null,scenario.pending),
      (chart || cities) && options.length > 1 && h('div', {className:'sc-row'},
        ...['fixed','variable'].map((key) => button(key === 'fixed' ? 'Fixed' : 'Variable', () => changeSetup(key),
          {key,disabled:!local && !onlineHost,'aria-pressed':key === 'fixed' ? fixed : !fixed}))),
      chart && !fixed && options.includes('printedPorts') && button(boardSetup === 'printedPorts' ? 'Ports as shown' : 'Random ports',
        () => changeSetup(boardSetup === 'printedPorts' ? 'variable' : 'printedPorts'),{disabled:!local && !onlineHost}),
      starts.length > 1 && h('div',{className:'sc-row'},cloth ? 'Robber on 12' : layout?.chooseDesert ? 'Robber on desert' : 'Robber',
        ...starts.map((site,i) => button(String(i+1),() => changeChoices({...choices,robber:site.id}),
          {key:site.id,disabled:!local && !onlineHost,'aria-pressed':site.hasRobber}))),
      (scenario.routes || patrol || traders || explorer) && roster.length > 4 && h('small',null,explorer ?
        'Paired turns · The third player after the roller can build, trade with the bank and sail without a second roll.' : 'Paired turns · The third player after the roller also gets an action turn with bank trades only.'),
      h('div', { className: 'sc-preview' },
        h(api.Board, { gameState: preview, compact: true, showZoomControls: false,
          onVertexClick: () => h(Fragment,null,pieces(preview),world && (local || onlineHost) &&
            preview.hexes.map((tile) => {
              const {x,y} = center(tile);
              return target(x,y,'Adjust tile '+tile.id,() => editing ? swapTile(tile.id) : editTile(tile.id),
                size*.78,tile.id!==edit);
            })) }),
        !chart && !explorer && shuffle),
      world && (local || onlineHost) && (editing ? h(Fragment,null,
        h('small',null,'Tap a second tile to swap, or change this '+editing.type+' here.'),
        h('div',{className:'sc-row'},
          h('select',{className:'sc-btn','aria-label':'Terrain',value:tiles[edit][0],
            onChange:(e) => replaceTile(e.target.value+('.d'.includes(e.target.value) ? '' : editing.numberToken ?? 2))},
            ...Object.entries(chartTerrain).filter(([key]) => key!=='?').map(([key,type]) => h('option',{key,value:key},type))),
          editing.numberToken && h('select',{className:'sc-btn','aria-label':'Number',value:editing.numberToken,
            onChange:(e) => replaceTile(tiles[edit][0]+e.target.value)},
            ...[2,3,4,5,6,8,9,10,11,12].map((n) => h('option',{key:n,value:n},n))),
          button('Done',() => editTile(null)))) :
        h('small',null,'Tap the map to swap or change tiles by agreement. Shuffle resets changes.')),
      problem && h('p',{role:'alert'},problem),
      local ? h('div', { className: 'sc-row' }, 'Players',
        (explorer ? api.layout.extended ? [2,3,4,5,6] : [2,3,4] : [3,4,5,6]).map((n) => button(n, () => setCount(n), {
          key: n, 'aria-pressed': n === count, disabled: n > (scenario.maxPlayers ?? 6),
        }))) :
        h('b', null, roster.length + (explorer ? ' of 2–4 players' : ' of 3–4 players')),
      explorer && roster.length===2 && h('small',null,layout.starts ?
        'Two neutral colors block sites and roads. Only your ships sail.' :
        'Each of you places a neutral harbor and settlement after placing your own.'),
      h('div', { className: 'sc-roster' }, roster.map((p, i) => h('label', { key: i }, dot(p),
        local ? h('input', { value: names[i], placeholder: p.name, 'aria-label': 'Player ' + (i + 1), maxLength: 16,
          onChange: (event) => setNames(names.map((n, j) => i === j ? event.target.value : n)) }) :
          h('span', null, p.name, h('small', null, !p.isConnected ? 'Away' : p.isHost ? 'Host' : p.isReady ? 'Ready' : 'Waiting'))))),
      !!tokens && h('label',{className:'sc-tokens'},
        h('b',null,'Lair tokens · '+tokens+' numbers'),
        h('small',null,'Enter the printed backs in any order, separated by spaces. The game shuffles them.'),
        h('input',{'aria-label':'Lair numbers',type:'text',autoComplete:'off',spellCheck:false,
          value:backs,onChange:(event) => setBacks(event.target.value),'aria-invalid':!!backs && !values}),
        !!backs && !values && h('small',null,'Use '+tokens+' dice totals from 2 to 12, excluding 7.')),
      layout?.needsDiscs && h('label',{className:'sc-tokens'},
        h('b',null,'5–6 player number discs'),
        h('small',null,'Arrange the printed discs A through Y, then Za, Zb, Zc. Enter all 28 face values in that order, separated by spaces.'),
        h('input',{'aria-label':'Extension disc numbers',type:'text',autoComplete:'off',spellCheck:false,maxLength:150,
          value:backs,onChange:event=>setBacks(event.target.value),'aria-invalid':!!backs && !layout.ready}),
        !!backs && !layout.ready && h('small',null,'Use two each of 2 and 12, and three each of 3, 4, 5, 6, 8, 9, 10 and 11.')),
      local || onlineHost ? primary('Start game', () => start(roster, value, backs, mixed, boardSetup, choices), !ready || !values || layout?.ready===false) :
        primary(me?.isReady ? 'Unready' : 'Ready', () => updateOnlineProfile({ isReady: !me.isReady })));
  }

  function Tile(props) {
    if (props.type==='spice') return h(api.Tile,{...props,type:'pasture',numberToken:null});
    if (!['sea','gold','fog'].includes(props.type)) return h(api.Tile, props);
    const gold = props.type === 'gold';
    const points = [[0,-1],[.866,-.5],[.866,.5],[0,1],[-.866,.5],[-.866,-.5]]
      .map(([x,y]) => [x * size, y * size].join(',')).join(' ');
    if (props.type === 'fog') return h('g', { className:'hex-tile', transform:'translate(' + props.cx + ' ' + props.cy + ')' },
      h('polygon', {points,fill:'#7994ac',stroke:'#bad6e3',strokeWidth:2}),
      h('path',{d:'M-21 -14H-5Q9 -14 9 -24T-8 -32M-32 0H26M-22 14H8Q24 14 24 27T9 34',
        stroke:'#e1f5fc',strokeWidth:6,fill:'none',strokeLinecap:'round'}));
    return h('g', { className: 'hex-tile', transform: 'translate(' + props.cx + ' ' + props.cy + ')' },
      h('polygon', { points, fill: gold ? '#cd852b' : '#176790', stroke: gold ? '#ffd778' : '#398bab', strokeWidth: 2 }),
      gold ? h(Fragment, null,
        h('path', { fill: '#ffdb52', stroke: '#894802', strokeWidth: 2, d: 'M-31 -4l12-18 9 1 10-15 12 17 8-3 13 20z' }),
        h('path', { fill: '#fff1a5', d: 'M-19 -21l8 10-18 5zm19-13 10 16-16 2zM19-20l12 17-13-5z' }),
        props.numberToken != null && h('circle', { cy: 18, r: 17, fill: props.isDiceMatch ? '#fff59b' : '#ffedc0' }),
        h('text', { y: 24, textAnchor: 'middle', fill: '#35230c', fontSize: 18, fontWeight: 800 }, props.numberToken),
        props.hasRobber && h('path', { d: 'M-13 0l6-19a9 9 0 1 1 14 0l6 19z', fill: '#142332', stroke: '#fff', strokeWidth: 2 })) :
        h('path', { fill: 'none', stroke: '#56aace', strokeWidth: 2.5, d: 'M-27 0q6 6 12 0t12 0t12 0M-2 13q6 6 12 0t12 0' }));
  }

  function boat(x, y, color, pirate = false) {
    return h('g', { pointerEvents: 'none', transform: 'translate(' + x + ' ' + y + ') scale(' + (pirate ? 1.46 : 1) + ')' },
      h('path', { d: 'M-19 5h38l-7 10h-23zM-3 4v-24L-16 2zM0-19L16 2H0z',
        stroke: pirate ? '#ff9a85' : '#122239', strokeWidth: 3, fill: color, strokeLinejoin: 'round' }),
      h('path', { d: pirate ? 'M-6 -10L6 0M6 -10L-6 0' : 'M-12 8h24', strokeWidth: 2.5, stroke: '#fff' }));
  }

  function edgeCenter(g, e) {
    const [[x, y], [u, v]] = e.vertexIds.map((i) => location(g.vertices[i]));
    return [(x + u) / 2, (y + v) / 2];
  }

  function marker(g,e) {
    const [x,y] = edgeCenter(g,e);
    const kind = e.reward, card = kind === 'card', point = kind === 'point';
    const label = card ? 'Development card' : point ? '1 point' : portName(kind) + ' port';
    return h('g',{key:e.id,transform:'translate('+x+' '+y+')','data-reward':kind,role:'img','aria-label':label},
      h('title',null,label),
      h('circle',{r:21,stroke:'#fff3cd',strokeWidth:3,fill:card ? '#7742aa' : point ? '#994914' : '#135584'}),
      card ? h('path',{d:'M-9 -13h18v26H-9Z M0 -7l5 7-5 7-5-7z',fill:'#ffdf95',fillRule:'evenodd'}) :
        point || kind === 'generic' ?
          h('text',{y:7,textAnchor:'middle',fontSize:20,fontWeight:900,fill:'#fff4b8'},point ? '+1' : '3:1') :
          h('g',{transform:'scale(1.45) translate(-10 -10)',color:'#fff'},api.icons[kind]));
  }

  function shipPosition(g,s) {
    const [x,y] = edgeCenter(g,g.edges[s.at]);
    const peer = g.vessels.find((t) => t!==s && t.at===s.at);
    return [x+(peer ? s.id<peer.id ? -17 : 17 : 0),y];
  }

  function pieces(g,id) {
    if (explorer) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.council || t.crew || t.shoal || t.numbers).map((t) => {
        const {x,y} = center(t), title = t.council ? 'Dock' : t.shoal ? 'Fish '+t.shoal :
          t.farm ? t.farm==='gold'?'Gold':t.farm==='swift'?'+1 MP':'Die '+t.farm :
            t.numbers ? t.numbers.join('/') : !t.numberToken ? 'Lair' : '';
        return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-mission':t.id},
          title && h('rect',{x:-34,y:-20,rx:10,width:68,height:32,fill:t.fish?'#046658':'#142945',stroke:'#fff2b9',strokeWidth:2}),
          title && h('text',{y:3,fontSize:19,fontWeight:900,textAnchor:'middle',fill:'#fff6cc'},title),
          t.fish && h('path',{d:'M-19 28Q-3 11 11 26L21 19V37L11 30Q-3 45 -19 28Z',fill:'#fffbc1',stroke:'#0e3845',strokeWidth:2}),
          t.crew?.map((key,i) => h('circle',{key:i,cx:(i-(t.crew.length-1)/2)*14,cy:t.numberToken?-24:28,
            r:7,fill:byId(g,key).color,stroke:'#fff4df',strokeWidth:2})));
      }),
      g.vertices.filter((v) => v.anchor).map((v) => {
        const [x,y] = location(v);
        return h('g',{key:v.id,transform:'translate('+x+' '+y+')','data-anchor':v.id},
          h('circle',{r:16,fill:'#ffdc8c'}),
          h('path',{d:'M-11 2Q0 19 11 2M0 10V-12M-7 -6H7',fill:'none',stroke:'#132c4c',strokeWidth:4}));
      }),
      g.pirate!=null && boat(center(g.hexes[g.pirate]).x,center(g.hexes[g.pirate]).y,byId(g,g.pirateOwner).color,true),
      g.hexes.filter((t) => t.type==='fog').map((t) => {
        const {x,y} = center(t);
        return h('circle',{key:t.id,cx:x+26,cy:y-22,r:7,fill:t.region==='parrot'?'#82ffe6':'#ffd596'});
      }),
      g.discovery && h('circle',{cx:center(g.hexes[g.discovery.index]).x,cy:center(g.hexes[g.discovery.index]).y,
        r:size*.71,stroke:'#ffdd76',strokeWidth:4,strokeDasharray:'12 5',fill:'none','data-discovery':g.discovery.index}),
      g.edges.filter((e) => e.neutral!=null).map((e) => {
        const [[x1,y1],[x2,y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        const line = {x1,y1,x2,y2,strokeLinecap:'round'};
        return h('g',{key:e.id,'data-neutral':'road','aria-label':'Neutral road'},
          h('line',{...line,stroke:'#17263d',strokeWidth:13}),
          h('line',{...line,stroke:api.colors[e.neutral].hex,strokeWidth:8}));
      }),
      g.vertices.filter((v) => v.neutral).map((v) => {
        const [x,y] = location(v), {color,harbor} = v.neutral;
        return h('g',{key:v.id,'data-neutral':harbor?'harbor':'settlement',transform:'translate('+x+' '+y+')',
          'aria-label':harbor?'Neutral harbor':'Neutral settlement'},
          harbor && h('circle',{r:21,stroke:'#fff2c5',strokeWidth:4,fill:'#153350'}),
          h('path',{d:'M-14 -3L0 -16L14 -3V12H-14Z',fill:api.colors[color].hex,stroke:'#17263d',strokeWidth:3}),
          h('path',{d:'M-6 -5L6 7M6 -5L-6 7',fill:'none',stroke:'#17263d',strokeWidth:3}));
      }),
      g.vertices.filter((v) => v.dock).map((v) => {
        const [x,y] = location(v);
        return h('g',{key:v.id,'data-harbor':v.id,transform:'translate('+x+' '+y+')'},
          h('circle',{r:21,stroke:'#fff2c5',strokeWidth:4,fill:'none'}),
          h('path',{d:'M-14 13Q0 31 14 13M0 20V4M-6 8H6',stroke:'#153350',strokeWidth:5,fill:'none'}),
          v.dock.length>0 && h('circle',{cx:16,cy:-15,r:9,fill:'#ffeb94',stroke:'#182a47',strokeWidth:2}));
      }),
      g.vessels?.map((s) => {
        const [x,y] = shipPosition(g,s);
        return h('g',{key:s.id,'data-vessel':s.id},
          boat(x,y,byId(g,s.playerId).color),
          s.load.length>0 && h('circle',{cx:x+13,cy:y-10,r:7,stroke:'#17293e',strokeWidth:2,fill:'#ffeb94'}));
      }));
    if (watch) return h('g', { pointerEvents: 'none' },
      g.players.filter((p) => Number.isInteger(p.merchant)).map((p) => {
        const {x,y} = center(g.hexes[p.merchant]);
        return h('g',{key:'merchant',transform:'translate(' + (x+19) + ' ' + (y-19) + ')','data-merchant':p.id},
          h('circle',{r:16,fill:p.color,stroke:'#ffda72',strokeWidth:3}),
          h('path',{d:'M-10 -3l4-6h12l4 6zM-8 0h16v8H-8z',fill:'#152438'}),
          h('path',{d:'M-4 3h8',fill:'none',stroke:'#fff4a5',strokeWidth:3}));
      }),
      g.vertices.filter((v) => v.knight || v.metro || v.wall || v.rebuild).map((v) => {
        const [x,y] = location(v), k = v.knight;
        return h('g', { key:v.id, transform:'translate(' + x + ' ' + y + ')' },
          k && h('path', {d:'M-19 -15L0 -22L19 -15V2Q19 15 0 23Q-19 15 -19 2Z',
            fill:byId(g,k.playerId).color, stroke:k.active ? '#ffec78' : '#152438', strokeWidth:5}),
          k && h('text', {textAnchor:'middle', y:7, fontSize:22, fontWeight:900, fill:'#101522'}, k.rank),
          v.wall && h('path',{d:'M-20 8v10h40V8', stroke:'#fff4dc', strokeWidth:5, fill:'none'}),
          v.rebuild && h('circle',{'data-rebuild':v.id,r:21,stroke:'#ffda72',strokeWidth:5,
            strokeDasharray:'9 4',fill:'none'}),
          v.metro && h('path',{d:'M-14 -17l-4-14 11 6 7-12 7 12 11-6-4 14z', fill:'#ffe279', stroke:'#483c12',strokeWidth:2}));
      }));
    if (cargo) return h('g',{pointerEvents:'none'},
      g.edges.filter((e) => e.spokePath && !e.road).map((e) => {
        const [[x1,y1],[x2,y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        return h('line',{key:'spoke'+e.id,x1,y1,x2,y2,stroke:'#795636',strokeWidth:6,strokeDasharray:'9 4'});
      }),
      g.hexes.filter((t) => t.plaza).map((t) => {
        const {x,y} = center(t);
        return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-plaza':t.plaza,role:'img','aria-label':t.plaza},
          h('circle',{r:28,stroke:'#ffebae',strokeWidth:4,fill:{quarry:'#67574d',castle:'#703246',glassworks:'#13606e'}[t.plaza]}),
          h('text',{textAnchor:'middle',y:10,fontSize:30,fontWeight:900,fill:'#fff'},t.plaza[0].toUpperCase()));
      }),
      g.edges.filter((e) => e.blocked || e.bandit).map((e) => {
        const [x,y] = edgeCenter(g,e);
        return h('g',{key:'block'+e.id,transform:'translate('+x+' '+y+')','data-bandit':e.bandit},
          e.blocked ? h('path',{d:'M-8 -8L8 8M8 -8L-8 8',stroke:'#6f2825',strokeWidth:6}) :
            h(Fragment,null,h('path',{d:'M-15 14l7-19a10 10 0 1 1 16 0l7 19z',stroke:'#ffb988',fill:'#4d1721',strokeWidth:3}),
              h('path',{d:'M-6 -11H6',stroke:'#fff',strokeWidth:3})));
      }),
      g.players.filter((p) => p.wagon?.at!=null).map((p) => {
        const [x,y] = location(g.vertices[p.wagon.at]);
        const stack = g.players.filter((q) => q.wagon.at===p.wagon.at);
        const offset = (stack.indexOf(p)-(stack.length-1)/2)*17;
        const dy = g.vertices[p.wagon.at].plaza ? 24 : -18;
        return h('g',{key:p.id,'data-cart':p.id,transform:'translate('+(x+offset)+' '+(y+dy)+')'},
          h('path',{d:'M-16 -9H14L9 8H-12Z',fill:p.color,stroke:'#fff2c9',strokeWidth:3}),
          p.wagon.load && h('rect',{x:-8,y:-17,width:14,height:12,fill:'#e9a23b',stroke:'#442817',strokeWidth:2}),
          ...[-8,7].map((cx) => h('circle',{key:cx,cx,cy:10,r:5,fill:'#0e273a',stroke:'#ffdb88',strokeWidth:2})));
      }));
    if (coast) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.castle || t.raiders).map((t) => {
        const {x,y} = center(t);
        if (t.castle) {
          const printed = g.status==='lobby' || g.settings?.tradersEdition===2025;
          return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-castle':t.id},
            h('g',{transform:printed ? 'scale(.6)' : undefined},
              h('path',{d:'M-31 22V-22H-20V-12H-10V-27H10V-12H20V-22H31V22H8V9a8 8 0 0 0-16 0v13Z',
                fill:'#e0cfbb',stroke:'#332731',strokeWidth:5,strokeLinejoin:'round'}),
              h('path',{d:'M0 -25v-17l22 6-22 4',stroke:'#7a2e27',fill:'#df5940',strokeWidth:3})),
            printed && [3,6,5,4,1,2].map((die,i)=>{
              const a = i*Math.PI/3, cx = 34*Math.cos(a), cy = 34*Math.sin(a);
              return h('g',{key:die,'data-loss-die':die},
                h('circle',{cx,cy,r:10,fill:['','#64297a','#14503d','#693913'][Math.min(die,7-die)]}),
                h('text',{x:cx,y:cy+5,textAnchor:'middle',fontSize:15,fontWeight:900,fill:'#fff'},die));
            }));
        }
        return h('g',{key:t.id,transform:'translate('+x+' '+y+')','data-raiders':t.raiders,role:'img',
          'aria-label':t.raiders+' raiders · '+t.numberToken},
          t.raiders===3 && h('circle',{r:size*.73,fill:'#350a1299',stroke:'#ff5c48',strokeWidth:4}),
          h('rect',{x:-22,y:-32,width:44,height:28,rx:9,fill:'#651820',stroke:'#ffe8b6',strokeWidth:2}),
          h('path',{d:'M-14 -24l11 12m-11 0 11-12',stroke:'#fff2ca',strokeWidth:4}),
          h('text',{x:9,y:-11,textAnchor:'middle',fontSize:21,fontWeight:900,fill:'#fff'},t.raiders),
          t.raiders===3 && h('text',{y:25,textAnchor:'middle',fontWeight:900,fontSize:20,fill:'#fff'},t.numberToken));
      }),
      g.edges.filter((e) => e.guard).map((e) => {
        const [x,y] = edgeCenter(g,e);
        return h('g',{key:'guard'+e.id,transform:'translate('+x+' '+y+')','data-guard':e.id},
          h('path',{d:'M-15 -12L0 -18L15 -12V0Q15 11 0 19Q-15 11 -15 0Z',
            fill:byId(g,e.guard).color,stroke:e.marched ? '#342526' : '#fff3c7',strokeWidth:4}),
          h('path',{d:'M0 -10V9M-8 -4H8',stroke:'#14203a',strokeWidth:4}));
      }),
      g.vertices.filter((v) => v.occupied).map((v) => {
        const [x,y] = location(v);
        return h('path',{key:'occupied'+v.id,transform:'translate('+x+' '+y+')',d:'M-14 -14L14 14M14 -14L-14 14',
          stroke:'#eb4330',strokeWidth:7,'data-occupied':v.id});
      }));
    if (rivers) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.river).map((t) => {
        const {x,y} = center(t);
        const out = edgeCenter(g,g.edges[t.outlet]);
        const prev = g.edges.find((e) => e.crossing && e.id!==t.outlet && e.land.includes(t.id));
        const [u,w] = prev ? edgeCenter(g,prev) : [x,y-19];
        // Bend around the number disc when the river uses a lower edge.
        const bend = (a,b) => (x+(a-x)*(b>y+1 ? 1.7 : .55))+' '+(y-10);
        const d = 'M'+u+' '+w+' Q'+bend(u,w)+' '+x+' '+(y-9)+' Q'+bend(...out)+' '+out.join(' ');
        return h('g',{key:t.id,'data-river':t.river},
          h('path',{d,stroke:'#134359',strokeWidth:11,fill:'none'}),
          h('path',{d,stroke:'#5ad9f4',strokeWidth:6,fill:'none'}),
          t.hasRobber && h('path',{transform:'translate('+x+' '+y+')',d:'M-14 3l6-19a10 10 0 1 1 16 0l6 19z',
            fill:'#142332',stroke:'#fff',strokeWidth:2}),
          t.type==='desert' && h('g',{transform:'translate('+x+' '+(y+26)+')','aria-label':'Swamp',role:'img'},
            h('ellipse',{rx:28,ry:13,fill:'#2c6657',stroke:'#c3ef95',strokeWidth:2}),
            h('path',{d:'M-18 3h36M-10 -4h20',stroke:'#86d6cb',strokeWidth:3})));
      }),
      g.edges.filter((e) => e.crossing).map((e) => {
        const [x,y] = edgeCenter(g,e),[u,w] = location(g.vertices[e.vertexIds[0]]);
        return h('g',{key:'bridge'+e.id,'data-crossing':e.id,'data-bridge':e.road?.playerId,
          transform:'translate('+x+' '+y+') rotate('+Math.atan2(w-y,u-x)*180/Math.PI+')'},
          h('rect',{x:-19,y:-9,width:38,height:18,rx:3,fill:e.road ? byId(g,e.road.playerId).color : '#174559',
            stroke:e.road ? '#291908' : '#ffefb6',strokeWidth:3,strokeDasharray:e.road ? null : '6 3'}),
          h('path',{d:'M-10 -7v14M0 -7v14M10 -7v14',stroke:'#ffefb6',strokeWidth:2}));
      }),
      g.hexes.filter((t) => t.dual).map((t) => {
        const {x,y} = center(t);
        return h('g',{key:'dual',transform:'translate('+x+' '+(y+(t.hasRobber?25:19))+') scale('+(t.hasRobber ? .8 : 1)+')'},
          h('ellipse',{rx:26,ry:18,fill:'#fff2cc',stroke:'#745524',strokeWidth:2}),
          h('text',{y:6,textAnchor:'middle',fontWeight:900,fontSize:17,fill:'#332007'},'2/12'));
      }));
    if (trains) return h('g',{pointerEvents:'none'},
      g.hexes.filter((t) => t.watering).map((t) => {
        const {x,y} = center(t);
        return h('g',{key:'hole'+t.id,transform:'translate('+x+' '+y+')','data-water':t.id,role:'img',
          'aria-label':t.hasRobber ? 'Watering hole · Robber' : 'Watering hole'},
          h('ellipse',{rx:39,ry:26,fill:t.hasRobber ? '#28304a' : '#0e859d',stroke:'#5d632f',strokeWidth:7}),
          h('path',{d:'M-26 -3Q-18 -10 -8 -3T11 -3T29 -3 M-18 7Q-10 1 0 7T20 7',fill:'none',stroke:'#c4fbff',strokeWidth:3}),
          t.hasRobber && h('text',{textAnchor:'middle',y:8,fontSize:18,fontWeight:900,fill:'#fff'},'Robber'));
      }),
      g.vertices.filter((v) => v.spoke!=null && !g.edges[v.spoke].wagon).map((v) => {
        const [x,y] = location(v),[u,w] = edgeCenter(g,g.edges[v.spoke]);
        return h('path',{key:'spoke'+v.id,transform:'translate('+u+' '+w+') rotate('+Math.atan2(w-y,u-x)*180/Math.PI+')',
          d:'M-9 -11L7 0L-9 11',stroke:'#ffe3a0',strokeWidth:6,fill:'none'});
      }),
      g.edges.filter((e) => e.wagon).map((e) => {
        const [x,y] = edgeCenter(g,e),[u,w] = location(g.vertices[e.wagon.to]);
        return h('g',{key:e.id,'data-wagon':e.id,transform:'translate('+x+' '+y+') rotate('+Math.atan2(w-y,u-x)*180/Math.PI+')'},
          h('path',{d:'M-16 -10H5L19 0L5 10H-16Z',fill:'#ffe19a',stroke:'#4e2b14',strokeWidth:3}),
          h('path',{d:'M-10 -5H3V5H-10Z',fill:'#ae571e'}),
          ...[-10,5].map((cx) => h('circle',{key:cx,cx,cy:10,r:5,fill:'#302015'})));
      }));
    if (fishing) return h('g',{pointerEvents:'none'},
      g.hexes.filter((h) => h.lake).map((lake) => {
        const {x,y} = center(lake);
        return h('g',{key:'lake'+lake.id,transform:'translate('+x+' '+y+')','data-lake':lake.id,
          role:'img','aria-label':'Lake '+lake.lake.join(', ')+(lake.hasRobber ? ' · blocked' : '')},
          h('circle',{r:46,fill:lake.hasRobber ? '#233240' : '#087594',stroke:'#8feafa',strokeWidth:4}),
          h('path',{d:'M-21 -16Q-11 -32 8 -20L19 -28V-7L8 -14Q-8 -2 -21 -16Z',fill:'#ffdf90'}),
          h('text',{textAnchor:'middle',y:7,fill:'white',fontWeight:900,fontSize:19},lake.lake.slice(0,2).join(' · ')),
          h('text',{textAnchor:'middle',y:27,fill:'#fff',fontWeight:900,fontSize:18},
            lake.hasRobber ? 'Blocked' : lake.lake.slice(2).join(' · ')));
      }),
      g.grounds.map(({ids,number}) => {
        const [[a,b],[x,y],[c,d]] = ids.map((i) => location(g.vertices[i]));
        const u = x+((a+c)/2-x)*1.30, v = y+((b+d)/2-y)*1.30;
        return h('g',{key:'ground'+ids[1],role:'img','aria-label':'Fishing ground '+number,'data-ground':number},
          h('path',{d:'M'+a+' '+b+'L'+x+' '+y+'L'+c+' '+d,fill:'none',stroke:'#51edff',strokeWidth:8}),
          h('circle',{cx:u,cy:v,r:22,fill:'#00698a',stroke:'#84f4ff',strokeWidth:3}),
          h('text',{x:u,y:v+9,textAnchor:'middle',fontSize:25,fontWeight:900,fill:'white'},number));
      }));
    if (!ocean) return null;
    return h('g', { pointerEvents: 'none' },
      pirates && g.patrol?.map((hex,i) => {
        if (g.pirate === null || g.pirate === hex) return null;
        const a = center(g.hexes[hex]), b = center(g.hexes[g.patrol[(i+1)%g.patrol.length]]);
        const angle = Math.atan2(b.y-a.y,b.x-a.x) * 180 / Math.PI;
        return h('g',{key:'fleet'+i,transform:'translate('+a.x+' '+a.y+')'},
          h('path',{d:'M-8 -9L6 0L-8 9',fill:'none',stroke:'#a4eaff',strokeWidth:5,
            transform:'rotate('+angle+')',opacity:.8}),
          g.hexes[hex].safe && h('text',{x:-16,y:7,fill:'white',fontSize:20},'!'));
      }),
      pirates && g.players.flatMap((p) => [p.beach,p.fort].map((i) => {
        if (g.vertices[i].building) return null;
        const beach = i === p.beach, [x,y] = location(g.vertices[i]);
        return h('g',{key:'goal'+i,transform:'translate('+x+' '+y+')',role:'img',
          'data-goal':i,'aria-label':p.name+(beach ? ' beachhead' : ' fortress · '+p.layers)},
          beach ? h('circle',{r:15,stroke:'white',strokeWidth:3,fill:p.color}) :
            h('path',{d:'M-17 16V-17h9v7h5v-7h6v7h5v-7h9v33Z',stroke:'#fff2ce',strokeWidth:2,fill:p.color}),
          h('text',{y:9,textAnchor:'middle',fontSize:20,fontWeight:900,stroke:'#172230',strokeWidth:4,
            paintOrder:'stroke',fill:'white'},beach ? 'B' : p.layers));
      })),
      monuments && g.vertices.filter((v) => !v.building && (v.wonderSite ||
        (v.reserved && g.status === 'initial_placement'))).map((v) => {
        const [x,y] = location(v);
        return h('g',{key:v.id,transform:'translate('+x+' '+y+')','data-wonder-site':v.wonderSite,
          role:'img','aria-label':v.reserved ? 'Reserved during setup' : wonders[v.wonderSite].name},
          h('circle',{r:v.reserved ? 12 : 17,stroke:'#fff3c9',strokeWidth:2,fill:v.reserved ? '#792529' : '#203369'}),
          h('text',{y:7,textAnchor:'middle',fontSize:21,fontWeight:900,fill:'#fff4bf'},v.reserved ? '×' : v.wonderSite[0].toUpperCase()));
      }),
      tribe && g.edges.filter((e) => e.reward).map((e) => marker(g,e)),
      cloth && g.vertices.filter((v) => v.village).map((v) => {
        const [x,y] = location(v), {number,left,partners} = v.village;
        const linked = partners.includes(id);
        return h('g',{key:v.id,transform:'translate('+x+' '+y+')','data-village':v.id,role:'img',
          'aria-label':'Village '+number+' · '+left+' cloth'+(linked ? ' · Trading' : '')},
          h('rect',{x:-23,y:-26,width:46,height:52,rx:14,fill:left ? '#212036' : '#384353',
            stroke:linked ? '#53ffbf' : '#ffde8a',strokeWidth:linked ? 6 : 3}),
          h('text',{textAnchor:'middle',y:-3,fontSize:23,fontWeight:900,fill:'#fff'},number),
          h('path',{d:'M-16 4h14l-2 12h-14z M-14 8h10',fill:'#d793cb',stroke:'#ffd1f6',strokeWidth:2}),
          h('text',{x:8,textAnchor:'middle',y:19,fontSize:21,fontWeight:800,fill:'#ffd1f6'},left));
      }),
      g.discovery && h('circle',{cx:center(g.hexes[g.discovery.index]).x,cy:center(g.hexes[g.discovery.index]).y,
        r:size*.71,stroke:'#ffdd76',strokeWidth:4,strokeDasharray:'12 5',fill:'none','data-discovery':g.discovery.index}),
      voyage && g.hexes.filter((t) => t.shoal).map((t) => {
        const { x,y } = center(t);
        return h('g',{key:t.id,transform:'translate(' + x + ' ' + y + ')'},
          h('path',{d:'M-30 0Q-13 -25 13 -5L27 -16V16L13 5Q-13 25 -30 0Z',fill:'#ffbf74',stroke:'#403140',strokeWidth:3}),
          h('circle',{cx:-16,r:3,fill:'#142a35'}));
      }),
      // Board already draws frame ports. Only inland sea edges need an overlay.
      g.edges.filter((e) => e.port && e.sea.length).map((e) => {
        const [[x1, y1], [x2, y2]] = e.vertexIds.map((i) => location(g.vertices[i]));
        const { x, y } = center(g.hexes[e.sea[0]]);
        return h(api.Harbor, { key: e.id, x1, y1, x2, y2, hx: x, hy: y, harborType: e.port });
      }),
      g.edges.filter((e) => e.ship).map((e) => {
        const [x,y] = edgeCenter(g,e);
        return h('g', { key: e.id, 'data-ship': e.id }, boat(x,y,byId(g, e.ship.playerId).color),
          e.ship.warship && h('path',{d:'M-11 -4L12 11M-11 11L12 -4',transform:'translate('+x+' '+y+')',
            stroke:'#fff5a6',strokeWidth:5,'data-warship':e.id}),
          voyage && e.ship.cargo !== null && h('circle',{cx:x+13,cy:y-10,r:7,stroke:'#17293e',strokeWidth:2,
            fill:e.ship.cargo === 'settler' ? '#fff5c0' : '#ffab50'}));
      }),
      g.pirate !== null && boat(center(g.hexes[g.pirate]).x, center(g.hexes[g.pirate]).y, '#171a2a', true));
  }

  const target = (x, y, label, onClick, radius = 21, piece = false, bonus = false) =>
    h('g', { key: label, className: piece ? 'sc-piece' : 'sc-target', role: 'button', 'aria-label': label, tabIndex: 0,
      onClick, onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') onClick(); },
      transform: 'translate(' + x + ' ' + y + ')' },
      !piece && h('circle', { r: radius - 5, fill: '#ffee9850', stroke: '#fff4a5', strokeWidth: 3 }),
      bonus && h('text',{textAnchor:'middle', y:9, fontSize:26, fontWeight:800, fill:'#ffec88',
        stroke:'#392811',strokeWidth:5,paintOrder:'stroke', 'data-island-bonus':true}, world || monuments ? '+1' : '+2'),
      h('circle', { r: radius, fill: 'transparent' }));

  function panel(title, close, ...children) {
    return h('div', { className: 'sc-cover fixed inset-0' },
      h('section', { className: 'sc-panel', role: 'dialog', 'aria-label': title },
        h('div', { className: 'sc-heading' }, h('h2', null, title), close && button('Done', close)), ...children));
  }

  // MobilePlayerStrip and App command bar adapted from Catan Web (MIT,
  // Dillen Lim, public/licenses/catan-web.txt). Use real scenario scores,
  // including bonuses, without adding private cards to an opponent's total.
  function PlayerStrip({game, active, points, onOpenDrawer}) {
    return h('div', {className:'sc-scores no-scrollbar',role:'region','aria-label':'Players'},
      game.players.map((p) => {
        const count = p.hiddenResourceCount ?? Object.values(p.resources).reduce((sum,n) => sum+n,0);
        return button(h(Fragment, null, dot(p),
          h('span', {className:'font-outfit truncate'}, p.name),
          !local && !p.isConnected && h(api.WifiOff,{size:10,className:'text-red-300'}),
          h('span',{className:'text-amber-300 font-mono'},h(api.Crown,{size:10}),points(p)),
          h('span',{className: (count > 7 ? 'text-red-300' : 'text-sky-200/90') + ' font-mono'},
            h(api.Package,{size:10}),count)), onOpenDrawer,
        {key:p.id, title:p.name, className:'sc-seat rounded-full', 'aria-current':p.id === active.id ? 'true' : undefined,
          'aria-label':p.name + ', ' + points(p) + ' points, ' + count + ' cards'});
      }));
  }

  function Table({ gameState: g, me: id }) {
    const { error, dispatchAction, dismissError, unreadChatCount } = store();
    const [tool, choose] = useState(null);
    const [from, moveFrom] = useState(null);
    const [victim, pick] = useState(null);
    const [card, play] = useState(null);
    const [show, open] = useState(null);
    const legacySea = chart && (!g.settings.boardSetup || !boardOptions(api.layout,g.players.length).length);
    const player = byId(g, id), active = byId(g, actor(g)), mine = active.id === id;
    const { phase } = g;
    const port = phase === 'place_port';
    const held = port ? (world ? [g.portDraw] : [...new Set(active.heldPorts)]) : [];
    const selectedPort = held.includes(tool) ? tool : held[0];
    const free = phase === 'gold' || port ? 0 : g.freeRoadsRemaining;
    const decision = g.raidChoices?.[0]?.kind;
    const reply = g.progressChoice?.kind;
    const ranks = mine && reply === 'enlist' ? watch.politics.ranks(g,player,g.progressChoice.rank) : [];
    const rank = ranks.includes(from) ? from : ranks.at(-1);
    const metro = tool?.startsWith('metro:') ? tool.slice(6) : null;
    const forecast = mine && patrol && phase === 'roll' && player.devCards.includes('forecast');
    const initial = phase === 'initial_road', special = phase === 'special_building';
    const build = (phase === 'action' || special) && !g.pendingTradeOffer;
    const direct = patrol && mine && phase === 'action' && !tool && !free && !g.pendingTradeOffer;
    const marching = phase==='march_guards';
    const guards = marching && mine ? coast.movable(g,player) : [];
    const mustMarch = guards.some((e) => e.castle);
    const sevenTargets = (pirates || coast) && phase==='move_robber' ? g.players.filter((p) =>
      p.id!==id && (p.hiddenResourceCount ?? Object.values(p.resources).reduce((a,b) => a+b,0))) : [];
    const raiding = cargo && ['move_robber','wagon_raid','wagon_divert'].includes(phase);
    const driving = phase==='wagon_move';
    const stopped = phase==='wagon_stop';
    const travel = driving && mine ? cargo.options(g,player) : [];
    const wagon = cargo && cargo.levels[player.wagon.level];
    const raid = !explorer && !pirates && !coast && !cargo && (phase === 'move_robber' || tool === 'knight');
    const attack = pirates && atFort(player);
    const arm = pirates && mine && !free && !tool && (build || phase === 'roll') &&
      !player.devCardPlayedThisTurn && player.devCards.some((c,i) =>
        c === 'knight' && !player.devCardsBoughtThisTurn.includes(i)) && assault(g,player)<player.line.length;
    const cancel = () => { choose(null); moveFrom(null); pick(null); };
    useEffect(cancel, [phase, id, active.id]);
    const send = (action) => {
      const result = dispatchAction(id, action);
      if (result.valid) { cancel(); play(null); open(null); }
      return result;
    };
    const travelAction = (kind,data) => send({type:'WAGON',kind,...data});
    const progress = (key,choice) => send({type:'WATCH',kind:'progress',key,...choice});
    const select = (kind,source = null) => { open(null); choose(kind); moveFrom(source); };
    const targets = (kind) => g.edges.filter((e) => canLink(g, id, e, kind, from));
    const ships = ocean && player.shipsBuilt < 15 ? targets('ship') : [];
    const roads = player.roadsBuilt < 15 ? targets('road') : [];
    const bridges = rivers ? bridgeSites(g,player) : [];
    const movable = mine && build && !free && ocean && !voyage && !g.movedShip && g.edges.filter((e) =>
      openShip(g, id, e) && g.edges.some((to) => canLink(g, id, to, 'ship', e.id)));
    const fleet = voyage && mine && build && !special ? g.edges.filter((e) =>
      e.ship?.playerId === id && !e.sea.includes(g.pirate)) : [];
    const sailing = fleet.find((e) => e.id === from);
    const options = sailing && voyage.options(g, player, sailing);
    const sail = (kind, choice) => send({ type:'SAIL', kind, from, ...choice });
    const placing = phase === 'initial_settlement' ? 'settlement' :
      initial || free ? tool === 'ship' || !roads.length ? 'ship' : 'road' : tool;
    const vertices = g.vertices.filter((v) => canSettle(g, id, v));
    const cities = patrol ? watch.upgradeSites(g,player) :
      g.vertices.filter((v) => v.building?.type === 'settlement' && v.building.playerId === id && !conquered(g,v.adjacentHexIds));
    const rebuilding = patrol && cities.some((v) => v.rebuild);
    const hit = (hexId, stealFromPlayerId, stealCloth) => send({
      type: tool === 'knight' ? 'PLAY_KNIGHT' : 'MOVE_ROBBER', hexId, stealFromPlayerId, stealCloth,
    });
    const chooseTile = (hexId) => {
      const rivals = victims(g, id, hexId);
      if (rivals.length > 1 || (cloth && g.hexes[hexId].type === 'sea' && rivals.some((p) => p.fabric)))
        pick({ hexId, rivals });
      else hit(hexId, rivals[0]?.id);
    };
    const journey = (kind,data) => send({type:'EXPLORE',kind,...data});
    const moving = phase==='movement';
    const vessels = explorer ? explorer.fleet(g,player) : [];
    const available = moving && mine ? vessels.filter((s) => !s.done) : [];
    const vessel = available.find((s) => s.id===from) ?? available.find((s) => s.id===g.underway) ?? available[0];
    const landings = vessel ? explorer.sites(g,player,vessel) : [];
    const transfers = vessel ? explorer.exchanges(g,player,vessel) : [];
    const attacking = explorer && ['move_robber','pirate_chase'].includes(phase);
    const missions = explorer && Object.keys(g.missions).length>0;
    const pathways = vessel ? explorer.moves(g,vessel) : [];
    const calls = vessel ? explorer.missionActions(g,player,vessel) : [];
    const taskNames = {landCrew:'Send crew',recover:'Pick up crew',ally:'Join village',spice:'Load spice',
      catch:'Load fish',deliverFish:'Deliver fish',deliverSpice:'Deliver spice'};
    const actOn = (kind) => {
      const choices = calls.filter((t) => t.kind===kind);
      if (choices.length===1) journey(kind,{ship:vessel.id,hexId:choices[0].hexId});
      else select(kind,vessel.id);
    };
    const optionsFor = (kind) => {
      if (kind==='road') return roads;
      if (kind==='settlement') return player.settlementsBuilt<5 ? vertices : [];
      if (kind==='launch') return vessels.length===3 ? vessels : explorer.launches(g,player);
      if (kind==='harbor') return explorer.harbors(g,player);
      return explorer.stores(g,player,kind);
    };
    function expeditionBuild(kind,label) {
      const price = explorer.prices[kind] ?? costs[kind];
      const icons = Object.entries(price).flatMap(([k,n]) => Array.from({length:n},(_,i) =>
        h(Fragment,{key:k+i},api.icons[k])));
      return button(h(Fragment,null,label,h('span',{className:'sc-price'},icons)),
        () => kind==='launch' && vessels.length===3 ? open('replace') : select(kind),
        {className:'sc-btn sc-plan','aria-label':label,disabled:!canPay(player,price) || !optionsFor(kind).length});
    }
    function highlights() {
      if (!mine || g.pendingTradeOffer || g.status === 'finished') return null;
      if (explorer) {
        if (attacking) return explorer.raids(g).map((t) => {
          const {x,y} = center(t);
          return target(x,y,'Pirate '+t.id,() => {
            const victims = explorer.victims(g,player,t.id);
            if (victims.length) open({rob:t.id});
            else journey('pirate',{hexId:t.id});
          },42);
        });
        if (phase==='initial_ship' || tool==='launch')
          return explorer.launches(g,player,vessels.find((s) => s.id===from)).map((e) =>
            target(...edgeCenter(g,e),'Launch '+e.id,() => journey('launch',{edgeId:e.id,replace:from}),26));
        if (tool==='harbor') return explorer.harbors(g,player).map((v) =>
          target(...location(v),'Harbor '+v.id,() => journey('harbor',{vertexId:v.id}),26));
        if (tool==='settler' || tool==='crew') {
          const stores = explorer.stores(g,player,tool);
          const spots = stores.filter((t,i) => stores.findIndex((x) => x.ship===t.ship && x.vertexId===t.vertexId)===i);
          return spots.map((t) => {
            const spot = t.ship ? shipPosition(g,vessels.find((s) => s.id===t.ship)) : location(g.vertices[t.vertexId]);
            return target(...spot,'Place '+tool+(t.ship ? ' aboard '+t.ship : ' at '+t.vertexId),() =>
              t.drop ? open({replace:stores.filter((x) => x.ship===t.ship && x.vertexId===t.vertexId)}) : journey(tool,t),22);
          });
        }
        if (vessel) {
          if (Object.hasOwn(taskNames,tool)) return calls.filter((t) => t.kind===tool).map((t) => {
            const {x,y} = center(g.hexes[t.hexId]);
            return target(x,y,taskNames[tool]+' '+t.hexId,() => journey(tool,{hexId:t.hexId,ship:vessel.id}),42);
          });
          if (tool==='settle') return landings.map((v) =>
            target(...location(v),tool+' '+v.id,() => journey(tool,{ship:vessel.id,vertexId:v.id}),28));
          const [x,y] = shipPosition(g,vessel);
          return h('g',null,h('circle',{cx:x,cy:y,r:25,fill:'none',stroke:'#ffe97e',strokeWidth:4}),
            pathways.filter((t,i) => pathways.findIndex((x) => x.edgeId===t.edgeId)===i).map((path) => {
              const [cx,cy] = edgeCenter(g,g.edges[path.edgeId]);
              return h('g',{key:path.edgeId},
                target(cx,cy,(path.index!=null?'Explore ':'Sail ')+path.edgeId,() =>
                  path.fee ? open({tribute:path.edgeId}) : journey('sail',{ship:vessel.id,edgeId:path.edgeId}),24),
                h('text',{x:cx,y:cy+8,fontSize:22,fontWeight:900,textAnchor:'middle',fill:'#fffbdc',
                  stroke:'#17344b',strokeWidth:5,paintOrder:'stroke',pointerEvents:'none'},
                  (path.index!=null?'?':path.mp)+(path.fee?'g':'')));
            }));
        }
      }
      if (raiding) {
        const origin = phase==='wagon_divert' ? g.trip.drive : from;
        return g.edges.filter((e) => !e.blocked && (origin==null ? e.bandit : !e.bandit)).map((e) =>
          target(...edgeCenter(g,e),(origin==null ? 'Choose raider ' : 'Place raider ')+e.id,
            () => origin==null ? moveFrom(e.id) : travelAction('raid',{from:origin,edgeId:e.id}),25));
      }
      if (driving) return travel.map((path) => {
        const [x,y] = location(g.vertices[path.to]);
        const label = path.canMove ? path.full+(path.toll ? 'g' : '')+(path.boost ? 'w' : '') : 'Roll';
        return h('g',{key:path.edgeId},target(x,y,'Travel '+path.edgeId,() =>
          path.drive || path.toll || path.boost ? open({path}) : travelAction('step',{edgeId:path.edgeId}),27),
          h('text',{x,y:y+8,textAnchor:'middle',fill:'#fff9d8',fontWeight:900,stroke:'#432b16',strokeWidth:5,
            paintOrder:'stroke',fontSize:21,pointerEvents:'none'},label));
      });
      if (phase==='coast_card') return coast.choices(g,player).map((s) => {
        const at = s.vertexIds ? edgeCenter(g,s) : [center(s).x,center(s).y];
        return target(...at,'Card site '+s.id,() => send({type:'COAST_PICK',target:s.id}),s.vertexIds ? 27 : 44);
      });
      if (marching) {
        if (from===null) return guards.map((e) => target(...edgeCenter(g,e),'March knight '+e.id,() => moveFrom(e.id),29));
        return [...coast.moves(g,player,g.edges[from])].map(([edgeId,steps]) => {
          const [x,y] = edgeCenter(g,g.edges[edgeId]);
          return h('g',{key:edgeId},target(x,y,'March to '+edgeId,() => send({type:'MARCH_GUARD',from,edgeId}),26),
            steps>3 && h('text',{x,y:y+7,textAnchor:'middle',fontSize:23,fill:'#ffdd6f',fontWeight:900,stroke:'#3c2017',
              strokeWidth:5,paintOrder:'stroke',pointerEvents:'none'},'W'));
        });
      }
      if (g.council) return phase==='train_bid' ? null : wagonSites(g).map(({edgeId}) => {
        const [x,y] = edgeCenter(g,g.edges[edgeId]);
        const n = g.council.bids.reduce((sum,b) => sum+(b.edgeId===edgeId ? b.votes : 0),0);
        return h('g',{key:edgeId},target(x,y,'Wagon at '+edgeId,() =>
          send({type:phase==='train_vote' ? 'TRAIN_VOTE' : 'TRAIN_PLACE',edgeId}),31),
          !!n && h('text',{x,y:y+8,textAnchor:'middle',fontWeight:900,fontSize:24,fill:'#fff',stroke:'#4a2418',
            strokeWidth:5,paintOrder:'stroke',pointerEvents:'none'},n));
      });
      if (port) return portSites(g,id).map((e) => target(...edgeCenter(g,e),'Port at '+e.id,
        () => send({type:'PLACE_PORT',port:selectedPort,edgeId:e.id}),29));
      if (direct) {
        const own = (v) => v.knight?.playerId === id || (v.building?.playerId === id && v.building.type === 'city');
        return g.vertices.filter(own).map((v) =>
          target(...location(v),(v.knight ? 'Rank ' + v.knight.rank + ' knight at ' : 'City at ') + v.id,
            () => open({site:v.id}),v.adjacentVertexIds.some((i) => own(g.vertices[i])) ? size/2 : 42,true));
      }
      if (patrol && tool === 'merchant') return watch.merchantTiles(g,player).map((v) => {
        const {x,y} = center(v);
        return target(x,y,'Merchant on ' + v.type + ' ' + v.id,() => progress('merchant',{hexId:v.id}),43);
      });
      if (tool === 'reroute') {
        if (from != null) return targets('road').map((e) => target(...edgeCenter(g,e),'Relocate road to ' + e.id,
          () => progress(tool,{edgeId:from,to:e.id})));
        return watch.politics.openRoads(g).map((e) => {
          const own = e.road.playerId === id;
          return target(...edgeCenter(g,e),(own ? 'My road ' : 'Remove rival road ') + e.id,
            () => own ? moveFrom(e.id) : progress(tool,{edgeId:e.id}));
        });
      }
      if (tool === 'collection') return g.hexes.filter((v) => !v.hasRobber).map((v) => {
        const {x,y} = center(v);
        return target(x,y,'Sweep tile ' + v.id,() => progress(tool,{hexId:v.id}),43);
      });
      if (tool === 'oust') return watch.politics.expellable(g,player).map((v) =>
        target(...location(v),'Expel knight ' + v.id,() => progress(tool,{vertexId:v.id}),28));
      if (reply === 'surrender') return g.vertices.filter((v) => v.knight?.playerId === id).map((v) =>
        target(...location(v),'Return knight ' + v.id,() => send({type:'WATCH',kind:reply,vertexId:v.id}),28));
      if (reply === 'enlist') return watch.recruitSites(g,player).map((v) =>
        target(...location(v),'Enlist at ' + v.id,() => send({type:'WATCH',kind:reply,rank,vertexId:v.id}),28));
      if (tool === 'sail' && !sailing)
        return fleet.map((e) => target(...edgeCenter(g,e), 'Choose ship ' + e.id, () => moveFrom(e.id), 28));
      if (tool === 'sail' && sailing) return [...options.routes.keys()].map((edgeId) => {
        const e = g.edges[edgeId];
        const label = voyage.fog(g,e).length ? 'Explore ' : 'Sail to ';
        return target(...edgeCenter(g,e), label + edgeId, () => sail('move', {edgeId}));
      });
      if (tool === 'land' && sailing) return options.sites.map((v) =>
        target(...location(v), 'Outpost ' + v.id, () => sail('land', { vertexId:v.id }), 28));
      if (patrol && (decision === 'pillage' || metro || tool === 'hoist')) {
        return watch.readyCities(g,player).map((v) => target(...location(v),
          (metro || tool === 'hoist' ? 'Metropolis at ' : 'Downgrade city ') + v.id,
          () => tool === 'hoist' ? progress(tool,{track:from,vertexId:v.id}) :
            send({type:'WATCH',kind:metro ? 'improve' : 'pillage',key:metro,vertexId:v.id}),29));
      }
      if (patrol && build && ['clinic','stonework','exchange','forge'].includes(tool)) {
        return watch.scienceTargets(g,player,tool,from).map((v) => {
          if (tool === 'exchange') {
            const {x,y} = center(v);
            return target(x,y,'Swap ' + v.numberToken + ' on tile ' + v.id,() => from == null ?
              moveFrom(v.id) : progress(tool,{first:from,second:v.id}),46);
          }
          if (tool === 'forge') return target(...location(v),'Forge ' + v.id,() => {
            if (from != null) return progress(tool,{first:from,second:v.id});
            if (watch.scienceTargets(g,player,tool,v.id).length) moveFrom(v.id);
            else progress(tool,{first:v.id});
          },29);
          return target(...location(v),(tool === 'clinic' ? 'Upgrade settlement ' : 'Add wall ') + v.id,
            () => progress(tool,{vertexId:v.id}),29);
        });
      }
      if (patrol && (phase === 'retreat' || tool === 'march' || tool === 'chase')) {
        const kind = phase === 'retreat' ? 'retreat' : tool;
        const start = kind === 'march' && from === null;
        return watch.targets(g,player,kind,from).map((v) => {
          const label = start ? 'Choose knight' : kind === 'chase' ? 'Drive away robber' :
            kind === 'retreat' ? 'Retreat to' : v.knight ? 'Displace at' : 'March to';
          return target(...location(v), label + ' ' + v.id,
            () => start ? moveFrom(v.id) : send({type:'WATCH',kind,from,vertexId:v.id}),27);
        });
      }
      if (watch && build && tool) {
        const sites = watch.sites(g, player, tool);
        if (sites.length) return sites.map((v) => target(...location(v), tool + ' ' + v.id,
          () => send({ type:'WATCH', kind:tool, vertexId:v.id }), 27));
      }
      if (raid) return h('g', { className: 'robber-targets' }, g.hexes.filter((t) => canRaid(g, t.id)).map((t) => {
        const { x, y } = center(t);
        return target(x, y, (t.type === 'sea' ? 'Pirate ' : 'Robber ') + t.id, () => chooseTile(t.id), 45);
      }));
      if (tool==='bridge') return bridges.map((e) => target(...edgeCenter(g,e),'Bridge at '+e.id,
        () => send({type:'BUILD_BRIDGE',edgeId:e.id}),30));
      if (tool==='fishRoad') return roads.map((e) => target(...edgeCenter(g,e),'Fishing road '+e.id,
        () => send({type:'SPEND_FISH',key:'road',picks:from,edgeId:e.id}),29));
      if (placing === 'settlement' || placing === 'city')
        return (placing === 'city' ? cities : vertices).map((v) =>
          target(...location(v), placing + ' ' + v.id, () => send({
            type: phase === 'initial_settlement' ? 'PLACE_INITIAL_SETTLEMENT' :
              placing === 'city' ? 'BUILD_CITY' : 'BUILD_SETTLEMENT', vertexId: v.id,
          }), 26, false, ocean && !voyage && build && placing === 'settlement' && newIsland(g,player,v)));
      if (placing === 'move' && from === null)
        return movable && movable.map((e) => target(...edgeCenter(g, e), 'Move ship ' + e.id, () => moveFrom(e.id)));
      if (['road', 'ship', 'move'].includes(placing)) {
        const edges = placing === 'move' ? targets('ship') : placing === 'road' ? roads : ships;
        return edges.map((e) => target(...edgeCenter(g, e), placing + ' ' + e.id, () => send({
          type: placing === 'move' ? 'MOVE_SHIP' : placing === 'road' ? 'BUILD_ROAD' : 'BUILD_SHIP',
          edgeId: e.id, from,
        })));
      }
    }
    function routeButton(kind) {
      const ship = kind === 'ship';
      const title = ship ? 'Ship' : 'Road';
      const pressed = kind === placing;
      const paid = !initial && !free;
      return button(h(Fragment,null,
        ship && h('svg',{width:18,height:16,viewBox:'-24 -24 48 48','aria-hidden':true},boat(0,0,player.color)),
        title, paid && h('span',{className:'sc-price'},api.icons.wood,api.icons.wool)),
        () => choose(pressed ? null : kind),
        {disabled: !(ship ? ships : roads).length || (paid && !canPay(player,costs[kind])),
          'aria-pressed':pressed, 'aria-label':title, title:paid ? 'Ship · 1 wood, 1 wool' : title});
    }
    function place(kind) {
      const sites = {road:roads,settlement:vertices,city:cities};
      if (kind && !sites[kind].length) return store.setState({error:'No open place for this piece.'});
      choose(kind);
    }
    let prompt = special ? 'Special build' : g.pairLead ? 'Second turn · Bank only' : 'Build or trade';
    if (phase === 'roll') prompt = forecast ? 'Roll or choose both dice' : 'Roll';
    if (phase === 'initial_settlement') prompt = 'Place a settlement · ' + g.initialPlacementRound + '/2';
    if (phase === 'initial_settlement' && (archipelago || world))
      prompt = g.initialPlacementRound === 1 ? 'Choose a home island' : 'Same island or a second home';
    if (phase === 'initial_settlement' && fog) prompt = 'Settle either island · ' + g.initialPlacementRound + '/2';
    if (phase === 'initial_settlement' && (desert || tribe)) prompt = 'Settle the mainland · ' + g.initialPlacementRound + '/2';
    if (phase === 'initial_settlement' && pirates) prompt = 'Mainland · One ship already launched';
    if (phase === 'initial_settlement' && monuments) prompt = 'Mainland · Save marked sites for later';
    if (phase === 'initial_settlement' && cloth) prompt = 'Large islands · ' + g.initialPlacementRound + '/3' +
      (g.initialPlacementRound === 3 ? ' · Collect resources' : '');
    if (phase === 'initial_settlement' && (watch || coast || cargo) && g.initialPlacementRound === 2) prompt = 'Place your city · 2/2';
    if (phase === 'initial_settlement' && voyage && g.initialPlacementRound === 1) prompt = 'Choose a coastal start';
    if (initial) prompt = ships.length ? 'Start with a road or ship' : 'Place a road';
    if (initial && voyage && ships.length) prompt = 'Launch your settler ship';
    if (tool==='bridge') prompt = 'Choose a crossing · Earn 3 gold';
    if (phase==='train_bid') prompt = 'Bid for the next wagon';
    if (phase==='train_vote') prompt = 'Choose one site for all your votes';
    if (phase==='train_place') prompt = 'Choose the wagon site';
    if (trains && build && !tool && !free && g.wagonPending) prompt = 'End your turn to vote on a wagon';
    if (phase === 'fish_choice') prompt = 'Keep seven tokens or replace one';
    if (phase === 'discard') prompt = 'Discard';
    if (phase === 'fleet_choice') prompt = 'Fleet repelled · Take a resource';
    if (raiding) prompt = phase==='wagon_divert' ? g.trip.result+' · Move the raider away' :
      from===null ? 'Choose a raider' : 'Choose an open edge';
    if (driving) prompt = (g.trip.result ? g.trip.result+' · ' : '')+g.trip.left+' MP · '+(travel.length ? 'Choose a step' : 'No steps left');
    if (stopped) prompt = 'Plaza reached · Journey complete';
    if (phase==='wagon_deliver') prompt = 'Delivery available';
    if (coast && phase==='move_robber') prompt = 'Seven · Take one card';
    if (marching) prompt = from!==null ? 'Choose a site · W costs 1 wheat' :
      mustMarch ? 'Move each knight off the castle' : guards.length ? 'Move a knight or resolve battles' : 'Resolve battles';
    if (coast && phase==='coast_card') {
      const c = g.coastCard;
      prompt = {castle:'Place a knight at a castle',deploy:'Place a knight on any open edge',
        capture:'Choose a raider to capture',divert:c.from?.length<c.need ?
          'Choose a raider to move · '+(c.from?.length+1)+'/'+c.need : 'Choose a new coast · '+(c.to?.length+1)+'/2'}[c.key];
    }
    if (pirates && phase === 'move_robber') prompt = 'Seven · Take one card or pass';
    if (pirates && build && !tool && !free) prompt = 'Warships ' + navy(g,active) + ' · ' +
      (active.layers ? 'Fort ' + active.layers + '/3 · ' + (atFort(active) ? 'Attack ready' :
        active.line.length < active.beachDistance ? 'Sail to B' : 'Head for the fort') : 'Fort reclaimed · 10 to win');
    if (phase === 'gold') prompt = 'Choose a resource';
    if (port) prompt = 'Place ' + portName(selectedPort) + ' port' + (world ? ' · Leave one edge free' : '');
    if (raid) prompt = voyage ? 'Move pirate' : monuments ? 'Move robber' : cloth && !g.vertices.some((v) => v.village?.partners.includes(active.id))
      ? 'Move robber · Reach a village to use the pirate' : ocean ? 'Move robber or pirate' : 'Move robber';
    if (free) prompt = 'Free routes · ' + free + ' left';
    if (build && tool && !free && !raid) prompt = tool === 'move'
      ? from === null ? 'Pick an open ship' : 'Pick its new edge' : 'Place ' + tool;
    if (tool === 'fishRoad') prompt = 'Place your fishing road';
    if (tool === 'sail') prompt = !sailing ? 'Choose a ship' :
      (sailing.ship.cargo === 'settler' ? 'Settler' : sailing.ship.cargo === null ? 'Empty' : 'Fish') +
        ' · ' + sailing.ship.left + ' moves';
    if (metro) prompt = 'Choose a city for ' + watch.tracks[metro];
    if (tool === 'hoist') prompt = 'Choose a city for ' + watch.tracks[from];
    if (tool === 'clinic') prompt = 'Choose a settlement · 1 wheat + 2 ore';
    if (rebuilding && (tool === 'city' || tool === 'clinic')) prompt = 'Rebuild a marked settlement first';
    if (tool === 'stonework') prompt = 'Choose a city for a free wall';
    if (tool === 'exchange') prompt = from == null ? 'Choose the first number' :
      'Swap ' + g.hexes[from].numberToken + ' with another number';
    if (tool === 'forge') prompt = from == null ? 'Choose a knight to promote' : 'Promote a second knight or finish';
    if (tool === 'merchant') prompt = 'Place the merchant beside your building';
    if (tool === 'reroute') prompt = from == null ? 'Choose an open road' : 'Rebuild for free or remove the road';
    if (tool === 'oust') prompt = 'Choose a rival knight beside your road';
    if (tool === 'collection') prompt = 'Move the robber · Steal from each rival here';
    if (reply) prompt = {dues:'Choose goods',dock_reply:'Choose a commodity',gifts:'Give goods',losses:'Discard goods',
      intel:'Inspect progress cards',surrender:'Choose your knight to return',
      enlist:'Place a new ' + (g.progressChoice.active ? 'active' : 'inactive') + ' knight'}[reply];
    if (decision) prompt = decision === 'pillage' ? 'Choose a city to downgrade' : 'Choose a progress track';
    if (decision === 'return_progress') prompt = 'Return excess progress cards';
    if (phase === 'retreat') prompt = 'Place the displaced knight';
    if (tool === 'march') prompt = from === null ? 'Choose an active knight' : 'Move or displace a weaker knight';
    if (tool === 'chase') prompt = 'Choose a knight beside the robber';
    if (tool === 'land') prompt = 'Place your outpost';
    if (explorer) {
      if (phase==='initial_settlement') prompt = g.initialPlacementRound===1 ? 'Choose a harbor' : 'Settle the home island';
      if (g.neutralPlacement) prompt = g.initialPlacementRound===1 ? 'Place a neutral harbor' : 'Place a neutral settlement';
      if (phase==='initial_ship') prompt = 'Launch your settler ship';
      if (moving) prompt = vessel ? 'Sail · '+vessel.mp+' MP · '+(vessel.load.join(' + ')||'Empty') : 'Sailing';
      if (attacking) prompt = 'Choose a new pirate hex';
      if (moving && g.fishRoll) prompt += ' · Fish '+g.fishRoll;
      if (moving && !vessel && mine) prompt = 'No ships left';
      if (g.discovery) prompt = 'Found '+g.discovery.label;
      if (tool) prompt = taskNames[tool] ?? {crew:'Place your crew',launch:'Launch beside your harbor',harbor:'Upgrade a coastal settlement',
        settler:'Choose a harbor or ship',transfer:'Choose a harbor',settle:'Land your settler'}[tool] ?? prompt;
    }
    if (g.pendingTradeOffer) prompt = 'Trade offer';
    if (mine && build && !tool && !free && !special && g.lastDiceRoll)
      prompt += ' · ' + (g.lastDiceRoll[0] + g.lastDiceRoll[1]);
    if (cloth && build && !tool && !free)
      prompt = clothEnd(g) ? 'Five villages empty · Score at turn end' : prompt + ' · ' + player.fabric + ' cloth';
    const close = () => open(null);
    const props = { state: g, myPlayerId: id };
    const cardProps = phase==='roll' && (chart && g.settings.boardSetup || traderBaseCards(g)) ?
      {...props,state:{...g,phase:'action'}} : props;
    // The publisher's supply counter counts physical pieces. A pillaged
    // site marked for rebuilding doesn't consume a sixth settlement.
    const inventory = pirates && player.layers ? {...g,players:g.players.map((p) => p === player ?
      {...p,settlementsBuilt:p.settlementsBuilt+1} : p)} : rebuilding ? {...g,players:g.players.map((p) => p === player ?
      {...p,settlementsBuilt:p.settlementsBuilt-cities.length} : p)} : g;
    const points = (p) => p.id === id || g.status === 'finished' ? score(p) : visiblePoints(p);
    const summary = g.players.map((p) => h('div', { key: p.id, className: 'sc-summary' },
      h('strong', null, dot(p), p.name, ' · ', points(p), ' pts'),
      h('small', null, p.settlementsBuilt + ' settlements · ' + p.citiesBuilt + (explorer ? ' harbors · '+p.shipsBuilt+'/3 ships · '+p.coins+' gold' : ' cities') +
        (missions ? ' · Missions +'+p.missionPoints+' · '+Object.entries(p.marks).map(([k,n]) =>
          k+' '+n+(g.missions[k].leader===p.id?' ★':'')).join(' · ') : '') +
        (cargo || explorer ? '' : pirates ? ' · Warships ' + navy(g,p) + ' · Fort ' + p.layers + '/3' : cloth ? ' · Cloth ' + p.fabric + ' (+' + Math.floor(p.fabric/2) + ')' : ' · Route ' + p.route) +
        (p.hasLongestRoad ? ' (+2)' : '') + (watch || voyage || pirates || coast || explorer ? '' : ' · Knights ' + p.knightsPlayed + (p.hasLargestArmy ? ' (+2)' : '')) +
        (cargo ? ' · '+p.coins+' gold · Wagon '+p.wagon.level+' · Cargo '+(p.wagon.load ?? 'empty')+' · Delivered '+p.deliveries : '') +
        (coast ? ' · '+p.coins+' gold · Knights '+coast.guards(g,p.id).length+'/6 · Prisoners '+p.prisoners+
          ' · Occupied −'+p.occupiedPoints : '') +
        (rivers ? ' · '+p.coins+' gold · Wealth '+(p.wealthPoints>0 ? '+1' : p.wealthPoints)+' · Bridges '+p.bridgesBuilt+'/3' : '') +
        (trains ? ' · Trains +' + (p.trainPoints ?? 0) : '') +
        (fishing ? ' · Fish tokens ' + (p.fishCount ?? p.fish.length) + (g.boot===p.id ? ' · Boot · Needs 11' : '') : '') +
        (p.wonder ? ' · ' + wonders[p.wonder].name + ' ' + p.wonderLevel + '/4' : '') +
        (tribe ? ' · Tokens +' + p.seaPoints + (p.heldPorts.length ? ' · Ports in hand ' + p.heldPorts.map(portName).join(', ') : '') : '') +
        (ocean ? (fog || tribe || cloth || pirates ? '' : (desert ? ' · Regions +' : ' · Islands +') + (p.islandValue ?? 2) * p.islands.length) + ' · Ships ' + p.shipsBuilt +
          (voyage ? '/3 · Fish +' + p.catches.length : '/15') : '') +
        (g.scenario === 'harbors' ? ' · Ports ' + (p.portPoints ?? 0) + (p.strongestPorts ? ' (+2)' : '') : '') +
        ' · Hand ' + (p.hiddenResourceCount ?? Object.values(p.resources).reduce((a,b) => a+b, 0)) +
        (voyage || coast || explorer ? '' : ' · Cards ' + (p.hiddenDevCardCount ?? p.devCards.length)) +
        (watch ? ' · Strength ' + watch.strength(g,p) + ' · Defense +' + p.defenses + ' · Metropolis +' + 2*p.metropolises : '') +
        (p.progressPoints ? ' · Progress +' + p.progressPoints : '') +
        (Number.isInteger(p.merchant) ? ' · Merchant +1' : ''))));
    if (g.status === 'finished') return panel(g.winnerIds?.length > 1 ?
      g.winnerIds.map((key) => byId(g,key).name).join(' & ') + ' tie' : byId(g, g.winnerId).name + ' wins', null, ...summary);
    return h('div', { className: 'sc-game', 'data-patrol':patrol || undefined, 'data-market':market || undefined },
      h('header', null,
        h('div', {className:'glass-dark rounded-2xl sc-heading'},
          button(h(Fragment,null,dot(player),h('span',{className:'truncate'},player.name),h(api.Users,{size:14})),
            () => open('score'), {title:'Players and log'}),
          !local && button(h(Fragment,null,h(api.Messages,{size:15}),unreadChatCount ? '•' : null),
            () => open('chat'),{'aria-label':'Chat'}),
          button(h(Fragment,null,monuments ? 'Wonders · ' + player.wonderLevel + '/4' : (legacySea ? 'Legacy · ' : '') + titleFor(g.players.length) + ' · ' + (fishing && g.boot===id ? 11 : scenario.target),h(api.Help,{size:14})),() => open('rules'))),
        h('div', {className:'sc-phase rounded-xl','aria-live':'polite','data-mine':mine},
          g.discovery && !tool && phase === 'action' && !free ? 'Found ' + g.discovery.label :
            mine ? prompt : active.name + ' · ' + prompt),
        h(PlayerStrip,{game:g,active,points,onOpenDrawer:() => open('score')})),
      watch && h('div', { className:'sc-fleet' }, h('b',null,'Fleet ' + g.fleet + '/7'),
        h('span',null,g.event ?? scenario.name), h('b',null,'Guard ' + watch.force(g) + '/' + watch.threat(g))),
      h('main', { 'data-chart':chart || traders || !!explorer || undefined, 'data-trader-cards':traderBaseCards(g) || undefined },
        h(api.Board, { gameState: g, myPlayerId: id, knightMode: tool === 'knight',
        onVertexClick: () => h(Fragment, null, pieces(g,id), highlights()) })),
      h('footer', {className:'glass-dark rounded-2xl'},
        h('div', { className: 'sc-row' }, h(api.Hand, props),
          explorer && h('small',null,player.coins+' gold'),
          voyage && !tool && fleet.length > 0 && primary('Sail', () => {
            choose('sail');
            if (fleet.length === 1) moveFrom(fleet[0].id);
          }),
          patrol && player.devCards.length > 0 && button(h(Fragment,null,
            h('svg',{width:17,height:20,viewBox:'0 0 18 21',fill:'none',stroke:'currentColor',strokeWidth:1.6,'aria-hidden':true},
              h('rect',{x:5,y:1,width:12,height:16,rx:2}),h('path',{d:'M2 5v13q0 2 2 2h9M8 6h6M8 10h4'})),
            player.devCards.length),() => open('progress'),
            {className:'sc-btn sc-cards','aria-label':'Progress cards · ' + player.devCards.length,disabled:!!tool}),
          watch ?
          button(patrol ? 'Knights' : 'Watch · ' + player.devCards.length, () => open('watch'),
            { className:'sc-btn sc-main sc-watch',disabled:!!tool }) : cargo ?
            player.devCards.length>0 && button('Cards '+player.devCards.length,() => open('journeyCards'),
              {className:'sc-btn sc-cards',disabled:!!tool}) : !voyage && !explorer && h(api.Cards, { ...cardProps,
          onPlayDevCard: (c) => c === 'knight' ? pirates ? open('arm') : choose('knight') : play(c) })),
        h('div', { className: 'sc-row sc-actions' },
          (phase === 'action' && !free && (!voyage || !tool || g.pendingTradeOffer)) &&
            (market ? mine && !tool && !g.pendingTradeOffer &&
              button(g.pairLead ? 'Bank' : 'Trade',() => open('market'),{className:'sc-btn sc-trade'}) :
              g.pairLead ? mine && !tool && button('Bank', () => open('bank')) : h(api.Trade, { ...props, onDispatch: send })),
          mine && !explorer && (initial || free > 0) && h(Fragment, null, (!voyage || roads.length > 0) && routeButton('road'),
            ocean && (!voyage || ships.length > 0) && routeButton('ship'),
            free > 0 && button('Done', () => send({ type: 'SKIP_ROUTES' }))),
          mine && raid && canRaid(g,null) && button('Pirate off map', () => hit(null)),
          explorer && mine && build && !tool && h(Fragment,null,
            expeditionBuild('road','Road'),expeditionBuild('settlement','Town'),expeditionBuild('harbor','Harbor')),
          explorer && mine && moving && !tool && h(Fragment,null,
            landings.length>0 && primary('Settle',() => select('settle',vessel.id)),
            transfers.length>0 && button('Cargo',() => open('manifests')),
            vessel && !vessel.stopped && !vessel.boost && button(h(Fragment,null,'+2 MP',api.icons.wool),
              () => journey('boost',{ship:vessel.id}),{disabled:!player.resources.wool,'aria-label':'Extra moves'}),
            button('Finish turn',() => send({type:'END_TURN'}))),
          mine && !explorer && build && !tool && !free && h('div',{className:'sc-build','data-deck':!watch && !voyage},
            h(api.BuildMenu,{...props,state:inventory,onDispatch:send,onSetPlacementMode:place,placementMode:null})),
          tool === 'sail' && options && h(Fragment,null,
            options.sites.length > 0 && primary('Settle island', () => choose('land')),
            options.load && button('Load settler', () => sail('load')),
            options.fish !== undefined && primary('Fish', () => sail('fish')),
            options.deliver && primary('Deliver', () => sail('deliver')),
            options.boost && button('+2 · wool', () => sail('boost'))),
          g.council && phase!=='train_bid' && h('small',null,
            g.council.bids.map((b) => byId(g,b.id).name+' '+b.votes).join(' · ')),
          forecast && primary(watch.cardInfo('forecast')[0],() => open('forecast')),
          tool === 'forge' && from != null && primary('Promote one',() => progress('forge',{first:from})),
          tool === 'reroute' && from != null && button('Remove only',() => progress(tool,{edgeId:from})),
          mine && reply === 'enlist' && h(Fragment,null,
            ...ranks.map((n) => button('Rank ' + n,() => moveFrom(n),{key:n,'aria-pressed':rank === n})),
            button('Skip',() => send({type:'WATCH',kind:reply,pass:true}))),
          mine && port && held.length > 1 && held.map((key) => button(portName(key),() => choose(key),
            {key,'aria-pressed':key === selectedPort})),
          mine && tool && !port && !initial && !free && button('Cancel', cancel),
          marching && mine && (from!==null ? button('Back',() => moveFrom(null)) :
            primary('Resolve battles',() => send({type:'END_TURN'}),mustMarch)),
          raiding && mine && from!==null && button('Back',() => moveFrom(null)),
          (driving || stopped) && mine && primary(g.extraJourney ? 'Travel again' : 'Finish turn',() => send({type:'END_TURN'})),
          (!mine || !build || !tool) && !(fishing && (show==='fish' || tool==='fishRoad')) &&
            !(card && phase==='roll' && traderBaseCards(g)) &&
            !moving && !attacking && phase!=='initial_ship' && !raiding && !g.trip && !marching && !g.coastCard && !g.council && !port && !initial && !free && !raid && !reply &&
            h(api.Dice, { ...props, onRoll: () => send({ type: 'ROLL_DICE' }) }),
          arm && phase === 'roll' && button('Arm ship',() => open('arm')),
          mine && !explorer && build && !tool && !free && button(attack ? 'Attack' : cargo ? 'Drive' : special ? 'Pass' : 'End', () =>
            attack ? open('attack') :
            patrol && player.devCards.length > 4 ? open('return') : send({ type: special ? 'PASS_SPECIAL_BUILD' : 'END_TURN' }),
            { className:'sc-end rounded-xl font-outfit uppercase tracking-wider ' +
                (special ? 'bg-amber-500 text-slate-950' : 'bg-red-600/90 text-white'),
              title:special ? 'Pass' : 'End Turn', 'data-end-turn': special ? undefined : '' })),
        explorer && mine && build && !tool && h('div',{className:'sc-row'},
          expeditionBuild('launch','Ship'),expeditionBuild('settler','Settler'),
          missions && expeditionBuild('crew','Crew'),primary('Sail',() => send({type:'END_TURN'}))),
        missions && mine && moving && !tool && h('div',{className:'sc-row sc-missions'},
          [...new Set(calls.map((t) => t.kind))].map((key) =>
            button(taskNames[key],() => actOn(key),{key,className:'sc-btn sc-main'})),
          g.missions.fish && !g.fishRoll && button('Roll fish',() => journey('fishRoll')),
          explorer.ready(g,player).length>0 && button('Chase pirate',() => journey('chase'))),
        explorer && mine && moving && available.length>1 && !tool && h('div',{className:'sc-row'},
          available.map((s) => button('Ship '+(vessels.indexOf(s)+1)+' · '+s.mp,() => moveFrom(s.id),
            {key:s.id,'aria-pressed':vessel===s}))),
        cargo && mine && (build || driving || stopped) && !tool && !free && h('div',{className:'sc-row'},
          h('small',null,player.coins+' gold · '+(player.wagon.load ? player.wagon.load+' → '+cargo.destination[player.wagon.load] : 'Empty')),
          button('Wagon '+player.wagon.level,() => open('wagon'),{'aria-label':'Wagon details'})),
        coast && mine && build && !tool && h('div',{className:'sc-row'},
          h('small',null,player.coins+' gold · '+player.prisoners+' captured'),
          g.coastReport && h('small',null,g.coastReport)),
        rivers && mine && build && !tool && !free && h('div',{className:'sc-row'},
          h('small',null,player.coins+' gold'+(player.wealthPoints ? player.wealthPoints>0 ? ' · +1 VP' : ' · −2 VP' : '')),
          button(h(Fragment,null,'Bridge',h('span',{className:'sc-price'},api.icons.brick,api.icons.brick,api.icons.wood)),
            () => choose('bridge'),{disabled:!bridges.length,'aria-label':'Build bridge',title:'Bridge · 2 brick, 1 wood'})),
        fishing && mine && (build || phase==='roll') && !tool && !free &&
          h('div',{className:'sc-row'},button('Fish · ' + player.fish.reduce((n,x) => n+x,0) +
            (g.boot===id ? ' · Boot' : ''),() => open('fish'),{'aria-label':'Fish actions'})),
        mine && ocean && build && !tool && !free && h('div',{className:'sc-row sc-shipping'},
          routeButton('ship'), !!movable?.length && button('Move ship', () => choose('move')),
          arm && button('Arm ship',() => open('arm')),
          monuments && button(player.wonder ? 'Level ' + (player.wonderLevel+1) : 'Wonders', () => open('wonders'),
            {className:'sc-btn' + ((player.wonder ? canPay(player,wonders[player.wonder].cost) :
              Object.keys(wonders).some((k) => canClaim(g,player,k))) ? ' sc-main gold-btn' : '')}))),
      explorer && Array.isArray(show?.replace) && panel('Make room',close,
        ...show.replace.map((t) => button('Return '+t.drop,() => journey(tool,t),{key:t.drop}))),
      explorer && vessel && show?.tribute!=null && panel('Pirate tribute',close,
        h('p',null,'One gold covers this ship for the rest of your turn.'),
        ...pathways.filter((t) => t.edgeId===show.tribute).map((t) => button(
          t.mp+' MP · '+(t.fee?'Pay 1 gold':'No tribute'),() => journey('sail',{ship:vessel.id,edgeId:t.edgeId,fee:t.fee}),
          {key:t.mp}))),
      explorer && vessel && show==='manifests' && panel('Transfer cargo',close,
        h('small',null,'Choose what stays on your ship. Transfers cost no movement.'),
        ...transfers.map((t) => button('Ship · '+(t.ship.join(' + ')||'empty')+' / Harbor · '+(t.dock.join(' + ')||'empty'),
          () => journey('transfer',{ship:vessel.id,vertexId:t.vertexId,manifest:t.manifest}),{key:t.vertexId+t.manifest}))),
      attacking && show?.rob!=null && panel('Take from a ship',close,
        ...explorer.victims(g,player,show.rob).flatMap((q) => {
          const cards = q.hiddenResourceCount ?? Object.values(q.resources).reduce((a,b) => a+b,0);
          const take = (takeGold) => journey('pirate',{hexId:show.rob,targetId:q.id,takeGold});
          return [button(q.name+(cards?' · Card':q.coins?' · 1 gold':' · Empty'),() => take(!cards),{key:q.id}),
            !cards && q.coins>0 && button('Leave '+q.name+'’s gold',() => take(false),{key:'pass'+q.id})];
        })),
      explorer && show==='replace' && panel('Replace ship',close,
        h('p',null,'Choose which ship and cargo to return when you launch.'),
        ...vessels.map((s,i) => button('Ship '+(i+1)+' · '+(s.load.join(' + ') || 'Empty'),() => select('launch',s.id),
          {key:s.id,disabled:!explorer.launches(g,player,s).length}))),
      cargo && show==='wagon' && panel('Wagon '+player.wagon.level,close,
        h('p',null,wagon.mp+' MP · '+wagon.gold+' gold per delivery · '+player.deliveries+' delivered'),
        h('small',null,wagon.die===null ? 'Upgrade to drive off raiders.' :
          'Drive off a raider on '+(wagon.die===6 ? '6' : wagon.die+'–6')+'.'),
        h('small',null,'Q Quarry · G Glassworks · C Castle'),
        ...Object.entries(g.stock).map(([k,n]) => h('small',{key:k},k+' · '+n+' loads left')),
        cargo.upgrade(player) ? h(Fragment,null,
          h('p',null,cargo.upgrade(player).wood+' wood · 1 wool · 1 ore'),
          primary('Upgrade wagon',() => travelAction('upgrade'),!build || !canPay(player,cargo.upgrade(player)))) :
          h('p',null,'Fully upgraded · +1 point')),
      cargo && show==='journeyCards' && panel('Cards',close,
        ...player.devCards.map((key,index) => button(cargo.names[key],() => travelAction('card',{index}),
          {key:index,disabled:!cargo.playable(g,player,index)}))),
      cargo && mine && phase==='wagon_deliver' && panel('Delivery',null,
        h('p',null,'Deliver '+player.wagon.load+' for 1 point and '+wagon.gold+' gold, then take a new load if available.'),
        primary('Deliver load',() => travelAction('deliver',{accept:true})),
        button('Keep load',() => travelAction('deliver',{accept:false}))),
      cargo && show?.path && panel('Travel',close,
        show.path.toll && h('small',null,'Pay 1 gold to '+byId(g,show.path.toll).name+' if you cross.'),
        show.path.canMove && primary('Move · '+show.path.full+' MP'+(show.path.boost ? ' · 1 wheat' : ''),
          () => travelAction('step',{edgeId:show.path.edgeId})),
        show.path.drive && h(Fragment,null,
          h('small',null,'Roll '+(wagon.die===6 ? '6' : wagon.die+'–6')+' to move the raider. '+
            (cargo.legacy(g) ? 'Success moves you along this path.'+(show.path.full-2>g.trip.left ? ' This uses 1 wheat.' : '') :
              'Your wagon stays here. Choose your next step after the roll.')),
          button('Drive off raider',() => travelAction('drive',{edgeId:show.path.edgeId})))),
      trains && mine && phase==='train_bid' && h(BidPanel,{key:id,g,p:player,send}),
      fishing && mine && show==='fish' && h(FishPanel,{g,p:player,send,close,select}),
      fishing && mine && phase==='fish_choice' && panel('Replace a token',null,
        h('small',null,'Your hand is full. Replace one token with a blind draw or keep all seven.'),
        h('div',{className:'sc-row'},...player.fish.map((value,i) =>
          button(value,() => send({type:'FISH_SWAP',index:i}),{key:i,'aria-label':'Replace token '+(i+1)}))),
        primary('Keep seven',() => send({type:'FISH_SWAP',index:null}))),
      pirates && show === 'arm' && panel('Arm ship',close,
        h('p',null,'Spend a knight to arm the first ordinary ship from home. Your fleet strength rises by one.'),
        primary('Use knight',() => send({type:'PLAY_KNIGHT'}),!arm)),
      pirates && show === 'attack' && panel('Attack fortress',close,
        h('p',null,'You have ' + assault(g,player) + ' warships in this line. Beat one die to remove a defense. A tie costs one ship and a loss costs two. This ends your turn.'),
        primary('Attack and end',() => send({type:'END_TURN'}))),
      pirates && mine && phase === 'fleet_choice' && panel('Fleet reward',null,
        ...goods.map((key) => button(h(Fragment,null,api.icons[key],key),
          () => send({type:'FLEET_REWARD',resource:key}),{key,disabled:!g.bank[key]}))),
      (pirates || coast) && mine && phase === 'move_robber' && panel('Seven · Take a card',null,
        ...sevenTargets.map((p) => button(h(Fragment,null,dot(p),p.name),() =>
          send({type:'FLEET_STEAL',targetId:p.id}),{key:p.id})),
        (pirates || !sevenTargets.length) && button('Pass',() => send({type:'FLEET_STEAL',targetId:null}))),
      monuments && show === 'wonders' && panel('Wonders',close,
        h('small',null,'Finish level 4, or lead in levels with 10 points. Each level costs the same.'),
        ...Object.entries(wonders).filter(([key,w]) => player.wonder ?
          key === player.wonder : !w.extended || g.players.length > 4).map(([key,w]) => {
          const owner = g.players.find((p) => p.wonder === key);
          const cost = Object.entries(w.cost).map(([k,n]) => n+' '+k).join(' · ');
          return h('div',{className:'sc-summary',key},
            h('div',{className:'sc-heading'},h('b',null,w.name),
              owner === player ? primary('Build level '+(player.wonderLevel+1),() => send({type:'BUILD_WONDER'}),!canPay(player,w.cost)) :
                owner ? h('small',null,dot(owner),owner.name+' · '+owner.wonderLevel+'/4') :
                  button('Claim',() => send({type:'CLAIM_WONDER',key}),
                    {'aria-label':'Claim '+w.name,disabled:!canClaim(g,player,key)})),
            !owner && h('small',null,w.requires), h('small',null,cost));
        })),
      market && (show === 'market' || g.pendingTradeOffer) &&
        h(Market,{g,p:player,send,close,open}),
      patrol && show === 'dock' && player.docks && h(Dock,{g,p:player,send,close}),
      patrol && mine && ['dues','dock_reply','intel'].includes(reply) && h(ProgressChoice,{g,p:player,send}),
      mine && ['losses','gifts'].includes(reply) && h(WatchDiscard,{key:id,p:player,send,kind:reply}),
      patrol && mine && (decision === 'return_progress' || show === 'return') &&
        h(ReturnProgress,{p:player,send,close:decision ? null : close}),
      mine && decision === 'reward' && panel('Tied defense · Choose a track',null,
        ...watch.materials.map((key) => button(watch.tracks[key],() => send({type:'WATCH',kind:'reward',key}),
          {key,disabled:g.progressStock?.[key] === 0}))),
      mine && phase === 'discard' && (watch ? h(WatchDiscard,{p:player,send}) :
        h(api.Discard, { ...props, onDiscard: (cards) => send({ type: 'DISCARD_CARDS', cards }) })),
      mine && phase === 'gold' && panel(patrol ? 'Science III · Choose a resource' :
        g.discovery ? 'Found gold · Choose a resource' : 'Choose a resource · ' + g.gold.filter((key) => key === id).length, null,
        ...goods.map((key) => button(h(Fragment, null, api.icons[key], key),
          () => send({ type: 'TAKE_GOLD', resource: key }), { disabled: !g.bank[key], key })),
        patrol && button('Pass',() => send({type:'PASS_SCIENCE'}))),
      victim && panel('Steal from', () => pick(null), ...victim.rivals.map((r) =>
        cloth && g.hexes[victim.hexId].type === 'sea' && r.fabric ?
          h('div',{key:r.id,className:'sc-row'},r.name,
            button('Cloth',() => hit(victim.hexId,r.id,true)),
            button('Resource',() => hit(victim.hexId,r.id),{disabled:!(r.hiddenResourceCount ??
              Object.values(r.resources).some(Boolean))})) :
          button(r.name, () => hit(victim.hexId, r.id), { key: r.id }))),
      card && h(api.Card, { ...cardProps, cardType: card, onConfirm: send, onClose: () => play(null) }),
      show === 'score' && panel('Players · ' + scenario.target + ' points', close, ...summary,
        coast && h('small',null,g.reserve+' raiders in reserve'),
        trains && h('small',null,g.wagons + ' wagons left'),
        cloth && h('small',null,g.clothSupply + ' cloth in reserve · ' +
          g.vertices.filter((v) => v.village?.left === 0).length + ' empty villages'),
        h(api.Bank, { state: g }), h('div', { className: 'sc-log' }, h(api.Log, { log: g.log, players: g.players }))),
      (show === 'watch' || (direct && show?.site != null)) && h(WatchPanel, {
        g,p:player,close,send,select,site:g.vertices[show?.site],
      }),
      patrol && show === 'progress' && h(ProgressPanel,{g,p:player,close,open,select,progress}),
      patrol && ['dues','defection','intel'].includes(show) && panel(watch.cardInfo(show)[0],close,
        ...(show === 'dues' ? watch.higherScores(g,player,visiblePoints) : watch.politics.rivals(g,player,show))
          .map((q) => button(h(Fragment,null,dot(q),q.name,' · ' + visiblePoints(q) + ' points'),
            () => progress(show,{targetId:q.id}),{key:q.id}))),
      patrol && ['levy','tariff','freight'].includes(show) && panel(watch.cardInfo(show)[0],close,
        h('div',{className:'sc-roster'},
          (show === 'levy' ? goods : show === 'tariff' ? watch.materials : Object.keys(g.bank)).map((resource) =>
            button(h(Fragment,null,api.icons[resource],resource),() => progress(show,{resource}),{key:resource})))),
      forecast && show === 'forecast' && h(SetDice,{progress,close}),
      show === 'hoist' && panel(watch.cardInfo('hoist')[0] + ' · Save one',close,
        ...watch.scienceTargets(g,player,'hoist').map((track) => {
          const claim = watch.metroClaim(g,player,track);
          return button(watch.tracks[track] + ' ' + claim.level + ' · ' + (claim.level-1) + ' ' + track,
            () => claim.gain && claim.sites.length > 1 ? select('hoist',track) : progress('hoist',{track}),{key:track});
        })),
      show === 'bank' && h(BankTrade, {g,p:player,close,send}),
      show === 'rules' && panel(titleFor(g.players.length), close, h('p', null, scenario.hint),
        g.settings.paired && h('p',null,'After the roller, the third player clockwise can build, ' +
          (explorer ? 'sail' : 'play cards') +
          (ocean ? ', move a ship' : '') + ' and trade with the bank. Then the dice pass to the roller’s left.'),
        watch && h(Fragment,null,
          patrol && h('p',null,'Active knights can act from your next turn. Follow your roads to an empty junction or a weaker rival. An adjacent knight can drive the robber away. Acting spends activation.'),
          patrol && h('p',null,'If displaced, retreat along your roads. If no space is free, the knight returns to supply. Even inactive knights break enemy roads.'),
          patrol && h('p',null,'A raid with all five settlements in use leaves a gold ring. Rebuild a ringed settlement before upgrading any other.'),
          h('p',null,'Cities on forest, pasture and mountain give paper, cloth and coin alongside the usual resource. ',
            patrol ? 'Use Trade to exchange them.' : 'Trade commodities at the bank in Watch.'),
          patrol && g.progressStock?.coin != null && h('p',null,
            'Each track has 18 cards. ' + watch.cardInfo('forecast')[0] + ' pauses Auto roll. The merchant gives a point and a 2:1 rate. Some cards pass control to a rival for a private choice.'),
          patrol && g.progressStock?.cloth != null && g.progressStock?.coin == null && h('p',null,
            'Science and Trade each have 18 cards. Set dice pauses Auto roll. The merchant gives its owner a point and a 2:1 rate on that tile’s resource. Politics uses custom pairs.'),
          patrol && g.progressStock?.cloth == null && h('p',null,g.progressStock ?
            'Science has 18 cards. Set dice pauses Auto roll until you choose. Trade and Politics use custom pairs.' :
            'This saved game uses six custom progress effects.'),
          h('p',null,'Fleet faces advance the raid. At 7, match the city count with active strength. A sole leader gains 1 point. Tied leaders draw progress. On defeat, the weakest exposed players each lose a city. Knights then rest.'),
          h('p',null,'Other faces draw progress when the first die is within your track range. Level 4 claims a protected metropolis worth 2 extra points. Level 5 can take it. ',
            patrol ? 'Choose a city when several qualify. Tied defenders choose their own tracks.' : 'The first eligible city is chosen automatically.')),
        explorer && h(Fragment,null,
          g.players.length===2 && h('p',null,'Crossed houses are neutral. Keep the usual distance. They take no turns and collect nothing.'),
          h('p',null,'Harbors score 2 and produce like settlements. A roll other than seven that gives you no resources pays 1 gold. Trade 3 matching resources for a resource or gold. Buy a resource for 2 gold up to twice per turn.'),
          h('p',null,'Sail ends building. Numbers show movement costs. A ? reveals fog and stops the ship. Gain 2 gold for sea or one resource for land. Spend wool for 2 more moves once per ship. Acting with another ship ends the first ship’s journey.'),
          h('p',null,'A yellow dot marks cargo. Load or unload at a harbor for free. Settle beside your ship even after discovery. You return both ship and settler. No route award or development cards.')),
        missions && h(Fragment,null,
          h('p',null,'The pirate steals from a ship on its hex. A g on a move means tribute. An unmoved ship touching the pirate can try to chase it away on a six.'),
          g.missions.lairs && h('p',null,'Land 3 crew to capture a lair at the end of sailing. Contributors get 2 gold and advance. The best roll plus crew advances again and returns one crew.'),
          g.missions.fish && h('p',null,'Roll once while sailing to put fish on a matching open shoal. Load with an empty ship. Deliver at a gold anchor.'),
          g.missions.spice && h('p',null,'Leave a crew at each farm to unlock its perk and one spice. Deliver at an anchor. Gain movement, chase on the marked die or sell a resource for gold.'),
          h('p',null,'The first to the leading space earns 1 bonus point. Mission points by step'),
          ...Object.entries(g.missions).map(([key,t]) => h('small',{key},key+' · '+t.points.join(' → ')))),
        voyage && h(Fragment,null,
          h('p',null,'Each ship can move 4 edges per turn. Spend 1 wool once per ship for 2 extra moves. Reaching fog reveals land and stops that ship. Gold gives a resource of your choice.'),
          h('p',null,'Your first ship carries a settler. Sail beside an island and choose Settle island. Load another at your mainland building for the cost of a settlement.'),
          h('p',null,'Sail an empty ship to a fish tile, then deliver to your mainland building. Each shoal scores once per player.'),
          h('p',null,'Seven moves the pirate, freezing nearby ships. Only roads count for longest route. This custom game has no development cards.')),
        cargo && h(Fragment,null,
          h('p',null,'Q Quarry · G Glassworks · C Castle. Choose Drive after building. Each step costs 2 MP, or 1 on a road. Pay a rival 1 gold for using their road. A raider adds 2 MP.'),
          h('p',null,'A g marks a toll. A w spends 1 wheat for two extra MP, once per turn. Enter a plaza to stop and collect or deliver a load. A second journey can leave immediately.'),
          h('p',null,'Use Wagon to upgrade. Level 5 earns 1 point. Try each adjacent raider once per turn. Levels 2–5 succeed on 6, 5–6, 4–6 and 3–6 respectively.'),
          h('p',null,cargo.legacy(g) ? 'Legacy table · Driving off a raider also crosses its edge.' :
            'Drive off a raider to move it without stealing. You decide whether to cross. Play Swift Journey before choosing Drive to move twice.'),
          h('p',null,'A seven or knight moves a raider. On a rival road take one card. No Longest Route. Spend two gold for a resource up to twice per turn.')),
        coast && h(Fragment,null,
          h('p',null,'Three raiders block production and new builds on that tile. Buildings surrounded by conquered land lose their points and port until freed. A seven lets you take one card after discards.'),
          h('p',null,'Development cards resolve immediately. Place a knight, capture a raider or redirect two raiders for 2 gold. Trade 2 gold for a resource up to twice per turn.'),
          h('p',null,'Tap End to march. Leave the castle this turn. Move each knight up to three edges, or five for 1 wheat. Outnumber the raiders to take prisoners.'),
          h('p',null,g.settings.tradersEdition===2025 ?
            'Check clockwise from the '+(g.players.length>4 ? '5 above the west castle.' : '4 above the castle.')+
            ' After a victory, the die picks a castle side. Knights on parallel edges of the freed tile return for 3 gold each.' :
            'This saved board keeps its custom castles. Check clockwise from the southwest castle. A roll of 1 or 6 removes knights on vertical sides. Each loss pays 3 gold.')),
        rivers && h(Fragment,null,
          h('p',null,'Earn 1 gold for each settlement or road on a river tile, including setup. Only bridges cross the water. Each costs two brick and one wood, earns 3 gold and adds one link to your route. You have three.'),
          h('p',null,'Use Trade to buy a resource for 2 gold up to twice per turn. Trade at your port rate to get gold. Gold is safe from the robber and discards.'),
          h('p',null,(g.settings.tradersEdition ? 'Rivers follow the 2025 setup. ' : 'Saved custom river courses. ') +
            (g.players.length>4 ? 'Each paired player gets their own two purchases.' : 'The 2/12 tile pays on either roll.'))),
        trains && h(Fragment,null,
          h('p',null,g.settings.tradersEdition ? 'Each watering hole has three starts pointing northwest, northeast and south. The robber enters on a seven or a knight.' : 'Use the starts on this saved custom board.'),
          h('p',null,'New settlements and cities earn one wagon per turn. Bid once, clockwise. Spend one wheat or wool per vote. A majority chooses the site. Otherwise each bidder backs one site with all their votes.'),
          h('p',null,'The top site wins. Tied sites give the choice to the highest bidder, then to the active player if bids tie too. Every bid goes to the bank.'),
          h('p',null,'Extend the front of a train. Trains merge when they meet and cannot branch. A road under a wagon counts twice for Longest Route. A building between wagons earns one extra point.')),
        fishing && h(Fragment,null,
          h('p',null,g.settings.tradersEdition ? 'Your second settlement draws one token if it touches a lake or fishing ground. You can spend fish before rolling or during your action phase.' : 'This saved board keeps its original fishing sites and action timing.'),
          h('p',null,'Blue edges mark three fishing sites. Lakes pay on every number shown. Draw a token per settlement or two per city. A robber on a lake stops all its numbers.'),
          h('p',null,'Keep up to seven tokens. Fish stay private and cannot be traded or stolen. Spend one payment at a time. Extra fish in that payment are lost.'),
          h('p',null,'Pass the boot to a player with at least your visible points. Only the boot holder needs an extra point to win.')),
        pirates && h(Fragment,null,
          h('p',null,(player.launch == null ? 'Legacy game · Extend the starting ship.' : 'Launch from any of your coastal buildings.') +
            ' Follow one shortest line to B, then your fort. You can settle B. Other routes stay on the mainland coast. One settlement is held at the fort.'),
          h('p',null,'The lower die moves the fleet before production. If it reaches your building, beat that die with warships to take a resource. Lose and return one random card plus one per city. A tie is safe.'),
          h('p',null,'A seven allows a theft after discards. There is no robber, Longest Route or Largest Army. Point cards are removed at three seats and become knights ' +
            (player.launch == null ? 'with more players.' : 'at four seats.')),
          h('p',null,'Reaching the fort turns End into Attack. Beat the die three times to regain the settlement. A tie sinks one ship, a loss two.'),
          g.settings.paired && h('p',null,'The fleet skips attacks on the ! tile.')),
        ocean && !voyage && !pirates && h(Fragment, null,
          fog && h('p',null,'Building a road, launching a ship or moving one can uncover fog. Only productive land draws a number. Settling a new island gives no extra points.'),
          monuments && h('p',null,'B marks a bridge site and W marks the wall. Larger maps add L for the lighthouse. You can settle these and × sites after setup. Each new small island adds 1 point. Claiming is free. Build as many levels per turn as you can pay for.'),
          world && h('p',null,'Place the port shown on a highlighted coast or outer edge. Ports are public. Your first two settlements mark your home islands. Only new islands show +1.'),
          desert && h('p',null,'Roads can run between desert tiles. A settlement must touch land beyond the desert to earn the crossing bonus. Look for +2 when placing it.'),
          tribe && h(Fragment,null,
            h('p',null,'Build or move a ship onto a marker. Gold +1 scores a point. A purple card stays private and waits a turn to play. Victory points count immediately.'),
            h('p',null,'Blue markers give ports. A resource icon means 2:1. Place beside your coastal building, leaving an edge between ports. If no site fits, keep it until one opens.'),
            h('p',null,'The robber can move only to numbered land.')),
          cloth && h(Fragment,null,
            h('p',null,'Only the third settlement gives starting resources. Village badges show the roll above the cloth left. A green rim means you trade there.'),
            h('p',null,'Ships linking your building to a village stay put. You can extend the line. Trading at any village unlocks the pirate, who can take cloth or a card.'),
            h('p',null,'There is no Longest Route. At five empty villages, finish the turn and compare points. More cloth breaks a tie.')),
          h('p', null, 'A coastal start can take a ship. Change between road and ship at your own building.' +
            (cloth ? '' : ' Both count for longest route.')),
          monuments ? h('p',null,'Only the robber moves on a seven. You can relocate one open ship per turn, starting the turn after you build it.') :
          h('p', null, 'Move one open end per turn. New ships wait a turn. A pirate freezes ships and blocks new launches on its tile. Use a seven or a knight to move it.'),
          !archipelago && !tribe && !cloth && (!world || g.players.length > 4) && h('p', null, 'Gold pays a resource you choose, twice for a city.'))),
      show === 'chat' && h(api.Chat, { isOpen: true, onClose: close }),
      error && button(error + ' ×', dismissError, { className: 'sc-btn sc-error' }));
  }

  function BidPanel({g,p,send}) {
    const [wool,setWool] = useState(0), [wheat,setWheat] = useState(0);
    const bid = (key,n,set) => h('div',{className:'sc-heading'},
      h('b',null,api.icons[key],key+' · '+n+' of '+p.resources[key]),
      h('div',{className:'sc-row'},
        button('−',() => set(n-1),{disabled:!n,'aria-label':'Remove '+key}),
        button('+',() => set(n+1),{disabled:n>=p.resources[key],'aria-label':'Bid '+key})));
    const total = wool+wheat;
    return panel('Wagon bid',null,
      h('small',null,'One vote per card. All bids go to the bank. A majority picks the site.'),
      ...g.council.bids.map((b) => h('small',{key:b.id},dot(byId(g,b.id)),byId(g,b.id).name+' · '+b.wool+' wool · '+b.wheat+' wheat')),
      bid('wool',wool,setWool),bid('wheat',wheat,setWheat),
      primary(total ? 'Bid '+total : 'Pass',() => send({type:'TRAIN_BID',wool,wheat})));
  }

  function FishPanel({g,p,send,close,select}) {
    const [kind,setKind] = useState(null);
    const [picks,setPicks] = useState([]);
    const labels = {remove:'Remove robber',steal:'Steal a resource',take:'Choose a resource',road:'Build a road',card:'Buy a card'};
    const total = p.fish.reduce((n,x) => n+x,0);
    const spent = picks.reduce((n,i) => n+p.fish[i],0);
    const amount = fishPrices[kind];
    const pay = (choice) => send({type:'SPEND_FISH',key:kind,picks,...choice});
    const eligible = bootTargets(g,p);
    return panel(kind ? labels[kind] : 'Fish · '+total,close,
      h('small',null,kind ? 'Pay '+amount+' · Selected '+spent + (spent>amount ? ' · Lose '+(spent-amount) : '') :
        'Your tokens · ' + p.fish.length + '/7'),
      p.fish.length>0 && h('div',{className:'sc-row'},...p.fish.map((value,i) =>
        button(value,() => setPicks(picks.includes(i) ? picks.filter((j) => j!==i) : [...picks,i]),
          {key:i,disabled:!kind,'aria-label':'Fish token '+(i+1),'aria-pressed':picks.includes(i),
            style:{minWidth:0,padding:'4px',flex:1}}))),
      !kind && g.boot===p.id && h(Fragment,null,
        h('small',null,eligible.length ? 'Pass the boot to' : 'Boot · No eligible rival yet'),
        ...eligible.map((q) => button(h(Fragment,null,dot(q),q.name),
          () => send({type:'PASS_BOOT',targetId:q.id}),{key:q.id,'aria-label':'Give boot to '+q.name}))),
      !kind && Object.keys(labels).map((key) => button(fishPrices[key]+' · '+labels[key],() => {
        setPicks(fishPayment(p.fish,fishPrices[key]));
        setKind(key);
      },{key,disabled:!fishAction(g,p,key)})),
      kind==='steal' && g.players.filter((q) => q.id!==p.id).map((q) => button(h(Fragment,null,dot(q),q.name),
        () => pay({targetId:q.id}),{key:q.id,disabled:spent<amount ||
          !(q.hiddenResourceCount ?? Object.values(q.resources).reduce((n,x) => n+x,0))})),
      kind==='take' && goods.map((k) => button(h(Fragment,null,api.icons[k],k),
        () => pay({resource:k}),{key:k,disabled:spent<amount || !g.bank[k]})),
      ['remove','card','road'].includes(kind) && primary(kind==='road' ? 'Place road' : labels[kind],
        () => kind==='road' ? select('fishRoad',picks) : pay({}),spent<amount),
      kind && button('Back',() => { setKind(null); setPicks([]); }),
      !kind && h('small',null,'Spent tokens · '+(g.fishDiscard.join(' · ') || 'None')));
  }

  // A shared market for the resource hand and the extra goods in this scenario.
  function Market({g,p,send,close,open}) {
    const [offer, give] = useState({});
    const [request, take] = useState({});
    const pending = g.pendingTradeOffer;
    const summary = (bundle) => Object.entries(bundle).map(([k,n]) => n + ' ' + k).join(', ');
    if (pending) {
      if (pending.rejectedByPlayerIds.includes(p.id)) return null;
      const mine = pending.fromPlayerId === p.id;
      const reply = (type) => send({type,offerId:pending.id});
      return panel(mine ? 'Your offer' : byId(g,pending.fromPlayerId).name + ' offers',null,
        h('p',null,summary(pending.offer) + ' for ' + summary(pending.request)),
        mine ? button('Cancel offer',() => reply('CANCEL_TRADE')) :
          h('div',{className:'sc-row'},
            button('Decline',() => reply('REJECT_TRADE')),
            primary('Accept',() => reply('ACCEPT_TRADE'),!(coins ? covers(p,pending.request) : canPay(p,pending.request)))));
    }
    const rates = coins ? {...(explorer?.rates() ?? api.rates(p.id,g.vertices)),gold:2} : watch.pricesForTrade(g,p,api.rates);
    const {bank,players} = (coins ? riverTerms : watch.terms)(g,p,{offer,request},rates);
    function row(label,chosen,other,set,offering) {
      const update = (key,n) => {
        const next = {...chosen};
        if (!n) delete next[key];
        else next[key]=n;
        set(next);
      };
      return h('div',{className:'sc-market'},
        h('b',null,label),
        ...(coins ? [...goods,'gold'] : Object.keys(g.bank)).map((k) => {
          const n = chosen[k] ?? 0;
          const available = offering ? funds(p,k) : g.bank[k];
          return h('div',{key:k},
            button(h(Fragment,null,k,h('small',null,offering ? available + ' · ' + rates[k] + ':1' : k==='gold' ? 'Bank' : available + ' in bank')),
              () => update(k,n+1), {'aria-label':label + ' ' + k,disabled:!!other[k] || (offering && n >= available)}),
            n > 0 && button(n + ' −',() => update(k,n-1),{'aria-label':'Remove '+label+' '+k}));
        }));
    }
    return panel(g.pairLead ? 'Bank trade' : 'Bank & Player Trade',close,
      coins && h('small',null,'2 gold buys one card · '+(2-g.goldBuys)+' purchases left'),
      explorer && explorer.benefit(g,p,'gold')>g.goldSales && h('div',{className:'sc-roster'},
        ...goods.filter((k) => p.resources[k]).map((k) => button('Sell '+k+' for 1 gold',() =>
          send({type:'EXPLORE',kind:'sell',resource:k}),{key:k}))),
      p.docks && Object.values(p.docks).some(Boolean) && button(watch.cardInfo('pier')[0],() => open('dock')),
      row('Give',offer,request,give,true),row('Get',request,offer,take,false),
      h('p',null,(summary(offer) || 'Give') + ' → ' + (summary(request) || 'Get')),
      h('div',{className:'sc-row'},
        button('Trade with bank',()=>send({type:'BANK_TRADE',offer,request}),{disabled:!bank}),
        !g.pairLead && primary('Offer to players',()=>send({type:'OFFER_TRADE',offer,request}),!players)));
  }

  function Dock({g,p,send,close}) {
    const [targetId,pick] = useState(null);
    return panel(watch.cardInfo('pier')[0],close,
      h('small',null,'Choose a rival and give one resource face down. They choose the commodity. Return here from Trade.'),
      h('div',{className:'sc-roster'},g.players.filter((q) => p.docks[q.id]).map((q) =>
        button(h(Fragment,null,dot(q),q.name),() => pick(q.id),{key:q.id,'aria-pressed':targetId === q.id}))),
      targetId && h('div',{className:'sc-roster'},goods.map((resource) =>
        button(h(Fragment,null,api.icons[resource],'Give ' + resource),() => send({type:'WATCH',kind:'dock',resource,targetId}),
          {key:resource,disabled:!p.resources[resource]}))));
  }

  function ProgressChoice({g,p,send}) {
    const [cards,choose] = useState([]);
    const {kind,targetId} = g.progressChoice;
    if (kind === 'dock_reply') return panel('Dock exchange',null,
      h('small',null,byId(g,g.currentPlayerId).name + ' offers a resource face down. Choose your payment.'),
      ...watch.materials.filter((k) => p.resources[k]).map((resource) =>
        button('Give ' + resource,() => send({type:'WATCH',kind,resource}),{key:resource})));
    const q = byId(g,targetId);
    if (kind === 'intel') return panel(watch.cardInfo('intel')[0] + ' · ' + q.name,null,
      h('small',null,'Choose a progress card to take.'),
      ...(g.inspection ?? q.devCards).map((card,index) => button(watch.cardInfo(card)[0],
        () => send({type:'WATCH',kind,index}),{key:index})),
      button('Pass',() => send({type:'WATCH',kind,pass:true})));
    const hand = g.inspection ?? q.resources;
    const needed = Math.min(2,Object.values(hand).reduce((sum,n) => sum+n,0));
    return panel(watch.cardInfo('dues')[0] + ' · ' + q.name,null,
      h('small',null,'Choose ' + needed + ' from this hand. Tap a selected good below to undo.'),
      h('div',{className:'sc-roster'},Object.entries(hand).filter(([,n]) => n).map(([k,n]) => {
        const left = n-cards.filter((x) => x === k).length;
        return button(k + ' · ' + left,() => choose([...cards,k]),{key:k,disabled:!left || cards.length === needed});
      })),
      cards.length > 0 && h('div',{className:'sc-roster'},cards.map((k,i) =>
        button(k + ' ×',() => choose(cards.filter((_,j) => j !== i)),{key:i}))),
      primary('Take goods',() => send({type:'WATCH',kind,cards}),cards.length !== needed));
  }

  function BankTrade({g,p,close,send}) {
    const rates = api.rates(p.id,g.vertices);
    const [offer,set] = useState(null);
    return panel('Bank trade',close,
      h('div',{className:'sc-row'},goods.map((k) => button(rates[k] + ' ' + k, () => set(k),
        {key:k,disabled:p.resources[k] < rates[k],'aria-pressed':offer === k}))),
      offer && h('div',{className:'sc-roster'},goods.filter((k) => k !== offer).map((k) =>
        button('Get ' + k, () => send({type:'BANK_TRADE',offer:{[offer]:rates[offer]},request:{[k]:1}}),
          {key:k, disabled:!g.bank[k]}))));
  }

  function SetDice({progress,close}) {
    const [dice,set] = useState([null,null]);
    const total = dice.every(Boolean) ? dice[0]+dice[1] : null;
    return panel(watch.cardInfo('forecast')[0],close,
      ...['Red · Progress','White'].map((label,i) => h('div',{key:i},label,
        h('div',{className:'sc-dice'},[1,2,3,4,5,6].map((n) =>
          button(n,() => set(i ? [dice[0],n] : [n,dice[1]]),
            {key:n,'aria-pressed':dice[i] === n,'aria-label':(i ? 'White ' : 'Red ') + n}))))),
      h('small',null,'The event die still rolls. Red determines who draws progress.'),
      primary(total ? 'Play · ' + total : 'Choose both dice',() => progress('forecast',{dice}),!total));
  }

  function ProgressPanel({g,p,close,open,select,progress}) {
    const mine = p.id === g.currentPlayerId && !g.pendingTradeOffer && !g.freeRoadsRemaining;
    return panel('Progress',close,
      ...p.devCards.map((key,i) => {
        const [title,description] = watch.cardInfo(key);
        const resource = key === 'harvest' ? 'wheat' : key === 'quarry' ? 'ore' : null;
        const enabled = mine && (key === 'forecast' ? g.phase === 'roll' : g.phase === 'action');
        const placed = ['clinic','stonework','exchange','forge','hoist'].includes(key);
        const allowed = cities && resource ? watch.yieldAmount(g,p,resource)>0 :
          cities && key==='paving' ? p.roadsBuilt<15 && g.edges.some((e) => canLink(g,p.id,e,'road')) :
          ['defection','intel'].includes(key) ? watch.politics.rivals(g,p,key).length > 0 :
          key === 'collection' ? g.attacks > 0 :
          key === 'muster' ? watch.sites(g,p,'activate',true).length > 0 :
          key === 'reroute' ? watch.politics.openRoads(g).length > 0 :
          key === 'oust' ? watch.politics.expellable(g,p).length > 0 :
          key === 'dues' ? watch.higherScores(g,p,visiblePoints).length > 0 :
          key === 'merchant' ? watch.merchantTiles(g,p).length > 0 :
          key === 'pier' ? g.pairLead == null && !g.settings.maritimeOnly :
          placed ? watch.scienceTargets(g,p,key).length > 0 :
          key === 'paving' ? p.roadsBuilt < 15 : legacyPlayable(g,p,key);
        const play = () => {
          if (['forecast','hoist','levy','tariff','freight','dues','intel','defection'].includes(key)) open(key);
          else if (placed || ['merchant','reroute','oust','collection'].includes(key)) select(key);
          else if (key === 'pier') { if (progress(key).valid) open('dock'); }
          else progress(key);
        };
        return button(h(Fragment,null,h('strong',null,title,
          resource && ' · +' + watch.yieldAmount(g,p,resource) + ' ' + resource),
          h('small',null,description)),play,
          {key:i,className:'sc-btn sc-progress',disabled:!enabled || !allowed,'aria-label':title});
      }),
      h('small',null,'Keep up to four. Extra cards go back at the end of your turn.'));
  }

  function legacyPlayable(g,p,key) {
    const gain = watch.effects[key]?.[2];
    return gain ? !!g.bank[gain] : key !== 'rally' ||
      g.vertices.some((v) => v.knight?.playerId === p.id && !v.knight.active);
  }

  function ReturnProgress({p,send,close}) {
    const [indices,select] = useState([]);
    const needed = p.devCards.length - 4;
    return panel('Return ' + needed + ' · Keep four',close,
      ...p.devCards.map((card,i) => {
        const chosen = indices.includes(i);
        return button(watch.cardInfo(card)[0],() => select(chosen ? indices.filter((j) => j !== i) : [...indices,i]),
          {key:i,'aria-pressed':chosen,disabled:!chosen && indices.length >= needed});
      }),
      primary(close ? 'Return and end' : 'Return cards',() =>
        send(close ? {type:'END_TURN',indices} : {type:'WATCH',kind:'return_progress',indices}),
        indices.length !== needed));
  }

  function WatchDiscard({p,send,kind = 'discard'}) {
    const [cards, set] = useState({});
    const total = Object.values(cards).reduce((a,b) => a+b, 0);
    const required = watch.politics.required(p,kind);
    const label = kind === 'gifts' ? 'Give' : 'Discard';
    return panel(label + ' ' + total + ' / ' + required, null,
      ...Object.entries(p.resources).filter(([,n]) => n > 0).map(([key,n]) => {
        const chosen = cards[key] || 0;
        const change = (step) => set({...cards,[key]:chosen+step});
        return h('div', { key, className:'sc-row' },
          button('−', () => change(-1), { disabled:!chosen,'aria-label':'Remove ' + key }),
          key + ' · ' + chosen + ' / ' + n,
          button('+', () => change(1), { disabled:chosen >= n || total === required,'aria-label':'Add ' + key }));
      }),
      primary(label, () => send({type:'WATCH',kind,cards}), total !== required));
  }

  function WatchPanel({ g,p,close,send,select,site }) {
    const canAct = p.id === actor(g) && g.phase === 'action' && !g.pendingTradeOffer && !g.freeRoadsRemaining;
    const [offer, set] = useState(null);
    const exchange = p.levels.cloth >= 3 ? 2 : 4;
    const action = (kind, rest) => send({type:'WATCH',kind,...rest});
    const knight = site?.knight;
    const city = site?.building;
    const tasks = {recruit:'Recruit · wool + ore', activate:'Activate · wheat',
      promote:'Promote · wool + ore', wall:'Wall · 2 brick', march:'Move knight', chase:'Chase robber'};
    const controls = (kinds) => kinds.map((kind) => {
      const options = ['march','chase'].includes(kind) ? watch.targets(g,p,kind) : watch.sites(g,p,kind);
      const run = () => {
        if (!site || kind === 'march') select(kind,site?.id);
        else action(kind,{vertexId:site.id});
      };
      return button(tasks[kind],run,{key:kind,disabled:!canAct || !(site ? options.includes(site) : options.length)});
    });
    const perks = {paper:'Blank roll choice',cloth:'2 for 1 market',coin:'Rank 3 knights'};
    const title = knight ? 'Knight · Rank ' + knight.rank : city ?
      site.metro ? watch.tracks[site.metro] + ' metropolis' : 'City' : scenario.name;
    return panel(title,close,
      !site && h('div', {className:'sc-fleet'}, h('span',null,'Fleet ' + g.fleet + '/7'),
        h('span',null,'Guard ' + watch.force(g) + '/' + watch.threat(g)), h('span',null,'Yours ' + watch.strength(g,p))),
      knight && h('small',null,!knight.active ? 'Inactive · Spend wheat to defend.' : knight.activated ?
        'Defending now · Move from your next turn.' : 'Active · Moving or chasing spends activation.'),
      city && (site.wall ? h('small',null,'Wall · Protects two more cards.') : controls(['wall'])),
      !city && h('div',{className:'sc-roster'},
        controls(knight ? ['activate','promote'] : ['recruit','activate','promote','wall']),
        patrol && controls(['march','chase'])),
      !site && patrol && h('small',null,'Tap your knight or city on the board for its actions. Activate now to defend and move from your next turn.'),
      !site && h('small',null,'Recruit beside a road. A gold rim means active. Each wall protects two extra cards.'),
      !site && h('b',null,'Improvements'),
      !knight && watch.materials.map((key) => {
        const level = p.levels[key];
        const raise = () => {
          const claim = watch.metroClaim(g,p,key);
          if (patrol && claim.gain && claim.sites.includes(site)) action('improve',{key,vertexId:site.id});
          else if (patrol && claim.gain && (site || claim.sites.length > 1)) select('metro:' + key);
          else action('improve',{key});
        };
        return h('div', {key,className:'sc-row'},
          h('div',null,watch.tracks[key] + ' ' + level + ' · ' + p.resources[key] + ' ' + key,
            h('small',{className:'sc-perk'}, (level >= 3 ? '✓ ' : 'III · ') + perks[key])),
          button(level < 5 ? 'Raise · ' + (level+1) : 'Max', raise,
            { disabled:!canAct || !watch.improve(g,p,key,false), 'aria-label':'Improve ' + key }));
      }),
      !site && h('small',null,'Each matching event draws progress on a first die of 1 through your level + 1. Requires level 1.'),
      !patrol && p.devCards.length > 0 && h('b',null,'Progress'),
      !patrol && p.devCards.map((card,i) => {
        const [title,description] = watch.effects[card];
        return button(title + ' · ' + description, () => action('progress',{key:card}),
          {key:i,disabled:!canAct || !legacyPlayable(g,p,card)});
      }),
      !patrol && h('b',null,'Market · ' + exchange + ' for 1'),
      !patrol && h('div',{className:'sc-row'},watch.materials.map((key) => button(key, () => set(key === offer ? null : key),
        {key,disabled:!canAct || p.resources[key] < exchange,'aria-pressed':offer === key}))),
      offer && h('div',{className:'sc-roster'},Object.keys(g.bank).filter((k) => k !== offer).map((resource) =>
        button('Get ' + resource, () => action('market',{key:offer,resource}),
          {key:resource,disabled:!canAct || !g.bank[resource]}))));
  }

  function App() {
    const state = store(), g = state.gameState;
    if (!g) return h(Lobby);
    const id = local ? state.activeHumanPlayerId : state.localPlayerId;
    if (state.awaitingDevicePass && g.status !== 'finished')
      return h(api.Pass, { player: byId(g, id), onConfirm: state.confirmHotseatSwitch });
    return h(Table, { gameState: g, me: id });
  }
  return { App, Tile };
}
