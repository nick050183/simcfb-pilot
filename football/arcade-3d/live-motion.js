// LIVE MOTION (5 Oct 2026): the replay's motion system (motion.js) run live, for play.html, where one player is
// steered by a thumb and the play is simulated a step at a time.
//
// The replay viewer reads a finished play: it plans cuts, catches, breakups and tackles from frames that come after
// the moment it draws. Live there is no finished play. So:
//   - the simulator's steps become the viewer's 60 Hz frames as they arrive (positions and velocities straight from
//     the simulator, Hermite between its 20 Hz steps: no frame from the future is needed);
//   - the events the plans need are taken from the simulator as they happen (the handoff, the throw, the catch or
//     the incompletion, sheds, broken tackles, jukes, hits), and the plans that need the outcome are made the
//     moment the simulator knows it;
//   - the bodies are built only up to the moment being drawn (frame), so whatever the simulator already knows when
//     it runs ahead (the page lets it run ahead while nobody is steering: the ball in the air, the back waiting for
//     the handoff, a man wrapped up, after the whistle) is known to the bodies too: the receiver reaches for a ball
//     he will catch, the corner swats the one he will break up;
//   - a cut is read off the path behind the man and the simulator's own intended velocity ahead of him (wantV), in
//     place of the replay's quarter-second look-ahead;
//   - at the whistle the end-of-play plans are made exactly as the replay makes them (tackle falls, piles, getting
//     up, coasting to a stop, celebrations), on the very same frames, so the live play flows into its aftermath.
import {motionContext,motionFrame,finishReplay,sampleReplay} from './motion.js';
import {castFor} from './oracle-film.js';
import {resolveFinish} from './finish.js';
import {escapePlans,failedContactPlans} from './evasion.js';
import {passAttemptPlans,incompleteFlightPlan} from './pass-attempt.js';
import {passDefensePlan} from './pass-defense.js';
import {receptionPlan} from './reception.js';
import {neuralMotionPlans} from './neural-motion.js';
import {chooseContact} from './contact-vocabulary.js';
import {pose,blendPose,ease} from './motion.js';

const HZ=60,ORIGIN=26.665,PRE=1.15;
const INTENTS=['RUN_ROUTE','PURSUE_CARRIER','BLOCK','CARRY','DROP_BACK','QB_SCRAMBLE','HAND_OFF','ZONE_DROP','PASS_PROTECT'];
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};

export function createLiveMotion(W,{seed=1,goal=50,title='',playType}={}){
 const B=globalThis.BetterOracle,DT=B.DT,SCALE=Math.round(HZ*DT),players=W.players,n=players.length,cast=castFor(W);
 const actors=players.map(p=>({slot:cast.get(p.id)[0],id:cast.get(p.id)[1],team:p.side==='O'?'offense':'defense'}));
 const idx=new Map(players.map((p,i)=>[p.id,i])),byLabel=new Map(players.map((p,i)=>[p.label,i])),qbi=players.indexOf(W.qb);
 const OL=new Set([1,2,5,8,9]),rushers=actors.map((a,i)=>i).filter(i=>[3,4,19,20].includes(actors[i].slot));
 const data={version:4,id:'live:'+seed,title,source:'live',playType:playType||(W.play.pass?'pass':'run'),seed,appearanceSeed:seed,hz:HZ,originX:ORIGIN,goalLine:goal,
  duration:600,actors,intents:INTENTS,frames:[],events:[],outcome:{kind:'TACKLE',yards:0,endTick:0},neural:{playId:0,jukes:[],dive:null},live:true};
 const c=motionContext(data,{live:true});
 c.reactingHits=c.hits;
 const track=[];
 const replay={data,frames:c.frames,end:undefined,down:c.down,hits:c.hits,reactingHits:c.hits,passAttempts:[],passDefense:null,missedFlight:null,receiverHit:null,
  pileRelease:new Map(),tackle:null,pileFinish:null,aftercare:null,coasts:null,runouts:null,track,finishingHit:null,neuralMisses:[],
  neuralMotion:{jukes:[],dive:null,misses:[]},escapes:c.escapes,reception:null,duration:1e9};
 const recs=[];                 // the simulator's steps: positions, velocities, intended velocities, who has the ball, contacts
 const dives=[];
 let seenEvents=0,endTick=null,full=null,attention=new Map(),passDone=false,pendingJukes=[],pendingMiss=0,impactPrev=new Set(),impactLast=new Map();
 const lastCut=new Array(n).fill(-999);

 // ---------------------------------------------------------------- the simulator's steps in, 60 Hz frames out
 function record(k){
  const f=W.frames[k],own=W.frameOwner[k],car=W.frameCarrier[k];
  const carrier=car!==undefined&&car>=0?idx.get(car)??-1:-1,owner=own===2?carrier:own===0?qbi:-1;
  const contacts=[];
  for(const [b,d] of W.frameEngs[k]||[])if(b!==d&&b>=0&&d>=0)contacts.push([b,d,0]);
  const holder=carrier>=0?carrier:owner;
  for(const id of W.frameWraps[k]||[]){const a=idx.get(id);if(a!==undefined&&holder>=0&&a!==holder)contacts.push([a,holder,1]);}
  return {k,t:k*DT,f,owner,contacts,want:players.map(p=>p.wantV?[p.wantV[0],p.wantV[1]]:[0,0])};
 }
 function passNow(){
  const P=W.pass;if(!P)return null;
  return P;
 }
 // the ball in the air: from his hand to where it comes down, the arc of a ball in flight for that long
 function flightBall(P,time){
  const T=Math.max(.05,P.arriveT-P.throwT),u=clamp((time-P.throwT)/T),apex=Math.min(9,10.73*T*T/8);
  const h1=P.result==='caught'?(P.catchName==='moss'?2.35:P.catchName==='diving'?.72:1.35):1.4;
  return [P.from.x+(P.land.x-P.from.x)*u,P.from.y+(P.land.y-P.from.y)*u,1.75+(h1-1.75)*u+4*u*(1-u)*apex];
 }
 function makeFrame(tick){
  const raw=tick/SCALE,ka=Math.min(Math.floor(raw),recs.length-1),u=raw-ka,a=recs[ka],b=recs[Math.min(ka+1,recs.length-1)],h=DT,P=passNow(),time=raw*DT;
  const throwing=P&&P.throwT>=0&&!P.away,flight=throwing&&time>=P.throwT&&time<P.arriveT;
  // (6 Oct: a caught ball is the catcher's from the moment it arrives. The simulator hands it over a step later, and
  // when the play ended at the catch nobody owned it: it lay on the turf at the spot, as if he had dropped it - the
  // films' settleCatch, motion.js, for the live snap)
  const catcher=P&&P.result==='caught'&&P.target&&time>=P.arriveT?players.indexOf(P.target):-1;
  const owner=a.owner>=0?a.owner:catcher,contacts=a.contacts;
  const ps=[];
  for(let i=0;i<n;i++){
   const x0=a.f[i*6],y0=a.f[i*6+1],vx0=a.f[i*6+2],vy0=a.f[i*6+3],x1=b.f[i*6],y1=b.f[i*6+1],vx1=b.f[i*6+2],vy1=b.f[i*6+3];
   let x=x0,y=y0,vx=vx0,vy=vy0;
   if(u>0&&b!==a){
    const t2=u*u,t3=t2*u,h00=2*t3-3*t2+1,h10=t3-2*t2+u,h01=-2*t3+3*t2,h11=t3-t2;
    x=h00*x0+h10*h*vx0+h01*x1+h11*h*vx1;y=h00*y0+h10*h*vy0+h01*y1+h11*h*vy1;
    const d00=6*t2-6*u,d10=3*t2-4*u+1,d01=-6*t2+6*u,d11=3*t2-2*u;
    vx=(d00*x0+d10*h*vx0+d01*x1+d11*h*vx1)/h;vy=(d00*y0+d10*h*vy0+d01*y1+d11*h*vy1)/h;
   }
   const actor=actors[i],link=contacts.find(([p,q])=>p===i||q===i),wrapping=contacts.some(([p,q,kind])=>kind===1&&(p===i||q===i));
   const pocket=actor.id==='QB'&&owner===i&&data.playType==='pass'&&(!P?.tucked||raw<P.tuckT/DT);
   const protecting=data.playType==='pass'&&OL.has(actor.slot)&&!link;
   let threat=-1;
   if(protecting&&rushers.length){const gap=j=>Math.hypot(a.f[j*6]-x,a.f[j*6+1]-y),previous=attention.get(i);
    threat=rushers.reduce((best,j)=>gap(j)<gap(best)?j:best,rushers[0]);
    if(previous!==undefined&&gap(previous)<gap(threat)+.60)threat=previous;attention.set(i,threat);
   }
   const intent=link?2:protecting?8:pocket?4:owner===i?(actor.id==='QB'&&P?.tucked?5:3):actor.team==='defense'?(owner>=0?1:7):0;
   ps.push([x,y,vx,vy,intent,link?(link[0]===i?link[1]:link[0]):protecting?threat:actor.team==='defense'?owner:-1,1,(link?1:0)|(wrapping?2:0),0,0]);
  }
  let ball;
  if(owner>=0)ball=[ps[owner][0],ps[owner][1],1.35];
  else if(flight)ball=flightBall(P,time);
  else {const n6=n*6;ball=[mix(a.f[n6],b.f[n6],u),mix(a.f[n6+1],b.f[n6+1],u),P&&P.throwT>=0&&time>=P.arriveT?.15:1.35];}
  return {tick,owner,flight,turnover:!!(P&&P.result==='intercepted'&&time>=P.arriveT),ball,players:ps,contacts};
 }
 // the hits, read off each new frame as the replay reads them off the whole film (impact.js)
 function impacts(f){
  const before=data.frames[Math.max(0,f.tick-3)],now=new Set();
  for(const [a,b,kind] of f.contacts){
   const key=Math.min(a,b)+':'+Math.max(a,b)+':'+kind;now.add(key);
   if(impactPrev.has(key)||f.tick-(impactLast.get(key)??-999)<HZ*.65)continue;
   const p=before.players[a],q=before.players[b];if(!p||!q)continue;
   const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy)||1,dir=[dx/length,dy/length];
   const closing=Math.max(0,(p[2]-q[2])*dir[0]+(p[3]-q[3])*dir[1]);if(closing<1.2)continue;
   const power=clamp((closing-1.2)/9.0,.08,1),pa=f.players[a],pb=f.players[b];
   const hit={style:kind===2?'pop':kind===1&&closing>=6.8?'power':'drive',time:f.tick/HZ,tick:f.tick,a,b,kind,power,closing,dir,x:(pa[0]+pb[0])/2,y:(pa[1]+pb[1])/2};
   if(kind>0){const actor=f.owner>=0?f.owner:b,other=actor===a?b:a,pp=f.players[actor],sign=actor===b?1:-1;
    const angle=Math.hypot(pp[2],pp[3])>.5?Math.atan2(pp[2],-pp[3]):Math.PI,ex=dir[0]*sign,ey=dir[1]*sign;
    hit.profile=chooseContact({seed,actor,other,tick:f.tick,forward:ex*Math.sin(angle)-ey*Math.cos(angle),side:ex*Math.cos(angle)+ey*Math.sin(angle),closing,speed:Math.hypot(pp[2],pp[3])});}
   hit.flair=hit.power>(kind>0?.34:.83)&&!c.hits.some(q=>Math.abs(q.time-hit.time)<.16&&q.power>=hit.power);
   c.hits.push(hit);impactLast.set(key,f.tick);
   if(onHit)onHit(hit);
  }
  impactPrev=now;
 }
 let onHit=null;
 // what the simulator did since last time, as the replay's events
 function events(){
  const P=passNow(),tickOf=t=>Math.round(t*HZ);
  for(;seenEvents<W.events.length;seenEvents++){
   const e=W.events[seenEvents];
   if(e.kind==='shed'&&byLabel.has(e.who)&&byLabel.has(e.by))data.events.push({type:'BLOCK_SHED',tick:tickOf(e.t),actor:byLabel.get(e.who),target:byLabel.get(e.by),participants:[]});
   else if(e.kind==='broken'&&!e.qb&&byLabel.has(e.who)){
    const r=recs[Math.min(recs.length-1,Math.round(e.t/DT))],carrier=r?r.owner:-1;
    if(carrier>=0){data.events.push({type:'BROKEN_TACKLE',tick:tickOf(e.t),actor:byLabel.get(e.who),target:carrier,wasWrapped:!!e.wrapped,participants:[]});
     c.escapes=escapePlans(data);replay.escapes=c.escapes;pendingMiss=tickOf(e.t)+Math.round(.25*HZ);}
   }else if(e.kind==='juke'){
    const r=recs[Math.min(recs.length-1,Math.round(e.t/DT))],carrier=r?r.owner:-1;
    if(carrier>=0)pendingJukes.push({type:'JUKE',actor:carrier,target:byLabel.has(e.target)?byLabel.get(e.target):-1,time:e.t,end:e.until,fake:e.fake||0,bite:true,...(e.move?{kind:e.move}:{})});
   }else if(e.kind==='dive'&&e.human){
    const r=recs[Math.min(recs.length-1,Math.round(e.t/DT))],carrier=r?r.owner:-1;
    if(carrier>=0)dives.push({actor:carrier,time:e.t,until:e.until});
   }else if(e.kind==='press'&&byLabel.has(e.who)&&byLabel.has(e.on))data.events.push({type:'PRESS',tick:tickOf(e.t),actor:byLabel.get(e.who),target:byLabel.get(e.on),until:tickOf(e.t+e.hold),result:e.result,participants:[]});
   else if(e.kind==='play-on-ball'&&byLabel.has(e.who)&&byLabel.has(e.on))data.events.push({type:'BALL_PLAY',tick:tickOf(e.t),actor:byLabel.get(e.who),target:byLabel.get(e.on),how:e.how,won:!!e.won,participants:[]});
  }
  data.events.sort((a,b)=>a.tick-b.tick);
  // the handoff, the moment the back has it
  if(!c.handoff&&!W.play.pass&&W.phase!=='pre'&&W.handoffT>=0&&W.rb){
   const e={type:'HANDOFF',tick:tickOf(W.handoffT),actor:qbi,target:players.indexOf(W.rb),participants:[]};data.events.push(e);c.handoff=e;replay.handoff=e;
  }
  if(P&&P.throwT>=0&&!P.away&&(!c.thrown||c.thrown.provisional)){
   const placement=P.catchName==='moss'?'high':P.catchName==='back shoulder'?'backShoulder':'regular';
   const thrown={type:'THROW',tick:tickOf(P.throwT),actor:qbi,target:players.indexOf(P.target),participants:[],placement,throwType:P.kind===2?'bullet':P.kind===1?'lofted':'normal'};
   data.events=data.events.filter(e=>e.type!=='THROW');data.events.push(thrown);c.thrown=thrown;replay.thrown=thrown;
   const caught={type:'CATCH',tick:tickOf(P.arriveT),actor:thrown.target,target:thrown.target,participants:[],placement,provisional:true};
   data.events.push(caught);c.caught=caught;replay.caught=caught;
  }
  // the ball has come down: what happened to it, and the plans that read it
  if(P&&!passDone&&c.caught&&P.result){
   passDone=true;
   const type=P.result==='intercepted'?'INTERCEPTION':P.result==='caught'?'CATCH':'INCOMPLETE';
   Object.assign(c.caught,{type,provisional:false,actor:type==='INCOMPLETE'?-1:type==='INTERCEPTION'?(P.picker?players.indexOf(P.picker):-1):c.thrown.target,
    placement:P.catchName==='moss'?'high':P.catchName==='back shoulder'?'backShoulder':P.catchName==='leading'?'lead':'regular',
    ...(type==='INCOMPLETE'?{reason:P.away?'throwaway':P.breaker?'breakup':'miss'}:{})});
   if(type==='INCOMPLETE')breakup(P);
   planPass();
  }
 }
 function breakup(P){
  const e=c.caught,candidates=[P.breaker,P.tip].filter(Boolean).map(p=>players.indexOf(p)).filter(i=>i>=0);let best=null;
  for(const i of candidates)for(let k=c.thrown.tick;k<Math.min(e.tick,data.frames.length);k++){
   const f=data.frames[k],p=f.players[i],gap=Math.hypot(f.ball[0]-p[0],f.ball[1]-p[1]);
   if(gap>1.10||f.ball[2]>2.85||f.contacts.some(q=>q[0]===i||q[1]===i))continue;
   if(!best||gap<best.gap)best={actor:i,tick:k,gap,point:[...f.ball]};
  }
  if(best)Object.assign(e,{brokenUpBy:best.actor,breakupTick:best.tick,breakupPoint:best.point,reason:best.tick<e.tick-HZ*.15?'batted':'breakup'});
 }
 function planPass(){
  try{replay.passAttempts=c.passAttempts=passAttemptPlans(data);}catch{}
  try{replay.passDefense=c.passDefense=passDefensePlan(data);}catch{}
  try{replay.missedFlight=c.missedFlight=incompleteFlightPlan(data);}catch{}
  try{replay.reception=c.reception=receptionPlan(data,c.caught);}catch{}
 }
 // a cut, read from where he has been and where the simulator wants him to go
 function cuts(k){
  const Wn=Math.round(.25*HZ),F=data.frames,f=F[k];if(k<Wn)return;
  const r=recs[Math.min(recs.length-1,Math.floor(k/SCALE)+1)];
  for(let i=0;i<n;i++){
   if(k-lastCut[i]<.4*HZ)continue;
   if(f.contacts.some(([a,b])=>a===i||b===i))continue;
   const p0=F[k-Wn].players[i],p=f.players[i],s0=Math.hypot(p0[2],p0[3]),s=Math.hypot(p[2],p[3]);
   if(s0<1.2)continue;
   const ahead=F[k+Wn]?.players[i],wv=ahead?[ahead[2],ahead[3]]:r.want[i],sw=Math.hypot(wv[0],wv[1]);if(sw<1.2)continue;
   const change=delta(Math.atan2(p0[2],-p0[3]),Math.atan2(wv[0],-wv[1])),angle=Math.abs(change)*180/Math.PI;if(angle<30)continue;
   let before=0;for(let j=Math.max(0,k-2*Wn);j<=k;j++){const q=F[j].players[i];before=Math.max(before,Math.hypot(q[2],q[3]));}
   const low=Math.min(s,sw),after=sw;if(Math.max(before,after)<2.2)continue;
   const defense=actors[i].team==='defense',hh=hash(`${seed}:${i}:${k}`);
   let kind;
   if(angle>110)kind=defense?'break':'stop-and-go';else if(low<1.6&&before>3)kind='stop-and-go';else if(angle<45&&before>3.8)kind='speed-cut';else if(angle>62&&before>3.6)kind=hh%3?'jump-cut':'plant-cut';else kind='plant-cut';
   const tick=k+Math.round(Wn*.4);
   c.cuts[i].push({tick,time:tick/HZ,kind,side:change>0?-1:1,angle,speed:before,low});lastCut[i]=tick;
  }
 }
 function trackPoint(f){
  const pt=f.owner>=0?[f.players[f.owner][0],f.players[f.owner][1]]:[f.ball[0],f.ball[1]],prev=track.at(-1);
  track.push(prev?[mix(prev[0],pt[0],.12),mix(prev[1],pt[1],.12)]:pt);
 }

 // ---------------------------------------------------------------- the page drives it
 function ingest(){
  while(recs.length<W.frames.length){
   const k=recs.length;if(endTick!==null&&k>endTick)break;
   recs.push(record(k));
   const from=data.frames.length,to=k*SCALE;
   for(let tick=from;tick<=to;tick++){const f=makeFrame(tick);data.frames.push(f);impacts(f);}
  }
  events();
 }
 // build the bodies up to frame `upTo` (60 Hz)
 function build(upTo){
  upTo=Math.min(upTo,data.frames.length-1);
  while(c.frames.length<=upTo){
   const k=c.frames.length,raw=data.frames[k];
   cuts(k);
   if(pendingMiss&&k>=pendingMiss&&data.frames.length>pendingMiss){pendingMiss=0;try{c.neuralMisses=failedContactPlans({...data,duration:data.frames.length/HZ});replay.neuralMisses=c.neuralMisses;}catch{}}
   motionFrame(c,raw);
   for(const dv of dives)diveFrame(dv,k);
   trackPoint(raw);
   for(const j of pendingJukes.filter(j=>j.time*HZ<=k)){
    data.neural.jukes.push(j);
    const plans=neuralMotionPlans(replay);if(plans){replay.neuralMotion.jukes=plans.jukes;}
   }
   pendingJukes=pendingJukes.filter(j=>j.time*HZ>k);
  }
 }
 // THE DIVE he asked for (sim.js THE MOVES): a quick gather, laid out in the air, down on his forearms with the ball
 // in. Written into the frame and into his memory, so the next frames and the end of the play carry on from it.
 function diveFrame(dv,k){
  const age=k/HZ-dv.time;if(age<0)return;
  const m=c.mem[dv.actor],f=c.frames[k].players[dv.actor];
  if(!dv.reach){dv.start=blendPose(f.pose,f.pose,0);dv.reach=pose('dive',.25);dv.reach.body={...dv.reach.body,ground:.23,center:true};dv.reach.ball='tuckR';
   dv.rest=pose('down',0,0);dv.rest.ball='tuckR';dv.rest.head=[.05,.14];}
  const air=dv.until-dv.time;
  let p=age<.14?blendPose(dv.start,dv.reach,ease(age/.14)):age<air?dv.reach:blendPose(dv.reach,dv.rest,ease((age-air)/.22));
  p.ball='tuckR';m.pose=p;f.pose=p;f.name=age<air?'dive':'down';m.steps=m.running=null;
 }
 // the throw he has asked for, before the ball is out: the body starts the throw now
 function windup(label,releaseT){
  const target=byLabel.get(label);if(target===undefined)return;
  const e={type:'THROW',tick:Math.round(releaseT*HZ),actor:qbi,target,participants:[],placement:'regular',throwType:'normal',provisional:true};
  data.events=data.events.filter(q=>q.type!=='THROW');data.events.push(e);c.thrown=e;replay.thrown=e;
 }
 function cancelWindup(){if(c.thrown?.provisional){data.events=data.events.filter(q=>q!==c.thrown);c.thrown=undefined;replay.thrown=undefined;}}
 // the whistle: the frames end where the replay's film would, and the end-of-play plans are made on them
 function whistle(result){
  if(endTick!==null)return;
  const r=result,tail=r.why==='tackle'||r.why==='sack'?0.45:r.why==='incomplete'||r.why==='intercepted'?0.5:0;
  endTick=Math.max(2,Math.round((r.t+tail)/DT));
 }
 function ready(){return endTick!==null&&recs.length>endTick;}
 function finalize(result){
  if(full)return full;
  const r=result,last=endTick*SCALE;
  data.frames.length=Math.min(data.frames.length,last+1);
  const terminal=data.frames.at(-1),P=passNow(),ticks=last;
  const endKind=r.why==='touchdown'?'scored':P&&r.why==='incomplete'?'incomplete':P&&r.why==='intercepted'?'intercepted':r.why==='sack'?'sacked':r.why==='touchdown'?'scored':'touched';
  const carrier=terminal.owner,diving=P?.catchName==='diving';
  const finishers=r.why==='tackle'||r.why==='sack'?[...new Set(terminal.contacts.filter(q=>q[2]===1).map(q=>q[0]))]:[];
  const participants=diving?[]:[...new Set([...finishers,...(P&&P.sacked&&P.sacker?[players.indexOf(P.sacker)]:[])].filter(i=>i>=0))];
  if(['touched','sacked'].includes(endKind)&&carrier>=0)data.events.push({type:endKind==='sacked'?'SACK':'TACKLED',tick:ticks,actor:carrier,target:carrier,participants,reason:diving?'diving-catch':'tackled'});
  data.events.push({type:'DEAD_BALL',tick:ticks,actor:carrier,target:-1,participants:[],reason:endKind==='touched'||endKind==='sacked'?'tackled':endKind});
  const finish=data.events.find(e=>e.type==='TACKLED'||e.type==='SACK');
  // (the fall starts in the last 0.12 s before the whistle, as read-lab.js's FALL_LEAD)
  if(finish&&participants.length)for(let k=Math.max(0,ticks-Math.round(.12*HZ));k<ticks;k++){
   const f=data.frames[k],p=f.players[carrier];if(participants.some(i=>Math.hypot(f.players[i][0]-p[0],f.players[i][1]-p[1])<=1.50)){finish.contactTick=k;break;}
  }
  data.events.sort((a,b)=>a.tick-b.tick);
  data.duration=ticks/HZ;
  data.outcome={kind:r.why==='touchdown'?'TOUCHDOWN':r.why==='intercepted'?'INTERCEPTION':r.why==='incomplete'?'INCOMPLETE':r.why==='sack'?'SACK':'TACKLE',yards:r.yards,endTick:ticks};
  build(ticks);
  c.frames.length=Math.min(c.frames.length,ticks+1);track.length=Math.min(track.length,ticks+1);
  const end=resolveFinish(data);c.end=end;c.down=new Set(end?[end.actor,...end.participants]:[]);
  c.finishingHit=end?c.hits.filter(h=>h.kind>0&&(h.a===end.actor||h.b===end.actor)&&end.tick/HZ-h.time<1.2).sort((a,b)=>b.power-a.power)[0]:null;
  if(P&&P.throwT>=0)planPass();
  full=finishReplay(c);
  // (the camera keeps the causal track the play was drawn with)
  full.track=track;
  return full;
 }
 // what to draw at simulator time `t` (seconds since the snap; negative: before it)
 function sample(t){
  if(full)return sampleReplay(full,PRE+t);
  const k=Math.max(0,Math.floor(t*HZ));build(k+1);
  return sampleReplay(replay,PRE+Math.min(t,(c.frames.length-1)/HZ));
 }
 return {data,actors,replay,ingest,build,sample,windup,cancelWindup,whistle,ready,finalize,get full(){return full;},get end(){return endTick;},
  set onHit(f){onHit=f;},frameCount:()=>c.frames.length,rawCount:()=>data.frames.length};
}
