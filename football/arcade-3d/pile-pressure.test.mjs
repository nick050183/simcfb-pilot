import test from 'node:test';import assert from 'node:assert/strict';
import {prepareReplay,sampleReplay,practice,joints,buildFor,pose,blendPose} from './motion.js';
import {pressureGroup} from './pile-pressure.js';import {PILE_STUDIES} from './pile-studies.js';
import {gaitFor,plantLocomotion} from './locomotion.js';
const finite=x=>{if(typeof x==='number')assert.ok(Number.isFinite(x));else if(x&&typeof x==='object')Object.values(x).forEach(finite);};
const player=(x,y)=>[x,y,0,.2,0,-1,1,0,0,0];
const wall=()=>({tick:60,owner:0,flight:false,players:[player(0,0),player(-.25,.75),player(.25,1.25),player(7,7)],contacts:[[1,2,0]]});
const actors=[{team:'offense'},{team:'offense'},{team:'defense'},{team:'defense'}];
const studies=PILE_STUDIES.map(([id])=>prepareReplay(practice('pile:'+id,10)));

test('a runner loads an active blocking wall before a wrap, but free proximity does not invent a pile',()=>{
 const raw=wall(),copy=JSON.stringify(raw),g=pressureGroup(raw,actors);assert.equal(g.count,3);assert.equal(g.members.get(0),'carrier');assert.equal(g.targets.get(0),1);assert.ok(!g.members.has(3));assert.equal(JSON.stringify(raw),copy);
 for(const change of [r=>r.contacts=[],r=>r.flight=true,r=>r.owner=-1,r=>r.tick=0,r=>r.players[0][3]=4.5,r=>r.players[1][8]=3,r=>r.players[1][9]=3,r=>r.contacts=[[1,2,2]]]){const r=wall();change(r);assert.equal(pressureGroup(r,actors),null);}
});
test('pre-wrap traffic lowers the carrier pads, protects the ball and retains real engagement authority',()=>{
 const data=practice('pile:3-hold',10);data.events=[];data.frames=data.frames.map(f=>({...wall(),tick:f.tick,ball:[0,0,1],players:wall().players.slice(0,3)}));data.actors=actors.slice(0,3).map((a,i)=>({...a,id:['RB','LG','DT_L'][i]}));
 const r=prepareReplay(data),p=r.frames[90].players[0];assert.ok(p.pileBearing);assert.equal(p.engaged,false);assert.ok(p.pose.lean>.70);assert.equal(p.pose.ball,'tuckR');assert.deepEqual([p.x,p.y,p.vx,p.vy],data.frames[90].players[0].slice(0,4));
});
test('3, 5, 8 and 11 player studies keep roots, possession, outcomes and inputs intact with reproducible seeks',()=>{
 for(const r of studies){const d=r.data,before=JSON.stringify(d);assert.ok(r.frames.some(f=>f.players.filter(p=>p.pileBearing).length===d.actors.length),d.id);
  for(let k=0;k<r.frames.length;k+=11){const f=r.frames[k];assert.equal(f.owner,d.frames[k].owner);for(const p of f.players)assert.deepEqual([p.x,p.y,p.vx,p.vy],d.frames[k].players[p.index].slice(0,4));}
  const times=[.6,2.8,4.0,d.duration+1.15+.3,d.duration+1.15+1.7,d.duration+1.15+3.3],samples=times.map(t=>sampleReplay(r,t));
  for(let i=times.length-1;i>=0;i--){assert.deepEqual(sampleReplay(r,times[i]),samples[i]);for(const p of samples[i].players)finite(joints(p.pose,buildFor(d.actors[p.index].id)));}
  assert.equal(JSON.stringify(d),before);
 }
});
test('support grips attach locally and stationary load still works the feet at independent phases',()=>{
 const r=studies[3],f=r.frames[220];for(const p of f.players){if(p.pile?.target===undefined)continue;const q=f.players[p.pile.target];assert.ok(Math.hypot(q.x-p.x,q.y-p.y)<1.45);}
 const held=studies[0];for(const i of [0,1,2]){const z=held.frames.slice(160,220).map(f=>Math.max(f.players[i].pose.feet.L[2],f.players[i].pose.feet.R[2]));assert.ok(Math.max(...z)-Math.min(...z)>.015,'loaded feet keep working');}
 assert.notDeepEqual(held.frames[202].players[1].pose.feet,held.frames[202].players[2].pose.feet);
});
test('the runner escapes the pressure group without a lasting hand lock or false knockdown',()=>{
 const r=studies[4],f=r.frames[280],p=f.players[0];assert.equal(p.pileBearing,false);assert.ok(!p.pile||p.pile.weight<.01);assert.equal(p.engaged,false);assert.ok(['sprint','run'].includes(p.name));assert.ok(p.speed>4);assert.equal(r.pileFinish,null);assert.ok(!r.end||r.end.type!=='TACKLED');assert.ok(f.players.every(p=>!p.engaged));
});
test('pile collapse supports its upper bodies and only grounds the actual tackle participants',()=>{
 for(const r of [studies[1],studies[2],studies[3]]){const plans=r.pileFinish.plans;assert.deepEqual(new Set(plans.keys()),new Set([r.end.actor,...r.end.participants]));
  const s=sampleReplay(r,1.15+r.data.duration+.95);for(const [id,plan]of plans){const p=s.players[id],j=joints(p.pose,buildFor(r.data.actors[id].id));const support=Math.min(...(plan.role==='carrier'?['pelvis','chest','LShoulder','RShoulder','LElbow','RElbow','LKnee','RKnee','LAnkle','RAnkle']:['LKnee','RKnee','LAnkle','RAnkle']).map(k=>j[k][2]));assert.ok(support<.16,'no floating upper pile body');assert.ok(support>=-.005,'no knee driven through turf');if(plan.role==='kneel'||plan.role==='across')assert.equal(p.name,'kneel');}
  for(const p of s.players)if(!plans.has(p.index))assert.ok(!['down','falling','kneel'].includes(p.name));
  const carrier=plans.get(r.end.actor);assert.ok([...plans].filter(([i])=>i!==r.end.actor).every(([,p])=>p.recover<carrier.recover));
 }
});
test('live clearance remains inside the planted stance and keeps held ball secure',()=>{
 for(const r of studies.slice(0,4))for(const time of [3.9,4.25,4.8]){const s=sampleReplay(r,time),k=Math.floor((time-1.15)*60),u=(time-1.15)*60-k;
  for(const p of s.players){if(p.pileShift)assert.ok(Math.hypot(...p.pileShift)<=.160001);assert.deepEqual(p.pose.feet,blendPose(r.frames[k].players[p.index].pose,r.frames[k+1].players[p.index].pose,u).feet);if(p.owner){assert.equal(p.pose.ball,'tuckR');assert.ok(joints(p.pose,'medium').ball);}}
 }
});
test('a braking boot lands from its current swing location instead of the old future target',()=>{
 const memory={},g=gaitFor(5),base=pose('run');let previous=base;
 for(let k=0;k<20;k++){const phase=.33+k*.008;previous=plantLocomotion(base,memory,{x:0,y:k*.05,heading:Math.PI,vx:0,vy:3,phase,gait:g,width:1,height:1.3,previous});}
 const from=[...memory.running.feet.L.point];const z=memory.running.feet.L.z;
 plantLocomotion(base,memory,{x:0,y:.95,heading:Math.PI,vx:0,vy:.8,phase:.49,gait:gaitFor(.8),width:1,height:1.3,previous});
 assert.ok(Math.hypot(...memory.running.feet.L.point.map((v,k)=>v-from[k]))<.03);assert.ok(Math.abs(memory.running.feet.L.z-z)<.10);
});
