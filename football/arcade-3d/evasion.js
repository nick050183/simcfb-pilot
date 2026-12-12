// Short independent reactions selected once per actual broken-tackle event.
// Carrier layers preserve the live gait. Defender recovery always respects sim grounding.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const copy=p=>({...p,hip:[...p.hip],head:[...p.head],hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]},body:{...p.body}});
// Twelve upper-body escapes, then three that move the whole body: a spin out of a wrap (the body turns once
// round with both arms over the ball), a locked-out stiff arm when the tackler is on the free-hand side, and a
// shoulder drop into him when he is on the ball side.
export const CARRIER_ESCAPES=['shoulder-slip','duck-under','hand-parry','arm-rip','stiff-arm','hip-shrug','shoulder-roll','leg-pull','power-through','balance-check','step-through','ball-cover','spin','locked-stiff-arm','shoulder-drop'];
export const MISS_LANDINGS=['extension-dive','one-arm-dive','low-lunge','glancing-sprawl','hip-roll','peel-away','knee-catch','hand-catch'];
// Six upright misses, then three more: an arm tackle that slides off the hip, an overrun where he runs past and
// has to turn, and being spun off when the carrier spins.
export const UPRIGHT_MISSES=['reach-past','swatted-hands','shoulder-recoil','turn-off','stagger-step','low-reach','arm-slip','overrun','spun-off'];
const hash=(s)=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
export function escapePlans(data){
 const plans=[],previous=new Map();
 for(const e of data.events.filter(e=>e.type==='BROKEN_TACKLE')){
  const f=data.frames[Math.max(0,e.tick-5)],a=f?.players[e.actor],b=f?.players[e.target];if(!a||!b)continue;
  const speed=Math.hypot(b[2],b[3]),defSpeed=Math.hypot(a[2],a[3]);
  const h=speed>.5?Math.atan2(b[2],-b[3]):Math.PI,dx=a[0]-b[0],dy=a[1]-b[1];
  const side=Math.sign(dx*Math.cos(h)+dy*Math.sin(h))||1;
  const front=(dx*Math.sin(h)-dy*Math.cos(h))/(Math.hypot(dx,dy)||1);
  const choice=hash(`${data.seed}:${data.actors[e.actor].id}:${e.tick}`);
  // the free hand is the left one (the ball is tucked right): a stiff arm needs the tackler on the left, a
  // shoulder drop takes him on the right; a spin needs a real wrap to spin out of and some speed to carry it
  const lever=side<0?13:14;
  const pool=e.wasWrapped?(speed>2.8?[3,4,5,6,7,8,11,12,12,lever]:[3,4,5,6,7,8,11,lever]):front>.6?[1,2,4,8,11,lever]:front<-.5?[3,5,7,10]:[0,1,2,6,9,10,lever];
  let variant=pool[choice%pool.length];if(previous.get(e.target)===variant)variant=pool[(choice+1)%pool.length];previous.set(e.target,variant);
  const slow=Math.max(speed,defSpeed)<2.5;
  const landing=e.wasWrapped?(slow?(choice%2?6:4):(choice%2?5:4)):slow?(choice%2?6:7):choice%4;
  const uprightIndex=variant===12?8:(choice>>>4)%8;
  plans.push({...e,time:e.tick/data.hz,side,variant,carrier:CARRIER_ESCAPES[variant],landing:MISS_LANDINGS[landing],landingIndex:landing,
   upright:UPRIGHT_MISSES[uprightIndex],uprightIndex,slow,duration:e.wasWrapped?.48:.40});
 }
 return plans;
}
export function carrierEscape(base,plan,age){
 const out=1-ease((age-plan.duration*.40)/(plan.duration*.60)),p=copy(base),w=Math.min(1.55,1.55*ease(age/.075)*out),s=plan.side,v=plan.variant;
 if(w<=0)return p;
 // The free hand acts; the ball arm remains tucked throughout. (It comes in over 0.14 s, the body over 0.075: in
 // 0.075 s the hand, carried half again past its mark, crossed the chest at about 15 m/s, a quarter metre in a
 // sample, the moment he broke free. 5 Oct.)
 const wh=Math.min(1.55,1.55*ease(age/.14)*out),hand=(a)=>{p.hands.L=p.hands.L.map((x,k)=>mix(x,a[k],wh));};
 switch(v){
  case 0:p.roll-=s*.23*w;p.twist+=s*.23*w;p.head[1]-=s*.12*w;hand([-.26,.31,-.20]);break;
  case 1:p.hip[2]-=.11*w;p.lean+=.22*w;p.roll-=s*.15*w;hand([.10,.34,-.12]);break;
  case 2:p.twist+=s*.18*w;hand([s<0?-.55:.20,.34,-.29]);p.elbows.L=[-.8,-.2,-.1];break;
  case 3:p.twist-=s*.28*w;p.roll-=s*.12*w;hand([-.38,.18,.16]);break;
  case 4:hand([s<0?-.61:.21,.53,-.12]);p.lean-=.06*w;p.twist+=s*.18*w;break;
  case 5:p.hip[0]-=s*.055*w;p.twist-=s*.33*w;p.roll+=s*.10*w;hand([-.34,.06,-.25]);break;
  case 6:p.lean+=.12*w;p.roll-=s*.21*w;p.twist-=s*.36*w;hand([.13,.25,-.13]);break;
  case 7:p.hip[2]+=.025*w;p.lean+=.17*w;p.roll-=s*.10*w;hand([-.42,-.12,-.20]);break;
  case 8:p.hip[2]-=.065*w;p.lean+=.25*w;hand([-.27,.40,-.18]);p.head[0]+=.13*w;break;
  case 9:p.roll+=s*.18*w*Math.sin(age/plan.duration*Math.PI*2);hand([-.57,.02,-.14]);break;
  case 10:p.lean+=.11*w;p.twist+=s*.20*w;p.hip[2]+=.02*w;hand([-.37,-.09,-.25]);break;
  case 11:p.hip[2]-=.05*w;p.lean+=.13*w;hand([.23,.30,-.20]);p.twist-=s*.15*w;break;
  case 12:{
   // the spin: the body turns once round away from the tackler, low, both arms over the ball; the feet are
   // gathered under the hips for the turn (a spin pivots and slides; it does not stride)
   const u=ease(age/Math.max(.3,plan.duration*.92)),turn=Math.sin(Math.PI*u);
   // (one turn at a time: a juke's spin already turning him keeps the body, 5 Oct - the two together turned him at
   // 56 rad/s, his free hand 0.35 m a sample, the lead weak, seed 1)
   if(!(p.spinning>0)&&!plan.noTurn)p.body={...p.body,yaw:(p.body.yaw||0)-s*6.2832*u};
   p.hip[2]-=.07*turn;p.lean+=.14*turn;p.head[1]-=s*.3*turn;
   hand([.12,.30,-.22]);p.elbows.L=[-.6,.4,-.4];
   p.feet={L:p.feet.L.map((n,k)=>mix(n,[-.17,.06,.07][k],turn)),R:p.feet.R.map((n,k)=>mix(n,[.17,-.10,.07][k],turn))};p.knees={L:[-.1,1,.1],R:[.1,1,.1]};p.spinning=turn;
   break;}
  case 13:
   // a locked-out stiff arm: the free arm punches at his helmet and locks, the body leans away, legs keep driving
   hand([-.80,.30,-.04]);p.elbows.L=[-.15,-1,-.3];p.roll+=.20*w;p.twist-=.12*w;p.lean+=.06*w;p.head[1]+=.22*w;break;
  case 14:
   // the shoulder drop: the ball-side shoulder dips into the tackler and runs through him
   p.roll-=.26*w;p.lean+=.22*w;p.hip[2]-=.09*w;p.twist+=.14*w;p.head[0]+=.08*w;hand([-.30,.40,-.14]);break;
 }
 p.head[1]-=s*.06*w;p.ball='tuckR';return p;
}
export function uprightMiss(base,plan,age){
 const p=copy(base),w=1.5*ease(age/.07)*(1-ease((age-.16)/.30)),s=plan.side,v=plan.uprightIndex;
 const hand=(side,a)=>{p.hands[side]=p.hands[side].map((x,k)=>mix(x,a[k],w));};
 if(v===0){hand('L',[-.21,.57,-.12]);hand('R',[.35,.33,-.30]);p.lean+=.16*w;}
 if(v===1){hand('L',[-.51,.12,.09]);hand('R',[.46,.16,-.03]);p.twist+=s*.24*w;}
 if(v===2){p.lean-=.19*w;p.roll+=s*.13*w;hand('L',[-.39,.21,-.17]);}
 if(v===3){p.twist+=s*.38*w;p.roll+=s*.13*w;hand('R',[.48,-.04,-.18]);}
 if(v===4){p.hip[2]-=.08*w;p.roll+=s*.18*w;hand('L',[-.51,-.08,-.18]);hand('R',[.51,.16,-.15]);}
 if(v===5){p.lean+=.25*w;p.hip[2]-=.07*w;hand('L',[-.19,.43,-.48]);hand('R',[.16,.47,-.45]);}
 if(v===6){const near=s>0?'R':'L',far=near==='R'?'L':'R',ns=s;const trail=ease((age-.08)/.22);
  // the arm tackle: the near arm hooks, slides down the hip and lets go behind him
  hand(near,[ns*(.50+.10*trail),.42-.70*trail,-.30-.12*trail]);p.elbows[near]=[ns*.3,-.6,-.3];hand(far,[-ns*.36,.22,-.26]);p.twist+=s*.30*w;p.roll+=s*.08*w;p.lean+=.12*w;p.head[1]-=s*.25*w;}
 if(v===7){const lateT=ease((age-.10)/.25);
  // the overrun: he goes by, leans back and throws the arms out, twisting to find the runner behind him
  p.lean-=.22*w;p.hip[2]-=.04*w;p.twist-=s*(.20+.30*lateT)*w;hand('L',[-.52,.10,-.08]);hand('R',[.52,.10,-.08]);p.head[1]-=s*.40*w;}
 if(v===8){
  // spun off: the arms fly outward as the runner turns out of them, the hips sit back
  p.roll+=s*.22*w;p.twist+=s*.28*w;p.hip[2]-=.06*w;p.lean+=.10*w;hand('L',[-.56,.18,-.16]);hand('R',[.56,.18,-.16]);p.head[1]-=s*.3*w;}
 return p;
}
// Distinct launch/landing silhouettes. No invented root travel or recovery time.
export function missReach(base,plan){
 const p=copy(base),v=plan?.landingIndex??0,s=plan?.side??1;
 if(v===1){p.hands.L=[-.23,.22,.60];p.hands.R=[.42,.10,-.10];p.body.roll=s*.24;}
 if(v===2){p.hands.L=[-.22,.43,.16];p.hands.R=[.18,.42,.13];p.body.ground=.12;p.body.pitch=-1.2;}
 if(v===3){p.hands.L=[-.35,.25,.37];p.hands.R=[.33,.26,.22];p.body.roll=s*.37;p.body.yaw=s*.14;}
 return p;
}
export function missRest(base,plan){
 const p=copy(base),v=plan?.landingIndex??0,s=plan?.side??1;
 if(v===0){p.hands.L=[-.29,.33,.14];p.hands.R=[.27,.34,.12];}
 if(v===1){p.hands.L=[-.22,.31,.45];p.hands.R=[.33,.10,-.26];p.body.roll=s*.22;}
 if(v===2){p.hands.L=[-.29,.42,-.06];p.hands.R=[.26,.43,-.08];p.body.roll=s*.12;}
 if(v===3){p.body.pitch=-1.23;p.body.roll=s*.65;p.hands.L=[-.35,.20,.15];}
 if(v===4||v===5){p.body.pitch=v===4?-.22:-.48;p.body.roll=s*1.28;p.hands.L=[-.24,.38,-.38];p.hands.R=[.26,.36,-.28];p.head=[.2,-s*.18];}
 if(v===6||v===7){
  p.body={...p.body,pitch:0,roll:0,ground:.06,center:true};p.hip=[0,.03,v===6?.39:.43];p.lean=v===6?.55:.90;
  p.feet={L:[-.23,.27,.07],R:[.20,-.34,.07]};p.knees={L:[-.12,1,.1],R:[.10,.2,-1]};
  p.hands.L=[-.33,.30,v===6?-.38:-.68];p.hands.R=[.31,.34,-.43];p.head=[.20,-s*.10];
 }
 return p;
}

// A short, failed neural contact is not a sustained wrap. Classify it from the
// recorded approach and release, never from the outcome or cooldown alone.
export function failedContactPlans(data){
 if(!data.neural)return [];
 const plans=[],hz=data.hz,frames=data.frames;
 for(const e of data.events.filter(e=>e.type==='BROKEN_TACKLE')){
  const linked=f=>f.contacts.some(([a,b,k])=>k===1&&(a===e.actor&&b===e.target||b===e.actor&&a===e.target));
  let start=e.tick;while(start>0&&linked(frames[start-1]))start--;
  if(start===e.tick||(e.tick-start)/hz>.35)continue;
  const before=frames[Math.max(0,start-Math.round(.1*hz))],a=before.players[e.actor],b=before.players[e.target];
  const speed=Math.hypot(b[2],b[3]),defSpeed=Math.hypot(a[2],a[3]);if(speed<2.2||Math.max(speed,defSpeed)<4.2)continue;
  const dx=a[0]-b[0],dy=a[1]-b[1],distance=Math.hypot(dx,dy)||1;
  const forward=(dx*b[2]+dy*b[3])/distance/speed,closing=((b[2]-a[2])*dx+(b[3]-a[3])*dy)/distance;
  if(closing<.5)continue;
  let tick=start,gap=Infinity;
  for(let k=Math.max(0,start-2);k<e.tick;k++){
   const f=frames[k],p=f.players[e.actor],q=f.players[e.target],g=Math.hypot(p[0]-q[0],p[1]-q[1]);
   if(g<gap){gap=g;tick=k;}
  }
  if(gap>1.15||frames[Math.min(frames.length-1,e.tick+Math.round(.20*hz))].owner!==e.target)continue;
  const carrierHeading=Math.atan2(b[2],-b[3]),heading=defSpeed>.5?Math.atan2(a[2],-a[3]):Math.atan2(-dx,dy);
  const side=Math.sign(dx*Math.cos(carrierHeading)+dy*Math.sin(carrierHeading))||1;
  const next=frames.find(f=>f.tick>=e.tick&&f.contacts.some(([a,b,k])=>k>0&&(a===e.target||b===e.target)&&(a!==e.actor&&b!==e.actor)));
  const available=Math.min(data.duration,next?next.tick/hz:data.duration)-tick/hz;
  const type=gap<.65&&forward>.55&&defSpeed>3&&available>.62?'run-through':'glance';
  const duration=Math.min(type==='run-through'?.72:.48,available-.02);if(duration<.24)continue;
  plans.push({actor:e.actor,target:e.target,type,tick,time:tick/hz,start:start/hz-.20,end:tick/hz+duration,duration,heading,carrierHeading,side,gap,closing,contactTicks:e.tick-start});
 }
 return plans;
}
