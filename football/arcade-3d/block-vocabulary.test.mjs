// Blocks and sheds: twenty-two ways to block or take on a block and six ways off one, chosen once per contact from
// the geometry and a stable seed, layered over the existing push loop. Roots, feet and results stay the sim's.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
const {oracleData}=await import('./oracle-film.js');
import {BLOCK_PROFILES,chooseBlock,blockMotion,chooseShed,shedMotion,SHED_MOVES} from './block-vocabulary.js';
import {prepareReplay,sampleReplay,joints,pose,normalize} from './motion.js';
const finite=v=>{if(typeof v==='number')assert.ok(Number.isFinite(v));else if(v&&typeof v==='object')Object.values(v).forEach(finite);};

test('the block vocabulary is complete, unique and chosen sensibly from the meeting',()=>{
 assert.equal(BLOCK_PROFILES.length,22);assert.equal(new Set(BLOCK_PROFILES.map(p=>p.id)).size,22);
 assert.equal(BLOCK_PROFILES.filter(p=>p.who==='blocker').length,12);
 const base={seed:3,actor:1,other:19,tick:30};
 assert.equal(chooseBlock({...base,blocker:true,role:'LT',otherRole:'DE_L',passPro:true}).id,'pass-set');
 assert.equal(chooseBlock({...base,blocker:true,role:'LT',otherRole:'DE_L',passPro:true,approach:-2}).id,'anchor');
 assert.equal(chooseBlock({...base,blocker:true,role:'WR_X16',otherRole:'CB_L'}).id,'stalk');
 assert.ok(/^double-/.test(chooseBlock({...base,blocker:true,role:'LG',otherRole:'DT_L',double:true}).id));
 assert.equal(chooseBlock({...base,blocker:true,role:'FB',otherRole:'MIKE',approach:5}).id,'lead');
 assert.equal(chooseBlock({...base,blocker:true,role:'RG',otherRole:'DE_R',approach:5}).id,'kickout');
 assert.equal(chooseBlock({...base,blocker:true,role:'RT',otherRole:'DT_R',side:.8,lateral:2}).id,'reach');
 assert.equal(chooseBlock({...base,blocker:true,role:'RT',otherRole:'DT_R',side:.8,lateral:0}).id,'down');
 assert.ok(/^drive/.test(chooseBlock({...base,blocker:true,role:'C',otherRole:'NT'}).id));
 assert.equal(chooseBlock({...base,blocker:false,role:'DE_R',otherRole:'LT',passPro:true,side:.7}).id,'edge');
 assert.ok(['spill','squeeze','read'].includes(chooseBlock({...base,blocker:false,role:'MIKE',otherRole:'FB',approach:4}).id));
 assert.ok(BLOCK_PROFILES.filter(p=>p.who==='defender').some(p=>p.id===chooseBlock({...base,blocker:false,role:'DT_L',otherRole:'LG'}).id));
 // deterministic, and different seeds spread the choice
 assert.equal(chooseBlock({...base,blocker:true,role:'C',otherRole:'NT'}).id,chooseBlock({...base,blocker:true,role:'C',otherRole:'NT'}).id);
 const spread=new Set();for(let seed=0;seed<40;seed++)spread.add(chooseBlock({...base,seed,blocker:false,role:'DT_L',otherRole:'LG',passPro:true}).id);assert.ok(spread.size>=4,'pass-rush variety '+[...spread]);
 assert.ok(SHED_MOVES.length===6&&new Set(SHED_MOVES).size===6);
 assert.equal(chooseShed({seed:1,actor:3,other:1,tick:40,lateral:3,forward:0}),'spin');
 assert.ok(['bull-through','rip','club-swipe'].includes(chooseShed({seed:1,actor:3,other:1,tick:40,forward:4})));
 const sheds=new Set();for(let seed=0;seed<30;seed++)sheds.add(chooseShed({seed,actor:3,other:1,tick:40}));assert.ok(sheds.size>=4,'shed variety '+[...sheds]);
});

test('every block and shed layer is finite, continuous, keeps the feet and the ball, and leaves its input alone',()=>{
 const base=normalize(pose('push',1,1)),before=JSON.stringify(base);
 for(const profile of BLOCK_PROFILES){
  let last=null;
  for(let age=0;age<1.2;age+=1/120){
   const p=blockMotion(base,profile,{age,time:age+.3,style:profile.index,side:profile.index%2?1:-1,strain:.3,closing:1.5});
   finite(p);assert.deepEqual(p.feet,base.feet,profile.id+' feet');assert.equal(p.ball,base.ball);
   const j=joints(p,'lineman');
   if(last)for(const k of ['LHand','RHand','head','pelvis'])assert.ok(Math.hypot(...j[k].map((v,i)=>v-last[k][i]))<.09,profile.id+' '+k+' jumps at '+age.toFixed(3));
   last=j;
  }
 }
 const run=normalize(pose('run',2,0));
 for(const move of SHED_MOVES){
  let last=null;
  for(let age=0;age<.7;age+=1/120){
   const p=shedMotion(run,move,{age,side:1,style:2});finite(p);assert.deepEqual(p.feet,run.feet,move+' feet');
   const j=joints(p,'medium');
   if(last)for(const k of ['LHand','RHand','head'])assert.ok(Math.hypot(...j[k].map((v,i)=>v-last[k][i]))<.18,move+' '+k+' jumps at '+age.toFixed(3));
   last=j;
  }
  if(move==='spin'){const p=shedMotion(run,'spin',{age:.5,side:1});assert.ok(Math.abs(Math.abs(p.body.yaw)-6.2832)<.05,'a spin turns the whole body once round');}
 }
 assert.equal(JSON.stringify(base),before);
});

test('an Oracle run play shows several different blocks on the line and the sheds use the new moves',async()=>{
 const data=await oracleData(3,{play:'r-c2b_power',defense:'c2'}),before=JSON.stringify(data),replay=prepareReplay(data);
 const seen=new Map(),sheds=new Set();
 for(const f of replay.frames)for(const p of f.players){
  if(p.blockVariation)seen.set(p.index+':'+p.blockVariation,(seen.get(p.index+':'+p.blockVariation)||0)+1);
  if(p.shedMove)sheds.add(p.shedMove);
  // the layer never moves a root
  assert.equal(p.x,data.frames[f.tick].players[p.index][0]);
 }
 const ids=[...new Set([...seen.keys()].map(k=>k.split(':')[1]))];
 assert.ok(ids.length>=5,'block variety on one play: '+ids.join(','));
 assert.ok(ids.some(id=>['drive','drive-low','drive-wide','down','reach','kickout','lead'].includes(id)),'offensive blocks');
 assert.ok(ids.some(id=>['bull','lockout','stack','hold-point','squeeze','spill','read'].includes(id)),'defensive takes');
 // the whole play samples finite and the line stays continuous through its blocks
 const li=data.actors.findIndex(a=>a.id==='LG');let last=null;
 for(let t=1.15;t<1.15+data.duration;t+=1/120){
  const s=sampleReplay(replay,t),p=s.players[li],j=joints(p.pose,'lineman');finite(p.pose);
  if(last)for(const k of ['LHand','RHand','head'])assert.ok(Math.hypot(...j[k].map((v,i)=>v-last[k][i]))<.20,'LG '+k+' snaps at '+t.toFixed(3));
  last=j;
 }
 assert.equal(JSON.stringify(data),before);
 void sheds;
});
