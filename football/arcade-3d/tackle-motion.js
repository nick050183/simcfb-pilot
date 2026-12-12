import {chooseContact} from './contact-vocabulary.js';
// Contact-directed finish plans and reusable movement accents. Replay-only:
// no outcome, possession, or live root is changed here.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
export const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const norm=(x,y,fallback=[0,1])=>{const d=Math.hypot(x,y);return d>.001?[x/d,y/d]:[...fallback];};
const copy=p=>({...p,hip:[...p.hip],head:[...p.head],hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]},body:{...p.body}});
export function movementStyle(actor,seed){let h=2166136261;for(const c of `${actor.id}:${actor.team}:${seed}`)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;}

// The takedowns. The simulator is honoured up to the dead ball; after the whistle the viewer may carry both
// bodies on, so the finish can be as violent as the collision deserves: a big hit really knocks the runner off
// his feet and onto his back a yard behind where he was stood up, a side wrap swings him round and throws him
// down, a runner who won the collision falls forward through the tackler. `extra` is the carrier's post-whistle
// travel in yards along the landing direction, `lift` how far the hips leave the ground, `swing` the turn.
export const TAKEDOWNS={
 'wrap-down':{extra:0,lift:0,swing:0,cue:'the ordinary wrap and fall'},
 'de-cleat':{extra:1.25,lift:.26,swing:0,cue:'knocked clean off his feet, lands on his back behind where he was hit'},
 'drive-back':{extra:.85,lift:0,swing:0,cue:'driven backwards on his heels before he goes down'},
 'swing-down':{extra:.55,lift:.06,swing:1.7,cue:'swung round by the hips and thrown down sideways'},
 'bulldoze':{extra:1.15,lift:0,swing:0,cue:'the runner wins the collision and falls forward through the tackler'},
 'slam':{extra:.65,lift:.20,swing:.8,cue:'lifted off his feet and slammed down'},
 'ankle-trip':{extra:.95,lift:.04,swing:0,cue:'caught at the ankles, falls forward over his own feet'},
};
export function chooseTakedown({closing=0,forward=0,side=0,speed=0,heavy=false,style=0,sack=false}){
 if(sack)return style%2?'drive-back':'wrap-down';
 if(heavy||closing>=5.6)return forward<-.25?(style%3===0?'drive-back':'de-cleat'):Math.abs(side)>.5?'slam':'de-cleat';
 if(forward>.35&&speed>2.6)return style%3===0?'ankle-trip':'bulldoze';
 if(Math.abs(side)>.62)return closing<3.6?(style%2?'swing-down':'wrap-down'):'slam';
 if(forward<-.25&&closing>3.4)return 'drive-back';
 if(style%4===1&&speed>3)return 'ankle-trip';
 return 'wrap-down';
}
// The violence itself, over the loading pose: the runner's head and chest snap back under a de-cleat or a slam,
// his arms fly; the man delivering it drives his hips through. `age` is seconds from the whistle's contact.
export function takedownLoad(base,plan,age,owner){
 const k=TAKEDOWNS[plan.takedown];if(!k||plan.takedown==='wrap-down'||age<0)return base;
 const p=copy(base),snap=Math.sin(Math.PI*clamp(age/.26)),s=plan.side||1;
 if(owner){
  if(plan.takedown==='de-cleat'||plan.takedown==='slam'){p.head[0]-=.30*snap;p.lean-=.28*snap;p.hands.L=p.hands.L.map((v,i)=>mix(v,[-.58,.02,.34][i],snap*.8));p.elbows.L=[-.9,.1,.3];}
  else if(plan.takedown==='drive-back'){p.lean-=.14*snap;p.hip[2]-=.06*snap;p.hands.L=p.hands.L.map((v,i)=>mix(v,[-.46,.30,.05][i],snap*.6));}
  else if(plan.takedown==='swing-down'){p.twist+=s*.42*snap;p.roll+=s*.18*snap;p.head[1]+=s*.30*snap;}
  else if(plan.takedown==='bulldoze'){p.lean+=.26*snap;p.hip[2]-=.08*snap;p.head[0]+=.08*snap;p.hands.L=p.hands.L.map((v,i)=>mix(v,[-.40,.52,-.26][i],snap*.7));}
  else if(plan.takedown==='ankle-trip'){p.lean+=.34*snap;p.hands.L=p.hands.L.map((v,i)=>mix(v,[-.44,.58,-.10][i],snap*.8));p.head[0]+=.10*snap;}
  p.ball='tuckR';
 }else if(plan.role==='follow'||plan.role==='post'){
  if(plan.takedown==='de-cleat'||plan.takedown==='slam'||plan.takedown==='drive-back'){p.lean+=.20*snap;p.hip[2]-=.10*snap;p.head[0]+=.08*snap;}
  else if(plan.takedown==='swing-down'){p.twist+=s*.30*snap;p.roll+=s*.12*snap;}
  else if(plan.takedown==='bulldoze'){p.lean-=.18*snap;p.hip[2]-=.05*snap;p.head[0]-=.10*snap;}
  else if(plan.takedown==='ankle-trip'){p.hip[2]-=.22*snap;p.lean+=.30*snap;}
 }
 return p;
}
// The rest the runner lands in, adjusted for the takedown: on his back with his legs up after a de-cleat, arms
// out after a slam, face down and stretched after a bulldoze or a trip.
export function takedownRest(rest,plan,owner){
 if(!owner||!TAKEDOWNS[plan.takedown])return rest;
 const p=copy(rest);p.feet={L:[...rest.feet.L],R:[...rest.feet.R]};
 if(plan.takedown==='de-cleat'){p.feet.L[2]+=.30;p.feet.R[2]+=.22;p.feet.L[1]+=.10;p.hands.L=[-.52,.12,.12];p.head[0]-=.06;}
 else if(plan.takedown==='slam'){p.hands.L=[-.56,.22,-.02];p.feet.R[2]+=.14;}
 else if(plan.takedown==='bulldoze'||plan.takedown==='ankle-trip'){p.hands.L=[-.42,.60,-.22];p.feet.L[1]-=.10;p.feet.R[1]-=.06;}
 p.ball='tuckR';return p;
}

export function tacklePlan(data,frames,end,hits){
 if(!end||!frames.at(-1).players[end.actor])return null;
 const contact=end.contactTick??frames.length-1,last=frames[contact].players,carrier=last[end.actor];
 const ids=[...new Set(end.participants)].filter(i=>i!==end.actor&&last[i]);
 if(!ids.length)return null; // Existing pop studies have their own separation.
 const main=ids.reduce((best,i)=>Math.hypot(last[i].x-carrier.x,last[i].y-carrier.y)<Math.hypot(last[best].x-carrier.x,last[best].y-carrier.y)?i:best,ids[0]);
 const tackler=last[main],toward=norm(carrier.x-tackler.x,carrier.y-tackler.y);
 const hit=hits.filter(h=>h.kind>0&&(h.a===end.actor||h.b===end.actor)&&end.tick/data.hz-h.time<.85).sort((a,b)=>b.power-a.power)[0];
 const tail=frames.slice(Math.max(0,contact-9),contact+1),velocity=i=>tail.reduce((v,f)=>[v[0]+f.players[i].vx/tail.length,v[1]+f.players[i].vy/tail.length],[0,0]);
 const cv=velocity(end.actor),dv=velocity(main),speed=Math.hypot(...cv);
 const incoming=hit?(hit.b===end.actor?hit.dir:hit.dir.map(x=>-x)):toward;
 const closing=hit?.closing??Math.max(0,(dv[0]-cv[0])*toward[0]+(dv[1]-cv[1])*toward[1]);
 const pressure=Math.max(1.5,Math.min(5.2,closing*.7));
 const direction=norm(cv[0]*.70+incoming[0]*pressure,cv[1]*.70+incoming[1]*pressure,incoming);
 const forward=direction[0]*Math.sin(carrier.heading)-direction[1]*Math.cos(carrier.heading),side=direction[0]*Math.cos(carrier.heading)+direction[1]*Math.sin(carrier.heading);
 const style=movementStyle(data.actors[end.actor],data.seed)%6;
 const age=hit?end.tick/data.hz-hit.time:0,heavy=closing>=6.8&&age<.48;
 const family=heavy?(Math.abs(side)>.55?'side-pop':'shoulder-pop'):Math.abs(side)>.65?(style%2?'turn-down':'side-wrap'):forward>.4?(speed>2?'drive-through':'rear-drag'):style%2?'front-clamp':'leg-fold';
 const profile=chooseContact({seed:data.seed,actor:end.actor,other:main,tick:end.tick,forward,side,closing:heavy?closing:Math.min(6.7,closing),speed,forced:data.contactVariant});
 const takedown=data.takedownVariant||chooseTakedown({closing,forward,side,speed,heavy,style,sack:end.type==='SACK'}),violence=TAKEDOWNS[takedown];
 const plans=new Map();
 for(const i of [end.actor,...ids]){
  const p=last[i],owner=i===end.actor,rank=ids.indexOf(i),gap=Math.hypot(p.x-carrier.x,p.y-carrier.y);
  // The first tackler follows the collision. Outside arrivals brace on a knee.
  const role=owner?'carrier':heavy?(profile.follow==='follow'?'post':profile.follow):i===main?(end.type==='SACK'?'follow':profile.follow==='brace'?'post':profile.follow):'kneel';
  const pull=!owner&&!heavy&&gap<2.25?Math.max(0,gap-.88):0;
  const close=norm(carrier.x-p.x,carrier.y-p.y);
  const advance=owner?heavy?.40:.23:heavy?.10:.23;
  // the takedown's extra travel: the runner takes all of it, the man on him most of it, late arrivals a little
  const extra=violence.extra*(owner?1:i===main?(takedown==='bulldoze'?.9:.72):.25);
  const offset=[direction[0]*(advance+extra)+close[0]*Math.min(.46,pull),direction[1]*(advance+extra)+close[1]*Math.min(.46,pull)];
  plans.set(i,{role,direction,offset,delay:owner?0:.018+Math.max(0,rank)*.025,
   duration:profile.duration,profile,takedown,extra,lift:violence.lift*(owner?1:i===main?.35:0),swing:violence.swing*(owner?1:i===main?.5:0),
   family,heavy,style:(style+i)%6,side:Math.sign(side)||1,heading:p.heading});
 }
 return {family,profile,heavy,direction,main,takedown,plans};
}

// Four standing hold silhouettes; feet keep the displacement-driven support gait.
export function uprightWrap(base,{style=0,age=0,distance=1,owner=false}={}){
 const p=copy(base),w=smooth(age/.16),band=style%4;
 if(owner){p.lean+=.035*w;p.hands.L[0]-=.06*w;return p;}
 const hip=[.91,.84,.88,.82][band],lean=[.34,.48,.40,.54][band];
 p.hip[2]=mix(p.hip[2],hip,w*.8);p.lean=mix(p.lean,lean,w);
 // Close the torso over a planted base when the simulator's contact radii leave
 // daylight between shirts. Arms never stretch to a remote/expired contact.
 p.hip[1]+=clamp((distance-.72)*.48,0,.24)*w;
 p.roll+=(band%2?-.045:.045)*w;p.head[0]=mix(p.head[0],.20,w);
 for(const [s,sign]of [['L',-1],['R',1]]){
  p.hands[s][0]=mix(p.hands[s][0],sign*(.39-.14*w),w);
  p.hands[s][1]=mix(p.hands[s][1],.44,w);
  p.hands[s][2]=mix(p.hands[s][2],[-.17,-.35,-.23,-.40][band]+(s==='L'?.025:-.025),w);
  p.elbows[s]=[sign*.94,-.08,-.17];
 }
 return p;
}

// Six repeatable upper-body movement accents. They preserve planted feet and
// ball attachment, and blend out before receiving, recovery, or contact takes over.
export function movementAccent(base,{style=0,phase=0,speed=0,ready=0,owner=false,weight=1}={}){
 const p=copy(base),w=weight*clamp(speed/2),beat=Math.sin(phase*Math.PI*2),sign=style%2?1:-1;
 const a=style%6;
 p.head[0]+=[.045,-.035,.015,.055,-.02,.025][a]*w;
 p.twist+=sign*[.025,.045,.035,.02,.055,.03][a]*beat*w;
 if(owner){
  const guard=[[.16,.35,-.22],[-.44,.24,-.17],[-.30,.39,-.29],[.22,.32,-.19],[-.38,.26,-.15],[-.19,.43,-.22]][a];
  const protect=ready*[.8,.35,.65,.95,.4,.7][a]*w;
  p.hands.L=p.hands.L.map((v,k)=>mix(v,guard[k],protect));p.ball='tuckR';
 }else for(const s of ['L','R']){
  p.hands[s][0]+=(s==='L'?-1:1)*[.02,.055,-.02,.04,.015,-.01][a]*w;
  p.hands[s][2]+=[.035,-.03,.055,.02,-.045,.04][a]*beat*(s==='L'?1:-1)*w;
 }
 return p;
}

// Distinct short heavy-hit reactions, followed by support/recovery, rather than
// leaving every fast collision in the ordinary pushing loop.
export function heavyImpact(base,{age,power,side=0,forward=0,delivering=false,owner=false,style=0}){
 const p=copy(base),w=smooth(age/.045)*(1-smooth((age-.10)/.26));
 if(age<0||age>.36)return p;
 p.hip[2]-=(delivering?.12:.20)*power*w;
 p.lean+=(delivering?.30:forward*.50)*power*w;p.roll+=side*.42*power*w;
 p.twist+=(side*.27+(delivering?(style%2?-.14:.14):0))*power*w;
 p.head[0]+=(delivering?.15:-.15)*power*w;
 for(const [s,sign]of [['L',-1],['R',1]]){
  if(owner&&s==='R')continue;
  const target=delivering?[sign*.30,.16,-.16]:[sign*.40,.30,-.16];
  p.hands[s]=p.hands[s].map((v,k)=>mix(v,target[k],w));
 }
 if(owner)p.ball='tuckR';return p;
}

// The trailing wrap. The simulator keeps a tackler "wrapped" on a runner who is still pulling away, often with
// more than a yard between their roots. Drawn upright with both arms out, that was a man reaching into air. A
// real tackler at that distance has already left his feet: he is low and horizontal, diving at the hips, hands
// on the belt line or the thighs, and his feet drag on the turf behind him as the runner carries him. `stretch`
// is how far past arm's reach the runner is (0..1); the silhouette lunges forward inside his own root so the
// hands can actually arrive on the body the hand-target layer aims them at.
export function stretchedWrap(base,stretch,{side=1,style=0,age=0,sink=0}={}){
 if(stretch<.005)return base;
 const p=copy(base),w=smooth(stretch),s=side>=0?1:-1,v=style%3;
 // the dive is in the air for a beat and then he is on the turf being dragged: the hips sink to the ground
 // (`sink` is how long he has been laid out) instead of hovering at knee height
 p.hip[2]=mix(p.hip[2],[.46,.42,.50][v]-.15*smooth(sink),w);p.hip[1]+=.24*w;p.hip[0]+=s*.04*w;
 p.lean=mix(p.lean,[1.28,1.36,1.22][v],w);p.roll+=s*[.06,-.04,.10][v]*w;p.twist+=s*.08*w;
 p.head[0]=mix(p.head[0],.95,w);p.head[1]=mix(p.head[1],-s*.12,w);
 // the hands reach low, at the hips and thighs, one a little ahead of the other
 const lead=v%2?'R':'L',trail=lead==='R'?'L':'R';
 for(const [hand,sign] of [['L',-1],['R',1]]){
  // (the torso is nearly horizontal, so "up the spine" is forward: the hands go out past the helmet)
  const ahead=hand===lead?.05:-.05,target=[sign*(.19+(hand===trail?.05:0)),.34+ahead,.30-(hand===trail?.08:0)];
  p.hands[hand]=p.hands[hand].map((n,k)=>mix(n,target[k],w));p.elbows[hand]=[sign*.6,-.2,.5];
 }
 // the legs are out straight behind him (bent knees read as a crawl): boots sliding on the turf a body length
 // back, toes down, with a little lift and sway on the trailing one as the runner pulls
 const drag=Math.sin(age*9+style)*.04;
 p.feet={L:p.feet.L.map((n,k)=>mix(n,[-.17,-.76+drag,.10][k],w)),R:p.feet.R.map((n,k)=>mix(n,[.18,-.66-drag,.16][k],w))};
 p.knees={L:[-.1,-.2,-1],R:[.1,-.2,-1]};p.toes={L:[-.1,-1,-.3],R:[.1,-1,-.3]};
 p.lower={...(p.lower||{}),weight:1,yaw:0,lean:.55*w,roll:0};
 return p;
}
// The settle. A man who has been laid out behind the runner and then gets back to him does not stand up into a
// chest wrap: he has lost the torso and takes what he can reach, the thighs and knees, low, one knee on the
// turf, head up on the runner's hip. `low` is how much of that applies (it builds while he is stretched and
// fades slowly after), so a closing gap turns the dive into a leg tackle instead of snapping him upright.
export function lowWrap(base,low,{side=1,style=0}={}){
 if(low<.005)return base;
 const p=copy(base),w=smooth(low),s=side>=0?1:-1,v=style%3;
 p.hip[2]=mix(p.hip[2],[.48,.44,.52][v],w);p.hip[1]+=.16*w;
 p.lean=mix(p.lean,[.98,1.06,.92][v],w);p.roll+=s*.05*w;p.twist+=s*.10*w;
 p.head[0]=mix(p.head[0],.60,w);p.head[1]=mix(p.head[1],-s*.10,w);
 for(const [hand,sign] of [['L',-1],['R',1]]){
  const target=[sign*.21,.46+(hand===(v%2?'R':'L')?.05:0),-.56-(hand===(v%2?'R':'L')?0:.06)];
  p.hands[hand]=p.hands[hand].map((n,k)=>mix(n,target[k],w));p.elbows[hand]=[sign*.7,.15,-.3];
 }
 const down=v%2?'R':'L',up=down==='L'?'R':'L';
 p.feet={L:[...p.feet.L],R:[...p.feet.R]};p.knees={...(p.knees||{})};
 p.feet[down]=p.feet[down].map((n,k)=>mix(n,[down==='L'?-.20:.20,-.52,.08][k],w));p.knees[down]=[0,-.2,-1];
 p.feet[up]=p.feet[up].map((n,k)=>mix(n,[up==='L'?-.24:.24,-.18,.07][k],w));
 p.lower={...(p.lower||{}),weight:Math.max(p.lower?.weight||0,w),yaw:0,lean:.40*w,roll:0};
 return p;
}
// The man being dragged on: a runner with a tackler hanging off him leans into it, pumps the free arm and keeps
// the knees driving. `drag` is the same stretch measure from the tackler's side.
export function draggingCarrier(base,drag){
 if(drag<.005)return base;
 const p=copy(base),w=smooth(drag);
 p.lean+=.16*w;p.hip[2]-=.05*w;p.head[0]+=.10*w;
 p.hands.L=p.hands.L.map((n,k)=>mix(n,[-.34,.42,-.08][k],w*.7));p.ball='tuckR';
 return p;
}