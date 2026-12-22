import { crewAt, isOutpost, ordinal, ownVessels, type Place } from '../model';
import { inRange, isStrait, regionName } from '../map';
import { captureDelay } from '../planning';
import { FLEET } from '../upgrades';
import atlas from './fleet-pieces.webp';
import { art, colors, escape, icon, iconButton, piece, pieceOrder, placeIcon, type Piece } from './visuals';
import { course, destination, origin, selectedVessel, tutors, vesselIndex, type Play } from './view';

const NS_SIZE=400;
const axis=(n:number)=>20+n*3.6;
export const position=(p:Place)=>({x:axis(p.x),y:axis(p.y)});
export const cameraBox=(camera:Play['ui']['camera'])=>{
  const size=NS_SIZE/camera.zoom;
  return {x:camera.x*4-size/2,y:camera.y*4-size/2,size};
};
export function containCamera(camera:Play['ui']['camera']) {
  const min=50/camera.zoom,max=100-min;
  camera.x=Math.min(max,Math.max(min,camera.x)); camera.y=Math.min(max,Math.max(min,camera.y));
}
const svgIcon=(n:string,x:number,y:number,size:number,color='currentColor')=>`<use href="#fl-i-${n}" x="${x}" y="${y}" width="${size}" height="${size}" color="${color}"/>`;
export function sprite(item:Piece,x:number,y:number,w:number,h=w) {
  const k=pieceOrder.indexOf(item);
  return `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${k%3*300} ${Math.floor(k/3)*300} 300 300" preserveAspectRatio="none" overflow="hidden" pointer-events="none"><image href="${atlas}" width="900" height="900"/></svg>`;
}
const artIsland=(p:Place,w:number)=>{
  if(p.kind==='reef') return `<g class="fl-reef"><ellipse rx="${w*.45}" ry="${w*.17}" fill="#67c1ad" stroke="#b5ebca" stroke-width="1" stroke-dasharray="3 2"/><path d="m-9 0-2-4m3 5v-7m3 5 2-3m9 4 3-5m-4 3v-6" stroke="#ff927d" stroke-width="2.5" fill="none" stroke-linecap="round"/>${svgIcon('ruby',-4,-9,8,'#ff6a7c')}</g>`;
  const k={home:0,scrapyard:1,power:2,lighthouse:3}[p.kind], h=w*(p.kind==='lighthouse'?1.35:.84);
  return `<svg x="${-w/2}" y="${-h*.79}" width="${w}" height="${h}" viewBox="${k%2*320} ${Math.floor(k/2)*320} 320 320" preserveAspectRatio="none" overflow="hidden"><image href="${art.sites}" width="640" height="640"/></svg>`;
};

function regionLayer(v:Play) {
  const {state,slot,frame}=v;
  const groups = new Map<string,Place[]>();
  state.places.forEach(p=>{if(p.region && isOutpost(p)){const a=groups.get(p.region)??[];a.push(p);groups.set(p.region,a);}});
  const watch=[v.game.card(),v.game.card(1)].some(c=>c?.id==='region');
  return [...groups].map(([id,sites])=>{
    const points=sites.map(position),cx=points.reduce((s,p)=>s+p.x,0)/points.length,cy=points.reduce((s,p)=>s+p.y,0)/points.length;
    points.sort((a,b)=>Math.atan2(a.y-cy,a.x-cx)-Math.atan2(b.y-cy,b.x-cx));
    const count=sites.filter(p=>(frame?frame.owners[p.id]:p.owner)===slot).length,owner=frame?frame.owners[sites[0].id]:sites[0].owner;
    const complete=owner!==null && sites.every(p=>(frame?frame.owners[p.id]:p.owner)===owner);
    const eligible=complete && state.places[state.ships[owner!].home].region!==id;
    const coords=points.map(p=>[cx+(p.x-cx)*1.22,cy+(p.y-cy)*1.22].join(',')).join(' ');
    return `<g class="fl-region ${eligible?'fl-region-won':''}"><title>${escape(regionName(id))}</title><polygon points="${coords}" fill="${complete?colors[owner!]:'#8ad6b6'}" fill-opacity="${complete?.18:.028}" stroke="${complete?colors[owner!]:'#9dd5b8'}" stroke-opacity="${complete?.9:.32}" stroke-width="${complete?1.5:.8}" stroke-linejoin="round" stroke-dasharray="${complete?'none':'3 4'}"/>${eligible||watch&&count>0&&sites.length-count===1?`<text class="fl-region-score" x="${cx}" y="${cy-13}">${eligible?'+10':count+'/'+sites.length}</text>`:''}</g>`;
  }).join('');
}
function sonarLayer(v:Play) {
  const sh=v.state.ships[v.slot];
  if(v.replay||!sh.levels.sonar)return '';
  const origins=v.state.vessels.filter(b=>b.slot===v.slot&&b.kind==='patrol'&&!b.damage).map(b=>({site:b.site,range:Math.min(2,sh.levels.sonar)}));
  if(!sh.damage.sonar)origins.push({site:sh.site,range:Math.min(2,sh.levels.sonar)});
  if(sh.levels.sonar===3)v.state.places.filter(p=>p.owner===v.slot&&isOutpost(p)).forEach(p=>origins.push({site:p.id,range:1}));
  const sites=v.state.places.filter(p=>origins.some(s=>inRange(v.state,s.site,p.id,s.range)));
  return `<g class="fl-sonar" aria-label="Sonar coverage">${sites.map(p=>{const {x,y}=position(p);return `<ellipse cx="${x}" cy="${y}" rx="13" ry="6"/>`;}).join('')}</g>`;
}
function siteLayer(v:Play,p:Place) {
  const {x,y}=position(p),owner=v.frame?v.frame.owners[p.id]:p.owner,ownBay=p.region===v.state.places[v.state.ships[v.slot].home].region;
  const selected=v.ui.place===p.id||(!v.replay&&destination(v)===p.id),detailed=v.ui.camera.zoom>1.27||v.state.ships.length===2;
  const labelled=detailed||ownBay||selected||p.kind==='lighthouse'||p.kind==='home';
  const active=!v.replay && v.game.routes(v.slot,v.ui.unit??undefined).some(path=>path.length===1&&path[0]===p.id);
  const crew=crewAt(v.state,'place',p.id).slice(0,4),w=p.kind==='lighthouse'?31:p.kind==='home'?27:v.state.ships.length===4?18:22;
  const marker=owner===null?'#8cc3a5':colors[owner];
  const dx=p.x<10?6:p.x>90?-6:0;
  return `<g class="fl-site ${selected?'fl-site-chosen':''}" data-action="place" data-id="${p.id}" ${v.replay?'':'role="button" tabindex="0"'} aria-label="${escape(p.name)}, ${p.kind==='power'?'power station':p.kind}, ${owner===null?'neutral':escape(v.state.ships[owner].name)}" transform="translate(${x} ${y})">
    <title>${escape(p.name)}</title><circle r="13" fill="transparent"/><ellipse rx="${w*.77}" ry="${w*.44}" fill="${marker}" opacity="${owner===null?.12:.33}"/>
    ${active?`<ellipse rx="${w*.62}" ry="${w*.34}" fill="none" stroke="#f8de96" stroke-width="1.1" stroke-dasharray="2 3"/>`:''}
    ${selected?`<ellipse rx="${w*.7}" ry="${w*.39}" fill="none" stroke="#ffe0a1" stroke-width="1.4"/>`:''}
    ${artIsland(p,w)}
    ${owner!==null?`<path d="M${w*.32} -6v-14" stroke="#f6eac4" stroke-width="1"/><path d="m${w*.32} -20 7 1-2 2 2 2-7-1z" fill="${colors[owner]}"/>`:''}
    ${crew.map((_,i)=>`<g transform="translate(${(i-(crew.length-1)/2)*3.8} 3)" fill="${owner===null?'#ead397':colors[owner]}"><rect x="-1.4" y="-1.5" width="2.8" height="2.4" rx=".6"/><path d="M-.8 1.6v1.7m1.6-1.7v1.7" stroke="currentColor" color="${owner===null?'#ead397':colors[owner]}" stroke-width=".9"/></g>`).join('')}
    ${p.double?`<text class="fl-double" x="${w*.45+1}" y="-5">×2</text>`:''}
    ${p.kind==='lighthouse'&&(v.frame?.cache??v.state.cache)>0?`<g transform="translate(9 -17)">${svgIcon('ruby',0,0,9,'#ff7c88')}<text class="fl-double" x="10" y="8">${v.frame?.cache??v.state.cache}</text></g>`:''}
    ${labelled?`<text class="fl-place-name" x="${dx}" y="13" text-anchor="${p.x<10?'start':p.x>90?'end':'middle'}">${escape(p.name)}</text>`:svgIcon(placeIcon(p.kind),-3.5,6,7,'#fff0c1')}
  </g>`;
}
function tokenLayer(v:Play) {
  const {state,frame,previous,slot}=v,ships=frame?.ships??state.ships;
  const mask=v.shared?(1<<state.ships.length)-1:1<<slot;
  const vessels=frame?frame.vessels.filter(b=>(b.viewers&mask)===mask):state.vessels.filter(b=>v.game.visible(slot,b));
  const offsets=new Map<number,number>();
  const token=(site:number,owner:number,kind:Piece,vessel:number|null,damage:boolean,prior:number|undefined)=>{
    const stack=offsets.get(site)??0;offsets.set(site,stack+1);
    const isShip=vessel===null,{x,y}=position(state.places[site]),dx=stack===0?-7:((stack%3)-.5)*12,dy=stack===0?-10:6-Math.floor(stack/3)*12;
    const selected=owner===slot&&v.ui.unit===vessel&&!v.replay;
    const hidden=kind==='sub'||kind==='rov',read=isShip&&owner!==slot?v.game.reading(slot,owner):null;
    const distant=isShip&&owner!==slot&&!inRange(state,state.ships[slot].site,site,1);
    const w=isShip?29:19,tx=x+dx,ty=y+dy;
    const stale=distant&&!v.replay;
    let animation='';
    if(prior!==undefined&&prior!==site){
      const p=position(state.places[prior]);animation=`<animateTransform attributeName="transform" type="translate" values="${p.x+dx} ${p.y+dy};${tx} ${ty}" dur=".65s" fill="freeze"/>`;
    }
    const access=isShip?`${state.ships[owner].name}’s flagship`:FLEET[kind as keyof typeof FLEET].name;
    return `<g data-action="${isShip?'map-ship':'map-vessel'}" data-id="${isShip?owner:vessel}" class="fl-token ${selected?'fl-token-current':''} ${stale?'fl-distant':''} ${hidden?'fl-underwater':''}" transform="translate(${tx} ${ty})" ${v.replay?'':'role="button" tabindex="0"'} aria-label="${escape(access)} at ${escape(state.places[site].name)}">
      ${animation}<title>${escape(access)}</title><rect x="${-w*.54}" y="${-w*.63}" width="${w*1.08}" height="${w*1.02}" fill="transparent"/>
      ${selected?`<ellipse cy="2" rx="${w*.52}" ry="3.5" fill="none" stroke="#ffe3ac" stroke-width="1.3"/>`:''}
      <g opacity="${stale?.62:hidden&&owner===slot?.69:1}">${sprite(kind,-w/2,-w*.7,w,w*.94)}</g>
      <path d="M-2 -8v-12m.7 1c3-1 4.8 1 8-.1l-2 2.2 1.7 2.1c-2.8 1-4.6-.8-7.8-.1z" fill="${colors[owner]}" stroke="#17373c" stroke-width=".65"/>
      ${damage?`<g class="fl-smoke"><circle cx="0" cy="-11" r="2.5"/><circle cx="1" cy="-15" r="3"/><circle cx="-.5" cy="-19" r="3.5"/></g>`:''}
      ${stale&&read?`<text class="fl-seen" y="-22" text-anchor="middle">Seen R${read.round}</text>`:''}
      ${hidden&&owner!==slot?`<circle class="fl-ping" r="12"/>`:''}</g>`;
  };
  return ships.map(sh=>token(sh.site,sh.slot,state.ships[sh.slot].hull,null,false,previous?.ships[sh.slot].site))
    .concat(vessels.map(b=>token(b.site,b.slot,b.kind,b.id,!!b.damage,previous?.vessels.find(z=>z.id===b.id)?.site))).join('');
}
function orderLayer(v:Play) {
  if(v.replay)return '';
  const path=course(v),unit=selectedVessel(v),dest=v.state.places[destination(v)],hasCapture=unit?v.draft.vessels[vesselIndex(v,unit.id)].capture:v.draft.crane;
  const capture=(!unit||unit.kind==='landing')&&((isOutpost(dest)&&dest.owner!==v.slot)||(!unit&&dest.kind==='lighthouse'));
  const at=position(dest);
  const turn=unit?unit.kind==='landing'?(v.state.ships[v.slot].levels.marines>=2?2:3)+captureDelay(v.state,v.slot,dest.id,true):unit.kind==='patrol'?1+path.length:unit.kind==='sub'?(v.state.ships[v.slot].levels.submarines===3?1:1+Number(!!path.length)):0:v.preview.turn;
  const markTurn=hasCapture?unit?turn:v.preview.captureTurn:turn;
  const coords=[origin(v),...path].map(id=>position(v.state.places[id])).map(p=>`${p.x},${p.y}`).join(' ');
  const fx=at.x>310?-20:18,fy=at.y<50?17:-18;
  return `${path.length?`<polyline class="fl-course-under" points="${coords}"/><polyline class="fl-course-line" points="${coords}"/><g class="fl-ghost" data-action="ghost" role="button" tabindex="0" aria-label="Planned destination ${escape(dest.name)}" transform="translate(${at.x} ${at.y-4})">${sprite(unit?.kind??v.state.ships[v.slot].hull,-13,-21,29)}<circle r="15" fill="transparent"/></g>`:''}
    ${path.length||hasCapture?`<g transform="translate(${at.x} ${at.y+16})" pointer-events="none"><rect x="-15" y="-2" width="30" height="9" rx="3" fill="${markTurn>4?'#963e3b':'#fee0a0'}"/><text class="fl-ghost-turn" y="4.7" fill="${markTurn>4?'#ffedde':'#194343'}">${turn?ordinal(markTurn):'Mining'}</text></g>`:''}
    ${capture?`<g class="fl-capture-marker" data-action="capture" tabindex="0" role="button" aria-label="${dest.kind==='lighthouse'?'Light the lamp':'Capture'} ${escape(dest.name)}" transform="translate(${at.x+fx} ${at.y+fy})"><circle r="12" fill="transparent"/><circle r="8.7" fill="${hasCapture?'#f9cc75':'#194e4e'}" stroke="#ffe6a5" stroke-width="1.3"/>${svgIcon(dest.kind==='lighthouse'?'lamp':'flag',-5.8,-5.8,11.6,hasCapture?'#24443f':'#ffdb8f')}</g>`:''}`;
}
function effects(v:Play) {
  return (v.events??[]).map(e=>{
    const target=e.site??(e.target!==undefined?v.frame?.ships[e.target]?.site:undefined);
    if(target===undefined||!v.state.places[target])return '';
    const {x,y}=position(v.state.places[target]),from=e.from??(e.slot!==undefined?v.frame?.ships[e.slot].site:undefined);
    const a=from!==undefined?position(v.state.places[from]):{x:x-18,y:y+6};
    const color=colors[e.slot??0];
    if(['shot','return','hit','armor','miss'].includes(e.kind))return `<g class="fl-shot"><line x1="${a.x===x?x-16:a.x}" y1="${a.y===y?y+8:a.y}" x2="${x}" y2="${y}" class="${e.weapon==='torpedo'?'fl-torpedo':''}"/><circle cx="${x}" cy="${y}" r="8"/></g>`;
    if(e.kind==='sink')return `<g class="fl-sink" transform="translate(${x} ${y})">${svgIcon('wave',-13,-8,26,'#b7f8ee')}</g>`;
    if(e.kind==='lamp')return `<path class="fl-lamp-beam" d="M${x} ${y-14}l-92-30v27z" fill="${color}"/>`;
    if(e.kind==='capture'||e.kind==='failed')return `<g class="fl-float">${svgIcon('flag',x-6,y-15,17,e.kind==='failed'?'#ff8c72':color)}</g>`;
    if(['card','region','ruby','income','mine','salvage','repair','fix','spot'].includes(e.kind))return `<g class="fl-float"><text class="fl-earned" x="${x}" y="${y-11}">${e.amount?'+'+e.amount:e.kind==='spot'?'Ping':e.kind==='fix'||e.kind==='repair'?'Fixed':''}</text></g>`;
    return '';
  }).join('');
}
export function mapInner(v:Play){
  const edges=v.state.edges.map(([a,b])=>{const p=position(v.state.places[a]),q=position(v.state.places[b]),gold=isStrait(a,b);return `<line class="${gold?'fl-strait':'fl-water-route'}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}"/>`;}).join('');
  return `<image href="${art.sea}" x="0" y="0" width="400" height="400" preserveAspectRatio="xMidYMid slice"/>${regionLayer(v)}${sonarLayer(v)}<g>${edges}</g>${v.state.places.map(p=>siteLayer(v,p)).join('')}${tokenLayer(v)}${orderLayer(v)}${effects(v)}`;
}
export function mapScreen(v:Play) {
  const box=cameraBox(v.ui.camera), fleet=ownVessels(v.state,v.slot),t=v.ui.tutorial;
  return `<section class="fl-map" aria-label="The Reaches map"><div class="fl-chart"><svg class="fl-chart-svg" viewBox="${box.x} ${box.y} ${box.size} ${box.size}" aria-label="The Reaches" role="group">${mapInner(v)}</svg>
    ${v.ui.warning&&!v.replay?`<div class="fl-warning" role="status">${icon('pin')}${escape(v.ui.warning)}</div>`:''}
    ${!v.replay&&v.ui.aim?`<div class="fl-map-mode">${icon('target')} Pick a rival ship</div>`:''}
    ${!v.replay&&t!==null&&!v.ui.warning?`<aside class="fl-tutorial">${icon('hand')}<span>${tutors[t]}</span><button data-action="skip-tutorial" aria-label="Skip tutorial">Skip</button></aside>`:''}
    <div class="fl-map-tools">${iconButton('zoom-in','plus','Zoom in')}${iconButton('zoom-out','minus','Zoom out')}${iconButton('map-fit','expand','Fit the whole map')}</div>
    </div>
    ${v.replay?'':`<div class="fl-dock"><button class="fl-dock-flag" aria-pressed="${v.ui.unit===null}" data-action="flagship" aria-label="Your flagship" title="Your flagship">${icon('anchor')}</button><div class="fl-dock-vessels">${fleet.map(b=>`<button class="fl-dock-piece ${['sub','rov'].includes(b.kind)?'fl-hidden-craft':''}" data-action="dock" data-id="${b.id}" aria-pressed="${v.ui.unit===b.id}" aria-label="${escape(FLEET[b.kind].name)} ${b.id+1}${b.damage?', sunk':''}" title="${escape(FLEET[b.kind].name)}">${piece(b.kind)}${b.damage?icon('repair','fl-dock-wrench'):''}</button>`).join('')}</div><button class="fl-dock-home" data-action="home">${icon('anchor')}<span>Home port</span></button></div>`}
  </section>`;
}
