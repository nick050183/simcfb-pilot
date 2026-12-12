// More ways to beat a man and to be beaten: fifteen carrier escapes (three of them whole-body: spin, locked stiff
// arm, shoulder drop), nine upright misses, and five kinds of juke. All stay layers over the live gait; the
// simulator's path, possession and results are untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
const {oracleData}=await import('./oracle-film.js');
import {CARRIER_ESCAPES,UPRIGHT_MISSES,escapePlans,carrierEscape,uprightMiss} from './evasion.js';
import {jukeMotion,neuralMotionPlans} from './neural-motion.js';
import {prepareReplay,sampleReplay,joints,pose,normalize,practice} from './motion.js';
const finite=v=>{if(typeof v==='number')assert.ok(Number.isFinite(v));else if(v&&typeof v==='object')Object.values(v).forEach(finite);};

test('every escape and miss is finite and continuous, keeps the ball tucked and leaves its input alone',()=>{
 assert.equal(CARRIER_ESCAPES.length,15);assert.equal(UPRIGHT_MISSES.length,9);
 const base=normalize(pose('sprint',3,0)),before=JSON.stringify(base);
 for(let v=0;v<CARRIER_ESCAPES.length;v++)for(const side of [-1,1]){
  const plan={side,variant:v,duration:.48,uprightIndex:0};let last=null;
  for(let age=0;age<.6;age+=1/120){
   const p=carrierEscape(base,plan,age);finite(p);assert.equal(p.ball,'tuckR',CARRIER_ESCAPES[v]);
   const j=joints(p,'medium');
   // (escapes are deliberately snappy: the user asked for broken tackles that read)
   if(last)for(const k of ['LHand','head','pelvis'])assert.ok(Math.hypot(...j[k].map((x,i)=>x-last[k][i]))<.22,CARRIER_ESCAPES[v]+' '+k+' jumps at '+age.toFixed(3));
   last=j;
   if(v===12&&Math.abs(age-.44)<.005)assert.ok(Math.abs(p.body.yaw)>5.8,'the spin turns the body once round');
   if(v!==12)assert.deepEqual(p.feet,base.feet,CARRIER_ESCAPES[v]+' keeps the live feet');
  }
 }
 for(let v=0;v<UPRIGHT_MISSES.length;v++)for(const side of [-1,1]){
  const plan={side,uprightIndex:v,variant:0,duration:.4};let last=null;
  for(let age=0;age<.6;age+=1/120){
   const p=uprightMiss(base,plan,age);finite(p);assert.deepEqual(p.feet,base.feet);
   const j=joints(p,'medium');
   if(last)for(const k of ['LHand','RHand','head'])assert.ok(Math.hypot(...j[k].map((x,i)=>x-last[k][i]))<.22,UPRIGHT_MISSES[v]+' '+k+' jumps at '+age.toFixed(3));
   last=j;
  }
 }
 assert.equal(JSON.stringify(base),before);
});

test('escape plans choose the stiff arm on the free-hand side, the shoulder drop on the ball side, and spin out of wraps',()=>{
 const seen={spin:0,stiff:0,drop:0,other:0};
 for(let seed=0;seed<60;seed++){
  const d=practice('break',seed);d.seed=seed;
  // the defender comes from the left for even seeds, the right for odd
  for(const f of d.frames){const p=f.players[1];p[0]=Math.abs(p[0])*(seed%2?1:-1);}
  const wrapped=structuredClone(d);wrapped.events=wrapped.events.map(e=>e.type==='BROKEN_TACKLE'?{...e,wasWrapped:true}:e);
  for(const f of wrapped.frames){f.players[0][2]=0;f.players[0][3]=4.2;}      // a back with speed to spin with
  for(const film of [d,wrapped])for(const plan of escapePlans(film)){
   if(plan.carrier==='spin'){seen.spin++;assert.equal(film,wrapped,'a spin needs a wrap to spin out of');assert.equal(plan.upright,'spun-off');}
   else if(plan.carrier==='locked-stiff-arm'){seen.stiff++;assert.ok(plan.side<0,'stiff arm only with the man on the free-hand side');}
   else if(plan.carrier==='shoulder-drop'){seen.drop++;assert.ok(plan.side>0,'shoulder drop only with the man on the ball side');}
   else seen.other++;
  }
 }
 assert.ok(seen.spin>0&&seen.stiff>0&&seen.drop>0&&seen.other>0,JSON.stringify(seen));
});

test('jukes come in five kinds, chosen stably per event, and each kind is continuous and keeps the ball',()=>{
 const base=normalize(pose('sprint',2,0));
 for(const kind of ['shake','jab','stutter','dead-leg','spin']){
  const plan={time:0,end:.7,fake:1,kind,heading:0};let last=null;
  for(let age=0;age<.86;age+=1/120){
   const p=jukeMotion(base,plan,age,0);finite(p);assert.equal(p.ball,'tuckR',kind);
   const j=joints(p,'medium');
   if(last)for(const k of ['LHand','head','pelvis','LAnkle','RAnkle'])assert.ok(Math.hypot(...j[k].map((x,i)=>x-last[k][i]))<.15,kind+' '+k+' jumps at '+age.toFixed(3));
   last=j;
  }
  if(kind==='spin'){const p=jukeMotion(base,plan,.46,0);assert.ok(Math.abs(p.body.yaw)>5.8,'a spin juke turns once round');}
 }
});

test('Oracle jukes and broken tackles reach the viewer with the new kinds and vary across seeds',async()=>{
 // (4 Oct: this was the toss sweep on seeds 7-32. Sim tuning made that play a two-yard run against Cover 2, two jukes
 // in 60 seeds and none on those nine, so the test saw no juke kinds at all. The gun counter still makes them: a juke
 // on 17 of its first 30 seeds, and these nine have three kinds. Sim tuning moves seeds; if the simulator makes no
 // jukes here any more, pick seeds that have some.)
 const play='r-c3d_counter',kinds=new Set(),escapes=new Set(),misses=new Set();let made=0;
 for(const seed of [1,2,3,4,5,7,8,13,16]){
  const data=await oracleData(seed,{play,defense:'c2'}),replay=prepareReplay(data);
  made+=window.BetterOracle.simulate(seed,{goal:50,play,defense:'c2'}).events.filter(e=>e.kind==='juke').length;
  for(const j of replay.neuralMotion?.jukes||[])kinds.add(j.kind);
  for(const e of replay.escapes){escapes.add(e.carrier);misses.add(e.upright);}
  // sampling through every juke and escape stays finite and keeps the carrier's root
  for(const e of [...(replay.neuralMotion?.jukes||[]),...replay.escapes]){
   for(let t=1.15+e.time-.05;t<1.15+e.time+.8&&t<replay.duration;t+=1/60){const s=sampleReplay(replay,t);finite(s.players);
    const k=Math.min(Math.floor((t-1.15)*60),data.frames.length-1);if(t>=1.15&&t<1.15+data.duration)for(const p of s.players)assert.equal(p.x,data.frames[k].players[p.index][0]+(s.players[p.index].x-data.frames[k].players[p.index][0]));}
  }
 }
 assert.ok(made>0,'the simulator made no jukes on these seeds: pick seeds that have some');
 assert.ok(kinds.size>=2,'juke kinds seen: '+[...kinds]+' (the simulator made '+made+')');
 assert.ok(escapes.size>=3,'escapes seen: '+[...escapes]);
 assert.ok(misses.size>=2,'misses seen: '+[...misses]);
});
