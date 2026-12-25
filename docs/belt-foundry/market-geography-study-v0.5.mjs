// Experimental economic diagnostic, not gameplay code. Node 18+.
// node market-geography-study-v0.5.mjs > results.json

function simulate(seed, cfg, recipe, projects, shifts=0) {
let S=seed>>>0;const rng=()=>((S=(Math.imul(S,1664525)+1013904223)>>>0)/4294967296);
const raw=['Fe','Cu','Si','Ice','C','Stellium'], goods=[...raw,...Object.keys(recipe)], sectors=Array.from(new Set(Object.values(recipe).map(x=>x.s)));
const zero=()=>Object.fromEntries(goods.map(k=>[k,0]));const add=(a,b,m=1)=>{for(let k in b)a[k]=(a[k]||0)+b[k]*m;return a};const sum=a=>Object.values(a).reduce((x,y)=>x+y,0);
const can=(a,b)=>Object.entries(b).every(([k,n])=>a[k]>=n);
const prices={Fe:6,Cu:8,Si:8,Ice:4,C:6,Stellium:30};
for(let [k,r] of Object.entries(recipe))prices[k]=Math.max(1,Math.ceil(Object.entries(r.i).reduce((s,[v,n])=>s+prices[v]*n,0)/r.o*1.28));
const final=Object.values(projects).reduce((a,b)=>add(a,b),zero());
const reverse=Object.keys(recipe).reverse();
function rawNeed(b){const x=add(zero(),b);for(let k of reverse){let n=Math.ceil(x[k]/recipe[k].o);add(x,recipe[k].i,n)}return Object.fromEntries(raw.map(k=>[k,x[k]]));}
const P=cfg.mapP??rawNeed(final), G=Object.keys(projects);
const moduleBOM={metal:{steel:2,motor:1,control:1},chem:{steel:2,polymer:1,control:1},elec:{steel:2,wire:1,control:1},mech:{steel:3,polymer:2,control:2},ade:{steel:2,wire:2,wafer:2,control:2},sys:{truss:2,control:2,HX:1}};
const expandBOM={steel:7,polymer:3,motor:3,control:3,battery:2,HX:1};
const grant={steel:6,motor:1,control:3,polymer:1,wire:1}, remainderGrant=zero();
const mint=zero(), consume=zero(), source=zero(), exit=zero(), exported=zero();
let tradeMatrix={}, ids=0, deposits=[], tradeEvents=0, tradeVol=zero(), minPrice={},maxPrice={},lastPrice={}, instEarn=0, epoch=0;
function deposit(g,n,owner,travel,expiry=Infinity,type='ore',home=-1){if(n<=0)return;let stock=zero();stock[g]=n;deposits.push({id:ids++,stock,owner,travel,expiry,type,home});add(source,stock)}
for(let i=0;i<5;i++)for(let k of raw.slice(0,5))deposit(k,Math.max(1,Math.round(P[k]*.25)),i,1);
let offset=seed%5;for(let k of raw){let n=Math.round(P[k]*cfg.outer);for(let j=0;j<3;j++){let count=cfg.hot&&k!=='Stellium'?(j===0?Math.floor(n*.7):j===1?Math.floor(n*.15):n-Math.floor(n*.7)-Math.floor(n*.15)):j===2?n-2*Math.floor(n/3):Math.floor(n/3);let cluster=k==='Fe'||k==='C'?0:k==='Cu'||k==='Si'?2:k==='Ice'?4:1;let home=cfg.hot?(offset+cluster+j*2)%5:-1;deposit(k,count,-1,2+Math.floor(rng()*(cfg.travelSpread??4)),Infinity,'ore',home)}}
for(let [g,n] of Object.entries({steel:8,control:4,motor:4,battery:2}))deposit(g,n,-1,2+Math.floor(rng()*3),Infinity,'wreck');
const policies=['integrated','miner','manufacturer','trader','salvage'];const A=[];
for(let i=0;i<5;i++){let policy=policies[(i+shifts)%5];let p={id:i,policy,cash:cfg.cash*100,base:zero(),depot:zero(),emb:zero(),projs:new Set(),fac:{},miners:[{hold:zero(),state:'idle',t:0}],build:null,stats:{mined:0,salvage:0,sales:0,buys:0,batches:0,blocked:0,upgrades:0,workers:0},since:0};
if(cfg.oneKit){let pos=(i-offset+5)%5, sector=pos<2?'metal':pos<4?'elec':'chem', kit=moduleBOM[sector];add(p.base,kit);add(source,kit);let rest=add(add(zero(),grant),kit,-1);add(remainderGrant,rest);p.cash+=Object.entries(rest).reduce((z,[g,n])=>z+n*prices[g]*100,0)}else{add(p.base,grant);add(source,grant)}if(cfg.expGrant){add(p.base,expandBOM);add(source,expandBOM)}A.push(p)}
const maker={id:5,cash:cfg.makerCash*100,depot:zero(),target:zero(),cap:cfg.makerCap??180};
for(let g of goods){let n=raw.includes(g)?(g==='Stellium'?2:12):['steel','wire','wafer','coolant','polymer'].includes(g)?8:['truss','control','motor','battery','radar','HX'].includes(g)?2:0;maker.depot[g]=maker.target[g]=Math.round(n*(cfg.makerStock??1))}
if(cfg.oneKit){add(maker.depot,remainderGrant);add(maker.target,remainderGrant)}add(source,maker.depot);const quant={id:6,cash:30000,depot:zero(),cap:180}, institution={id:7,cash:0,depot:zero(),cap:500};let accounts=[...A,maker,quant,institution];let cash0=sum(accounts.map(x=>x.cash));
const done=new Set();let orders=[], seq=0, totalCashInjected=0, spent=0;
function place(a,g,kind,n,price){if(n<=0||price<=0)return;let pending=orders.filter(o=>o.a===a&&!o.dead);if(kind==='buy'){let money=pending.filter(o=>o.kind==='buy').reduce((z,o)=>z+o.n*o.p,0);let slots=pending.filter(o=>o.kind==='buy').reduce((z,o)=>z+o.n,0);n=Math.min(n,Math.floor((a.cash-money)/price),(a.cap??180)-sum(a.depot)-slots)}else{let reserved=pending.filter(o=>o.kind==='sell'&&o.g===g).reduce((z,o)=>z+o.n,0);n=Math.min(n,a.depot[g]-reserved)}n=Math.floor(n);if(n>0)orders.push({a,g,kind,n,p:price,seq:seq++})}
function match(){for(let g of goods){let bids=orders.filter(o=>o.g===g&&o.kind==='buy').sort((a,b)=>b.p-a.p||a.seq-b.seq),asks=orders.filter(o=>o.g===g&&o.kind==='sell').sort((a,b)=>a.p-b.p||a.seq-b.seq);for(let b of bids){for(let s of asks){if(!b.n)break;if(s.p>b.p)break;if(!s.n||s.a===b.a)continue;let n=Math.min(b.n,s.n);let price=b.seq<s.seq?b.p:s.p;if(n<=0)continue;b.n-=n;s.n-=n;b.a.cash-=n*price;s.a.cash+=n*price;s.a.depot[g]-=n;b.a.depot[g]+=n;tradeVol[g]+=n;tradeEvents++;let key=(s.a.policy??(s.a===maker?'maker':s.a===quant?'quant':'institution'))+'→'+(b.a.policy??(b.a===maker?'maker':b.a===quant?'quant':'institution'))+':'+g;tradeMatrix[key]=(tradeMatrix[key]||0)+n;lastPrice[g]=price;minPrice[g]=Math.min(minPrice[g]??price,price);maxPrice[g]=Math.max(maxPrice[g]??price,price);if(b.a.stats)b.a.stats.buys+=n;if(s.a.stats)s.a.stats.sales+=n;}}}}
function deficiencies(p){let target=zero();for(let id of G)if(!p.projs.has(id))add(target,projects[id]);
let wantedS=p.policy==='trader'?['metal']:p.policy==='miner'?['metal','chem']:sectors;
if(p.policy==='manufacturer')wantedS=sectors;
for(let s of wantedS)if(!p.fac[s]&&!(p.build?.kind==='factory'&&p.build.s===s)&&moduleBOM[s])add(target,moduleBOM[s]);
if(p.miners.length<cfg.maxMiners&&p.policy!=='manufacturer'&&p.policy!=='trader'&&p.build?.kind!=='miner')add(target,expandBOM);
let avail=add(add(zero(),p.base),p.depot);for(let f of Object.values(p.fac))if(f.job)avail[f.job.g]+=recipe[f.job.g].o;
let need=add(zero(),target),req=zero();for(let k of reverse){req[k]=need[k];need[k]=Math.max(0,need[k]-avail[k]);let n=Math.ceil(need[k]/recipe[k].o);if(!cfg.specialize||wantedS.includes(recipe[k].s)||p.fac[recipe[k].s])add(need,recipe[k].i,n)}
for(let k of raw){req[k]=need[k];need[k]=Math.max(0,need[k]-avail[k])}return {need,req,target,avail,wantedS};}
function expandMiners(a,t){if(a.build)return;let d=deficiencies(a);let ready=G.find(k=>!a.projs.has(k)&&can(a.base,projects[k]));if(ready){add(a.base,projects[ready],-1);a.build={kind:'project',name:ready,b:projects[ready],t:2};return;}
if(a.miners.length<cfg.maxMiners && a.policy!=='manufacturer'&&a.policy!=='trader'&&can(a.base,expandBOM)&&t<200){add(a.base,expandBOM,-1);a.build={kind:'miner',b:expandBOM,t:3};return}
let wanted=d.wantedS.find(s=>!a.fac[s]&&can(a.base,moduleBOM[s]));if(wanted){add(a.base,moduleBOM[wanted],-1);a.build={kind:'factory',s:wanted,b:moduleBOM[wanted],t:2}}}
const contracts=[{at:cfg.contractTune?30:12,g:'steel',n:24,p:Math.round(prices.steel*(cfg.contractTune?1.65:1.3)*100)},{at:cfg.contractTune?84:60,g:'control',n:12,p:Math.round(prices.control*(cfg.contractTune?1.6:1.3)*100)},{at:cfg.contractTune?144:108,g:'battery',n:8,p:Math.round(prices.battery*(cfg.contractTune?1.6:1.3)*100)}]; const active=(g,t)=>contracts.some(c=>c.g===g&&t>=c.at&&t<c.at+(cfg.contractTune?84:48)&&exported[g]<c.n);const dist=(a,x)=>{if(!x)return 2;if(x.home===-1||x.owner===a.id)return x.travel;let d=Math.abs(a.id-x.home);return x.travel+Math.min(d,5-d)*(cfg.hotTravel??2)};let finalT=cfg.ticks, winner=null, missed=0, born=0;
for(let t=0;t<cfg.ticks;t++){
 epoch=t;
 if(t>0&&t%cfg.arrInterval===0){let g=raw[Math.floor(rng()*raw.length)],n=cfg.arrSize;deposit(g,n,-1,3+Math.floor(rng()*5),t+30);born++}
 for(let d of deposits)if(d.expiry===t){let n=sum(d.stock);if(n)missed++;add(exit,d.stock);d.stock=zero()}
 // Each miner moves one commodity, unloads actual stock; target selected from project needs and market price.
 for(let ii=0;ii<5;ii++){let a=A[(ii+t)%5],d=deficiencies(a);for(let m of a.miners){
 if(m.state==='idle'){
 let candidates=deposits.filter(x=>(x.owner===-1||x.owner===a.id)&&sum(x.stock)>0&&t+dist(a,x)+1<x.expiry);
 let best=null,bestScore=0;for(let x of candidates){let g=goods.find(k=>x.stock[k]>0),n=Math.min(24,x.stock[g],Math.max(0,(x.expiry-t-dist(a,x))*(x.type==='wreck'?1:(cfg.extract??2))));if(n<=0)continue;let cycle=2*dist(a,x)+Math.ceil(n/(x.type==='wreck'?1:(cfg.extract??2)))+Math.ceil(n/6);let need=d.need[g]??0;let price=prices[g];let score=n/Math.max(1,cycle)*(cfg.smartMine?(need>0?5+Math.min(5,need/6):.2+Math.min(1,price/30)):1+Math.min(2,need/12))*Math.sqrt(price);if(a.policy==='salvage'&&x.type==='wreck')score*=1.8;if(a.policy==='miner'||a.policy==='trader')score*=1+price/20;if(cfg.smartMine&&need>0&&a.depot[g]+a.base[g]>Math.max(12,d.req[g]))score*=.1;if(score>bestScore){bestScore=score;best=x}}
 if(best){m.target=best.id;m.state='travel';m.t=dist(a,best)}
 }else if(m.state==='travel'){if(--m.t<=0)m.state='mine'}
 else if(m.state==='mine'){let x=deposits.find(q=>q.id===m.target);let g=x&&goods.find(k=>x.stock[k]>0);if(g&&x.expiry>t){let n=Math.min(x.stock[g],24-sum(m.hold),x.type==='wreck'?1:(cfg.extract??2));x.stock[g]-=n;m.hold[g]+=n;a.stats.mined+=n;if(x.type==='wreck')a.stats.salvage+=n}
 if(!g||sum(m.hold)>=24||!sum(x.stock)||x.expiry<=t){m.state='return';m.t=dist(a,x)+1}}
 else if(m.state==='return'){if(--m.t<=0)m.state='unload'}
 else if(m.state==='unload'){let g=goods.find(k=>m.hold[k]>0);if(g){let n=Math.min(6,m.hold[g],Math.max(0,180-sum(a.depot)));m.hold[g]-=n;a.depot[g]+=n}if(!sum(m.hold))m.state='idle'}
 }}
 // Finished batches and timed construction(s).
 for(let a of A){if(a.build&&--a.build.t<=0){let b=a.build;add(a.emb,b.b);if(b.kind==='factory')a.fac[b.s]={job:null};else if(b.kind==='miner'){a.miners.push({state:'idle',t:0,hold:zero()});a.stats.upgrades++}else{a.projs.add(b.name)}a.build=null}
 for(let f of Object.values(a.fac))if(f.job&&--f.job.t<=0){let r=recipe[f.job.g];a.base[f.job.g]+=r.o;mint[f.job.g]+=r.o;add(consume,r.i);f.job=null;a.stats.batches++}
 if(a.projs.size===3){winner=a;finalT=t;break}}
 if(winner)break;
 // Physical transfer capacity from depot to attached base, and back for sales. Rough crew proxy, not tile/energy simulation.
 for(let a of A){let d=deficiencies(a),cap=cfg.haul;let priority=goods.filter(g=>a.depot[g]>0&&(d.req[g]>a.base[g])).sort((x,y)=>(d.need[y]+d.target[y])-(d.need[x]+d.target[x]));for(let g of priority){let n=Math.min(a.depot[g],cap,Math.max(0,cfg.baseCap-sum(a.base)),Math.max(0,d.req[g]-a.base[g]));a.depot[g]-=n;a.base[g]+=n;cap-=n;if(!cap)break}
 // Excess base goods move to depot for actual sale; protect direct materials and computed manufacturing requirements.
 for(let g of goods){if(!cap)break;let reserve=Math.max(d.target[g],d.req[g]);let excess=Math.max(0,a.base[g]-reserve-4);if(cfg.specialize && a.policy==='manufacturer' && recipe[g] && a.base[g]>2)excess=Math.max(excess,Math.floor(a.base[g]/3));if(cfg.contractTune&&active(g,t)&&['manufacturer','miner','trader'].includes(a.policy))excess=Math.max(excess,Math.min(3,Math.max(0,a.base[g]-d.target[g])));if(cfg.supplier&&a.policy==='manufacturer'&&['core','nav'].includes(g)&&a.cash<75000)excess=Math.max(excess,Math.min(1,a.base[g]));if(a.policy==='trader'||a.policy==='miner')excess=Math.max(excess,Math.max(0,a.base[g]-reserve));let n=Math.min(excess,cap,Math.max(0,180-sum(a.depot)));a.base[g]-=n;a.depot[g]+=n;cap-=n}
 expandMiners(a,t);d=deficiencies(a);
 for(let [s,f] of Object.entries(a.fac)){if(f.job)continue;let gs=Object.keys(recipe).filter(g=>recipe[g].s===s&&can(a.base,recipe[g].i));if(!gs.length)continue;let rank=g=>(d.need[g]>0?100:0)+prices[g]/10+(cfg.contractTune&&active(g,t)&&['manufacturer','miner','trader'].includes(a.policy)&&a.cash<50000?120:0);gs.sort((x,y)=>rank(y)-rank(x));let g=gs[0];if(d.need[g]<=0&&a.base[g]>6&&!(cfg.contractTune&&active(g,t)))continue;add(a.base,recipe[g].i,-1);f.job={g,t:Math.max(1,Math.ceil(recipe[g].sec/10)),inputs:recipe[g].i}}
 }
 // Funded finite export contracts; no infinite replenishment.
 
 for(let c of contracts)if(t===c.at){let money=c.n*c.p;institution.cash+=money;totalCashInjected+=money;done.add(c.g)}
 orders=[];seq=0;
 // Institution resting bids, quantities limited by executed exports; actual inventory exported below.
 for(let c of contracts)if(done.has(c.g)&&t<c.at+(cfg.contractTune?84:48))place(institution,c.g,'buy',c.n-exported[c.g],c.p);
 for(let g of goods){let target=maker.target[g],q=maker.depot[g],ref=prices[g]*100,m=x=>ref*Math.max(.5,Math.min(2,Math.exp(.4*(target-x)/Math.max(target,2))));for(let i=1;i<=Math.min(q,g==='Stellium'?2:4);i++)place(maker,g,'sell',1,Math.ceil(m(q-i+.5)*1.06));if(target>0)for(let i=1;i<=Math.min(4,Math.max(0,target*2-q));i++)place(maker,g,'buy',1,Math.floor(m(q+i-.5)*.94))}
 // Quant buys below reference, sells above; finite actual capital/stock. It uses only last actual trade observations.
 for(let g of goods){if(quant.depot[g])place(quant,g,'sell',Math.min(2,quant.depot[g]),Math.ceil(prices[g]*112));if(lastPrice[g]&&lastPrice[g]<prices[g]*90)place(quant,g,'buy',1,Math.floor(prices[g]*90))}
 // All agents submit orders on true depot stock or actual cash. Prioritize high-level bottleneck, sell when cash constrained.
 for(let a of A){let d=deficiencies(a);let sell=goods.filter(g=>a.depot[g]>0);sell.sort((x,y)=>prices[y]-prices[x]);for(let g of sell){let excess=Math.max(0,a.depot[g]-Math.max(0,d.req[g]-a.base[g]));if(a.cash<5000||a.policy==='miner'||a.policy==='trader')excess=Math.max(excess,Math.floor(Math.max(0,a.depot[g]-Math.max(0,d.target[g]-a.base[g]))/2));if(cfg.specialize && a.policy==='manufacturer' && recipe[g] && a.depot[g]>0)excess=Math.max(excess,Math.floor(a.depot[g]/2));if(cfg.contractTune&&active(g,t)&&['manufacturer','miner','trader'].includes(a.policy))excess=Math.max(excess,Math.min(4,Math.max(0,a.depot[g]-Math.max(0,d.target[g]-a.base[g]))));if(cfg.supplier&&a.policy==='manufacturer'&&['core','nav'].includes(g)&&a.cash<75000)excess=Math.max(excess,Math.min(1,a.depot[g]));if(excess>0)place(a,g,'sell',Math.min(excess,4),Math.floor(prices[g]*91))}
 let want=goods.filter(g=>d.need[g]>0);want.sort((x,y)=>{let rank=g=>d.target[g]>d.avail[g]?4:recipe[g]&&!a.fac[recipe[g].s]?3:1;return rank(y)-rank(x)||(cfg.supplier&&a.policy==='trader'?(Number(['core','nav'].includes(y))-Number(['core','nav'].includes(x))):0)||prices[x]-prices[y]});for(let g of want.slice(0,8)){if(a.cash<=2000)break;let need=Math.min(d.need[g],g==='Stellium'?2:4);place(a,g,'buy',need,Math.ceil(prices[g]*(d.target[g]>d.avail[g]?130:113)))}}
 match();for(let g of goods){if(institution.depot[g]){exported[g]+=institution.depot[g];institution.depot[g]=0}}
 }
 // per-good invariant: explicit initial/arrivals + recipe outputs = unmined + all buffers + embedded + WIP + exits + consumption + exports
 let accounted=zero();for(let d of deposits)add(accounted,d.stock);for(let a of A){add(accounted,a.base);add(accounted,a.depot);add(accounted,a.emb);for(let m of a.miners)add(accounted,m.hold);if(a.build)add(accounted,a.build.b);for(let f of Object.values(a.fac))if(f.job)add(accounted,f.job.inputs)}add(accounted,maker.depot);add(accounted,quant.depot);add(accounted,institution.depot);add(accounted,exit);add(accounted,consume);add(accounted,exported);
 let mismatches=goods.filter(g=>accounted[g]!==source[g]+mint[g]);let minStock=0;for(let a of A)minStock=Math.min(minStock,...Object.values(a.depot),...Object.values(a.base),a.cash);
 let rows=A.map(a=>({id:a.id,policy:a.policy,mods:a.projs.size,miners:a.miners.length,fac:Object.keys(a.fac).length,cash:Math.round(a.cash/100),batches:a.stats.batches,mined:a.stats.mined,salvage:a.stats.salvage,ordersBought:a.stats.buys,ordersSold:a.stats.sales,progress:Math.round(100*G.reduce((z,k)=>z+(a.projs.has(k)?1:Object.entries(projects[k]).reduce((y,[g,n])=>y+Math.min(n,a.base[g]+a.depot[g]),0)/sum(projects[k])),0)/3)}));
 return {seed,winner:winner?.policy??null,minutes:finalT/6,rows,tradeEvents,tradeVolume:sum(tradeVol),tradeVol,tradeMatrix,exports:sum(exported),born,missed,mismatches,minStock,cashConserved:sum(accounts.map(a=>a.cash))===cash0+totalCashInjected};
}

const recipe={
  "steel": {
    "i": {
      "Fe": 3,
      "C": 1
    },
    "o": 3,
    "s": "metal",
    "sec": 6
  },
  "wire": {
    "i": {
      "Cu": 2
    },
    "o": 4,
    "s": "metal",
    "sec": 5
  },
  "coolant": {
    "i": {
      "Ice": 2
    },
    "o": 3,
    "s": "chem",
    "sec": 6
  },
  "polymer": {
    "i": {
      "C": 2,
      "Si": 1
    },
    "o": 3,
    "s": "chem",
    "sec": 8
  },
  "wafer": {
    "i": {
      "Si": 2,
      "C": 1
    },
    "o": 3,
    "s": "elec",
    "sec": 9
  },
  "control": {
    "i": {
      "wire": 2,
      "wafer": 2,
      "polymer": 1
    },
    "o": 2,
    "s": "elec",
    "sec": 12
  },
  "truss": {
    "i": {
      "steel": 3,
      "polymer": 1
    },
    "o": 2,
    "s": "mech",
    "sec": 12
  },
  "motor": {
    "i": {
      "steel": 2,
      "wire": 2,
      "control": 1
    },
    "o": 2,
    "s": "mech",
    "sec": 15
  },
  "HX": {
    "i": {
      "steel": 3,
      "coolant": 2,
      "motor": 1
    },
    "o": 2,
    "s": "mech",
    "sec": 16
  },
  "battery": {
    "i": {
      "wire": 2,
      "polymer": 2,
      "wafer": 1,
      "coolant": 1
    },
    "o": 2,
    "s": "ade",
    "sec": 18
  },
  "radar": {
    "i": {
      "wire": 2,
      "wafer": 3,
      "control": 2,
      "motor": 1
    },
    "o": 2,
    "s": "ade",
    "sec": 20
  },
  "core": {
    "i": {
      "steel": 3,
      "control": 2,
      "HX": 2,
      "battery": 1,
      "Stellium": 1
    },
    "o": 1,
    "s": "sys",
    "sec": 30
  },
  "nav": {
    "i": {
      "radar": 2,
      "control": 2,
      "battery": 2,
      "Stellium": 1
    },
    "o": 1,
    "s": "sys",
    "sec": 35
  }
};
const project={
  "Energy": {
    "core": 3,
    "HX": 2,
    "battery": 2,
    "control": 2
  },
  "Manifold": {
    "truss": 6,
    "core": 1,
    "HX": 2,
    "motor": 3
  },
  "GNC": {
    "nav": 3,
    "radar": 2,
    "control": 3,
    "battery": 2
  }
};
const configs=[
  {
    "name": "supplierBaseline6",
    "n": 6,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true
    }
  },
  {
    "name": "supplier350",
    "n": 6,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true
    }
  },
  {
    "name": "supplier900",
    "n": 6,
    "cfg": {
      "cash": 900,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true
    }
  },
  {
    "name": "uniform",
    "n": 12,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true,
      "hot": false
    }
  },
  {
    "name": "hot2",
    "n": 12,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true,
      "hot": true,
      "hotTravel": 2
    }
  },
  {
    "name": "hot4",
    "n": 12,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true,
      "hot": true,
      "hotTravel": 4
    }
  },
  {
    "name": "hot6",
    "n": 12,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true,
      "hot": true,
      "hotTravel": 6
    }
  },
  {
    "name": "hot6OneKit",
    "n": 12,
    "cfg": {
      "cash": 350,
      "makerCash": 1200,
      "outer": 3.5,
      "arrInterval": 18,
      "arrSize": 40,
      "maxMiners": 3,
      "ticks": 540,
      "haul": 16,
      "baseCap": 240,
      "specialize": false,
      "expGrant": true,
      "makerCap": 300,
      "makerStock": 1.5,
      "travelSpread": 2,
      "extract": 3,
      "smartMine": true,
      "mapP": {
        "Fe": 63,
        "Cu": 46,
        "Si": 63,
        "Ice": 16,
        "C": 75,
        "Stellium": 8
      },
      "contractTune": true,
      "supplier": true,
      "hot": true,
      "hotTravel": 6,
      "oneKit": true
    }
  }
];
let out={};
for(let {name,n,cfg} of configs){
 const xs=[];for(let i=1;i<=n;i++) xs.push(simulate(i,cfg,recipe,project,i%5));
 const w=xs.filter(x=>x.winner); const q=(a,p)=>a.sort((x,y)=>x-y)[Math.floor((a.length-1)*p)]??null;
 const traderBuys=xs.reduce((a,x)=>a+Object.entries(x.tradeMatrix).filter(([k])=>k.includes('→trader:')&&['core','nav'].includes(k.split(':')[1])).reduce((a,[k,n])=>a+n,0),0);
 out[name]={summary:{n,wins:w.length,wins45:w.filter(x=>x.minutes<=45).length,medianFinish:q(w.map(x=>x.minutes),.5),medianTrade:q(xs.map(x=>x.tradeVolume),.5),medianExports:q(xs.map(x=>x.exports),.5),coreNav:xs.reduce((a,x)=>a+x.tradeVol.core+x.tradeVol.nav,0),traderBuys,ledger:xs.every(x=>x.cashConserved&&!x.mismatches.length&&x.minStock>=0),winning:w.reduce((a,x)=>(a[x.winner]=(a[x.winner]||0)+1,a),{})},trials:xs};
}
console.log(JSON.stringify(out,null,2));if(Object.values(out).some(x=>!x.summary.ledger))process.exitCode=1;
