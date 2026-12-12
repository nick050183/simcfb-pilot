// Angular motion: a defender keeps his eyes on the ball and backpedals, shuffles, crossover-runs or flips his
// hips and runs, depending on where he is going relative to where he is looking. Positions, velocities and
// results stay the simulator's; only facing and the gait shape are decided here.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
const {oracleData}=await import('./oracle-film.js');
import {chooseGait,blendShape,GAIT_MODES,GAIT_SHAPES} from './angular.js';
import {gaitFor,locomotionPose,plantLocomotion} from './locomotion.js';
import {prepareReplay,sampleReplay,joints,normalize,pose} from './motion.js';
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const DEG=Math.PI/180;
const finite=v=>{if(typeof v==='number')assert.ok(Number.isFinite(v));else if(v&&typeof v==='object')Object.values(v).forEach(finite);};

test('the gait follows the angle between the eyes and the travel, with hysteresis and no flicker',()=>{
 const m={};const run=(angle,speed,frames=20)=>{let out;for(let k=0;k<frames;k++)out=chooseGait(m,{heading:0,watch:0,vx:Math.sin(angle)*speed,vy:-Math.cos(angle)*speed});return out;};
 assert.equal(run(0,5).mode,'run');
 assert.equal(run(90*DEG,1.8).mode,'shuffle');
 assert.equal(run(90*DEG,4).mode,'crossover');
 assert.equal(run(170*DEG,2).mode,'backpedal');
 assert.equal(run(170*DEG,5).mode,'turn');
 // the facing: eyes on the ball while shuffling, pedalling or crossing over; along the travel when running or turned
 assert.ok(Math.abs(delta(run(170*DEG,2).facing,0))<1e-9,'backpedal faces the ball');
 assert.ok(Math.abs(delta(run(170*DEG,5).facing,170*DEG))<1e-9,'turned, he faces where he runs');
 assert.ok(Math.abs(delta(run(90*DEG,1.8).facing,0))<1e-9,'shuffle faces the ball');
 // hysteresis: a speed just under the band does not drop a crossover back to a shuffle, and a single noisy frame does nothing
 run(90*DEG,4);assert.equal(run(90*DEG,2.4).mode,'crossover');assert.equal(run(90*DEG,1.9).mode,'shuffle');
 const steady=run(0,5);chooseGait(m,{heading:0,watch:0,vx:0,vy:4});assert.equal(chooseGait(m,{heading:0,watch:0,vx:0,vy:-5}).mode,steady.mode,'one backward sample does not flip the gait');
 // weights are smooth, positive and sum to one
 run(170*DEG,2,3);const w=m.angular.weights;assert.ok(Math.abs(GAIT_MODES.reduce((n,k)=>n+w[k],0)-1)<1e-6);assert.ok(w.backpedal>0&&w.backpedal<1&&w.run>0,'mid-fade');
});

test('the head turns toward the ball within the neck, and over the shoulder when he has turned to run',()=>{
 const m={};
 let g;for(let k=0;k<30;k++)g=chooseGait(m,{heading:0,watch:50*DEG,vx:0,vy:-3});
 assert.ok(Math.abs(g.look+50*DEG)<1e-6,'looks at the ball (rig yaw: + looks left, the ball is to his right)');
 for(let k=0;k<30;k++)g=chooseGait(m,{heading:0,watch:160*DEG,vx:0,vy:-6});
 assert.equal(g.mode,'turn');assert.ok(Math.abs(g.look)>.4&&Math.abs(g.look)<=1.25,'turned and looking back over a shoulder: '+g.look);
 for(let k=0;k<30;k++)g=chooseGait(m,{heading:0,watch:179*DEG,vx:0,vy:-6});
 assert.ok(Math.abs(g.look)>=1.2,'with the ball straight behind him he still looks back over a shoulder');
 const off=chooseGait({},{heading:0,watch:1,vx:0,vy:-3,eyes:false});assert.equal(off.mode,'run');assert.equal(off.look,0);
});

test('every gait shape plants its boots, keeps the hips square or open as it should, and stays deterministic',()=>{
 for(const mode of GAIT_MODES){
  const weights=Object.fromEntries(GAIT_MODES.map(k=>[k,k===mode?1:0])),shape=blendShape(weights);
  const angle=mode==='shuffle'||mode==='crossover'?90*DEG:mode==='backpedal'?175*DEG:0,speed=mode==='shuffle'?1.8:mode==='backpedal'?2.2:4.5;
  const vx=Math.sin(angle)*speed,vy=-Math.cos(angle)*speed,gait=gaitFor(speed,'medium',1,false,shape),memory={},width=1,height=1.3;
  let phase=.2,previous=pose('stand'),x=0,y=0,plants=0,crossings=0,last=null,maxJump=0;
  const yaws=[];
  for(let tick=0;tick<240;tick++){
   phase+=gait.cadence/60;x+=vx/60;y+=vy/60;
   const base=normalize(locomotionPose(phase,gait,1,false,shape));
   const p=plantLocomotion(base,memory,{x,y,heading:0,vx,vy,phase,gait,width,height,previous,hz:60,style:1,shape});
   finite(p);previous=p;yaws.push(p.lower.yaw);
   // a boot on the turf holds its world spot
   for(const side of ['L','R']){const f=memory.running.feet[side];if(f.mode==='stance'){if(last&&last[side]&&last[side].mode==='stance')assert.ok(Math.hypot(f.point[0]-last[side].point[0],f.point[1]-last[side].point[1])<.02,mode+' planted boot slides');else plants++;}}
   last={L:{...memory.running.feet.L,point:[...memory.running.feet.L.point]},R:{...memory.running.feet.R,point:[...memory.running.feet.R.point]}};
   if(p.feet.L[0]>p.feet.R[0])crossings++;
   const j=joints(p,'medium');if(tick>2){const jump=Math.hypot(...j.LHand.map((v,k)=>v-maxJump.LHand?.[k]||0));}maxJump=j;
  }
  assert.ok(plants>=6,mode+' plants its boots: '+plants);
  const yaw=Math.abs(yaws.slice(60).reduce((n,v)=>n+v,0)/(yaws.length-60));
  if(mode==='shuffle')assert.ok(yaw<.35&&crossings<=8,'a shuffle keeps the hips square and (all but momentarily) never crosses the feet: '+yaw+' '+crossings);
  if(mode==='backpedal')assert.ok(yaw<.20,'a backpedal keeps the hips square: '+yaw);
  if(mode==='crossover')assert.ok(yaw>.75,'a crossover opens the hips toward the travel: '+yaw);
  // determinism: the same inputs give the same pose
  const again={};let q;let phase2=.2,prev2=pose('stand'),x2=0,y2=0;
  for(let tick=0;tick<60;tick++){phase2+=gait.cadence/60;x2+=vx/60;y2+=vy/60;q=plantLocomotion(normalize(locomotionPose(phase2,gait,1,false,shape)),again,{x:x2,y:y2,heading:0,vx,vy,phase:phase2,gait,width,height,previous:prev2,hz:60,style:1,shape});prev2=q;}
  const again2={};let q2;phase2=.2;prev2=pose('stand');x2=0;y2=0;
  for(let tick=0;tick<60;tick++){phase2+=gait.cadence/60;x2+=vx/60;y2+=vy/60;q2=plantLocomotion(normalize(locomotionPose(phase2,gait,1,false,shape)),again2,{x:x2,y:y2,heading:0,vx,vy,phase:phase2,gait,width,height,previous:prev2,hz:60,style:1,shape});prev2=q2;}
  assert.deepEqual(q,q2);
 }
 // a backpedal lands its boots behind the hip, a shuffle beside it
 for(const [mode,check] of [['backpedal',f=>f[1]<-.05],['shuffle',f=>Math.abs(f[0])>.15]]){
  const weights=Object.fromEntries(GAIT_MODES.map(k=>[k,k===mode?1:0])),shape=blendShape(weights),speed=2,angle=mode==='backpedal'?178*DEG:90*DEG;
  const vx=Math.sin(angle)*speed,vy=-Math.cos(angle)*speed,gait=gaitFor(speed,'medium',1,false,shape),memory={};let phase=.2,previous=pose('stand'),x=0,y=0,hits=0,n=0;
  for(let tick=0;tick<240;tick++){phase+=gait.cadence/60;x+=vx/60;y+=vy/60;const p=plantLocomotion(normalize(locomotionPose(phase,gait,1,false,shape)),memory,{x,y,heading:0,vx,vy,phase,gait,width:1,height:1.3,previous,hz:60,style:1,shape});previous=p;if(tick>60){n++;if(check(p.feet.L)||check(p.feet.R))hits++;}}
  assert.ok(hits/n>.55,mode+' foot placement '+hits+'/'+n);
 }
});

test('on an Oracle pass play the secondary keeps its eyes on the ball before the throw and never fakes a root',async()=>{
 const data=await oracleData(9,{play:'p-c4w_four_verticals',defense:'c2'}),before=JSON.stringify(data),replay=prepareReplay(data);
 const thrown=data.events.find(e=>e.type==='THROW');assert.ok(thrown);
 const ids=data.actors.map((a,i)=>/^(S_|CB_)/.test(a.id)?i:-1).filter(i=>i>=0);assert.ok(ids.length>=3);
 let watched=0,moving=0,modes={};
 for(let tick=8;tick<thrown.tick;tick++){
  const f=replay.frames[tick],raw=data.frames[tick];
  for(const i of ids){
   const p=f.players[i],speed=Math.hypot(p.vx,p.vy);if(speed<1||p.engaged||p.recovery)continue;
   moving++;modes[p.gaitMode]=(modes[p.gaitMode]||0)+1;
   const toBall=Math.atan2(raw.ball[0]-p.x,-(raw.ball[1]-p.y)),faceErr=Math.abs(delta(p.heading,toBall)),headYaw=p.pose.head[1]+p.pose.twist;
   // the ball is either in front of his chest or inside the turn of his head
   if(faceErr<70*DEG||Math.abs(delta(p.heading-headYaw,toBall))<80*DEG||p.gaitMode==='turn')watched++;
   assert.equal(p.x,raw.players[i][0]);assert.equal(p.y,raw.players[i][1]);
  }
 }
 assert.ok(moving>80,'enough moving frames: '+moving);
 assert.ok(watched/moving>.85,'eyes on the ball '+watched+'/'+moving+' '+JSON.stringify(modes));
 assert.ok((modes.backpedal||0)+(modes.shuffle||0)+(modes.crossover||0)+(modes.turn||0)>moving*.25,'not everyone simply runs: '+JSON.stringify(modes));
 // continuity: no joint of any defender jumps between 120 Hz samples through the drop and the throw
 const world=(p,j)=>['head','pelvis','LHand','RHand','LAnkle','RAnkle'].map(k=>{const v=j[k],c=Math.cos(p.heading),s=Math.sin(p.heading);return [p.x+.91*(c*v[0]+s*v[1]),p.y+.91*(s*v[0]-c*v[1]),v[2]*.82];});
 let prev=null;
 for(let t=1.15+.1;t<1.15+thrown.tick/data.hz+.5;t+=1/120){
  const s=sampleReplay(replay,t),cur=ids.map(i=>world(s.players[i],joints(s.players[i].pose,'lean')));
  if(prev)cur.forEach((pts,a)=>pts.forEach((v,k)=>assert.ok(Math.hypot(...v.map((x,q)=>x-prev[a][k][q]))<.20,'defender '+data.actors[ids[a]].id+' joint '+k+' snaps at '+t.toFixed(3))));
  prev=cur;
 }
 assert.equal(JSON.stringify(data),before);
});
