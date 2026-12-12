// The trailing wrap (a tackler past arm's reach dives at the hips and is dragged) and the cuts read off the path.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window=globalThis;
const {oracleData}=await import('./oracle-film.js');
import {stretchedWrap,draggingCarrier,TAKEDOWNS,chooseTakedown,takedownLoad,takedownRest} from './tackle-motion.js';
import {cutPlans,cutMotion,cutWeight,CUT_KINDS} from './cuts.js';
import {prepareReplay,sampleReplay,joints,pose,normalize,practice} from './motion.js';
const finite=v=>{if(typeof v==='number')assert.ok(Number.isFinite(v));else if(v&&typeof v==='object')Object.values(v).forEach(finite);};

test('a tackler wrapped on a runner a yard and a half ahead dives low at the hips instead of reaching upright',()=>{
 const d=practice('wrap',5);
 // stretch the carrier away from the tackler after contact while the wrap link stays
 for(const f of d.frames){if(f.contacts.length){const p=f.players[0],q=f.players[1];const gap=1.45;q[0]=p[0];q[1]=p[1]-gap;q[2]=p[2];q[3]=p[3];}}
 const r=prepareReplay(d),contact=d.frames.findIndex(f=>f.contacts.length),t=contact+40,tackler=r.frames[t].players[1],carrier=r.frames[t].players[0];
 assert.ok(tackler.stretch>.6,'stretched: '+tackler.stretch);
 const j=joints(tackler.pose,'medium');
 assert.ok(j.pelvis[2]<.80,'hips low: '+j.pelvis[2].toFixed(2));
 assert.ok(j.head[1]>j.pelvis[1]+.55,'horizontal, head well ahead of the hips');
 assert.ok(j.LHand[1]>j.pelvis[1]+.6&&j.RHand[1]>j.pelvis[1]+.6,'hands reaching ahead low');
 assert.ok(j.LHand[2]<.95&&j.RHand[2]<.95,'at the hips, not the chest');
 assert.ok(tackler.pose.feet.L[1]<-.25&&tackler.pose.feet.R[1]<-.2,'feet dragging behind');
 assert.equal(tackler.x,d.frames[t].players[1][0]);assert.equal(carrier.x,d.frames[t].players[0][0]);
 // the layer fades in and out and never jumps
 let last=null;
 for(let k=contact;k<contact+45;k++){const p=r.frames[k].players[1],jj=joints(p.pose,'medium');if(last)for(const key of ['head','LHand','RHand','LAnkle'])assert.ok(Math.hypot(...jj[key].map((v,q)=>v-last[key][q]))<.16,key+' jumps at frame '+k);last=jj;}
 const base=normalize(pose('wrap',0,0)),before=JSON.stringify(base);
 for(let s=0;s<=1;s+=.1){finite(stretchedWrap(base,s,{side:1,style:1,age:.3}));finite(draggingCarrier(normalize(pose('drive',1)),s));}
 assert.deepEqual(stretchedWrap(base,0,{}),base);assert.equal(JSON.stringify(base),before);
});

test('cuts are read off the path with a plant at the sharpest moment, and never inside contact',()=>{
 // a synthetic runner: straight, then a 75 degree plant cut, then straight
 const hz=60,frames=[];let x=0,y=-10;
 for(let k=0;k<=240;k++){const t=k/hz,theta=t<1.2?0:t<1.4?(t-1.2)/.2*75*Math.PI/180:75*Math.PI/180,vx=Math.sin(theta)*5,vy=-Math.cos(theta)*5;x+=vx/hz;y+=vy/hz;frames.push({tick:k,owner:0,flight:false,ball:[x,y,1],players:[[x,y,vx,vy,0,-1,1,0]],contacts:[]});}
 const data={actors:[{id:'RB',team:'offense'}],frames,hz,seed:3};
 const plans=cutPlans(data);assert.equal(plans[0].length,1,'one cut: '+JSON.stringify(plans[0]));
 const c=plans[0][0];assert.ok(Math.abs(c.time-1.3)<.08,'plant near the middle of the turn: '+c.time);
 assert.ok(c.angle>65&&c.angle<85);assert.ok(['plant-cut','jump-cut'].includes(c.kind));assert.equal(c.side,-1,'a turn to his left');
 assert.ok(CUT_KINDS.includes(c.kind));
 // the same path inside a block contact is not a cut
 const held={...data,frames:frames.map(f=>({...f,contacts:[[0,0,0]]}))};assert.equal(cutPlans(held)[0].length,0);
 // the layer: finite, continuous, keeps the ball, and is gone outside its window
 const base=normalize(pose('sprint',2,0));
 for(const kind of CUT_KINDS)for(const side of [-1,1]){
  const cut={kind,side,angle:70,speed:5,low:kind==='stop-and-go'?1:5};let last=null;
  for(let age=-.4;age<.4;age+=1/120){const p=cutMotion(base,cut,age,{owner:true});finite(p);assert.equal(p.ball,'tuckR');const j=joints(p,'medium');
   if(last)for(const k of ['head','LHand','pelvis'])assert.ok(Math.hypot(...j[k].map((v,q)=>v-last[k][q]))<.12,kind+' '+k+' jumps at '+age.toFixed(3));last=j;}
  assert.deepEqual(cutMotion(base,cut,-.6,{}),base);assert.deepEqual(cutMotion(base,cut,.6,{}),base);assert.equal(cutWeight(cut,.6),0);
 }
});

test('Oracle plays get cuts for backs and defenders, with planted boots and untouched roots through them',async()=>{
 let kinds={},total=0;
 for(const [play,seed] of [['r-c2b_toss_sweep',14],['r-c2b_power',3],['p-c3d_mesh',5]]){
  const data=await oracleData(seed,{play,defense:'c2'}),before=JSON.stringify(data),replay=prepareReplay(data);
  for(const f of replay.frames)for(const p of f.players){if(p.cutKind){kinds[p.cutKind]=(kinds[p.cutKind]||0)+1;total++;}assert.equal(p.x,data.frames[f.tick].players[p.index][0]);}
  // every 120 Hz sample through the play stays continuous for the back
  const rb=data.actors.findIndex(a=>a.id==='RB');let last=null;
  for(let t=1.15+.3;t<1.15+data.duration;t+=1/120){const s=sampleReplay(replay,t),j=joints(s.players[rb].pose,'medium');if(last)for(const k of ['head','pelvis','LHand'])assert.ok(Math.hypot(...j[k].map((v,q)=>v-last[k][q]))<.20,play+' RB '+k+' snaps at '+t.toFixed(3));last=j;}
  assert.equal(JSON.stringify(data),before);
 }
 assert.ok(total>40,'cut frames '+total);assert.ok(Object.keys(kinds).length>=2,'kinds '+JSON.stringify(kinds));
});

test('takedowns: the finish may carry the bodies on after the whistle, never before it, and it stays continuous',async()=>{
 const kinds={},seen=new Set();
 for(const [play,seeds] of [['r-c2b_toss_sweep',[14,15,22,3,7]],['r-c2b_power',[3,5,9,11]],['r-c2b_iso',[2,6]]]){
  for(const seed of seeds){
   const data=await oracleData(seed,{play,defense:'c2'});if(!data.events.some(e=>e.type==='TACKLED'))continue;
   const replay=prepareReplay(data);if(!replay.tackle)continue;
   const plan=replay.tackle.plans.get(replay.end.actor);kinds[plan.takedown]=(kinds[plan.takedown]||0)+1;
   assert.ok(TAKEDOWNS[plan.takedown],'a known takedown: '+plan.takedown);
   const rb=replay.end.actor,lastSim=data.frames.at(-1).players[rb],T=1.15+data.duration;
   // the live play is the simulator's: the root never moves before the whistle
   for(let t=T-.30;t<T;t+=1/60){const s=sampleReplay(replay,t),k=Math.min(Math.floor((t-1.15)*data.hz),data.frames.length-1),f=data.frames[k],g=data.frames[Math.min(k+1,data.frames.length-1)],u=(t-1.15)*data.hz-k;
    assert.ok(Math.abs(s.players[rb].x-(f.players[rb][0]+(g.players[rb][0]-f.players[rb][0])*u))<1e-6,'live root untouched at '+t.toFixed(3));}
   // after it he travels along the landing direction, by the takedown's extra and no more than a couple of yards
   let last=null,far=0;
   for(let t=T;t<T+1.3;t+=1/120){const s=sampleReplay(replay,t),p=s.players[rb],j=joints(p.pose,'medium');
    far=Math.max(far,Math.hypot(p.x-lastSim[0],p.y-lastSim[1]));assert.ok(Math.abs(p.x)<=26.1+1e-9&&p.y<=data.goalLine+8.4+1e-9,'inside the field');
    if(last)for(const key of ['head','pelvis','LHand'])assert.ok(Math.hypot(...j[key].map((v,q)=>v-last[key][q]))<.22,play+' '+seed+' '+plan.takedown+' '+key+' snaps at post '+(t-T).toFixed(3));last=j;}
   // the open-field tackle carries the whole of the takedown's travel; a gang tackle carries part of it (a heap of
   // three or more keeps most of its shape, which the user likes as it is)
   const viaTackle=!replay.pileFinish||replay.tackle.heavy,tacklers=replay.pileFinish?replay.pileFinish.plans.size-1:0;
   const share=viaTackle?1:tacklers<=2?.6:.3;
   // (in a gang tackle the runner also settles into the pile, which can point against the takedown: measure the
   // takedown's own carry, the end of the play less that settle. 5 Oct: the power, seed 3, a slam in a pile of three
   // carried 0.20 m and settled 0.12 m back, 0.08 m in all.)
   let carry=far;
   if(!viaTackle){const sh=replay.pileFinish.plans.get(rb)?.offset||[0,0],e=sampleReplay(replay,T+1.25).players[rb];carry=Math.hypot(e.x-lastSim[0]-sh[0],e.y-lastSim[1]-sh[1]);}
   if(plan.extra>0){assert.ok(carry>plan.extra*share*.6,play+' '+seed+' '+plan.takedown+' travelled '+carry.toFixed(2)+' of '+(plan.extra*share).toFixed(2)+(viaTackle?' (open field)':' (pile of '+tacklers+')'));seen.add('moved');}
   // and the men on him come with him: nobody who was on the runner at the whistle ends up more than a body apart from him
   if(replay.pileFinish)for(const [j,pp] of replay.pileFinish.plans){if(j===rb||pp.role!=='across')continue;const s=sampleReplay(replay,T+1.0);assert.ok(Math.hypot(s.players[j].x-s.players[rb].x,s.players[j].y-s.players[rb].y)<1.6,'the first tackler stays on the runner');}
   assert.ok(far<2.4,'not flung: '+far.toFixed(2));
  }
 }
 assert.ok(Object.keys(kinds).length>=3,'takedown variety '+JSON.stringify(kinds));assert.ok(seen.has('moved'));
 // the chooser covers the vocabulary and the layers are finite and identity for the plain wrap
 const picks=new Set();for(let s=0;s<6;s++)for(const closing of [2,4,6.5])for(const forward of [-.8,.1,.7])for(const side of [0,.9])picks.add(chooseTakedown({closing,forward,side,speed:3.2,style:s}));
 assert.ok(picks.size>=5,'chooser variety '+[...picks]);
 const base=normalize(pose('drive',1)),before=JSON.stringify(base);
 for(const takedown of Object.keys(TAKEDOWNS))for(const age of [0,.1,.26,.5]){finite(takedownLoad(base,{takedown,side:1,role:'follow'},age,true));finite(takedownLoad(base,{takedown,side:-1,role:'follow'},age,false));finite(takedownRest(base,{takedown},true));}
 assert.deepEqual(takedownLoad(base,{takedown:'wrap-down',side:1},.2,true),base);assert.equal(JSON.stringify(base),before);
});
