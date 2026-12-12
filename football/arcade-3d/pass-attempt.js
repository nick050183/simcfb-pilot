import {receptionBody} from './reception.js';
// Ball-proximity reactions. No player is relocated, no possession is awarded,
// and a reaching defender is not credited with a breakup by this presentation.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
const mix=(a,b,w)=>a+(b-a)*w;
export function passAttemptPlans(data){
 const thrown=data.events.find(e=>e.type==='THROW'),end=data.events.find(e=>['CATCH','INTERCEPTION','INCOMPLETE'].includes(e.type));
 if(!thrown||!end)return [];
 const plans=[];
 for(let actor=0;actor<data.actors.length;actor++){
  const a=data.actors[actor],defense=a.team==='defense';
  if(actor===thrown.actor||actor===end.brokenUpBy||(!defense&&!/^(WR|TE|RB|FB)/.test(a.id)))continue;
  // Successful reception and interception contestants already have a secure/
  // release layer. Do not stack another arm gesture on top of it.
  if(end.type!=='INCOMPLETE'&&(actor===end.actor||actor===thrown.target))continue;
  let closest=null;
  for(const f of data.frames){
   if(!f.flight||f.tick<thrown.tick+4||f.tick>end.tick)continue;
   const p=f.players[actor],time=f.tick/data.hz;
   if(!p||(p[8]||0)>time||(p[9]||0)>time||f.contacts.some(c=>c[0]===actor||c[1]===actor))continue;
   const distance=Math.hypot(p[0]-f.ball[0],p[1]-f.ball[1]),height=f.ball[2];
   if(distance>(defense?1.95:4.2)||height<.35||height>3.45)continue;
   // Only the descending/arrival part of an in-range pass; avoid a receiver
   // reaching for a high arc that is still passing well above his head.
   const score=distance+Math.max(0,height-2.25)*.55;
   if(!closest||score<closest.score)closest={score,distance,point:[...f.ball],time,tick:f.tick};
  }
  if(!closest)continue;
  const before=data.frames[Math.max(0,closest.tick-1)];
  if(closest.tick===end.tick-1){closest.point=closest.point.map((v,k)=>v+(v-before.ball[k]));closest.time+=1/data.hz;}
  const at=data.frames[Math.min(closest.tick,data.frames.length-1)].players[actor],speed=Math.hypot(at[2],at[3]),z=closest.point[2],dist=closest.distance;
  // a ball that reaches the hands and comes out is a drop; a low ball just out of reach at a run is a layout;
  // one well past him he can only watch
  const style=!defense&&dist>2.3?'watch':!defense&&dist<.75&&z>.9&&z<2.1?'drop':!defense&&dist>1.0&&dist<2.2&&z<1.35&&speed>3&&actor===end.target?'layout':z>2.1?'high':z<1.1?'low':dist>1.3?'stretch':defense?'swipe':'basket';
  plans.push({...closest,actor,defense,style,speed,seed:(data.seed+actor*17)>>>0});
 }
 return plans;
}
export function passAttemptMotion(base,plan,{age,x,y,heading}){
 if(age<-.48||age>.68)return base;
 if(plan.style==='watch'){
  // too far to play: the head follows the ball, a hand half rises, the stride goes on
  const p={...base,head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]}},w=ease((age+.40)/.25)*(1-ease((age-.05)/.45));
  const dx=plan.point[0]-x,dy=plan.point[1]-y,c=Math.cos(heading),s=Math.sin(heading),lateral=dx*c+dy*s,forward=dx*s-dy*c,look=-Math.atan2(lateral,forward);
  p.twist=mix(p.twist,clamp(look*.40,-.6,.6),w);p.head[1]=mix(p.head[1],clamp(look-p.twist,-1.1,1.1),w);p.head[0]=mix(p.head[0],clamp((plan.point[2]-1.7)*.4,-.2,.5),w);
  const side=(plan.sign||(lateral<0?-1:1))<0?'L':'R',sign=side==='L'?-1:1;
  p.hands[side]=base.hands[side].map((v,k)=>mix(v,[sign*.34,.26,.06][k],w*.6));
  return p;
 }
 const p={...base,hip:[...base.hip],head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{L:[...base.elbows.L],R:[...base.elbows.R]}};
 const load=ease((age+.48)/.34),release=1-ease((age-.12)/.56),w=load*release;
 const dx=plan.point[0]-x,dy=plan.point[1]-y,c=Math.cos(heading),s=Math.sin(heading),lateral=dx*c+dy*s,forward=dx*s-dy*c;
 const look=-Math.atan2(lateral,forward),twist=clamp(look*.48,-.68,.68);
 p.twist=mix(p.twist,twist,w);p.head[1]=mix(p.head[1],clamp(look-twist,-1.08,1.08),w);
 p.head[0]=mix(p.head[0],clamp((plan.point[2]-1.7)*.4,-.28,.48),w);
 const sign=plan.sign||(lateral<0?-1:1),side=sign<0?'L':'R',other=side==='L'?'R':'L';
 const sweep=ease((age+.035)/.17),high=plan.style==='high',low=plan.style==='low';
 const z=high?.57:low?-.48:clamp((plan.point[2]-1.7)*.8,-.32,.40);
 // Asymmetric reach/sweep followed by hands separating on a miss. Hands
 // remain inside the existing rig's reach, even for a two-yard near miss.
 const miss=ease((age-.025)/.24),reach=plan.style==='stretch'?.51:.39;
 if(plan.style==='drop'){
  // the hands get there: they close on the ball, it bobbles, and they fly open as it falls; the head drops after it
  const grab=ease((age+.16)/.14)*(1-ease((age-.06)/.16)),bob=Math.sin(age*48)*ease((age+.02)/.04)*(1-ease((age-.16)/.10)),open=ease((age-.08)/.20)*release;
  for(const [hand,hs] of [['L',-1],['R',1]]){
   const target=[hs*(.09+.30*open),reach-.02+.03*bob,z+.02*bob-.14*open];
   p.hands[hand]=base.hands[hand].map((v,k)=>mix(v,target[k],w));p.elbows[hand]=base.elbows[hand].map((v,k)=>mix(v,[hs*.7,.05,-.15][k],w));
  }
  p.head[0]=mix(p.head[0],-.30,open*.8);p.lean+=.10*open;p.hip[2]-=.03*open;p.twist*=1-.3*grab;
  return receptionBody(p,{style:'brace-catch',speed:2.3,jump:0,sign},age);
 }
 const lateralReach=clamp(lateral*.20,-.29,.29);
 let leading=[lateralReach+sign*(plan.defense?.26-.40*sweep:.12+.13*miss),reach,z+(plan.defense?.12-.20*sweep:0)];
 const trailing=plan.defense?[-sign*.36,.22,-.22]:[lateralReach-sign*(.12+.19*miss),reach-.04,z-.035-.12*miss];
 if(low){leading[1]+=.035;p.lean+=.15*w;}else p.lean+=clamp(forward*.035,-.035,.075)*w;
 p.roll-=sign*.045*w;
 for(const [hand,target]of [[side,leading],[other,trailing]]){
  p.hands[hand]=base.hands[hand].map((v,k)=>mix(v,target[k],w));
  const hs=hand==='L'?-1:1,elbow=[hs*.79,.12,high?.12:-.18];
  p.elbows[hand]=base.elbows[hand].map((v,k)=>mix(v,elbow[k],w));
 }
 return receptionBody(p,{style:plan.point[2]<1.1?'scoop':'brace-catch',speed:2.3,jump:plan.style==='high'&&plan.distance<1.5?clamp((plan.point[2]-2.02)*.48,0,.26):0,sign},age);
}
// Incompletes retain their visible flight instead of resetting the ball at the
// whistle. A drop tumbles nearby; an overthrow carries onward to the ground.
export function incompleteFlightPlan(data){
 const e=data.events.find(e=>e.type==='INCOMPLETE');if(!e)return null;
 const f=data.frames[Math.max(0,e.tick-1)],b=data.frames[Math.max(0,e.tick-2)];if(!f?.flight)return null;
 const point=f.ball.map((v,k)=>v+(v-b.ball[k])),velocity=f.ball.map((v,k)=>(v-b.ball[k])*data.hz);
 const n=Math.hypot(velocity[0],velocity[1])||1,scale=Math.min(1,9/n)*(e.reason==='drop'?.24:.60);
 return {tick:e.tick,time:e.tick/data.hz,previous:f.ball,point,velocity:[velocity[0]*scale,velocity[1]*scale,clamp(velocity[2],-2.5,1)]};
}
export function incompleteBall(plan,clock,hz){
 const age=clock-plan.time;if(age<-1/hz)return null;
 if(age<0)return plan.previous.map((v,k)=>mix(v,plan.point[k],clamp(1+age*hz)));
 const [vx,vy,vz]=plan.velocity,h=Math.max(.13,plan.point[2]),land=(vz+Math.sqrt(vz*vz+19.6*(h-.12)))/9.8,t=Math.min(age,land);
 const bounce=clamp((age-land)/.45),drift=age>land?.14*(1-(1-bounce)**2):0;
 return [plan.point[0]+vx*(t+drift),plan.point[1]+vy*(t+drift),age<land?Math.max(.12,h+vz*t-4.9*t*t):.12+.13*Math.sin(Math.PI*clamp((age-land)/.30))];
}
// A layout for a ball just out of reach: he leaves his feet for it, it goes past the hands, he lands on his
// chest and forearms, slides, and gets up. The simulator's root carries him; this only supplies the body.
export function layoutMotion(start,age,{pose,blend,side=1}){
 const canonical=p=>({...p,body:{...p.body,center:false,centerBlend:p.body?.centerBlend??(p.body?.center?1:0),ground:p.body?.ground??.07,groundBlend:p.body?.groundBlend??(p.body?.ground===undefined?0:1)}});
 const base=canonical(start),gather=blend(base,base,0);
 gather.hip[2]-=.10;gather.lean+=.14;gather.head=[.22,0];
 const extended=canonical(pose('dive',0));
 extended.hip=[0,0,.93];extended.lean=.02;extended.twist=0;extended.roll=0;extended.lower={weight:0,yaw:0,lean:0,roll:0};
 extended.feet={L:[-.12,-.06,.10],R:[.13,-.02,.13]};extended.knees={L:[-.04,.5,.1],R:[.04,.5,.1]};
 extended.head=[.26,0];extended.hands={L:[-.16,.10,.70],R:[.16,.10,.70]};extended.elbows={L:[-.8,.15,.05],R:[.8,.15,.05]};
 extended.body={...extended.body,pitch:-1.46,roll:side*.08,centerBlend:1,groundBlend:1,ground:.50};
 let p=blend(blend(base,gather,ease((age+.32)/.10)),extended,ease((age+.22)/.20)),name=age<-.22?'layout-load':'layout';
 if(age>=0){
  // the ball is past: the hands stay open and empty, the body comes down and slides
  const land=blend(extended,extended,0);land.body.ground=.16;land.body.pitch=-1.50;land.body.roll=side*.18;land.hands={L:[-.30,.26,.12],R:[.30,.26,.12]};land.head=[.10,side*.1];
  p=blend(extended,land,ease(age/.20));name=age<.18?'layout':'layout-slide';
  const rest=canonical(pose('down',0,0));rest.body={...rest.body,pitch:-1.52,roll:side*.12,centerBlend:1,groundBlend:1,ground:.13};rest.lean=.02;rest.head=[.12,0];
  rest.hands={L:[-.28,.34,-.10],R:[.28,.34,-.10]};rest.feet={L:[-.16,-.05,.09],R:[.18,.08,.14]};
  p=blend(p,rest,ease((age-.26)/.22));if(age>=.48)name='down';
  const up=age-.95;
  if(up>0){
   const kneel=canonical(pose('rise',0));kneel.body.centerBlend=1;kneel.body.groundBlend=1;kneel.body.ground=.07;
   p=blend(rest,kneel,ease(up/.32));name='rise';
   if(up>.32){const rise=canonical(pose('rise',clamp((up-.32)/.50)*2));rise.body.centerBlend=1;rise.body.groundBlend=1;p=rise;}
   if(up>.82){const stand=canonical(pose('stand',0,0));stand.body.centerBlend=1;stand.body.groundBlend=1;p=blend(p,stand,ease((up-.82)/.22));name=up>1.04?'stand':'rise';}
  }
 }
 return {pose:p,name};
}