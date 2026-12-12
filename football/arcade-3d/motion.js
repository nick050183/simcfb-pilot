import {neuralMotionPlans,applyNeuralMotion} from './neural-motion.js';
import {pileStudy} from './pile-studies.js';
import {pressurePose} from './pile-pressure.js';
import {contactStudy} from './contact-studies.js';
import {contactSequence,contactPivot} from './contact-motions.js';
import {contactProfile,contactGrip,chooseContact,holdVariation,contactLoad,contactRest,contactFall} from './contact-vocabulary.js';
import {passDefensePlan,passBreakMotion,breakupBall,receiverCollisionPlan} from './pass-defense.js';
import {blockHandwork,routeRelease,releaseFollow,fireOff} from './football-actions.js';
import {isPocketIntent,quarterbackSteps} from './quarterback.js';
import {escapePlans,failedContactPlans,carrierEscape,uprightMiss,missReach,missRest} from './evasion.js';
import {resolveFinish} from './finish.js';
import {tacklePlan,uprightWrap,movementAccent,movementStyle,heavyImpact,stretchedWrap,lowWrap,draggingCarrier,takedownLoad,takedownRest} from './tackle-motion.js';
import { POSES } from '../opus/poses.mjs';
import { solve } from '../opus/rig.mjs';
import {collectImpacts,activeImpacts,impactFor,impactsFor,impactWeight} from './impact.js';
import {fitUniform,bodyBuild,HAND_REACH} from './rig-fit.js';
import {polishMotion,releaseMotion,walkPose,hitMotion,popMotion,celebrateMotion,approachMotion,shoulderCheck,settleEquipment} from './animation.js';

import {carrierAttention,carrierDriveFacing,primaryContact,turnFacing,angleDelta,pileContext,pileFinishPlan} from './contact-context.js';
import {appearanceFor,buildFor} from './appearance.js';
import {receiveMotion,catchRunPlan,receptionPlan,receptionHands,receptionBody} from './reception.js';
import {balanceResponse,supportLoss} from './balance-motion.js';
import {passAttemptPlans,passAttemptMotion,incompleteFlightPlan,incompleteBall,layoutMotion} from './pass-attempt.js';
import {planAftercare,planPileRelease,postPersonality} from './post-play.js';
import {supportSteps} from './footwork.js';
import {gaitFor,locomotionPose,plantLocomotion} from './locomotion.js';
import {chooseGait,blendShape} from './angular.js';
import {chooseBlock,blockMotion,chooseShed,shedMotion} from './block-vocabulary.js';
import {cutPlans,cutMotion,cutWeight} from './cuts.js';
import {holderPlan,holderLayer} from './holder.js';
export {buildFor};

export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const mix=(a,b,t)=>a+(b-a)*t;
export const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
export const angleMix=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
const BASE={ankle:{L:0,R:0},lower:{weight:0,yaw:0,lean:0,roll:0},hip:[0,0,.9],lean:0,twist:0,roll:0,head:[0,0],
 feet:{L:[-.18,0,.07],R:[.18,0,.07]},hands:{L:[-.32,.04,-.5],R:[.32,.04,-.5]},
 knees:{L:[-.12,1,.1],R:[.12,1,.1]},elbows:{L:[-.8,-.5,-.4],R:[.8,-.5,-.4]},
 toes:{L:[-.1,1,0],R:[.1,1,0]},body:{pitch:0,roll:0,yaw:0,lift:0,pivot:[0,0,0],fwd:0},ball:null};
function blend(a,b,t){
 if(typeof a==='number'&&typeof b==='number')return mix(a,b,t);
 if(Array.isArray(a)&&Array.isArray(b))return a.map((v,i)=>blend(v,b[i],t));
 if(a&&b&&typeof a==='object'&&typeof b==='object'){const o={};for(const k of new Set([...Object.keys(a),...Object.keys(b)]))o[k]=a[k]===undefined?b[k]:b[k]===undefined?a[k]:blend(a[k],b[k],t);return o;}
 return t<.5?a:b;
}
export function normalize(p){
 const o={...BASE,...p};
 for(const k of ['feet','hands','knees','elbows','toes','body','lower','ankle'])o[k]={...BASE[k],...p[k]};
 return o;
}
export function pose(name,phase=0,variant=0){
 const d=POSES[name]||POSES.stand,n=d.frames;
 const f=d.loop===false?clamp(phase,0,n-1):((phase%n)+n)%n,a=Math.floor(f),b=d.loop===false?Math.min(n-1,a+1):(a+1)%n;
 if(['run','sprint','backpedal','shuffle','push','drive'].includes(name))return normalize(d.make(f,variant%d.variants));
 const pa=normalize(d.make(a,variant%d.variants)),pb=normalize(d.make(b,variant%d.variants));
 return blend(pa,pb,f-a);
}
// (the body's yaw is an angle: a pose a full turn round blends the short way. A runner coming out of a spin, his yaw at
// -2π, was blended back to 0 through a whole reverse turn in a tenth of a second, his free hand 0.7 m a sample: the
// lead weak, seed 1. 5 Oct.)
export const blendPose=(a,b,t)=>{a=normalize(a);b=normalize(b);const ya=a.body.yaw,yb=b.body.yaw;
 if(Number.isFinite(ya)&&Number.isFinite(yb)&&Math.abs(ya-yb)>Math.PI)a={...a,body:{...a.body,yaw:ya-Math.round((ya-yb)/(2*Math.PI))*2*Math.PI}};
 return normalize(blend(a,b,t));};
export function joints(p,build){
 // Reuse the proven pose math as input. These are continuous 3D joints, never an atlas or billboard.
 const b=bodyBuild(build),fitted=fitUniform(normalize(p),build);
 const centerBlend=fitted.body.centerBlend;if(centerBlend!==undefined)fitted.body={...fitted.body,center:false};
 const groundBlend=fitted.body.groundBlend,ground=fitted.body.ground;
 if(groundBlend!==undefined){fitted.body={...fitted.body};delete fitted.body.ground;}
 const j=solve(fitted,b);
 const lower=fitted.lower;
 if(lower.weight>.001){
  // Keep the original upper-body solve and skin. Only the pelvis and legs get
  // their own orientation; body transforms (falls/recovery) still apply normally.
  const legs=solve({...fitted,twist:mix(fitted.twist,lower.yaw,lower.weight),
   lean:mix(fitted.lean,lower.lean,lower.weight),roll:mix(fitted.roll,lower.roll,lower.weight)},b);
  for(const side of ['L','R'])for(const part of ['Hip','Knee','Ankle','Toe'])
   j[side+part]=legs[side+part].map((v,k)=>v+j.pelvis[k]-legs.pelvis[k]);
  j.pelvisBasis=legs.basis;
 }
 for(const side of ['L','R'])if(fitted.ankle[side]){
  const angle=fitted.ankle[side],up=(j.pelvisBasis||j.basis).ez;
  const forward=j[side+'Toe'].map((v,k)=>(v-j[side+'Ankle'][k])/.16);
  j[side+'Toe']=j[side+'Ankle'].map((v,k)=>v+.16*(forward[k]*Math.cos(angle)+up[k]*Math.sin(angle)));
 }
 if(p.catchSecure!==undefined&&j.ball){
  const top=j.RShoulder.map((v,k)=>(v+j.LShoulder[k])*.5),w=p.catchSecure;
  const held=fitUniform({...normalize(p),ball:'tuckR'},build).ball,tuck=top.map((v,k)=>v+held[0]*j.basis.ex[k]+held[1]*j.basis.ey[k]+held[2]*j.basis.ez[k]);
  j.ball=j.ball.map((v,k)=>mix(v,tuck[k],w));
  j.ballAxis=j.basis.ey.map((v,k)=>v+mix(.10,.6,w)*j.basis.ez[k]-.12*w*j.basis.ex[k]);
 }
 if(p.ball==='tuckR'||p.ball==='tuckL')j.ballAxis=j.basis.ey.map((v,k)=>v+.6*j.basis.ez[k]-.12*j.basis.ex[k]);
 // (a pose may say which way the ball's long axis points, in the body's own frame: the holder's ball stands on its point)
 if(Array.isArray(p.ballAxis)&&j.ball)j.ballAxis=[...p.ballAxis];
 if(centerBlend!==undefined){const x=j.pelvis[0]*centerBlend,y=j.pelvis[1]*centerBlend;for(const [k,v]of Object.entries(j))if(Array.isArray(v)&&k!=='ballAxis')j[k]=[v[0]-x,v[1]-y,v[2]];}
 if(groundBlend!==undefined&&ground!==undefined){
  const points=Object.entries(j).filter(([k,v])=>Array.isArray(v)&&!['ball','ballAxis'].includes(k));
  const low=Math.min(...points.map(([,v])=>v[2])),lift=(ground-low)*groundBlend;
  for(const [k,v]of Object.entries(j))if(Array.isArray(v)&&k!=='ballAxis')j[k]=[v[0],v[1],v[2]+lift];
 }
 return j;
}
const line=id=>/^(C|LG|RG|LT|RT|DT|NT|DE)(_|$)/.test(id);
export const jerseyFor=(id,team,i)=>({QB:7,RB:22,FB:44,LT:72,LG:66,C:68,RG:65,RT:74,TE_L:82,TE_R:88,WR_L:11,WR_R:18,MIKE:54,WILL:51,SAM:57}[id]||((team==='offense'?14:90)+i)%99);

// Recovery windows come from the simulation, including falls that did not emit a
// BROKEN_TACKLE event (for example a late arrival to somebody else's wrap).
function recoveryWindows(data,end,escapes){
 const plans=data.actors.map(()=>[]);
 for(const f of data.frames)for(let i=0;i<f.players.length;i++){
  const until=f.players[i][8]||0,time=f.tick/data.hz;
  if(until<=time||f.tick===end?.tick&&(i===end.actor||end.participants.includes(i)))continue;
  const previous=plans[i].at(-1);
  if(previous&&previous.end>=time-1/data.hz)previous.end=Math.max(previous.end,until);
  else {
   const miss=escapes.find(e=>e.actor===i&&Math.abs(e.tick-f.tick)<=2);
   plans[i].push({start:Math.max(0,time-(miss&&!miss.wasWrapped&&!miss.slow?.14:0)),groundAt:time,end:until,tick:f.tick,
    kind:miss?(miss.wasWrapped?'shed':miss.slow?'stagger':'dive'):'fall',escape:miss,target:miss?.target??-1});
  }
 }
 return plans;
}
function recoverOnGround(plan,time,live){
 const elapsed=time-plan.start,fallTime=plan.kind==='dive'?.40:plan.kind==='shed'?.32:Math.min(plan.kind==='fall'?.34:.24,(plan.end-plan.start)*.40);
 const riseAt=Math.max(plan.start+fallTime+.08,plan.end-.48),rest=plan.rest;
 if(elapsed<fallTime){
  if(plan.kind==='dive'){
   let reach=pose('dive',.25);reach.body={...reach.body,ground:.23,center:true};reach=missReach(reach,plan.escape);reach.head=[.10,0];
   reach.feet.L=[-.16,-.36,.10];reach.feet.R=[.18,-.18,.22];
   // Load/reach, leave the feet, then land on the forearms. The pelvis follows
   // the simulator spot; the extended torso supplies the visible forward lunge.
   const attempt=blendPose(plan.startPose,reach,ease(elapsed/.20));
   return {pose:blendPose(attempt,rest,ease((elapsed-.20)/.20)),name:elapsed<.27?'miss-dive':'falling'};
  }
  if(plan.kind==='shed'){
   const recoil=blendPose(plan.startPose,plan.startPose,0),w=Math.sin(Math.PI*clamp(elapsed/.24));
   recoil.roll+=plan.sign*.27*w;recoil.twist+=plan.sign*.30*w;recoil.lean-=.13*w;
   recoil.hands.L[0]-=.17*w;recoil.hands.R[0]+=.17*w;recoil.head[1]-=plan.sign*.17*w;
   return {pose:blendPose(recoil,rest,ease((elapsed-.10)/.22)),name:elapsed<.18?'shed-off':'falling'};
  }
  return {pose:plan.kind==='fall'?supportLoss(plan.startPose,rest,{age:elapsed,duration:fallTime,sign:plan.sign,owner:!!rest.ball,blend:blendPose}):blendPose(plan.startPose,rest,ease(elapsed/fallTime)),name:'falling'};
 }
 if(time<riseAt)return {pose:rest,name:'down'};
 const up=clamp((time-riseAt)/(plan.end-riseAt));
 const knee=pose('rise',clamp((up-.25)/.60)*2);knee.body={...knee.body,ground:.07,center:true};
 let rising=blendPose(rest,knee,ease(up/.28));
 const stand=pose('stand',0,plan.style);stand.body={...stand.body,ground:.07,center:true};
 rising=blendPose(rising,stand,ease((up-.78)/.22));
 if(time>=plan.end)return {pose:blendPose(stand,live,ease((time-plan.end)/.12)),name:'recover'};
 return {pose:rising,name:'rise'};
}

// (5 Oct: split in three so the play page can run it live, one frame at a time as the simulator makes them: the
// plans (motionContext), one frame (motionFrame), and what is planned once the play is over (finishReplay).
// prepareReplay is the three in a row, exactly as before. With live:true every plan that reads the whole film starts
// empty and the caller fills it in as the play happens: the handoff, the throw and the catch, sheds, broken tackles,
// cuts, hits.)
export function motionContext(data,{live=false}={}){
 const n=data.actors.length,mem=data.actors.map((a,i)=>({heading:a.team==='offense'||['cuts','party'].includes(data.id)?Math.PI:0,phase:i*.371,drive:i*.61,pose:pose(line(a.id)?'stance':'set',0,(i+(data.appearanceSeed||0))%3),partner:-1,lastPartner:-1,lastKind:0,lastContactTick:-100,handWeight:0,pileWeight:0,pile:null,pressure:[0,0],contactTick:-100,speed:0,turn:0,accel:0,impact:0,style:(i+(data.appearanceSeed||0))%3}));
 const end=live?undefined:resolveFinish(data),down=new Set(end?[end.actor,...end.participants]:[]);
 const escapes=live?[]:escapePlans(data),neuralMisses=live?[]:failedContactPlans(data),recoveries=live?data.actors.map(()=>[]):recoveryWindows(data,end,escapes);
 const handoff=live?undefined:data.events.find(e=>e.type==='HANDOFF'||e.type==='PITCH');
 const thrown=live?undefined:data.events.find(e=>e.type==='THROW'),caught=live?undefined:data.events.find(e=>['CATCH','INTERCEPTION','INCOMPLETE'].includes(e.type));
 const reception=live?null:receptionPlan(data,caught),catchRun=live?null:catchRunPlan(data,caught),passDefense=live?null:passDefensePlan(data),passAttempts=live?[]:passAttemptPlans(data),missedFlight=live?null:incompleteFlightPlan(data);
 const hits=live?[]:collectImpacts(data),cuts=live?data.actors.map(()=>[]):cutPlans(data);
 for(const h of hits)if(neuralMisses.some(m=>(h.a===m.actor&&h.b===m.target||h.b===m.actor&&h.a===m.target)&&Math.abs(h.time-m.time)<.15))h.failedContact=true;
 const reactingHits=hits.filter(h=>!h.failedContact),finishingHit=end?reactingHits.filter(h=>h.kind>0&&(h.a===end.actor||h.b===end.actor)&&end.tick/data.hz-h.time<1.2).sort((a,b)=>b.power-a.power)[0]:null;
 const frames=[],appearances=data.actors.map(appearanceFor),flavors=data.actors.map(a=>data.holdStyle??movementStyle(a,data.seed)%6);
 return {data,n,mem,end,down,escapes,neuralMisses,recoveries,handoff,thrown,caught,reception,catchRun,passDefense,passAttempts,missedFlight,hits,cuts,reactingHits,finishingHit,frames,appearances,flavors,pileCarrier:-1,pileRanks:new Map()};
}
export function motionFrame(c,raw){
 const {data,n,mem,recoveries,neuralMisses,escapes,cuts,handoff,thrown,caught,catchRun,reception,reactingHits,appearances,flavors,frames}=c;let {pileCarrier,pileRanks}=c;
 {
  const links=Array.from({length:n},()=>[]);
  for(const [a,b,kind]of raw.contacts){if(kind===2||(raw.players[a]?.[8]||0)>raw.tick/data.hz||(raw.players[b]?.[8]||0)>raw.tick/data.hz)continue;if(links[a]&&links[b]){links[a].push({other:b,kind});links[b].push({other:a,kind});}}
  const unpressuredPocket=raw.owner>=0&&data.actors[raw.owner]?.id==='QB'&&isPocketIntent(data.intents[raw.players[raw.owner][4]])&&!raw.contacts.some(([a,b,k])=>k===1&&(a===raw.owner||b===raw.owner));
  const group=unpressuredPocket?null:pileContext(raw,data.actors,data.hz);
  if(group){
   if(group.carrier!==pileCarrier){pileCarrier=group.carrier;pileRanks=new Map();}
   for(const [id] of group.members)if(!pileRanks.has(id))pileRanks.set(id,pileRanks.size);
  }
  const ps=raw.players.map((v,i)=>{
   const a=data.actors[i],m=mem[i],speed=Math.hypot(v[2],v[3]),owner=raw.owner===i,intent=data.intents[v[4]],contacts=links[i];
   const recovery=recoveries[i].find(p=>raw.tick/data.hz>=p.start&&raw.tick/data.hz<p.end+.12);
   let primary=primaryContact(owner?contacts.filter(c=>c.kind===1):contacts,raw.owner,m.partner);
   const popNow=raw.contacts.some(([a,b,kind])=>kind===2&&(a===i||b===i));
   const shed=data.events.find(e=>e.type==='BLOCK_SHED'&&e.actor===i&&raw.tick>=e.tick&&raw.tick<e.tick+19);
   const miss=neuralMisses.find(e=>(e.actor===i||e.target===i)&&raw.tick/data.hz>=e.start&&raw.tick/data.hz<e.end);
   if(miss&&primary?.other===(i===miss.actor?miss.target:miss.actor))primary=null;
   const escaping=escapes.findLast(e=>(e.actor===i||e.target===i)&&raw.tick>=e.tick&&raw.tick<e.tick+data.hz*(e.duration+.08)),escape=!miss&&escaping;
   const broken=owner?escape:null,freed=!owner?escape:null;
   if((!owner||m.lastKind===1)&&!recovery&&!primary&&!shed&&!escape&&!miss&&!popNow&&raw.tick-m.lastContactTick<data.hz*.16){
    const q=raw.players[m.lastPartner];if(q&&(q[8]||0)<=raw.tick/data.hz&&Math.hypot(q[0]-v[0],q[1]-v[1])<1.85)primary={other:m.lastPartner,kind:m.lastKind,retained:true};
   }
   if(recovery){
    primary=null;
    if(!recovery.startPose){
     recovery.style=m.style;recovery.heading=m.heading;
     const victim=raw.players[recovery.target];
     recovery.aim=victim?Math.atan2(victim[0]-v[0],-(victim[1]-v[1])):m.heading;
     recovery.sign=Math.sign(angleDelta(m.heading,recovery.aim))||1;
     recovery.startPose=blendPose(m.pose,m.pose,0);
     if(recovery.kind!=='fall')recovery.startPose.body={...recovery.startPose.body,center:true,ground:.07};
     recovery.startPose.lower={...BASE.lower};recovery.startPose.ankle={L:0,R:0};
     const incoming=data.frames[Math.max(0,raw.tick-3)]?.players[i]||v;
     const lateral=incoming[2]*Math.cos(m.heading)+incoming[3]*Math.sin(m.heading);
     const forward=incoming[2]*Math.sin(m.heading)-incoming[3]*Math.cos(m.heading);
     recovery.rest=pose('down',0,recovery.kind==='dive'?0:recovery.kind==='shed'?2:Math.abs(lateral)>Math.abs(forward)*1.3?2:forward<-.5?1:0);
     if(recovery.rest.body.roll)recovery.rest.body.roll*=Math.sign(lateral)||1;
     recovery.rest.head=[.05,.14];if(recovery.escape)recovery.rest=missRest(recovery.rest,recovery.escape);
     if(owner)recovery.rest.ball='tuckR';
    }
    m.partner=m.lastPartner=-1;m.lastContactTick=-100;m.handWeight=0;m.pileWeight=0;m.pile=null;m.attention=null;
   }
   const membership=!recovery?group?.members.get(i):null;
   m.pileWeight=mix(m.pileWeight,membership?1:0,.13);
   if(membership){
    if(!m.pile||m.pile.carrier!==group.carrier||m.pileWeight<.08)m.pileJoined=raw.tick;
    const desiredTarget=group.targets.get(i),oldTarget=m.pile?.target,old=raw.players[oldTarget];
    const target=old&&group.members.has(oldTarget)&&Math.hypot(old[0]-v[0],old[1]-v[1])<1.45?oldTarget:desiredTarget;
    m.pile={carrier:group.carrier,role:membership,target,slot:pileRanks.get(i)||0,depth:group.depth.get(i),load:group.load,count:group.count,age:(raw.tick-(m.pileJoined??raw.tick))/data.hz};
   }
   if(group&&membership)m.pressure=m.pressure.map((x,k)=>mix(x,group.pressure[k],.12));
   let name=speed>.45?(owner?'sprint':'run'):(owner?'carry':'stand'),ph=0,target=m.heading;
   if(speed>.3)target=Math.atan2(v[2],-v[3]);
   const throwFootwork=thrown?.actor===i&&raw.tick>=thrown.tick-10&&raw.tick<thrown.tick+11;
   const protecting=intent==='PASS_PROTECT'&&line(a.id)&&!recovery&&!primary;
   const pocket=a.id==='QB'&&!recovery&&!primary&&(owner&&raw.tick<(thrown?.tick??Infinity)&&isPocketIntent(intent)||throwFootwork);
   const carrierLocomotion=owner&&!recovery&&!pocket&&!/HAND_OFF/.test(intent);
   const launchHeading=catchRun&&i===catchRun.actor&&raw.tick>=catchRun.tick&&raw.tick<catchRun.until?catchRun.heading:undefined;
   if(carrierLocomotion)target=carrierDriveFacing(m,{vx:v[2],vy:v[3],hz:data.hz,engaged:!!primary,launchHeading});
   else m.carrierDrive=null;
   if(raw.tick<5&&speed<.4)name=owner?'carry':line(a.id)?'stance':'set';
   if(pocket){name='qb-drop';target=Math.PI;}
   if(protecting){const q=raw.players[v[5]];if(q)target=Math.atan2(q[0]-v[0],-(q[1]-v[1]));name=speed>.25?'passset':'set';}
   if(primary){
    if(m.partner!==primary.other){
     m.contactTick=raw.tick;m.impact=Math.max(speed,m.speed);
     const ci=owner?i:primary.other,di=owner?primary.other:i,cv=raw.players[ci],dv=raw.players[di],heading=mem[ci].heading,dx=cv[0]-dv[0],dy=cv[1]-dv[1],n=Math.hypot(dx,dy)||1;
     m.contactProfile=chooseContact({seed:data.seed,actor:ci,other:di,tick:raw.tick,hold:true,forward:(dx*Math.sin(heading)-dy*Math.cos(heading))/n,side:(dx*Math.cos(heading)+dy*Math.sin(heading))/n,forced:data.contactVariant});
     if(primary.kind===0){
      // a block: who is blocking whom, how they met, and whether a second blocker is on the same man
      const q0=raw.players[primary.other],ox=q0[0]-v[0],oy=q0[1]-v[1],on=Math.hypot(ox,oy)||1,blocker=a.team==='offense';
      const defender=blocker?primary.other:i,double=blocker&&links[defender].some(c=>c.kind===0&&c.other!==i&&data.actors[c.other].team===a.team);
      const closing=(v[2]-q0[2])*ox/on+(v[3]-q0[3])*oy/on;
      m.blockProfile=chooseBlock({seed:data.seed,actor:i,other:primary.other,tick:raw.tick,blocker,role:a.id,otherRole:data.actors[primary.other].id,
       forward:(ox*Math.sin(m.heading)-oy*Math.cos(m.heading))/on,side:(ox*Math.cos(m.heading)+oy*Math.sin(m.heading))/on,approach:blocker?m.impact:closing,
       passPro:data.playType==='pass'&&(blocker?intent==='PASS_PROTECT'||line(a.id):raw.owner>=0&&data.actors[raw.owner]?.id==='QB'),double,lateral:v[2]*Math.cos(m.heading)+v[3]*Math.sin(m.heading),forced:data.blockVariant});
      m.blockSide=Math.sign((ox*Math.cos(m.heading)+oy*Math.sin(m.heading)))||1;m.blockClosing=closing;
     }
    }
    // (from as little weight as the hands keep on the last man at all, 0.01: from 0.05, a new tackler arriving while
    // the hands still rested lightly on the last threw the back's free hand from one body to the other, 0.50 m in a
    // sample on the lead weak, seed 0. 5 Oct.)
    {const was=m.partner>=0?m.partner:m.handWeight>.01?m.lastPartner:-1;if(was>=0&&was!==primary.other&&m.handWeight>.01){m.prevPartner=was;m.handSwitch=0;m.prevHand=m.handWeight;m.switchTick=raw.tick;}}
    m.partner=primary.other;m.lastPartner=primary.other;m.lastKind=primary.kind;
    if(!primary.retained)m.lastContactTick=raw.tick;
    const q=raw.players[primary.other];
    if(!owner)target=Math.hypot(q[0]-v[0],q[1]-v[1])>.15?Math.atan2(q[0]-v[0],-(q[1]-v[1])):m.heading;
    const age=raw.tick-m.contactTick;
    name=owner?'drive':primary.kind===1?'wrap':'push';
    ph=name==='wrap'?clamp(age/7,0,1):m.drive;
   }else{
    m.partner=-1;
    if(broken&&v[6]<.40){name='stumble';}
    else if(speed>1.5&&v[6]<.48)name='stumble';
   }
   // Released hands do not mean the player has turned away from the play.
   // Pursuit intent survives recoil, a block shed and gaps between contacts.
   const carrier=raw.players[raw.owner],pursuing=v[5]===raw.owner||/PURSUE_CARRIER|ATTACK_DOWNHILL|RUN_FIT_ALLEY|FILL_GAP|SET_EDGE/.test(intent);
   const attending=carrierAttention(m,{owner:raw.owner,
    distance:carrier?Math.hypot(carrier[0]-v[0],carrier[1]-v[1]):Infinity,speed,hz:data.hz,
    interested:!!carrier&&a.team!==data.actors[raw.owner]?.team&&(pursuing||raw.tick-m.lastContactTick<data.hz*.35)});
   const impulse=reactingHits.find(h=>h.style==='pop'&&(h.a===i||h.b===i)&&raw.tick>=h.tick&&raw.tick<h.tick+36);
   const contain=!recovery&&!primary&&!impulse&&!miss&&attending;
   if(miss&&i===miss.actor)target=raw.tick/data.hz<miss.time+.18?miss.heading:target;
   if(contain){target=Math.atan2(carrier[0]-v[0],-(carrier[1]-v[1]));name=speed>.3?'shuffle':'set';}
   if(impulse){target=m.heading;if(speed>.45&&v[2]*Math.sin(target)-v[3]*Math.cos(target)<0){name='backpedal';}}
   // Angular motion (angular.js): a free defender keeps his eyes on the ball and lets his feet solve the direction.
   // Everything that outranks it (contact, recovery, containing a nearby runner, a hit, a shed, a miss) was decided
   // above and wins. The choice is also advanced while he is not free, so the gait weights never go stale.
   const eyes=a.team==='defense'&&!owner&&!recovery&&!primary&&!contain&&!impulse&&!miss&&!escape&&!shed&&raw.tick>=5&&speed>.3;
   const watch=Math.atan2(raw.ball[0]-v[0],-(raw.ball[1]-v[1]));
   const gaitChoice=a.team==='defense'&&!owner?chooseGait(m,{heading:m.heading,watch,vx:v[2],vy:v[3],hz:data.hz,eyes}):null;
   if(eyes){target=gaitChoice.facing;name={run:'run',turn:'run',crossover:'crossover',shuffle:'side-shuffle',backpedal:'backpedal'}[gaitChoice.mode];}
   if(handoff&&i===handoff.actor&&Math.abs(raw.tick-handoff.tick)<6){name='reach';const q=raw.players[handoff.target];if(q)target=Math.atan2(q[0]-v[0],-(q[1]-v[1]));}
   if(thrown&&i===thrown.actor&&raw.tick>=thrown.tick-10&&raw.tick<thrown.tick+11){
    name=thrown.throwType==='lofted'?'lob':thrown.throwType==='bullet'?'zip':'throw';
    ph=(raw.tick-thrown.tick+10)/20*(POSES[name].frames-1);
    const q=raw.players[thrown.target];if(q)target=Math.atan2(q[0]-v[0],-(q[1]-v[1]));
   }
   const losingContest=!!caught&&caught.type==='INTERCEPTION'&&i===thrown?.target&&i!==caught.actor;
   const receiving=!!thrown&&!!caught&&caught.type!=='INCOMPLETE'&&caught.reason!=='batted'&&(i===(caught.type==='INCOMPLETE'?caught.target:caught.actor)||losingContest)&&
    raw.tick>=thrown.tick-3&&raw.tick<caught.tick+(losingContest?12:18)&&!recovery;
   // Running intent keeps a jog/gather gait through low speed. Support steps
   // require a body actually bearing on the runner, not merely low momentum.
   const crowdPressure=carrierLocomotion&&raw.players.some((q,j)=>j!==i&&(q[8]||0)<=raw.tick/data.hz&&
    Math.hypot(q[0]-v[0],q[1]-v[1])<1.02);
   const resisting=!!primary||crowdPressure||!!escape?.wasWrapped;
   const carrierBackstep=carrierLocomotion&&resisting&&!primary&&!impulse&&!receiving&&speed<2&&speed>.12&&
    (v[2]*Math.sin(m.heading)-v[3]*Math.cos(m.heading)<-.10);
   if(carrierBackstep)name='carry';
   const pileBearing=!!membership&&!recovery&&!pocket&&!receiving&&!escape&&!impulse&&m.pileWeight>.12;
   if(pileBearing){
    name=owner?'drive':primary?.kind===1?'wrap':'push';
    const toward=raw.players[m.pile.target];
    if(!owner&&!primary&&toward)target=Math.atan2(toward[0]-v[0],-(toward[1]-v[1]));
   }
   const runningCarrier=carrierLocomotion&&!primary&&!carrierBackstep&&!receiving&&!impulse&&speed>.12&&raw.tick>=5;
   if(runningCarrier&&name==='carry')name='sprint';
   // the body shape always follows the smoothed weights, so a frame in which the eyes rule does not apply
   // (a hit, a brief contact) fades the arms and hips back to the run instead of snapping them
   m.eyesWeight=mix(m.eyesWeight||0,eyes?1:0,.30);
   // a cut read off the path (cuts.js): the foot controller widens the plant and drops the hips, the body leans in
   // (a cut whose window overlaps the end of a block comes in over a few frames once he is running again)
   const cut=cuts[i].find(c=>raw.tick>=c.tick-20&&raw.tick<=c.tick+16)||null,cutAge=cut?(raw.tick-cut.tick)/data.hz:0;
   const cutScale=m.freeSince===null||m.freeSince===undefined?0:ease((raw.tick-m.freeSince)/data.hz/.16);
   m.cut=cut?{...cut,age:cutAge,weight:cutWeight(cut,cutAge)*cutScale}:null;
   const shape=blendShape(m.angular?m.angular.weights:{run:1}),gait=gaitFor(speed,appearances[i].build,m.style,runningCarrier,shape);
   m.phase+=gait.cadence/data.hz; // persistent per-player stride, matched to ground speed
   m.drive+=(2.2+(i%4)*.09)/60;
   if(name==='run'||name==='sprint')ph=m.phase*8;
   if(['backpedal','shuffle','passset'].includes(name))ph=raw.tick/60*8+i*.61;
   if(name==='push'||name==='drive')ph=m.drive*4;
   // A recovering player still steps; instability is an upper-body layer.
   const locomoting=!recovery&&!primary&&!protecting&&!contain&&!carrierBackstep&&!impulse&&['run','sprint','stumble','crossover','side-shuffle','backpedal'].includes(name);
   let p=locomoting?normalize(locomotionPose(m.phase,gait,m.style,owner,shape)):pose(name,ph,m.style);
   if(name==='stumble')p=blendPose(p,pose('stumble'),.32);
   // Keep an open reach as the fallback; contactHands closes only onto a reachable body.
   if(name==='wrap'){p=blendPose(pose('push',m.drive*4,m.style),pose('wrap',0,m.style),.60);p.lean=Math.min(p.lean,.62);}
   const previousHeading=m.heading;
   m.turn=mix(m.turn,Math.atan2(Math.sin(target-previousHeading),Math.cos(target-previousHeading))*12,.15);
   m.accel=mix(m.accel,(speed-m.speed)*60,.16);m.speed=speed;
   p=polishMotion(p,name,{time:raw.tick/60,phase:m.phase,speed,turn:m.turn,accel:m.accel,style:m.style,owner,contactAge:(raw.tick-m.contactTick)/60,impact:m.impact});
   const freeMotion=!recovery&&!primary&&!protecting&&!contain&&!impulse&&!shed&&!escape&&['run','sprint','stand'].includes(name);
   let proximity=0;
   if(freeMotion&&speed>.7){
    for(let other=0;other<n;other++){
     if(data.actors[other].team===a.team)continue;
     // Look only into the forward half-space. A chaser behind the runner should
     // not force an endless cover-up, and distant players keep their arm swing.
     const q=raw.players[other],dx=q[0]-v[0],dy=q[1]-v[1],distance=Math.hypot(dx,dy);
     const forward=(dx*Math.sin(m.heading)-dy*Math.cos(m.heading))/(distance||1);
     if(forward>-.15)proximity=Math.max(proximity,ease((3.25-distance)/1.65));
    }
   }
   m.ready=mix(m.ready||0,proximity,.12);
   if(freeMotion)p=approachMotion(p,m.ready,{owner,style:m.style});
   // A single staggered shoulder check while running a route; no full-body pivot
   // and no interference with the eventual reception animation.
   if(!receiving&&freeMotion&&!owner&&data.playType==='pass'&&/^WR|^TE/.test(a.id)){
    const ballHeading=Math.atan2(raw.ball[0]-v[0],-(raw.ball[1]-v[1]));
    p=shoulderCheck(p,raw.tick/data.hz-(.70+(i%5)*.17),angleDelta(m.heading,ballHeading));
   }
   if(!primary&&shed){
    const e=shed,age=(raw.tick-e.tick)/data.hz;
    if(m.shedTick!==e.tick){
     const q=raw.players[e.target],dx=q?q[0]-v[0]:0,dy=q?q[1]-v[1]:0;
     m.shedTick=e.tick;m.shedSide=Math.sign(dx*Math.cos(m.heading)+dy*Math.sin(m.heading))||(i%2?1:-1);
     m.shedMove=chooseShed({seed:data.seed,actor:i,other:e.target,tick:e.tick,lateral:v[2]*Math.cos(m.heading)+v[3]*Math.sin(m.heading),forward:v[2]*Math.sin(m.heading)-v[3]*Math.cos(m.heading),build:appearances[i].build,forced:data.shedVariant});
    }
    p=shedMotion(p,m.shedMove,{age,side:m.shedSide,style:flavors[i]});
    p=releaseFollow(p,{age,style:flavors[i],owner});
    name='shed-'+m.shedMove;
   }
   if(escape&&!recovery){
    const age=(raw.tick-escape.tick)/data.hz;
    // (a spin a miss held off until part way through has missed its moment: it keeps its posture and does not turn him.
    // Coming in late it swung him from square to half way round in a few frames, the lead weak, seed 1. 5 Oct.)
    if(owner&&escape.carrier==='spin'&&m.escLate?.plan!==escape)m.escLate={plan:escape,late:age>.05};
    p=owner?carrierEscape(p,owner&&escape.carrier==='spin'&&m.escLate.late?{...escape,noTurn:true}:escape,age):uprightMiss(p,escape,age);
   }else if(miss&&escaping&&!recovery&&miss.start>escaping.tick/data.hz){
    // (a miss whose window opens on an escape already under way takes over from it over 0.12 s; the escape used to
    // stop in one frame, and the back's free hand jumped 0.28 m: the inside zone, seed 4, at 2.50 s. 5 Oct.)
    const age=(raw.tick-escaping.tick)/data.hz,fade=1-ease((raw.tick/data.hz-miss.start)/.12);
    if(fade>0)p=blendPose(p,owner?carrierEscape(p,escaping,age):uprightMiss(p,escaping,age),fade);
   }
   m.heading=turnFacing(m.heading,target,!!primary||contain,data.hz);
   if(primary||protecting||contain||carrierBackstep||pileBearing){
    p=supportSteps(p,m,{x:v[0],y:v[1],heading:m.heading,vx:v[2],vy:v[3],width:bodyBuild(appearances[i].build).width,
     hz:data.hz,engaged:!!primary||pileBearing,strain:pileBearing?m.pileWeight:0,style:m.style,previous:m.pose});
    p.head[1]=mix(p.head[1],clamp(-angleDelta(m.heading,target)-p.twist,-.50,.50),.65);
   }
   if(!primary&&!protecting&&!contain&&!carrierBackstep&&!pileBearing)m.steps=null;
   if(locomoting){
    p=plantLocomotion(p,m,{x:v[0],y:v[1],heading:m.heading,vx:v[2],vy:v[3],phase:m.phase,gait,
     width:bodyBuild(appearances[i].build).width,height:bodyBuild(appearances[i].build).height,previous:m.pose,hz:data.hz,style:m.style,shape});
    // eyes on the ball: the head turns toward it as far as a neck allows, over the shoulder when he has turned to run
    if(gaitChoice)p.head[1]=mix(p.head[1],clamp(gaitChoice.look-p.twist,-1.25,1.25),.85*m.eyesWeight);
    if(cut)p=cutMotion(p,cut,cutAge,{owner,scale:cutScale});
    m.freeSince=m.freeSince??raw.tick;
   }else {m.running=null;m.freeSince=null;}
   if(pocket){
    const throwing=['throw','lob','zip'].includes(name),b=bodyBuild(appearances[i].build);
    p=quarterbackSteps(p,m,{x:v[0],y:v[1],vx:v[2],vy:v[3],heading:m.heading,width:b.width,height:b.height,hz:data.hz,style:m.style,previous:m.pose,throwing});
    if(!throwing)name=m.quarterback.action;
   }else m.quarterback=null;
   if(primary?.kind===1){
    const q=raw.players[primary.other],qdx=q[0]-v[0],qdy=q[1]-v[1],gap=Math.hypot(qdx,qdy),ahead=(qdx*Math.sin(m.heading)-qdy*Math.cos(m.heading))/(gap||1);
    p=uprightWrap(p,{style:flavors[i],age:(raw.tick-m.contactTick)/data.hz,distance:gap,owner});p=holdVariation(p,m.contactProfile,{age:(raw.tick-m.contactTick)/data.hz,owner,side:i%2?1:-1});
    // the trailing wrap: a runner pulling away past arm's reach turns the tackler into a low dive at the hips,
    // feet dragging; the runner leans into the load. Faded in and out so a wrap that closes again stands back up.
    // (not inside a pile: packed bodies are not a drag, and the pile layer owns the hips there)
    // (and only within a dive's reach: the simulator opens a wrap from three yards out, and a man that far back
    // is still running, not laid out on the turf)
    const want=owner?0:clamp((gap-.90)/.45)*clamp((2.55-gap)/.45)*clamp((ahead+.1)/.5)*(1-clamp(m.pileWeight*2));
    m.stretch=mix(m.stretch||0,want,.16);m.stretchSide=qdx*Math.cos(m.heading)+qdy*Math.sin(m.heading)>=0?1:-1;
   }else m.stretch=mix(m.stretch||0,0,.16);
   // how long he has been laid out (he sinks to the turf), and the low wrap he settles into when the gap closes
   // again: it builds while he is stretched and fades over about a second and a half once he is on the man
   m.stretchAge=(m.stretch||0)>.45?(m.stretchAge||0)+1/data.hz:Math.max(0,(m.stretchAge||0)-2/data.hz);
   m.lowWrap=Math.max((m.lowWrap||0)*(primary?.kind===1?.988:.94),(m.stretch||0)>.45?clamp(m.stretchAge/.20):0);
   // (the layer rides the smoothed value, so a wrap that breaks while he is horizontal lets him stand up over
   // a few frames instead of snapping upright the frame the simulator drops the contact)
   if(!owner&&(m.lowWrap||0)>.005)p=lowWrap(p,m.lowWrap*(1-(m.stretch||0)),{side:m.stretchSide||1,style:flavors[i]});
   if(!owner&&(m.stretch||0)>.005)p=stretchedWrap(p,m.stretch,{side:m.stretchSide||1,style:flavors[i],age:(raw.tick-m.contactTick)/data.hz,sink:clamp((m.stretchAge-.10)/.30)});
   if(owner&&primary?.kind===1){
    // is anyone hanging off him? the longest trailing wrap on him sets how hard he is dragging
    let drag=0;for(const c of contacts){if(c.kind!==1)continue;const q=raw.players[c.other];if(!q)continue;const dx=q[0]-v[0],dy=q[1]-v[1],g=Math.hypot(dx,dy),behind=-(dx*Math.sin(m.heading)-dy*Math.cos(m.heading))/(g||1);drag=Math.max(drag,clamp((g-.90)/.45)*clamp((behind+.1)/.5));}
    m.drag=mix(m.drag||0,drag,.16);
   }else m.drag=mix(m.drag||0,0,.16);
   if(owner&&(m.drag||0)>.005)p=draggingCarrier(p,m.drag);
   // how close the man his hands are on is, smoothed: the hand-target layer used the live distance, and a
   // tackler closing fast the frame a wrap broke pulled the runner's free hand across his body in one step
   {const q=raw.players[m.partner>=0?m.partner:m.lastPartner];m.handReach=mix(m.handReach||0,q&&(primary||m.handWeight>.01)?clamp((1.85-Math.hypot(q[0]-v[0],q[1]-v[1]))/.45):0,primary?.30:.18);}
   if(primary?.kind===0)p=blockMotion(p,m.blockProfile,{age:(raw.tick-m.contactTick)/data.hz,time:raw.tick/data.hz,style:flavors[i],side:m.blockSide||1,strain:pileBearing?m.pileWeight:0,closing:m.blockClosing||0});
   if(freeMotion&&!owner&&a.team==='offense'&&/^WR|^TE/.test(a.id))p=routeRelease(p,{age:raw.tick/data.hz,style:flavors[i]});
   if(freeMotion)p=movementAccent(p,{style:flavors[i],phase:m.phase,speed,ready:m.ready,owner});
   // the snap: a lineman fires out of his stance over a quarter second rather than standing up in one frame
   if(line(a.id)&&!recovery&&raw.tick>=2&&raw.tick<20)p=fireOff(p,pose('stance',0,m.style),(raw.tick-2)/data.hz);
   // (the pile's weight keeps building while an escape or a catch holds its layer off, and the layer used to come
   // back at that full weight the frame the escape ended: on the toss sweep, seed 14, the back's free hand swung
   // from wide to across his chest in one frame. It now fades back in over about a sixth of a second.)
   const pileFree=!recovery&&!escape&&!pocket&&!receiving;m.pileGate=pileFree?mix(m.pileGate??1,1,.20):0;
   if(m.pile&&m.pileWeight>.001&&pileFree)p=pressurePose(p,{...m.pile,weight:m.pileWeight*m.pileGate,pressure:m.pressure,heading:m.heading,time:raw.tick/data.hz,style:m.style});
   if(receiving){
    const yaw=-angleDelta(m.heading,Math.atan2(raw.ball[0]-v[0],-(raw.ball[1]-v[1])));
    if(m.catchShoulder===undefined)m.catchShoulder=Math.sign(yaw)||1;
    const overShoulder=Math.abs(yaw)>1.40?m.catchShoulder*Math.min(Math.abs(yaw),1.70):yaw;
    m.catchLook=mix(m.catchLook||0,overShoulder,.16);
    const age=(raw.tick-thrown.tick)/data.hz,left=(caught.tick-raw.tick)/data.hz;
    const contestRelease=losingContest?1-ease(-left/.20):1;
    const reach=ease((.48-left)/.32)*contestRelease,secure=owner?clamp(-left/.26):0;
    const placement=caught.placement||thrown.placement;
    const kind=placement==='high'?'highpoint':placement==='backShoulder'?'backshoulder':placement==='lead'?'reachcatch':'catch';
    const originalHands=pose(kind,clamp((.48-left)/.55)*(POSES[kind].frames-1),m.style);
    const hands=reception&&i===reception.actor?receptionHands(originalHands,reception,-left):originalHands;
    p=receiveMotion(p,hands,{look:m.catchLook,pitch:Math.atan2(raw.ball[2]-1.65,Math.max(.4,Math.hypot(raw.ball[0]-v[0],raw.ball[1]-v[1]))),tracking:ease((age+.05)/.22)*contestRelease,reach,secure,owner,lost:losingContest?clamp(-left/.20):0});
    if(owner)name='secure';else if(losingContest)name=left>0?'contest':'miss-catch';else if(reach>.02)name='receive';
   }else m.catchShoulder=undefined;
   const catchAge=reception?(raw.tick/data.hz-reception.time):Infinity;
   if(reception&&i===reception.actor&&!recovery&&!primary&&!pileBearing&&catchAge<reception.contactAge)p=receptionBody(p,reception,catchAge);
   const balance=Number.isFinite(v[6])?v[6]:1;
   const shaken=!recovery&&!receiving&&!pocket&&(v[9]>raw.tick/data.hz||balance<.28);
   const loss=shaken?clamp((.50-balance)/.42):0;
   m.balanceWeight=mix(m.balanceWeight||0,loss,loss>(m.balanceWeight||0)?.24:.12);
   if(!recovery&&!receiving&&!pocket)p=balanceResponse(p,{weight:m.balanceWeight,sign:(i+data.seed)%2?1:-1,owner,engaged:!!primary||pileBearing});
   const rate=primary?.35:locomoting?.40:.28,arms={hands:m.pose.hands,elbows:m.pose.elbows};
   m.pose=blendPose(m.pose,p,rate);
   // OUT OF A CONTACT, THE ARMS EASE (5 Oct). The frame he breaks free his arms went from the contact pose (the free
   // hand out on the man) toward the run's swing at the full 0.40 a frame, while the hand layer let go of the man in
   // the same frame: the back's free hand crossed 0.2-0.4 m in one frame as he broke a tackle (the inside zone,
   // seed 6, at 1.50 s). For a fifth of a second after a contact ends the arms alone start at about a third of that;
   // the body, the escape and the hits keep their speed.
   if(primary)m.heldTick=raw.tick;
   const sinceHeld=(raw.tick-(m.heldTick??-1e9))/data.hz;
   if(!primary&&sinceHeld<.20){const k=rate*mix(.35,1,ease(sinceHeld/.20)),arm=(a,b)=>a.map((v,n)=>mix(v,b[n],k));
    m.pose.hands={L:arm(arms.hands.L,p.hands.L),R:arm(arms.hands.R,p.hands.R)};m.pose.elbows={L:arm(arms.elbows.L,p.elbows.L),R:arm(arms.elbows.R,p.elbows.R)};}
   // INTO A CONTACT, THE ARMS EASE TOO (5 Oct). A contact taken up from free movement sent the arms to its pose at the
   // engaged 0.35 a frame: the left guard picking up a new man on the power, seed 3 (2.65 s), moved both hands a third
   // of a metre in one frame. For a sixth of a second after he takes hold the arms alone start at about a third.
   if(!primary)m.freeTick=raw.tick;
   const sinceFree=(raw.tick-(m.freeTick??-1e9))/data.hz;
   if(primary&&sinceFree<.17){const k=rate*mix(.35,1,ease(sinceFree/.17)),arm=(a,b)=>a.map((v,n)=>mix(v,b[n],k));
    m.pose.hands={L:arm(arms.hands.L,p.hands.L),R:arm(arms.hands.R,p.hands.R)};m.pose.elbows={L:arm(arms.elbows.L,p.elbows.L),R:arm(arms.elbows.R,p.elbows.R)};}
   // Possession/attachment are discrete state; a <0.5 blend would retain the old
   // string forever. The hand-to-tuck position itself uses catchSecure.
   m.pose.ball=p.ball;if(receiving&&p.catchSecure!==undefined)m.pose.catchSecure=p.catchSecure;else delete m.pose.catchSecure;
   // These trajectories are already continuous. Lagging them a second time
   // would slide a planted foot whenever the simulation root moves.
   if(primary||contain||carrierBackstep||pileBearing||locomoting||pocket){m.pose.feet=p.feet;m.pose.knees=p.knees;m.pose.toes=p.toes;}
   if(pocket)m.pose.hip[2]=Math.min(m.pose.hip[2],m.quarterback.maxHip);
   if(locomoting){m.pose.ankle=p.ankle;m.pose.hip[2]=Math.min(m.pose.hip[2],m.running.maxHip);}
   if(recovery){
    const ground=recoverOnGround(recovery,raw.tick/data.hz,m.pose);
    m.pose=ground.pose;name=ground.name;m.heading=angleMix(recovery.heading,recovery.kind==='dive'?recovery.aim:recovery.heading,ease((raw.tick/data.hz-recovery.start)/.17));m.steps=m.running=null;
   }
   // (a switch of hands starts from nothing in its own frame: it used to show a fifth of the way there at once)
   // (and the hands go onto a man taken up from free movement at about half speed for the same sixth of a second)
   m.handWeight=mix(m.handWeight,primary&&!receiving?1:0,primary&&sinceFree<.17?.24*mix(.45,1,ease(sinceFree/.17)):.24);m.handSwitch=m.switchTick===raw.tick?0:mix(m.handSwitch??1,1,.20);
   m.wrapWeight=mix(m.wrapWeight||0,primary?.kind===1&&!owner?1:0,.22);
   // THE PILE'S HOLD ON HIS HANDS (5 Oct). contactHands binds a pile member's free hand to his pile target, and the
   // bind was a yes/no read off the frame: an escape starting or ending, or one frame with no pile target, threw the
   // back's free hand up to half a metre in one sample (the toss, seed 0, at 3.00 s). It now eases on and off here,
   // on the last target he had; and the grip of the last wrap stays with the hands while they let go.
   // (and a pile member whose target changes moves his hands across as a contact does, through the hand switch: the
   // left guard on the power, seed 3, threw his hands from one body to the next, 0.21 m in a sample. 5 Oct.)
   if(m.pile?.target!==undefined){
    if(m.bindTarget!==undefined&&m.bindTarget!==m.pile.target&&(m.bind||0)>.01&&!primary){m.prevPartner=m.bindTarget;m.handSwitch=0;m.prevHand=(m.bind||0)*(m.pileWeight||0)*.94;m.switchTick=raw.tick;}
    m.bindTarget=m.pile.target;
   }
   m.bind=mix(m.bind||0,m.pile&&!escape&&!recovery&&m.bindTarget!==undefined?1:0,.20);
   if(primary?.kind===1)m.gripVariation=m.contactProfile?.id;else if(m.handWeight<.01)m.gripVariation=null;
   return {bind:m.bind,bindTarget:m.bindTarget??-1,gripVariation:m.gripVariation??null,prevHand:m.prevHand??0,pileBearing,stretch:m.stretch||0,lowWrap:owner?0:(m.lowWrap||0)*(1-(m.stretch||0)),drag:m.drag||0,handReach:m.handReach||0,prevPartner:m.prevPartner??-1,handSwitch:m.handSwitch??1,cutKind:cut&&locomoting?cut.kind:null,gaitMode:eyes?gaitChoice.mode:null,blockVariation:primary?.kind===0?m.blockProfile?.id:null,shedMove:!primary&&shed?m.shedMove:null,contactVariation:primary?.kind===1?m.contactProfile?.id:null,evasion:escape?(owner?escape.carrier:recovery?escape.landing:escape.upright):null,flavor:flavors[i],contactAge:(raw.tick-m.contactTick)/data.hz,wrapWeight:m.wrapWeight,contactKind:primary?.kind??m.lastKind,receiving,losingContest,recovery:recovery||null,pile:m.pile?{...m.pile,weight:m.pileWeight}:null,visualHeight:appearances[i].height,facingMode:recovery?'grounded':pocket?'pocket':primary?'contact':carrierBackstep?'brace':pileBearing?'pile':contain?'contain':impulse?'impact':'travel',x:v[0],y:v[1],vx:v[2],vy:v[3],heading:m.heading,pose:m.pose,name,phase:m.phase,partner:primary?.other??(m.handWeight>.01?m.lastPartner:-1),handWeight:m.handWeight,engaged:!!primary,owner,speed,index:i,style:m.style,turn:m.turn,accel:m.accel};
  });
  settlePileBodies(ps,mem,data);
  frames.push({...raw,players:ps});
 }
 c.pileCarrier=pileCarrier;c.pileRanks=pileRanks;
 return frames.at(-1);
}
export function finishReplay(c){
 const {data,frames,end,down,escapes,neuralMisses,handoff,thrown,caught,reception,passDefense,passAttempts,missedFlight,hits,reactingHits,finishingHit,appearances}=c;
 // Which hand reaches for a ball is decided once, from the man's facing as the ball arrives. Deciding it per
 // sample flickered the striking hand when the ball passed from one side of his chest to the other.
 const latchSide=(plan,sign)=>{const f=frames[Math.min(frames.length-1,Math.max(0,plan.tick))].players[plan.actor];if(!f)return;const dx=plan.point[0]-f.x,dy=plan.point[1]-f.y,lateral=dx*Math.cos(f.heading)+dy*Math.sin(f.heading);if(sign)plan.sign=lateral<0?-1:1;else plan.side=lateral<0?'L':'R';};
 if(passDefense)latchSide(passDefense,false);
 for(const plan of passAttempts)latchSide(plan,true);
 // a layout attempt is anchored where he leaves his feet and plays on through the whistle
 const layout=passAttempts.find(p=>p.style==='layout');
 if(layout){const f=frames[Math.min(frames.length-1,Math.max(0,layout.tick-Math.round(.30*data.hz)))].players[layout.actor];layout.start=f;layout.anchor=frames[Math.min(frames.length-1,layout.tick)].players[layout.actor];layout.release=1.95;}
 const filter=points=>{let prev=null;return points.map(p=>(prev=prev?prev.map((v,k)=>mix(v,p[k],.12)):[...p]));};
 const track=filter(filter(frames.map(f=>f.owner>=0?[f.players[f.owner].x,f.players[f.owner].y]:(passDefense||missedFlight)&&f.tick>=(passDefense||missedFlight).tick?(passDefense||missedFlight).point.slice(0,2):f.ball.slice(0,2))).reverse()).reverse();
 const tackle=tacklePlan(data,frames,end,reactingHits),pileFinish=pileFinishPlan(frames,end),pileRelease=planPileRelease(data,frames,end),aftercare=data.practice?null:planAftercare(data,frames,end,pileFinish,pileRelease);
 const coasts=aftercare&&data.outcome.kind!=='TOUCHDOWN'?whistleCoasts(data,frames,appearances,aftercare):null;
 const tail=Math.max(4.1,...[...(aftercare?.exits.values()||[])].map(p=>p.start+p.duration+.25),...[...pileRelease.values()].map(p=>p.clear+p.step+.3),...[...(pileFinish?.plans.values()||[])].map(p=>p.recover+2.25));
 const replay={neuralMisses,reception,passAttempts,missedFlight,pileRelease,passDefense,escapes,tackle,aftercare,coasts,runouts:data.outcome.kind==='TOUCHDOWN'&&!data.practice?touchdownRunouts(data,frames,appearances):null,pileFinish,data,frames,track,end,down,handoff,thrown,caught,hits,reactingHits,finishingHit,duration:1.15+data.duration+tail};
 replay.neuralMotion=neuralMotionPlans(replay);
 replay.holder=holderPlan(data);      // (a field goal or extra point: the holder kneels with it, holder.js)
 const receiverHit=receiverCollisionPlan(data,passDefense);
 if(receiverHit){
  const anchor=sampleReplay(replay,1.15+receiverHit.time),r=anchor.players[receiverHit.receiver],d=anchor.players[receiverHit.actor];
  // Check the actual coast samples as well as projected simulator velocity.
  if(Math.hypot(r.x-d.x,r.y-d.y)<1.12){
   receiverHit.anchors=new Map([[receiverHit.receiver,r],[receiverHit.actor,d]]);
   receiverHit.profile=chooseContact({seed:data.seed,actor:receiverHit.receiver,other:receiverHit.actor,tick:receiverHit.tick,closing:Math.max(6.8,receiverHit.closing),forward:receiverHit.direction[0]*Math.sin(r.heading)-receiverHit.direction[1]*Math.cos(r.heading),side:receiverHit.direction[0]*Math.cos(r.heading)+receiverHit.direction[1]*Math.sin(r.heading)});
   replay.receiverHit=receiverHit;
  }
 }
 // THE SWITCH INTO THE TAKEDOWN (5 Oct). From the contact tick the takedown builds each pose afresh from the frame at
 // that tick, and what the sample had laid on top (a hit he was reacting to, his hands on the tackler) went in one
 // sample: about one film in eight threw the back's head or free hand 0.2-0.5 m there ('heavy-hit' to 'falling'),
 // and the tacklers the same. The takedown now comes in over a tenth of a second from the pose shown just before.
 if(end?.contactTick!==undefined&&replay.tackle&&(!replay.pileFinish||replay.tackle.heavy)){
  const from=sampleReplay(replay,1.15+end.contactTick/data.hz-1e-6);
  replay.takedownFrom=new Map([...replay.tackle.plans.keys()].map(i=>[i,{pose:numericBody(from.players[i].pose),heading:from.players[i].heading}]));
 }
 if(frames.at(-1).players.some(p=>p.pile?.weight>.10)){
  const endPose=sampleReplay(replay,1.15+data.duration-1e-6);
  replay.pileWhistle=endPose.players.map(p=>{
   if(!(p.pile?.weight>.10||p.handWeight>.10||p.engaged))return null;
   if(!replay.pileFinish?.plans.has(p.index))return {pose:p.pose,heading:p.heading};
   const j=joints(p.pose,buildFor(data.actors[p.index].id));
   const ground=Math.min(...Object.entries(j).filter(([k,v])=>Array.isArray(v)&&!['ball','ballAxis'].includes(k)).map(([,v])=>v[2]));
   return {pose:{...p.pose,body:{...p.pose.body,ground}},heading:p.heading};
  });
 }
 return replay;
}
// THE BALL IS IN HIS HANDS FROM THE CATCH ON (5 Oct). The simulator hands a caught ball over a tick after it arrives,
// and in those frames nobody owned it: the ball was drawn where the frame put it, at the catcher's spot and not in his
// hands. Mostly that was a tenth of a second; but when the play ends at the catch (a catch on the sideline, a man hit
// as it arrives) the film stops before the hand-over, and the ball hung frozen in the air through the whistle while
// the catcher walked away from it: about one caught pass in 340, worst 1.4 yd off him. And a catch made and then hit
// (oracle-film.js heldCatch: the arc ends on him, the hit comes later) kept the ball 'in flight' at his middle,
// spinning, until the hit, with his hands still reaching for it. The catch is now where the ball reaches him; from
// there the catcher owns it until the simulator says who does. (Frames marked `settled`: the finish (finish.js) still
// reads such a film as the simulator ended it, so the catcher is not knocked down by a tackle nobody made.)
// (The film given is never changed: when there is something to settle, the replay works on a copy.)
export function settleCatch(data){
 const ev0=data.events.find(e=>e.type==='CATCH'||e.type==='INTERCEPTION'),F0=data.frames,held=data.heldCatch;
 if(!ev0||ev0.actor<0||ev0.tick>=F0.length)return data;
 const heldCatch=held&&held.receiver===ev0.actor&&!held.dislodged&&held.from<ev0.tick,start=heldCatch?held.from:ev0.tick;
 if(!heldCatch&&(F0[start].owner>=0||F0[start].flight))return data;
 const F=F0.slice(),events=data.events.map(e=>e===ev0?{...e}:e),ev=events.find(e=>e.type===ev0.type&&e.tick===ev0.tick&&e.actor===ev0.actor),put=k=>F[k]=F[k]===F0[k]?{...F0[k]}:F[k];
 if(heldCatch){
  for(let k=held.from;k<Math.min(held.until,F.length);k++)put(k).flight=false;
  ev.tick=held.from;events.sort((a,b)=>a.tick-b.tick);
 }else if(ev.tick>=2&&F[ev.tick-1].flight&&!F.slice(ev.tick).some(f=>f.owner>=0)){
  // (with no hand-over at all in the film, oracle-film.js aimed the throw at the simulator's landing spot, up to a
  // yard and a half off the man who caught it: the line under the arc is bent to end within his reach, not on his
  // chest, so a reaching catch still reads as one)
  let a=ev.tick-1;while(a>0&&F[a-1].flight)a--;
  const n=ev.tick-a,from=F[a].ball,end=F[ev.tick-1].ball,to=n>1?[from[0]+(end[0]-from[0])*n/(n-1),from[1]+(end[1]-from[1])*n/(n-1)]:end,at=F[ev.tick].players[ev.actor];
  const gap=Math.hypot(at[0]-to[0],at[1]-to[1]),k0=gap>.5?1-.45/gap:0,dx=(at[0]-to[0])*k0,dy=(at[1]-to[1])*k0;
  if(n>1&&k0>0)for(let k=a;k<ev.tick;k++){const u=(k-a)/n,b=F[k].ball;put(k).ball=[b[0]+dx*u,b[1]+dy*u,b[2]];}
 }
 for(let k=ev.tick;k<F.length&&F[k].owner<0&&!F[k].flight;k++){const f=put(k),p=f.players[ev.actor];f.owner=ev.actor;f.settled=true;f.ball=[p[0],p[1],f.ball[2]];}
 return {...data,frames:F,events};
}
export function prepareReplay(data){
 data=settleCatch(data);
 const c=motionContext(data);
 for(const raw of data.frames)motionFrame(c,raw);
 return finishReplay(c);
}
// Brake from the exact incoming velocity, finish the step, then rest or walk.
// Each athlete has a repeatable delay/gesture rather than an index-group schedule.
function whistleCoasts(data,frames,appearances,aftercare){
 return frames.at(-1).players.map((last,i)=>{
  const plan=aftercare.brakes[i];if(!plan)return null;
  const trait=aftercare.profiles[i],samples=[],memory={phase:last.phase,running:null};let previous=last.pose,heading=last.heading;
  const speed=Math.hypot(last.vx,last.vy),stop=plan.stop,walkAt=plan.release?plan.release.clear+plan.release.step+.55:Math.min(2.82,stop+trait.pause),walkDuration=1.15;
  const side=data.actors[i].team==='offense'?-1:1;
  // Do not walk back through the downed group after braking.
  let walkSide=side;
  for(const [id,exit]of aftercare.exits){const q=frames.at(-1).players[id];for(const [x,y]of [[q.x,q.y],[q.x+exit.offset[0],q.y+exit.offset[1]]])if(Math.abs(plan.point[0]-x)<1.0&&(y-plan.point[1])*side>0&&Math.abs(y-plan.point[1])<2.1)walkSide=-side;}
  for(let tick=0;tick<=Math.ceil(Math.max(4.1,walkAt+walkDuration)*data.hz);tick++){
   const t=tick/data.hz,u=clamp(t/stop),travel=stop*(u-u*u*u+.5*u*u*u*u),fraction=1-ease(u);
   const walking=clamp((t-walkAt)/walkDuration),walkWeight=ease(walking),walkSpeed=walking>0&&walking<1?trait.walk*6*walking*(1-walking)/walkDuration:0;
   const su=plan.release?clamp((t-plan.release.clear)/plan.release.step):u,sd=plan.release?.step||stop;
   const steer=su*su*su*(10+su*(-15+6*su)),steerSpeed=30*su*su*(1-su)*(1-su)/sd;
   const state={x:last.x+last.vx*travel+plan.offset[0]*steer,y:last.y+last.vy*travel+plan.offset[1]*steer+walkSide*trait.walk*walkWeight,vx:last.vx*fraction+plan.offset[0]*steerSpeed,vy:last.vy*fraction+plan.offset[1]*steerSpeed+walkSide*walkSpeed};
   state.x=clamp(state.x,-26.1,26.1);state.y=clamp(state.y,data.goalLine-109,data.goalLine+8.4);
   const moving=Math.hypot(state.vx,state.vy),target=moving>.12?Math.atan2(state.vx,-state.vy):heading;
   heading=angleMix(heading,target,ease((t-(plan.release?.clear||0))/.25)*.16);state.heading=heading;
   let p;
   if(moving>.04){
    const gait=gaitFor(moving,appearances[i].build,last.style);memory.phase+=gait.cadence/data.hz;
    p=normalize(locomotionPose(memory.phase,gait,last.style,last.owner));
    p=polishMotion(p,'run',{time:data.duration+t,speed:moving,phase:memory.phase,accel:t<stop?-speed/stop:0,owner:last.owner,style:last.style});
    p=plantLocomotion(p,memory,{...state,phase:memory.phase,gait,width:bodyBuild(appearances[i].build).width,height:bodyBuild(appearances[i].build).height,previous,hz:data.hz,style:last.style});
   }else{
    p=polishMotion(pose('stand',0,last.style),'stand',{time:data.duration+t,owner:last.owner,style:last.style});
    if(trait.gesture<3)p=settleEquipment(p,t-stop-trait.gestureDelay,trait.gesture,last.owner);
    else if(trait.gesture===3){p.head[1]=.24*Math.sin((t-stop)*1.7+trait.phase)*ease((t-stop)/.3);}
    else if(trait.gesture===4&&!last.owner)p=blendPose(p,pose('tired'),ease((t-stop-.25)/.45)*(1-ease((t-walkAt+.3)/.3))*.7);
    // Complete the loaded step before settling instead of resetting both boots.
    p=blendPose(previous,p,.20);memory.running=null;
   }
   if(moving>.04){
    // Walking out starts from the last gesture, not a new arm pose in one tick.
    const trajectory=p;p=blendPose(previous,p,.28);
    p.feet=trajectory.feet;p.knees=trajectory.knees;p.toes=trajectory.toes;p.ankle=trajectory.ankle;
    p.hip[2]=Math.min(p.hip[2],trajectory.hip[2]);
   }
   p=blendPose(last.pose,p,1-ease((.20-t)/.20));if(last.owner)p.ball='tuckR';previous=p;
   samples.push({...state,pose:p,name:t<stop&&moving>.10?'brake':walkSpeed>.05?'walk':'stand'});
  }
  samples.partner=last.partner;samples.hand=last.handWeight||0;      // (the grip he had at the whistle: sampleCoast lets it go)
  return samples;
 });
}
// (a man in a block at the whistle lets go of him over the fifth of a second his body takes to leave the block; the
// grip used to go in the first sample, and every blocker's and every blocked man's hand jumped 0.2-0.5 m at the whistle:
// the trap, seed 4, twelve of them. 5 Oct.)
function sampleCoast(samples,post,hz){
 const at=Math.min(post*hz,samples.length-1),k=Math.floor(at),a=samples[k],b=samples[Math.min(k+1,samples.length-1)],u=at-k;
 const grip=samples.partner>=0&&samples.hand>.01?samples.hand*(1-ease(post/.20)):0;
 return {x:mix(a.x,b.x,u),y:mix(a.y,b.y,u),heading:angleMix(a.heading,b.heading,u),pose:blendPose(a.pose,b.pose,u),name:a.name,partner:grip>.01?samples.partner:-1,handWeight:grip>.01?grip:0,pile:null};
}
function leaveGround(replay,r,i,post){
 const ex=replay.aftercare?.exits.get(i);if(!ex||post<=ex.start)return r;
 const u=clamp((post-ex.start)/ex.duration),w=ease(u),heading=Math.atan2(ex.offset[0],-ex.offset[1]);
 r.x+=ex.offset[0]*w;r.y+=ex.offset[1]*w;r.heading=angleMix(r.heading,heading,ease(u*2.3));
 const move=normalize(walkPose((post-ex.start)*1.45+replay.aftercare.profiles[i].phase,r.style));
 const stand=pose('stand',0,r.style),p=blendPose(move,stand,ease((u-.82)/.18));
 r.pose=blendPose(r.pose,p,ease(u*2.8));r.name=u<1?'get-clear':'stand';r.handWeight=0;r.partner=-1;
 return r;
}
// The live play is over. Preserve its last velocity in a bounded visual run-out,
// with the same planted-foot controller. No live frame or result is advanced.
function touchdownRunouts(data,frames,appearances){
 const lastFrame=frames.at(-1);
 return lastFrame.players.map((last,i)=>{
  const blocked=last.recovery&&last.recovery.end>data.duration;
  const vx=blocked?0:last.vx,vy=blocked?0:last.vy,speed=Math.hypot(vx,vy);
  let stop=(last.owner?.92:.60)+Math.min(speed,10)*(last.owner?.043:.061)+postPersonality(data.actors[i],data.seed).brake*.09;
  // Stay inside the field/end zone while keeping the initial velocity continuous.
  if(speed>.01){
   const limits=[vx>0?(26.05-last.x)/vx:vx<0?(-26.05-last.x)/vx:Infinity,
    vy>0?(data.goalLine+8.5-last.y)/vy:vy<0?(data.goalLine-109-last.y)/vy:Infinity];
   stop=Math.max(.12,Math.min(stop,2*Math.max(.06,Math.min(...limits))));
  }
  const samples=[],memory={phase:last.phase,running:null};let previous=last.pose;
  for(let tick=0;tick<=Math.ceil((stop+.25)*data.hz);tick++){
   const t=tick/data.hz,u=clamp(t/stop),travel=stop*(u-u*u*u+.5*u*u*u*u),fraction=1-ease(u);
   const state={x:last.x+vx*travel,y:last.y+vy*travel,vx:vx*fraction,vy:vy*fraction,heading:angleMix(last.heading,speed>.2?Math.atan2(vx,-vy):last.heading,ease(t/.30))};
   const moving=speed*fraction,gait=gaitFor(moving,appearances[i].build,last.style);memory.phase+=gait.cadence/data.hz;
   let p=normalize(locomotionPose(memory.phase,gait,last.style,last.owner));
   p=polishMotion(p,'run',{time:data.duration+t,speed:moving,phase:memory.phase,accel:-speed/stop,owner:last.owner,style:last.style});
   p=plantLocomotion(p,memory,{...state,phase:memory.phase,gait,width:bodyBuild(appearances[i].build).width,height:bodyBuild(appearances[i].build).height,previous,hz:data.hz,style:last.style});
   const idle=polishMotion(pose('stand',0,last.style),'stand',{time:data.duration+t,owner:last.owner,style:last.style});
   p=blendPose(p,idle,ease((t-stop+.08)/.30));
   p=blendPose(last.pose,p,ease(t/.15));previous=p;
   samples.push({...state,pose:p,phase:memory.phase,speed:moving});
  }
  return {samples,stop,owner:last.owner,blocked};
 });
}
function touchdownPlayer(replay,r,i,post){
 const plan=replay.runouts[i],frames=plan.samples,at=Math.min(post*replay.data.hz,frames.length-1),k=Math.floor(at),a=frames[k],b=frames[Math.min(k+1,frames.length-1)],u=at-k;
 r={...r,x:mix(a.x,b.x,u),y:mix(a.y,b.y,u),heading:angleMix(a.heading,b.heading,u),pose:blendPose(a.pose,b.pose,u),name:post<plan.stop?'run-out':'stand',partner:-1,handWeight:0,pile:null};
 const carrier=replay.runouts[replay.frames.at(-1).owner],ownerStop=carrier?.stop||1.3;
 const last=replay.frames.at(-1),near=last.owner>=0&&Math.hypot(last.players[i].x-last.players[last.owner].x,last.players[i].y-last.players[last.owner].y)<4;
 const celebrating=replay.data.actors[i].team===replay.data.actors[last.owner]?.team&&near;
 const age=post-Math.max(plan.stop+.22,ownerStop+.22)-(r.owner?0:.10+replay.aftercare.profiles[i].brake*.34);
 if(celebrating&&age>=0&&age<1.35){r.pose=celebrateMotion(r.pose,age,r.style,r.owner);r.name='celebrate';}
 const trait=replay.aftercare.profiles[i],walkAt=Math.min(3.0,Math.max(2.65+trait.brake*.45,plan.stop+(celebrating?1.6:trait.pause)));
 if(post>walkAt){
  const z=clamp((post-walkAt)/1.1),sign=replay.data.actors[i].team==='offense'?-1:1;
  r.y+=sign*.75*ease(z);r.heading=angleMix(r.heading,sign<0?0:Math.PI,ease(z*3));
  r.pose=blendPose(r.pose,normalize(walkPose((post-walkAt)*1.35+i*.31,r.style)),ease(z*5)*(1-ease((z-.82)/.18)));r.name=z<1?'walk':'stand';
 }
 return r;
}
export function sampleReplay(replay,t){
 const {data,frames,end,down}=replay,sim=clamp(t-1.15,0,data.duration),at=sim*data.hz,k=Math.min(Math.floor(at),frames.length-1),u=at-k,f=frames[k],g=frames[Math.min(k+1,frames.length-1)],post=t-1.15-data.duration;
 // (the weights the hand and wrap layers read are blended between the two frames like the pose, not stepped at each;
 // a man already on his way down keeps his frame's, hands off)
 const between=(p,q)=>{const o={};if(p.recovery)return o;for(const k of ['handWeight','handReach','stretch','lowWrap','drag','wrapWeight','bind'])if(typeof p[k]==='number'&&typeof q[k]==='number')o[k]=mix(p[k],q[k],u);
  if(p.pile&&q.pile&&p.pile.carrier===q.pile.carrier)o.pile={...p.pile,weight:mix(p.pile.weight,q.pile.weight,u)};
  if(p.partner===q.partner&&p.prevPartner===q.prevPartner)o.handSwitch=mix(p.handSwitch??1,q.handSwitch??1,u);return o;};
 const players=f.players.map((p,i)=>{const q=g.players[i];let r={...p,...between(p,q),x:mix(p.x,q.x,u),y:mix(p.y,q.y,u),heading:angleMix(p.heading,q.heading,u),pose:blendPose(p.pose,q.pose,u)};
  if(t<1.15){
   // The man with the ball waits in the pose he starts the play from. He used to stand upright with it tucked
   // and then drop into his first frame in one step, which read as a bobble at the snap.
   if(i!==f.owner){r.name=line(data.actors[i].id)?'stance':'set';
    r.pose=polishMotion(pose(r.name,0,r.style),r.name,{time:t,style:r.style,owner:r.owner});}
   r.heading=data.actors[i].team==='offense'||['cuts','party'].includes(data.id)?Math.PI:0;r.engaged=false;
  }
  if(post>=0){
   r.engaged=false;r.pileBearing=false;
   const last=frames.at(-1).players[i],delay=(i===end?.actor?0:.04+(i%3)*.025);
   if(!down.has(i)&&last.recovery&&sim+post<last.recovery.end+.12){
    const ground=recoverOnGround(last.recovery,sim+post,pose('stand',0,r.style));
    r.pose=ground.pose;r.name=ground.name;r.heading=last.recovery.kind==='dive'?last.recovery.aim:last.recovery.heading;r.handWeight=0;r.partner=-1;
   }else if(i===end?.actor&&end.type==='QB_SLIDE'){
    r=finishSlidePlayer(replay,r,i,post);
   }else if(replay.runouts){
    r=touchdownPlayer(replay,r,i,post);
   }else if(replay.coasts?.[i]){
    r={...r,...sampleCoast(replay.coasts[i],post,data.hz)};
   }else if(down.has(i)&&replay.tackle?.plans.has(i)&&(!replay.pileFinish||replay.tackle.heavy)){
    r=finishContactPlayer(replay,r,i,post);intoTakedown(replay,r,i,sim+post);
    // (a fall that began before the whistle has its hands off already: they went back onto the man at the whistle, the
    // runner's free hand 0.38 m in a sample, the inside zone c3d, seed 3. 5 Oct.)
    if(replay.end.contactTick!==undefined){r.handWeight=0;r.partner=-1;}
   }else if(down.has(i)&&replay.pileFinish?.plans.has(i)){
    r=finishPilePlayer(replay,r,i,post);
   }else if(down.has(i)){
    const hit=replay.finishingHit,popped=hit?.style==='pop',heavy=hit&&hit.power>.55;
    const sign=hit?.b===end.actor?1:-1;
    const head=heavy?Math.atan2(hit.dir[0]*sign,-hit.dir[1]*sign):frames[Math.max(0,frames.length-12)].players[end.actor].heading;
    const facing=popped?frames[Math.max(0,hit.tick-1)].players[i].heading:last.heading;
    const alignment=Math.cos(facing-head),side=heavy&&Math.abs(alignment)<.35;
    const fall=popped?1:ease((post-.035-delay)/(heavy?.30:.42)),rest=popped?popRest(replay,hit,i).rest:pose('down',0,side?2:alignment>0?0:1);
    if(!popped){if(side)rest.body.roll*= -Math.sign(Math.sin(last.heading-head))||1;else rest.body.roll=(i===end.actor?.14:-.12);}
    if(i===end.actor)rest.ball='tuckR';
    // Land from the actual driven pose. The tumble has one direction and one continuous translation.
    const cutDown=i===end.actor&&!end.participants.length&&!popped;
    if(cutDown){
     const incoming=frames[Math.max(0,frames.length-5)].players[i],speed=Math.hypot(incoming.vx,incoming.vy);
     const direction=speed>.25?[incoming.vx/speed,incoming.vy/speed]:[Math.sin(last.heading),-Math.cos(last.heading)];
     const landing=directedRest(last,direction,last.style,true);
     Object.assign(rest,landing);
     r.pose=supportLoss(last.pose,rest,{age:post,duration:.40,sign:i%2?1:-1,owner:true,blend:blendPose});
    }else r.pose=blendPose(last.pose,rest,fall);
    r.name=fall<1?'falling':'down';
    r.heading=facing;
    const travel=popped?0:heavy?.27+hit.power*.23:.27;
    r.x+=Math.sin(head)*travel*fall;r.y-=Math.cos(head)*travel*fall;
    const recoverAt=replay.aftercare?.exits.get(i)?.recover??(1.25+(i%3)*.16);
    if(post>recoverAt){const up=post-recoverAt;r.pose=blendPose(rest,pose('rise',up*3.5,0),ease(up/.3));r.name='rise';if(up>.65){r.pose=blendPose(r.pose,pose('stand',0,r.style),ease((up-.65)/.36));r.name=up>1.01?'stand':'rise';}}
   }else if(last.pile?.role==='support'&&last.pile.weight>.10){
    const brace=pose('set',0,r.style);brace.head[0]=.15;
    const settled=polishMotion(pose('stand',0,r.style),'stand',{time:t,style:r.style});
    r.pose=blendPose(last.pose,blendPose(brace,settled,ease((post-.40)/.85)),ease(post/.28));r.name='brace';
   }else if(data.outcome.kind==='TOUCHDOWN'&&data.actors[i].team===data.actors[f.owner]?.team&&Math.hypot(last.x-f.players[f.owner].x,last.y-f.players[f.owner].y)<4&&post>.14&&post<1.85){
    const age=post-.14-(i===f.owner?0:.16+(i%3)*.06);
    const idle=polishMotion(pose('stand',0,r.style),'stand',{time:t,style:r.style,owner:r.owner});
    r.pose=blendPose(last.pose,celebrateMotion(idle,Math.max(0,age),r.style,r.owner),ease(post/.18));r.name=age>=0&&age<1.35?'celebrate':'stand';
   }
   else {
    const resting=i%3===0&&post>.55&&data.outcome.kind!=='TOUCHDOWN';
    const idle=resting?blendPose(pose('stand',0,r.style),pose('tired'),ease((post-.55)/.35)):pose('stand',0,r.style);
    let restingPose=polishMotion(idle,resting?'tired':'stand',{time:t,style:r.style,owner:r.owner});
    const equipment=settleEquipment(restingPose,post-.32-(i%4)*.12,r.style,r.owner);
    restingPose=blendPose(equipment,restingPose,resting?ease((post-.55)/.35):0);
    r.pose=blendPose(last.pose,restingPose,ease(post/.25));r.name=resting?'tired':'stand';
   }
   const supportPlan=replay.pileFinish?.plans.get(i),releasePlan=replay.pileRelease.get(i),walkAt=supportPlan?supportPlan.recover+1:releasePlan?releasePlan.clear:down.has(i)?2.45:1.8+(i%4)*.12;
   if(!replay.runouts&&!replay.coasts?.[i]&&!replay.aftercare?.exits.has(i)&&post>walkAt){
    const z=clamp((post-walkAt)/(supportPlan?1.05:1.25)),side=data.actors[i].team==='offense'?-1:1;
    r.x+=(i%3-1)*.32*ease(z);r.y+=side*1.15*ease(z);
    r.heading=angleMix(r.heading,side<0?0:Math.PI,ease(z*3));
    const walking=normalize(walkPose((post-walkAt)*1.4+i*.31,r.style));
    const settled=polishMotion(pose('stand',0,r.style),'stand',{time:t,style:r.style,owner:r.owner});
    r.pose=blendPose(r.pose,blendPose(walking,settled,ease((z-.80)/.20)),ease(z*5));r.name=z>=1?'stand':'walk';
   }
   r=leaveGround(replay,r,i,post);
   // (a catch still being gathered in at the whistle goes on into the tuck as it would have: the ball used to jump from
   // his hands to his ribs in one frame. settleCatch.)
   const securing=r.owner&&replay.caught&&i===replay.caught.actor?clamp((data.duration+post-replay.caught.tick/data.hz)/.26):1;
   if(securing<1)r.pose=receiveMotion(r.pose,r.pose,{secure:securing,owner:true});
   else if(r.owner)r.pose={...r.pose,ball:'tuckR'};
  }
  return r;
 });
 if(post>=0){
  for(const p of players){
   const release=replay.pileRelease.get(p.index);if(!release||post>release.clear)continue;
   const last=frames.at(-1).players[p.index],anchor=replay.pileWhistle?.[p.index],loaded=anchor?.pose||last.pose;
   const upright=ease((post-release.lift)/release.duration),hands=ease((post-release.hold)/release.hands);
   const next=p.pose,settle=Math.sin(Math.PI*clamp(post/(release.lift+.25)))*(1-upright);
   p.pose=blendPose(loaded,next,upright);
   p.pose.lean+=.07*settle;p.pose.hip[2]-=.045*settle;
   for(const side of ['L','R']){
    p.pose.hands[side]=loaded.hands[side].map((v,k)=>mix(v,next.hands[side][k],hands));
    p.pose.elbows[side]=loaded.elbows[side].map((v,k)=>mix(v,next.elbows[side][k],hands));
   }
   p.heading=angleMix(anchor?.heading??last.heading,p.heading,upright);
   p.pile={...last.pile,weight:last.pile.weight*(1-hands)};p.handWeight*=1-hands;
   p.name=post<release.hold?'settle-pile':upright<1?'release-pile':p.name;
  }
  if(post<1.12){
   const finishing=players.map(p=>{const holdsPile=replay.pileFinish?.plans.has(p.index)&&p.index!==end.actor,keep=holdsPile?1-ease((post-.62)/.50):1-ease(post/.24);
    // (the pile's hold fades with the hands: a carrier's pile weight used to keep his free hand on a tackler until the window shut)
    return {...p,handWeight:p.handWeight*keep,pile:p.pile?{...p.pile,weight:p.pile.weight*keep}:p.pile};});
   contactHands(finishing,data,sim+post);for(let i=0;i<players.length;i++)players[i].pose=finishing[i].pose;
  }
 }
 if(t>=1.15&&post<.22)for(const p of players){
  if(p.recovery&&sim+Math.max(0,post)<p.recovery.end+.12)continue;
  const clock=sim+Math.max(0,post),h=impactFor(replay.reactingHits,p.index,clock);if(!h)continue;
  const recoil=q=>{const sign=p.index===q.b?1:-1,dx=q.dir[0]*sign,dy=q.dir[1]*sign;return [dx*Math.sin(p.heading)-dy*Math.cos(p.heading),dx*Math.cos(p.heading)+dy*Math.sin(p.heading)];};
  // TWO HITS CLOSE TOGETHER (4 Oct). The hardest hit in reach leads, and that can be one that has not landed yet (a
  // man braces 0.14 s early). The hit he was still reacting to used to vanish in that frame and his body snapped
  // back upright: on the toss sweep (seed 14) the back was hit at 1.60 s and harder at 1.85 s, and at 1.72 s his
  // head jumped 0.29 m in one frame. Every other hit he is still feeling now plays under the lead, the body only,
  // and gives way to the lead as it lands: two full-power hits added together bent the body past what the rig
  // solves smoothly. With one hit, nothing changes.
  const under=impactsFor(replay.reactingHits,p.index,clock).filter(q=>q!==h);
  if(under.length){
   const base=p.pose;let u=base;
   for(const q of under){
    const [forward,lateral]=recoil(q),age=clock-q.time,fade=1-ease(post/.22),attachment=u.ball;
    if(q.style==='pop')u=popMotion(u,age,q.power*fade,p.owner);
    else if(q.style==='power'){
     u=heavyImpact(u,{age,power:q.power,forward,side:lateral,delivering:q.kind===1&&!p.owner,owner:p.owner,style:p.flavor||0});
     if(age>=0&&age<.30&&post<0)p.name='heavy-hit';
    }else u=hitMotion(u,age,q.power*fade,forward,lateral,q.kind===1&&!p.owner,p.owner);
    if(q.kind>0)u=contactLoad(u,q.profile,{age,side:lateral,forward,owner:p.owner,delivering:!p.owner,power:q.power*.45*(q.style==='pop'?fade:1),transient:true});
    if(p.receiving)u.ball=attachment;
   }
   const k=impactWeight(h,clock-h.time);p.pose=k>0?blendPose(base,u,1-k):u;
  }
  const [forward,lateral]=recoil(h);
  if(h.style==='pop'){
   const age=clock-h.time;
   if(age>=0)p.heading=angleMix(p.heading,frames[Math.max(0,h.tick-1)].players[p.index].heading,1-ease(post/.22));
   p.pose=popMotion(p.pose,age,h.power*(1-ease(post/.22)),p.owner);p.pose=contactLoad(p.pose,h.profile,{age,side:lateral,forward,owner:p.owner,delivering:!p.owner,power:h.power*.45*(1-ease(post/.22)),transient:true});
   p.partner=-1;p.handWeight=0;p.engaged=false;
   if(h===replay.finishingHit&&p.index===end?.actor&&age>=0){
    const {start,rest}=popRest(replay,h,p.index),fall=ease((age-.018)/.30);
    p.pose=contactSequence(popMotion(start.pose,0,h.power,start.owner),rest,h.profile,{age:Math.max(0,age-.018),owner:start.owner,side:Math.sign(lateral)||1,blend:blendPose});
    p.name=fall<1?'falling':'down';
   }else if(age<.32)p.name='pop';
  }else {
   const attachment=p.pose.ball;
   if(h.style==='power'){
    p.pose=heavyImpact(p.pose,{age:clock-h.time,power:h.power,forward,side:lateral,delivering:h.kind===1&&!p.owner,owner:p.owner,style:p.flavor||0});
    if(clock-h.time>=0&&clock-h.time<.30&&post<0)p.name='heavy-hit';
   }else p.pose=hitMotion(p.pose,clock-h.time,h.power*(1-ease(post/.22)),forward,lateral,h.kind===1&&!p.owner,p.owner);
   if(h.kind>0)p.pose=contactLoad(p.pose,h.profile,{age:clock-h.time,side:lateral,forward,owner:p.owner,delivering:!p.owner,power:h.power*.45,transient:true});
   if(p.receiving)p.pose.ball=attachment;
  }
 }
 // Reconnect palms after transient hit recoil (the pile's clearance is already in the frame poses: settlePileBodies).
 if(post<0&&t>=1.15)contactHands(players,data,sim);
 // (only for the men the takedown finishes after the whistle as well. In a gang tackle the pile finishes them
 // (finishPilePlayer, from the frame pose at the whistle), and the back used to go a fifth of a second into his
 // takedown and then come back up into the pile's own fall: on the toss, seed 5, his head dropped 0.25 m and rose
 // 0.44 m again across the whistle. 5 Oct.)
 if(post<0&&end?.contactTick!==undefined&&sim>=end.contactTick/data.hz&&replay.tackle&&(!replay.pileFinish||replay.tackle.heavy)){
  for(let i=0;i<players.length;i++)if(replay.tackle.plans.has(i)&&down.has(i)){const p=players[i];finishContactPlayer(replay,p,i,sim-data.duration);intoTakedown(replay,p,i,sim);p.handWeight=0;p.partner=-1;}
 }
 const defense=replay.passDefense,clock=sim+Math.max(0,post),defenseAge=defense?clock-defense.time:Infinity;
 if(defense&&t>=1.15&&defenseAge>=-.30&&defenseAge<.60){
  const p=players[defense.actor];
  if(p&&!p.recovery&&!p.owner){p.pose=passBreakMotion(p.pose,defense,{age:defenseAge,x:p.x,y:p.y,heading:p.heading});p.name='pass-breakup';p.handWeight=0;p.partner=-1;}
 }
 const attempts=[];
 if(t>=1.15)for(const plan of replay.passAttempts){
  const p=players[plan.actor],age=clock-plan.time;if(!p||p.owner||p.recovery||p.receiving||p.engaged||(post>=0&&down.has(p.index)))continue;
  if(plan.style==='layout'&&plan.start){
   // the dive: body from the layout, root from the sim until the ball passes, then held where he landed and slid
   if(age<-.32||age>plan.release+.35)continue;
   const action=layoutMotion(plan.start.pose,age,{pose,blend:blendPose,side:plan.sign||1}),w=1-ease((age-plan.release)/.35);
   p.pose=blendPose(p.pose,action.pose,w);p.name=w>.5?action.name:p.name;p.handWeight=0;p.partner=-1;p.engaged=false;
   if(age>=0){const slide=.55*(1-Math.exp(-age/.22)),h=plan.anchor.heading;const ax=plan.anchor.x+Math.sin(h)*slide,ay=plan.anchor.y-Math.cos(h)*slide;p.x=mix(p.x,ax,w);p.y=mix(p.y,ay,w);p.heading=angleMix(p.heading,h,w);}
   attempts.push({actor:plan.actor,style:plan.style});continue;
  }
  if(age<-.48||age>.68)continue;
  p.pose=passAttemptMotion(p.pose,plan,{age,x:p.x,y:p.y,heading:p.heading});p.name=plan.defense?'ball-swat':plan.style==='watch'?'watch-ball':plan.style==='drop'?(age<.08?'catch-attempt':'drop'):age<.10?'catch-attempt':'miss-catch';p.handWeight=0;p.partner=-1;
  attempts.push({actor:plan.actor,style:plan.style});
 }
 const receiverHit=replay.receiverHit,hitAge=receiverHit?clock-receiverHit.time:-Infinity;
 if(receiverHit&&hitAge>=0)for(const i of [receiverHit.receiver,receiverHit.actor])players[i]=finishReceiverContact(replay,players[i],i,hitAge);
 const receiverImpact=receiverHit&&hitAge>=0&&hitAge<.60?{style:'power',a:receiverHit.actor,b:receiverHit.receiver,kind:1,tick:receiverHit.tick,age:hitAge,power:receiverHit.power,flair:true,x:players[receiverHit.receiver].x,y:players[receiverHit.receiver].y}:null;
 if(post>=0&&post<.18&&replay.pileWhistle){
  const release=ease(post/.18);
  // (both poses are put on the numeric centring/ground scale first: a blend of a `center: true` body with one
  // carrying a centreBlend number kept the number whatever the weight, and the head jumped when the window closed)
  // (numericBody)
  for(const p of players){const anchor=replay.pileWhistle[p.index];if(!anchor||p.recovery)continue;
   p.pose=blendPose(numericBody(anchor.pose),numericBody(p.pose),release);p.heading=angleMix(anchor.heading,p.heading,release);
  }
 }
 const neuralActions=t>=1.15?applyNeuralMotion(replay,players,clock,{pose,blend:blendPose}):[];
 if(replay.holder)holderLayer(replay.holder,players,clock,{blend:blendPose,angleMix});
 const looseBall=t>=1.15?(defense?breakupBall(defense,clock,data.hz):replay.missedFlight?incompleteBall(replay.missedFlight,clock,data.hz):null):null;
 return {neuralActions,passAttempts:attempts,receiverContact:receiverImpact?{actor:receiverHit.actor,receiver:receiverHit.receiver,power:receiverHit.power}:null,impacts:t>=1.15?[...activeImpacts(replay.hits,sim+Math.max(0,post)),...(receiverImpact?[receiverImpact]:[])]:[],camera:replay.track[k].map((v,i)=>mix(v,replay.track[Math.min(k+1,replay.track.length-1)][i],u)+(post>=0&&replay.runouts&&f.owner>=0?(i===0?players[f.owner].x-f.players[f.owner].x:players[f.owner].y-f.players[f.owner].y):0)),breakup:defenseAge>=-.30&&defenseAge<.60?{actor:defense.actor,style:defense.name}:null,looseBall:!!looseBall,time:t,sim,post,players,owner:f.owner,ball:looseBall||f.ball.map((v,i)=>mix(v,g.ball[i],u)),flight:f.flight,outcome:data.outcome,done:t>=replay.duration};
}


// The same landing direction applies to both participants, expressed in their
// own body frames. The tackler follows through or catches himself on a knee.
function directedRest(r,direction,style,owner){
 const forward=direction[0]*Math.sin(r.heading)-direction[1]*Math.cos(r.heading),side=direction[0]*Math.cos(r.heading)+direction[1]*Math.sin(r.heading);
 const rest=pose('down',0,Math.abs(side)>.60?2:forward>=0?0:1),tilt=1.49;
 rest.lean=.035;rest.twist=0;
 rest.body={...rest.body,pitch:-Math.asin(clamp(forward*Math.sin(tilt),-1,1)),roll:Math.atan2(side*Math.sin(tilt),Math.cos(tilt)),yaw:0,ground:.10,center:true};
 rest.head=[.08,style%2?.12:-.12];
 if(style%3===0){rest.feet.L=[-.19,.18,.25];rest.feet.R=[.19,-.18,.09];}
 else if(style%3===1){rest.feet.L=[-.20,-.12,.08];rest.feet.R=[.20,.23,.32];}
 else {rest.feet.L=[-.18,.16,.22];rest.feet.R=[.21,.05,.12];}
 rest.hands.L=[-.32,.32,-.18];rest.elbows.L=[-.95,.25,-.25];
 if(owner)rest.ball='tuckR';else {rest.hands.R=[.32,.30,-.19];rest.elbows.R=[.95,.25,-.25];}
 return rest;
}
function tackleLoading(base,plan,age,owner){
 const loaded=blendPose(base,base,0),load=Math.sin(Math.PI*clamp(age/.18));
 loaded.hip[2]-=(owner?.11:.08)*load;loaded.head[0]+=.05*load;
 if(owner){
  if(plan.family==='leg-fold'){loaded.hip[2]-=.14*load;loaded.lean+=.20*load;loaded.hands.L[1]+=.16*load;}
  else if(plan.family==='rear-drag'){loaded.lean-=.10*load;loaded.hands.L[0]-=.15*load;loaded.roll+=plan.side*.13*load;}
  else if(plan.family==='turn-down'){loaded.twist+=plan.side*.32*load;loaded.roll+=plan.side*.12*load;}
  else if(plan.family==='side-wrap'){loaded.roll+=plan.side*.24*load;loaded.hands.L[1]+=.12*load;}
  else if(plan.family==='drive-through'){loaded.lean+=.22*load;loaded.hands.L[1]+=.18*load;loaded.hands.L[2]-=.10*load;}
  else if(plan.family==='front-clamp'){loaded.lean-=.16*load;loaded.hip[2]-=.07*load;loaded.hands.L[0]-=.10*load;}
  else {loaded.lean-=.13*load;loaded.hands.L[0]-=.20*load;}
 }else if(plan.role==='follow'){loaded.lean+=.18*load;loaded.head[1]+=plan.side*.18*load;}
 return loaded;
}
function finishContactPlayer(replay,r,i,post){
 const plan=replay.tackle.plans.get(i),terminal=replay.frames.at(-1).players[i],last=replay.frames[replay.end.contactTick??replay.frames.length-1].players[i],owner=i===replay.end.actor;
 const brace=plan.role==='brace'||plan.role==='kneel'||plan.role==='post';
 // the swing of a swing-down or a slam turns him on the way to the ground
 const finishHeading=last.heading+contactPivot(plan.profile,owner)*plan.side+(plan.swing||0)*plan.side;
 let rest=directedRest({...last,heading:finishHeading},plan.direction,plan.style,owner);
 rest=takedownRest(rest,plan,owner);
 if(brace){
  rest=pose('rise',0,0);rest.hip=[0,.08,plan.role==='brace'?.75:.48];rest.lean=plan.role==='brace'?.29:.58;rest.head=[.18,0];
  const front=plan.style%2?'R':'L',back=front==='L'?'R':'L';
  const width=plan.profile.motion?.width??.24;
  rest.feet[front]=[front==='L'?-width:width,.28,.07];rest.feet[back]=[back==='L'?-width:width,-.38,.07];if(plan.role!=='brace')rest.knees[back]=[0,.2,-1];
  rest.hands={L:[-.32,.30,-.30],R:[.32,.24,-.22]};
 }
 if(plan.role==='post'){rest=pose('set',0,last.style);rest.lean=.36;rest.hip[2]=.86;rest.hands={L:[-.34,.29,-.28],R:[.35,.28,-.30]};}
 rest=contactRest(rest,plan.profile,{owner,side:plan.side,brace});
 // Buckle, travel with the hit, then absorb the landing. No pre-fall idle delay.
 const advance=(replay.end.tick-(replay.end.contactTick??replay.end.tick))/replay.data.hz;
 const age=Math.max(0,post+advance-plan.delay),fall=contactFall(plan.profile,age);
 const load=age=>takedownLoad(plan.profile?contactLoad(last.pose,plan.profile,{age,owner,side:plan.side}):tackleLoading(last.pose,plan,age,owner),plan,age,owner);
 const beat={owner,side:plan.side,brace,blend:blendPose};
 r.pose=contactSequence(load(age),rest,plan.profile,{...beat,age,firstBeat:takedownPace(plan,load(0),rest,beat,buildFor(replay.data.actors[i].id))});
 // a de-cleat or a slam takes his hips off the ground on the way over
 if(plan.lift>0){const lift=Math.sin(Math.PI*clamp(age/.36))*plan.lift;r.pose={...r.pose,hip:[r.pose.hip[0],r.pose.hip[1],r.pose.hip[2]+lift]};}
 // Centering is continuous through the support beat, so planted legs do not jump. Only after the whistle may
 // the root leave the simulator's: the takedown's extra travel - the share of the fall still to come at the whistle -
 // kept inside the field. (5 Oct: spread over at least TRAVEL_MIN rather than riding the fall's own curve. With the
 // fall starting 0.12 s before the whistle (read-lab.js FALL_LEAD) the slide met the steepest part of the fall, and
 // the runner's head or hand went 0.20-0.24 m a sample on the trap, seed 6, and the toss, seed 4.)
 if(post>=0){const at=Math.max(0,advance-plan.delay),span=Math.max(TRAVEL_MIN,(plan.profile?.duration??.38)-at),travel=(1-contactFall(plan.profile,at))*ease(post/span);r.x=clamp(terminal.x+plan.offset[0]*travel,-26.1,26.1);r.y=clamp(terminal.y+plan.offset[1]*travel,replay.data.goalLine-109,replay.data.goalLine+8.4);}
 r.takedown=plan.takedown;
 r.heading=angleMix(last.heading,finishHeading,fall);
 r.name=fall<1?'falling':plan.role==='post'?'brace':brace?'kneel':'down';r.finishStyle=plan.family;r.contactVariation=plan.profile?.id;
 // A separate pop may have completed its fall while the sim was still live.
 // Continue that same rest/heading through the whistle instead of restarting
 // from the cached locomotion pose when the transient impact layer expires.
 if(owner&&replay.finishingHit?.style==='pop'&&replay.end.contactTick===undefined){
  const hit=replay.finishingHit,pop=popRest(replay,hit,i),land=ease((replay.data.duration+post-hit.time-.018)/.30);
  rest=pop.rest;r.pose=contactSequence(popMotion(pop.start.pose,0,hit.power,true),rest,hit.profile,{age:Math.max(0,replay.data.duration+post-hit.time-.018),owner:true,side:plan.side,blend:blendPose});
  r.heading=pop.start.heading;r.x=last.x;r.y=last.y;r.name=land<1?'falling':'down';r.contactVariation=hit.profile?.id;r.handWeight=0;r.partner=-1;
 }
 r.handWeight*=brace?1-ease(post/.15):1-ease((post-.12)/.28);
 if(post>.42){r.partner=-1;r.handWeight=0;}
 const recoverAt=replay.aftercare?.exits.get(i)?.recover??(owner?1.75:1.35);
 if(post>recoverAt){
  const up=post-recoverAt,rise=pose('rise',up*3.4);rise.body={...rise.body,ground:.07,center:true};
  r.pose=blendPose(rest,rise,ease(up/.30));r.name='rise';
  if(up>.62){const stand=pose('stand',0,r.style);stand.body={...stand.body,ground:.07,center:true};r.pose=blendPose(r.pose,stand,ease((up-.62)/.32));r.name=up>.94?'stand':'rise';}
 }
 if(owner)r.pose.ball='tuckR';return r;
}
// THE FIRST BEAT OF A TAKEDOWN (5 Oct). Some profiles reach their middle pose in 0.06-0.12 s (the pops, the
// shoulder check, the long-arm shove), and from a man driving low into the hit that is a long way: on the toss, seed
// 5, the shove stood the back up and tipped him back, his head travelling 1.5 m in a tenth of a second (34 m/s at
// its fastest, 0.28 m in one sample). The first beat now takes long enough that nothing in it moves faster than
// about 12 m/s, as far as the second beat (to the turf) can spare the time; past that the two beats share the fall
// by how far each travels. The fall keeps its length and its landing. Worked out once per takedown, from the pose
// he starts in.
const TAKEDOWN_SPEED=12;
// the takedown's slide after the whistle takes at least this long (s): see finishContactPlayer
const TRAVEL_MIN=.30;
function takedownPace(plan,base,rest,beat,build){
 if(plan.firstBeat!==undefined)return plan.firstBeat;
 const m=plan.profile?.motion;if(!m)return plan.firstBeat=0;
 const duration=beat.brace?Math.max(.42,plan.profile.duration):plan.profile.duration;
 const at=age=>joints(contactSequence(base,rest,plan.profile,{...beat,age}),build),a=at(0),b=at(m.split*duration),c=at(duration);
 const travel=(p,q)=>Math.max(...['head','pelvis','LHand','RHand'].map(k=>Math.hypot(...p[k].map((v,n)=>v-q[k][n])))),first=travel(a,b),second=travel(b,c);
 // (an eased beat peaks at one and a half times its average speed)
 const want=1.5*first/TAKEDOWN_SPEED,room=duration-1.5*second/TAKEDOWN_SPEED;
 return plan.firstBeat=want<=room?want:duration*first/(first+second||1);
}
// the first tenth of a second of the takedown blends from the pose shown just before it (replay.takedownFrom)
const TAKEDOWN_IN=.15;
function intoTakedown(replay,r,i,clock){
 const from=replay.takedownFrom?.get(i);if(!from)return r;
 const into=ease((clock-replay.end.contactTick/replay.data.hz)/TAKEDOWN_IN);if(into>=1)return r;
 const ball=r.pose.ball;r.pose=blendPose(from.pose,numericBody(r.pose),into);r.pose.ball=ball;r.heading=angleMix(from.heading,r.heading,into);
 return r;
}
// A pose's centring and ground flags as numbers, so two poses with different flags blend smoothly (a blend keeps
// whichever flag one side has at full weight, whatever the blend).
function numericBody(p){return {...p,body:{...p.body,center:false,centerBlend:p.body?.centerBlend??(p.body?.center?1:0),ground:p.body?.ground??.07,groundBlend:p.body?.groundBlend??(p.body?.ground===undefined?0:1)}};}

// Continue only a geometrically verified catch-point collision after the ball
// arrives. No tackle event, catch, score, live root or possession is invented.
function finishReceiverContact(replay,r,i,age){
 const h=replay.receiverHit,a=h.anchors.get(i),receiver=i===h.receiver,profile=h.profile;
 const force=h.direction,side=Math.sign(force[0]*Math.cos(a.heading)+force[1]*Math.sin(a.heading))||1;
 let rest;
 if(receiver){rest=contactRest(directedRest(a,force,profile.index,false),profile,{side,owner:false});rest.ball=null;}
 else{rest=pose('set',0,a.style);rest.lean=.44;rest.hip[2]=.82;rest.hands={L:[-.33,.24,-.23],R:[.34,.20,-.28]};rest.head=[.15,0];}
 const fall=receiver?contactFall(profile,age):ease(age/.22),load=contactLoad(a.pose,profile,{age,side,owner:false,delivering:!receiver,power:h.power});
 r.pose=blendPose(load,rest,fall);if(fall<.015)r.pose.body={...a.pose.body};r.heading=a.heading;r.owner=false;r.pose.ball=null;r.handWeight=0;r.partner=-1;r.engaged=false;r.pile=null;
 r.contactVariation=profile.id;r.name=receiver?(fall<1?'catch-hit':'down'):'hit-follow-through';
 // A brief continuation of the recorded velocity gives way to the impact's
 // direction. Distance is bounded; the defender plants rather than falls back.
 const brake=receiver?.12:.10,t=Math.min(age,brake),travel=t-t*t/(2*brake),impulse=ease(age/(receiver?.42:.28));
 r.x=a.x+a.vx*travel+force[0]*(receiver?.26+h.power*.35:.06)*impulse;
 r.y=a.y+a.vy*travel+force[1]*(receiver?.26+h.power*.35:.06)*impulse;
 const recover=receiver?1.18:.43;
 if(age>recover){const up=age-recover;
  if(receiver){const rise=pose('rise',up*3.3);rise.body={...rise.body,center:true,ground:.07};r.pose=blendPose(rest,rise,ease(up/.30));r.name='rise';if(up>.65){const stand=pose('stand',0,a.style);stand.body={...stand.body,center:true,ground:.07};r.pose=blendPose(r.pose,stand,ease((up-.65)/.32));r.name=up>.97?'stand':'rise';}}
  else{
   r.pose=blendPose(rest,pose('stand',0,a.style),ease(up/.45));r.name='stand';
   const clear=clamp((age-.52)/.72),step=ease(clear),weight=Math.sin(Math.PI*clear);
   r.x-=force[0]*.43*step;r.y-=force[1]*.43*step;
   if(weight>.001){const back=pose('backpedal',clear*7,a.style);back.lean=.12;r.pose=blendPose(r.pose,back,weight*.65);r.name='step-clear';}
  }
 }
 return r;
}

// The sim's give-up result stays intact. A running QB protects the ball and
// lands along his momentum, instead of rotating onto his back from a sprint.
function finishSlidePlayer(replay,r,i,post){
 const last=replay.frames.at(-1).players[i],tail=replay.frames.slice(-10),vx=tail.reduce((n,f)=>n+f.players[i].vx,0)/tail.length,vy=tail.reduce((n,f)=>n+f.players[i].vy,0)/tail.length;
 const speed=Math.hypot(vx,vy),direction=speed>.35?[vx/speed,vy/speed]:[Math.sin(last.heading),-Math.cos(last.heading)];
 const rest=directedRest(last,direction,last.style,true);rest.hands.L=[-.32,.40,-.12];rest.head=[.12,-.10];
 const low=blendPose(last.pose,last.pose,0);low.hip[2]-=.16;low.lean=Math.max(.52,low.lean);low.hands.L=[-.32,.42,-.30];low.ball='tuckR';
 const load=blendPose(last.pose,low,ease(post/.20)),land=ease((post-.09)/.43);
 r.pose=blendPose(load,rest,land);r.name=land<1?'qb-forward-fall':'down';r.handWeight=0;r.partner=-1;r.pile=null;
 const travel=Math.min(.82,.22+speed*.075)*ease(post/.56);
 r.x=last.x+direction[0]*travel;r.y=last.y+direction[1]*travel;
 const recoverAt=replay.aftercare?.exits.get(i)?.recover??1.8;
 if(post>recoverAt){const age=post-recoverAt,up=pose('rise',age*3.4);up.body={...up.body,center:true,ground:.07};r.pose=blendPose(rest,up,ease(age/.35));r.name='rise';
  if(age>.65){const stand=pose('stand',0,last.style);stand.body={...stand.body,center:true,ground:.07};r.pose=blendPose(r.pose,stand,ease((age-.65)/.35));}}
 r.pose.ball='tuckR';return r;
}

// A grounded multi-player finish built from the same down/rise vocabulary.
// Inner contact supports the runner; outer tacklers fold to a knee rather than
// all rotating into parallel full-length bodies on the turf.
function finishPilePlayer(replay,r,i,post){
 const plan=replay.pileFinish.plans.get(i),last=replay.frames.at(-1).players[i],owner=i===replay.end.actor;
 // the takedown inside a gang tackle: two men on the runner still throw him down past where the whistle found
 // him (most of the open-field travel); a real heap of three or more keeps most of its shape and moves a little.
 // Every man on him comes along so the bodies stay in one place. The pile itself is unchanged otherwise.
 const td=replay.tackle,tdPlan=td?.plans.get(replay.end.actor),tacklers=replay.pileFinish.plans.size-1;
 const violence=tdPlan&&tdPlan.extra>0?tdPlan.extra*(tacklers<=2?.6:.3)*(owner?1:plan.role==='across'?.8:plan.role==='launch'?.9:.35):0;
 const carry=violence?[td.direction[0]*violence,td.direction[1]*violence]:[0,0];
 let rest,flight=null;
 if(plan.role==='kneel'||plan.role==='across'){
  const across=plan.role==='across';
  rest=pose('rise',0);rest.hip=[across?plan.sign*.055:0,across?.18:.07,across?.46:.38+(plan.rank%2)*.12];rest.lean=across?1.20:1.02-(plan.rank%2)*.10;rest.head=[across?.62:.42,.10*plan.sign];
  rest.twist=plan.sign*(across?.22:.08);rest.roll=plan.sign*(across?.10:.04);
  const planted=plan.sign>0?'L':'R',back=planted==='L'?'R':'L';
  rest.feet[planted]=[planted==='L'?-.25:.25,.20,.07];rest.feet[back]=[back==='L'?-.24:.24,-.40,.08];
  rest.knees[back]=[0,.25,-1];rest.body={...rest.body,ground:.07};
  // the first man across the runner reaches over the top of him with the far arm and hooks the near side with the other
  rest.hands=across?{L:plan.sign>0?[-.08,.52,-.26]:[-.30,.40,-.50],R:plan.sign>0?[.30,.40,-.50]:[.08,.52,-.26]}:{L:[-.24,.46,-.45],R:[.24,.43,-.42]};
 }else if(plan.role==='launch'){
  // he leaves his feet at the pile: a short flight, chest first, arms out over the bodies, and lands on top of them
  flight=pose('dive',0);flight.hands={L:[-.22,.34,.30],R:[.22,.34,.30]};flight.head=[.30,0];flight.body={...flight.body,pitch:-1.0,roll:plan.sign*.10,center:true,ground:.36};
  rest=pose('dive',1);rest.hands={L:[-.26,.36,-.06],R:[.26,.30,-.12]};rest.head=[.18,plan.sign*.15];rest.feet={L:[-.16,-.30,.12],R:[.16,-.14,.20]};
  rest.body={...rest.body,pitch:-1.42,roll:plan.sign*.22,center:true,ground:.40+(plan.rank%2)*.06};
 }else{
  rest=owner&&replay.tackle?takedownRest(directedRest(last,replay.tackle.direction,replay.tackle.plans.get(i).style,true),tdPlan,true):pose('down',0,owner?plan.variant:0);
  if(!owner)rest.body.roll=.22*plan.sign;else if(!replay.tackle){if(plan.variant===2)rest.body.roll*=plan.sign;else rest.body.roll=.16;}rest.body.ground=.12+plan.layer;
  rest.head=[owner?.15:.25,0];if(!owner)rest.body.yaw=plan.sign*.38;
 }
 if(owner)rest.ball='tuckR';
 const impactPlan=replay.tackle?.plans.get(i),duration=owner&&impactPlan?impactPlan.duration:plan.role==='launch'?.34:.46;
 if(owner&&impactPlan?.profile){rest=contactRest(rest,impactPlan.profile,{owner:true,side:impactPlan.side});r.contactVariation=impactPlan.profile.id;}
 const fall=ease((post-plan.delay)/duration),loaded=owner&&impactPlan?takedownLoad(impactPlan.profile?contactLoad(last.pose,impactPlan.profile,{age:Math.max(0,post-plan.delay),owner:true,side:impactPlan.side}):tackleLoading(last.pose,impactPlan,Math.max(0,post-plan.delay),true),impactPlan,Math.max(0,post-plan.delay),true):blendPose(last.pose,last.pose,0);
 const source=joints(loaded,buildFor(replay.data.actors[i].id));
 const ground=Math.min(...Object.entries(source).filter(([k,v])=>Array.isArray(v)&&!['ball','ballAxis'].includes(k)).map(([,v])=>v[2]));
 loaded.body={...loaded.body,ground};
 if(flight){
  // launch: load, fly, land. The landing then settles a little lower as the bodies under him give.
  const u=clamp((post-plan.delay)/duration),settle=ease((post-plan.delay-duration)/.40);
  const load=blendPose(loaded,loaded,0);load.hip[2]-=.08;load.lean+=.22;load.hands={L:[-.28,.44,-.10],R:[.28,.44,-.10]};
  r.pose=u<.45?blendPose(blendPose(loaded,load,ease(u/.15)),flight,ease(u/.45)):blendPose(flight,rest,ease((u-.45)/.55));
  r.pose.body={...r.pose.body,ground:(r.pose.body.ground??.4)-.10*settle};
  r.name=u<.45?'launch':u<1?'landing':'on-pile';
 }else{r.pose=blendPose(loaded,rest,fall);r.name=fall<1?'falling':plan.role==='kneel'||plan.role==='across'?'kneel':'down';}
 if(owner&&tdPlan?.lift>0&&violence>0){const lift=Math.sin(Math.PI*clamp((post-plan.delay)/.36))*tdPlan.lift*(tacklers<=2?1:.5);r.pose={...r.pose,hip:[r.pose.hip[0],r.pose.hip[1],r.pose.hip[2]+lift]};}
 r.heading=last.heading;
 const shift=plan.offset||[0,0];r.x=clamp(last.x+(shift[0]+carry[0])*fall,-26.1,26.1);r.y=clamp(last.y+(shift[1]+carry[1])*fall,replay.data.goalLine-109,replay.data.goalLine+8.4);
 if(owner)r.takedown=tdPlan?.takedown;
 if(post>plan.recover){
  const up=post-plan.recover,rise=pose('rise',up*3.3);rise.body={...rise.body,ground:.07,center:!!rest.body.center};
  // a man on top of the pile rolls off it to the turf before he gets up
  const from=flight?{...rest,body:{...rest.body,ground:.12,roll:rest.body.roll+plan.sign*.5}}:rest;
  r.pose=blendPose(flight?blendPose(rest,from,ease(up/.25)):rest,rise,ease((up-(flight?.20:0))/.32));r.name='rise';
  if(up>.66){const stand=pose('stand',0,r.style);stand.body={...stand.body,ground:.07,center:!!rest.body.center};r.pose=blendPose(r.pose,stand,ease((up-.66)/.34));r.name=up>1?'stand':'rise';}
 }
 if(owner)r.pose={...r.pose,ball:'tuckR'};
 return r;
}

// THE PILE'S CLEARANCE, ONCE A FRAME (5 Oct). separatePileBodies used to run on every sample, from scratch, and its
// hard edges (a target inside 0.58 m or past 1.45 m, a skipped evasion, a gap just under the clearance, the clamped
// head push) flipped on small pose changes: the back's head jumped 0.25-0.46 m in one sample inside holds and piles
// (the counter, seed 9, at 2.27 s). It is now solved once per simulator frame, and what it changes (the hips, the
// roll, the lean) eases toward each new answer over about a tenth of a second; samples blend the frames as before.
// The frame keeps its own pose untouched for the next frame's motion; only the shown pose carries the clearance.
const SETTLE=.16;
function settlePileBodies(ps,mem,data){
 const work=ps.map(p=>({...p}));
 separatePileBodies(work,data);
 for(let i=0;i<ps.length;i++){
  const p=ps[i],q=work[i].pose,m=mem[i],s=m.settle||(m.settle=[0,0,0,0,0]);
  const want=q===p.pose?[0,0,0,0,0]:[q.hip[0]-p.pose.hip[0],q.hip[1]-p.pose.hip[1],q.hip[2]-p.pose.hip[2],q.roll-p.pose.roll,q.lean-p.pose.lean];
  for(let k=0;k<5;k++)s[k]=mix(s[k],want[k],SETTLE);
  if(s.every(v=>Math.abs(v)<1e-5))continue;
  ps[i]={...p,pose:{...p.pose,hip:[p.pose.hip[0]+s[0],p.pose.hip[1]+s[1],p.pose.hip[2]+s[2]],roll:p.pose.roll+s[3],lean:p.pose.lean+s[4]}};
 }
}
// Bounded torso clearance inside the planted stance. Shoulders can close into
// contact while helmets occupy adjacent space. Roots/boots are never displaced.
function separatePileBodies(players,data){
 const members=players.filter(p=>p.pile?.weight>.05&&!p.recovery&&!p.pose.body.center);
 const offsets=new Map(members.map(p=>[p.index,[0,0]]));
 for(const p of members){
  const q=members.find(q=>q.index===p.pile.target);if(!q||p.evasion)continue;
  const dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy),toward=(dx*Math.sin(p.heading)-dy*Math.cos(p.heading))/(d||1);
  if(d<.58||d>1.45||toward<.05)continue;
  const amount=Math.min(.09,(d-.58)*.17)*p.pile.weight*toward;
  offsets.set(p.index,[dx/d*amount,dy/d*amount]);
 }
 for(let step=0;step<4;step++){
  const centers=members.map(p=>{const j=joints(p.pose,buildFor(data.actors[p.index].id)),c=Math.cos(p.heading),s=Math.sin(p.heading);
   const world=v=>[p.x+.91*(c*v[0]+s*v[1]),p.y+.91*(s*v[0]-c*v[1]),v[2]*.82*(p.visualHeight||1)];
   return {chest:world(j.chest),head:world(j.head)};
  });
  for(let a=0;a<members.length;a++)for(let b=a+1;b<members.length;b++){
   const p=members[a],q=members[b];if(p.pile.carrier!==q.pile.carrier)continue;
   const weight=Math.min(p.pile.weight,q.pile.weight);
   for(const [key,clearance,gain]of [['chest',.54,.30],['head',.37,.62]]){
    const A=centers[a][key],B=centers[b][key],dx=A[0]-B[0],dy=A[1]-B[1],dz=A[2]-B[2],gap=Math.hypot(dx,dy,dz);
    if(gap>=clearance)continue;
    const horizontal=Math.hypot(dx,dy),axis=horizontal>.001?[dx/horizontal,dy/horizontal]:[Math.cos((p.index+q.index)*1.7),Math.sin((p.index+q.index)*1.7)];
    const amount=(Math.sqrt(Math.max(0,clearance*clearance-dz*dz))-horizontal)*gain*weight;
    for(const [actor,sign]of [[p,1],[q,-1]]){
     const offset=offsets.get(actor.index),scale=actor.owner&&key==='chest'?.35:1;
     offset[0]+=sign*axis[0]*amount*scale;offset[1]+=sign*axis[1]*amount*scale;
    }
   }
  }
  for(const p of members){
   const offset=offsets.get(p.index),length=Math.hypot(...offset),cap=Math.min(1,.16/(length||1)),c=Math.cos(p.heading),s=Math.sin(p.heading),w=bodyBuild(buildFor(data.actors[p.index].id)).width;
   const prior=p.pileShift||[0,0],next=offset.map(v=>v*cap),dx=next[0]-prior[0],dy=next[1]-prior[1];
   p.pose={...p.pose,hip:[p.pose.hip[0]+(c*dx+s*dy)/(.91*w),p.pose.hip[1]+(s*dx-c*dy)/.91,p.pose.hip[2]]};p.pileShift=next;offsets.set(p.index,next);
  }
 }
 // A loaded player can put a shoulder beside a helmet, rather than backing
 // his whole simulated body away. Small spine/hip changes preserve the stance.
 const bases=members.map(p=>({roll:p.pose.roll,lean:p.pose.lean,height:p.pose.hip[2]}));
 const head=(p)=>{const h=joints(p.pose,buildFor(data.actors[p.index].id)).head,c=Math.cos(p.heading),s=Math.sin(p.heading);return[p.x+.91*(c*h[0]+s*h[1]),p.y+.91*(s*h[0]-c*h[1]),h[2]*.82*(p.visualHeight||1)];};
 const dims=['roll','lean','height'],limits=[.25,.20,.12];
 const adjust=(p,dim,v)=>{p.pose={...p.pose,hip:[...p.pose.hip]};if(dim==='height')p.pose.hip[2]=v;else p.pose[dim]=v;};
 for(let iteration=0;iteration<5;iteration++){
  const heads=members.map(head),forces=members.map(()=>[0,0,0]);
  for(let a=0;a<members.length;a++)for(let b=a+1;b<members.length;b++){
   const delta=heads[a].map((v,k)=>v-heads[b][k]),distance=Math.hypot(...delta);if(distance>=.36)continue;
   const weight=Math.min(members[a].pile.weight,members[b].pile.weight),push=(.36-distance)*.34*weight;
   // The carrier stays low; another shoulder can rise slightly above him.
   delta[2]+=(members[a].owner?-1:members[b].owner?1:(a%2?1:-1))*.025*(1-ease(Math.abs(delta[2])/.05));
   const length=Math.hypot(...delta)||1;
   for(let k=0;k<3;k++){forces[a][k]+=delta[k]/length*push;forces[b][k]-=delta[k]/length*push;}
  }
  for(let i=0;i<members.length;i++){
   const p=members[i],base=bases[i];
   for(let d=0;d<dims.length;d++){
    const key=dims[d],value=key==='height'?p.pose.hip[2]:p.pose[key],start=head(p);
    adjust(p,key,value+.01);const derivative=head(p).map((v,k)=>(v-start[k])/.01);adjust(p,key,value);
    const amount=forces[i].reduce((n,v,k)=>n+v*derivative[k],0)/(derivative.reduce((n,v)=>n+v*v,0)+.20);
    const next=clamp(value+amount,base[key]-limits[d]*p.pile.weight,base[key]+limits[d]*p.pile.weight);
    adjust(p,key,next);
   }
  }
 }
}

// A light hand-target layer for real 3D contact. Single-player rigs stay independent;
// the simulator still supplies contacts and roots. Release weight decays over a few ticks.
function contactHands(players,data,clock){
 const solved=players.map((p,i)=>joints(p.pose,buildFor(data.actors[i].id)));
 const world=(v,p)=>{const c=Math.cos(p.heading),s=Math.sin(p.heading);return [p.x+.91*(c*v[0]+s*v[1]),v[2]*.82*(p.visualHeight||1),-p.y+.91*(-s*v[0]+c*v[1])];};
 const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
 for(const p of players){
  // (the pile's bind comes and goes with its eased weight from the frame, p.bind: see motionFrame)
  const pw=p.pile?.weight||0,bind=p.bindTarget>=0?(p.bind||0):0,binding=bind>.002,bw=bind*clamp((pw-.03)/.30);
  const partner=p.partner>=0?p.partner:binding?p.bindTarget:-1;
  const handWeight=Math.max(p.handWeight,bind*pw*.94);
  if(p.receiving||p.recovery||partner<0||handWeight<.02)continue;
  const j=solved[p.index],c=Math.cos(p.heading),s=Math.sin(p.heading),w=bodyBuild(buildFor(data.actors[p.index].id)).width;
  const holding=p.contactKind===1&&!p.owner;
  const variant=contactProfile(p.contactVariation??p.gripVariation),grip=contactGrip(variant,p.contactAge),band=(p.flavor||0)%4,close=ease((p.contactAge-.055)/.20);
  const top=j.neck,base=p.pose.hands;
  // where the hands go for one partner: a target on his rib cage (or the belt line for a tackler in a pile or a
  // dragged tackler) and how hard to hold it there
  // (a man going down is let go of over his first 0.15 s, the hands following him: they used to leave him the frame
  // he started to fall, 0.3 m in a sample when a tackler was shed as another arrived, the counter, seed 1. 5 Oct.)
  const solve=(who,hw=handWeight)=>{
   const q=players[who],going=q?.recovery?1-ease((clock-q.recovery.start)/.15):1;if(!q||going<=0)return null;
   const target=world(solved[who].chest,q),dx=q.x-p.x,dz=p.y-q.y,n=Math.hypot(dx,dz)||1;
   if(n>1.85)return null;
   target[0]-=dx/n*.20;target[2]-=dz/n*.20;
   if(p.pile?.role==='tackler')target[1]-=(.06+(p.index%3)*.055)*p.pile.weight;
   if(p.stretch>.01)target[1]-=.52*p.stretch;
   if(p.lowWrap>.01)target[1]-=.50*p.lowWrap;
   let hold=holding?(p.wrapWeight||0):0;if(grip?.palm)hold*=.08;
   const out={};
   for(const [side,sign]of [['L',-1],['R',1]]){
    if(p.owner&&side==='R')continue;
    // Hold the sides of the rib cage rather than placing both palms on the chest.
    // The body/feet remain independent; a distant target releases the arms.
    const tx=target[0]+mix(Math.cos(q.heading)*sign*.15,dx/n*(.12*close)+dz/n*sign*(grip?grip.width:(.35-.075*close)),hold);
    const tz=target[2]+mix(-Math.sin(q.heading)*sign*.15,dz/n*(.12*close)-dx/n*sign*(grip?grip.width:(.35-.075*close)),hold);
    const off=[(c*(tx-p.x)-s*(tz+p.y))/.91,(s*(tx-p.x)+c*(tz+p.y))/.91,(target[1]+(p.index%3-1)*.045-hold*(grip?grip.height+(side==='L'?grip.stagger:-grip.stagger):[.12,.27,.19,.32][band]+(side==='L'?.025:0)))/(.82*(p.visualHeight||1))];
    const v=off.map((x,k)=>x-top[k]),hand=[dot(v,j.basis.ex)/w,dot(v,j.basis.ey)/HAND_REACH.forward,dot(v,j.basis.ez)/HAND_REACH.vertical];
    // (the pile's hand rules come in with the pile's weight: switched on at once they flicked the carrier's arm across)
    if(bw>0&&!holding){hand[0]=mix(hand[0],sign*Math.max(.08,sign*hand[0]),bw);hand[1]=mix(hand[1],Math.max(.28,hand[1]),bw);}
    const shoulder=world(j[side+'Shoulder'],p),reach=Math.hypot(tx-shoulder[0],target[1]-(holding?.18:0)-shoulder[1],tz-shoulder[2]);
    // (the distance term is the smoothed one from the frame: the live one jumped when a wrap broke with the tackler still closing)
    // (and whatever it says, the grip is gone by the 1.85 m where the man is dropped: it used to end there at a quarter)
    const near=mix(p.handReach!==undefined?Math.min(p.handReach,clamp((1.85-n)/.45)+.25):clamp((1.85-n)/.45),clamp((1.85-n)/.45),bw)*clamp((1.85-n)/.12);
    const weight=hw*going*(grip?.oneArm&&side==='R'?.25:1)*mix(1,clamp((1.55-n)/.30),bw)*(side==='L'&&grip?1-grip.regrip*.40:1)*(.62+.38*hold)*near*(p.owner?1-(p.drag||0):1)*clamp((Math.cos(angleDelta(p.heading,Math.atan2(dx,-(q.y-p.y))))+.1)/.65)*mix(1,clamp((.95+.30*(p.stretch||0)-reach)/.23),hold);
    out[side]={hand,weight,elbow:[sign,.20*close,-.18]};
   }
   return out;
  };
  const now=solve(partner);
  // a second tackler arriving takes the hands over a few frames: the target used to switch bodies in one step. (What
  // is blended is where each grip puts the hand, so a last man who has moved out of reach counts as no grip at all;
  // blending the two targets and then the weights snapped the hand to the new man the moment the old one passed
  // 1.85 m: the counter, seed 2, at 2.72 s. 5 Oct.)
  // (the last man's grip keeps the weight it had when the new man arrived, p.prevHand: the rising weight of the new
  // grip used to be lent to it, and a hand resting lightly on a man running off was pulled after him)
  const sw=p.handSwitch??1,switching=sw<.99&&p.prevPartner>=0&&p.prevPartner!==partner,before=switching?solve(p.prevPartner,Math.min(handWeight,Math.max(p.prevHand??handWeight,bind*pw*.94))):null;
  // (and a new man still out of reach is no grip yet: the hands come off the last one as the switch runs; they used
  // to drop to the body's own pose the frame the new man was named, 0.28 m on the counter c4w, seed 1)
  if(!now&&!before)continue;
  p.pose={...p.pose,hands:{...base},elbows:{...p.pose.elbows}};
  for(const side of ['L','R']){
   const a=now?.[side],b=before?.[side];if(!a&&!b)continue;
   const at=g=>g?base[side].map((x,k)=>mix(x,g.hand[k],g.weight)):base[side],weight=switching?mix(b?b.weight:0,a?a.weight:0,sw):a.weight;
   p.pose.hands[side]=switching?at(b).map((x,k)=>mix(x,at(a)[k],sw)):at(a);
   if(holding)p.pose.elbows[side]=p.pose.elbows[side].map((x,k)=>mix(x,(a||b).elbow[k],weight));
  }
 }
}


// Ground pose uses the incoming force, independently of the other player's pose.
function popRest(replay,hit,i){
 const start=replay.frames[Math.max(0,hit.tick-1)].players[i],sign=hit.b===i?1:-1;
 const head=Math.atan2(hit.dir[0]*sign,-hit.dir[1]*sign),alignment=Math.cos(start.heading-head),side=Math.abs(alignment)<.55;
 const rest=pose('down',0,side?2:alignment>0?0:1);
 if(side)rest.body.roll*= -Math.sign(Math.sin(start.heading-head))||1;
 else rest.body.roll=.10;
 if(start.owner)rest.ball='tuckR';
 return {start,rest:contactRest(rest,hit.profile,{owner:start.owner,side:Math.sign(side)||1})};
}

export function practice(kind='wrap',seed=1){
 if(kind.startsWith('pile:'))return pileStudy(kind.slice(5),seed);
 if(kind.startsWith('contact:'))return contactStudy(kind.slice(8),seed);
 if(kind==='cuts')return footworkPractice(seed);
 if(['hold','hold-waist','hold-side'].includes(kind)){
  const d=practice('wrap',seed),duration=3.3,last=d.frames.at(-1),start=d.duration;
  for(let tick=last.tick+1;tick<=Math.round(duration*d.hz);tick++){
   const dt=tick/d.hz-start,ps=last.players.map(p=>[p[0]+.25*dt,p[1]+.65*dt,.25,.65,...p.slice(4)]);
   d.frames.push({...last,tick,players:ps,ball:[ps[0][0],ps[0][1],1]});
  }
  d.events=d.events.filter(e=>e.type!=='TACKLED');d.id=kind;d.duration=duration;
  d.title={hold:'Upright chest wrap','hold-waist':'Upright waist wrap','hold-side':'Side clamp & hold'}[kind];
  d.holdStyle={hold:0,'hold-waist':1,'hold-side':2}[kind];return d;
 }
 if(['pop','glance','truck','party'].includes(kind))return impactPractice(kind,seed);
 const hz=60,duration=kind==='wrap'?2.02:kind==='break'?2.75:3.1,actors=[{id:kind==='block'?'LT':'RB',team:'offense'},{id:kind==='block'?'DE_R':'MIKE',team:'defense'}],events=[],frames=[],contactAt=kind==='block'?.8:1.12,release=kind==='block'?2.05:1.48;
 const point=(t,i)=>{
  if(kind==='block'){
   if(t<contactAt)return i?[.32,2.1-1.45*t]:[-.24,-.95+1.5*t];
   if(t<release)return i?[.32, .94+(t-contactAt)*.25]:[-.24,.25+(t-contactAt)*.25];
   const u=t-release;return i?[.32+1.15*ease(u/.36),1.25-3.5*u]:[-.24+.38*ease(u/.5),.56+.12*u];
  }
  if(t<contactAt)return i?[3.25-2.35*t,4.6-3*t]:[0,-4.4+4.3*t];
  const u=t-contactAt;
  if(kind==='break'&&t>release){const s=t-release;return i?[.7+.3*s,1.25+.12*s]:[.1+2.4*s,.42+4.5*(release-contactAt)+4.8*s];}
  return i?[.62+.25*u,1.24+.65*u]:[.03+.25*u,.42+.65*u];
 };
 for(let tick=0;tick<=Math.round(duration*hz);tick++){
  const t=tick/hz,contact=t>=contactAt&&(kind==='wrap'||t<release);
  const ps=actors.map((a,i)=>{const p=point(t,i),q=point(Math.min(duration,t+.016),i);return [p[0],p[1],(q[0]-p[0])*60,(q[1]-p[1])*60,0,-1,kind==='break'&&i&&t>release?.36:1,contact?3:0];});
  frames.push({tick,owner:kind==='block'?-1:0,flight:false,ball:kind==='block'?[0,-3,.1]:[ps[0][0],ps[0][1],1],players:ps,contacts:contact?[[0,1,kind==='block'?0:1]]:[]});
 }
 events.push({tick:Math.round(contactAt*hz),type:kind==='block'?'BLOCK_ENGAGED':'FIRST_CONTACT',actor:1,target:0,participants:[]});
 if(kind==='wrap')events.push({tick:Math.round(duration*hz),type:'TACKLED',actor:0,target:-1,participants:[1]});
 else events.push({tick:Math.round(release*hz),type:kind==='block'?'BLOCK_SHED':'BROKEN_TACKLE',actor:1,target:0,participants:[]});
 return {id:kind,title:{wrap:'Wrap & drive',block:'Block & escape',break:'Broken tackle'}[kind],actors,frames,events,outcome:{kind:'DEAD_BALL',yards:0},seed,appearanceSeed:seed,hz,duration,goalLine:15,originX:26.665,intents:['RUN'],playType:'run',practice:true};
}

function footworkPractice(seed){
 const hz=60,duration=4.2,actors=[{id:'RB',team:'offense'},{id:'WILL',team:'defense'}],frames=[];
 const path=(t,i)=>{
  t=clamp(t-i*.29,0,duration);
  const z=t/4.2,cut=Math.sin(Math.PI*clamp((t-.9)/1.2))**2*1.5-Math.sin(Math.PI*clamp((t-2.2)/1.3))**2*1.45;
  return [cut+(i?.55:0),-5+13*ease(z)-(i?.9:0)];
 };
 for(let tick=0;tick<=duration*hz;tick++){
  const t=tick/hz,players=actors.map((a,i)=>{const p=path(t,i),q=path(Math.min(duration,t+1/hz),i);return [p[0],p[1],(q[0]-p[0])*hz,(q[1]-p[1])*hz,0,-1,1,0];});
  frames.push({tick,owner:0,flight:false,ball:[players[0][0],players[0][1],1],players,contacts:[]});
 }
 return {id:'cuts',title:'Plant, cut & recover',actors,frames,events:[],outcome:{kind:'DEAD_BALL',yards:13},seed,appearanceSeed:seed,hz,duration,goalLine:15,originX:26.665,intents:['RUN'],playType:'run',practice:true};
}

// Small authored tests for the same renderer used by live replay; no pair clips.
function impactPractice(kind,seed){
 const party=kind==='party',hz=60,contactAt=kind==='truck'?1.05:1;
 const duration=party?2.15:kind==='truck'?2.25:1.45,release=contactAt+.24;
 const actors=[{id:'RB',team:'offense'},{id:party?'WR_L':'MIKE',team:party?'offense':'defense'}];
 const point=(t,i)=>{
  if(party)return [i?1.25:0,-5+9*ease(t/duration)-(i?.35:0)];
  const side=kind==='glance',truck=kind==='truck',at=i?(side?[.78,.20]:truck?[.18,.86]:[.38,.74]):[0,0];
  const velocity=i?(side?[-7,0]:[0,truck?-3.2:-5]):[0,truck?6.2:5.5];
  if(t<contactAt)return at.map((v,k)=>v+velocity[k]*(t-contactAt));
  const u=t-contactAt;
  if(truck){
   if(i)return [at[0]+.92*ease(u/.48),at[1]+.42*ease(u/.32)];
   return [-.50*ease(u/.50),2.8*u+2.3*(u-.22*(1-Math.exp(-u/.22)))];
  }
  // The impulse separates them immediately. The defender plants and stays up;
  // the carrier is knocked away. These are study inputs, not renderer root motion.
  const kick=1-(1-clamp(u/.36))**2,plant=ease(u/.24);
  return i?[at[0]+(side?.18:.30)*plant,at[1]+(side?.18:.14)*plant]
          :[at[0]+(side?-.95:-.12)*kick,at[1]+(side?.12:-.98)*kick];
 };
 const frames=[],events=[];
 for(let tick=0;tick<=Math.round(duration*hz);tick++){
  const t=tick/hz,contact=!party&&t>=contactAt&&t<(kind==='truck'?release:contactAt+2/hz);
  const players=actors.map((a,i)=>{const p=point(t,i),q=point(Math.min(duration,t+1/hz),i);return [p[0],p[1],(q[0]-p[0])*hz,(q[1]-p[1])*hz,0,-1,kind==='truck'&&i&&t>release&&t<release+.45?.34:1,contact?3:0];});
  frames.push({tick,owner:0,flight:false,ball:[players[0][0],players[0][1],1],players,contacts:contact?[[1,0,kind==='truck'?1:2]]:[]});
 }
 if(!party)events.push({tick:Math.round(contactAt*hz),type:'FIRST_CONTACT',actor:1,target:0,participants:[]});
 if(kind==='truck')events.push({tick:Math.round(release*hz),type:'BROKEN_TACKLE',actor:1,target:0,participants:[]});
 else if(!party)events.push({tick:Math.round(duration*hz),type:'TACKLED',actor:0,target:-1,participants:[]});
 return {id:kind,title:{pop:'Shoulder pop',glance:'Side pop',truck:'Truck & keep going',party:'End-zone personalities'}[kind],actors,frames,events,outcome:{kind:party?'TOUCHDOWN':'DEAD_BALL',yards:party?9:0},seed,appearanceSeed:party?seed+2:seed,hz,duration,goalLine:party?3.5:15,originX:26.665,intents:['RUN'],playType:'run',practice:true};
}
