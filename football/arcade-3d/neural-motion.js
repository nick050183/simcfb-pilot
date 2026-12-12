// Single-player actions timed by the read-lab's recorded decisions. No root,
// possession, opponent outcome, or simulator velocity is changed here.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
const mix=(a,b,t)=>a+(b-a)*t;
const angle=(a,b,w)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*w;
// how long a juke caught by contact takes to fade out, and when a spin's turn is complete (jukeVariant's burstAt)
const JUKE_OUT=.14,JUKE_SPIN=.46;
export function neuralMotionPlans(replay){
 const n=replay.data.neural;if(!n)return null;
 const frame=t=>replay.frames[Math.min(replay.frames.length-1,Math.max(0,Math.round(t*replay.data.hz)))];
 // the kind of juke: a stable choice per event from the seed, with the spin only when the defender is close
 // enough to spin out of and the back has speed to carry it
 const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
 const jukes=n.jukes.map(e=>{
  const f=frame(e.time),a=f.players[e.actor],t=f.players[e.target],gap=t?Math.hypot(t.x-a.x,t.y-a.y):9,speed=Math.hypot(a.vx,a.vy),h=hash(`${replay.data.seed}:${e.actor}:${Math.round(e.time*60)}`);
  const pool=gap<1.4&&speed>3?['shake','jab','spin','spin','stutter']:['shake','shake','jab','stutter','dead-leg'];
  return {...e,heading:a.heading,biteSide:Math.cos(t?.heading||0)*e.fake>=0?1:-1,kind:e.kind||pool[h%pool.length]};
 });
 let dive=null;
 if(n.dive){const e=n.dive,start=frame(e.time-.32).players[e.actor],last=frame(e.time).players[e.actor];
  const dx=last.x-start.x,dy=last.y-start.y;
  const exit=replay.aftercare?.exits.get(e.actor);
  dive={...e,start,heading:Math.hypot(dx,dy)>.08?Math.atan2(dx,-dy):start.heading,release:Math.max(1.90,replay.data.duration+(exit?.start??2.8)-e.time)};
 }
 const misses=(replay.neuralMisses||[]).map(m=>({...m,startPose:frame(m.start).players[m.actor].pose}));
 return {jukes,dive,misses};
}
export function jukeMotion(base,plan,age,heading){
 const duration=plan.end-plan.time;if(age<0||age>duration+.16)return base;
 const p={...base,hip:[...base.hip],head:[...base.head],feet:{L:[...base.feet.L],R:[...base.feet.R]},hands:{...base.hands},toes:{...base.toes}};
 const side=(Math.cos(heading)*plan.fake>=0?1:-1),kind=plan.kind||'shake';
 if(kind!=='shake')return jukeVariant(p,base,plan,age,side,duration,kind);
 const two=duration>.90,shakeEnd=two?.60:.40;
 const load=ease(age/.12)*(1-ease((age-shakeEnd)/.22)),burst=ease((age-shakeEnd)/.13)*(1-ease((age-duration+.12)/.25));
 let shake=0,foot=0;
 if(age>=.20&&age<shakeEnd){const s=(age-.20)/.20,k=Math.floor(s);shake=Math.sin(Math.PI*(s-k))*(two&&k===0?-1:1);foot=Math.sin(Math.PI*(s-k));}
 p.hip[2]-=.045*load;p.hip[0]+=side*.14*shake;p.lean+=.08*load+.16*burst;
 p.roll-=side*.32*shake;p.twist+=side*.30*shake;p.head[1]-=side*.26*shake;
 const footSide=side*shake<0?'L':'R',sign=footSide==='L'?-1:1;
 p.feet[footSide][0]+=sign*.15*foot;p.feet[footSide][1]+=.08*foot;p.feet[footSide][2]+=.07*foot;
 p.toes[footSide]=[sign*.24*foot,1,0];
 p.hands.L=base.hands.L.map((v,k)=>v+([-.14,.12,.14][k])*load);
 return p;
}
// The other jukes. jab: one hard plant wide to the fake side, shoulders sold that way, then the explosion the
// other way. stutter: three quick chopping steps in place, hips high and short, then the burst. dead-leg: the
// fake-side leg stops and goes soft, the hips sink over it, then he is gone. spin: the whole body turns once round
// over the pivot foot with the ball covered; the simulator's path supplies the actual cut.
function jukeVariant(p,base,plan,age,side,duration,kind){
 const burstAt=kind==='spin'?.46:kind==='stutter'?.44:.30;
 const load=ease(age/.10)*(1-ease((age-burstAt)/.18)),burst=ease((age-burstAt)/.12)*(1-ease((age-duration+.10)/.22));
 const footSide=side<0?'L':'R',sign=footSide==='L'?-1:1,other=footSide==='L'?'R':'L';
 p.lean+=.06*load+.16*burst;p.ball='tuckR';
 if(kind==='jab'){
  const jab=Math.sin(Math.PI*clamp(age/burstAt));
  p.feet[footSide][0]+=sign*.30*jab;p.feet[footSide][2]+=.04*Math.sin(Math.PI*clamp(age/.15));p.toes[footSide]=[sign*.35*jab,1,0];
  p.hip[0]+=side*.16*jab;p.hip[2]-=.07*jab;p.roll-=side*.26*jab;p.twist+=side*.28*jab;p.head[1]-=side*.30*jab;
  p.hands.L=base.hands.L.map((v,k)=>v+[-.12,.10,.12][k]*load);
 }else if(kind==='stutter'){
  const chop=age<burstAt?Math.sin(age*2*Math.PI*9):0,lift=Math.max(0,chop),drop=Math.max(0,-chop);
  p.feet[footSide][2]+=.06*lift*load;p.feet[other][2]+=.06*drop*load;p.hip[2]-=.045*load+.012*Math.abs(chop)*load;
  p.hip[0]+=side*.05*chop*load;p.roll-=side*.08*chop*load;p.twist+=side*.10*chop*load;p.head[1]-=side*.14*load;
  p.hands.L=base.hands.L.map((v,k)=>v+[-.10,.08,.10][k]*load);
 }else if(kind==='dead-leg'){
  const soft=Math.sin(Math.PI*clamp(age/burstAt));
  p.feet[footSide][1]-=.10*soft;p.feet[footSide][2]=Math.max(.07,p.feet[footSide][2]-.03*soft);p.knees[footSide]=[sign*.45,.8,-.2];
  p.hip[0]+=side*.10*soft;p.hip[2]-=.09*soft;p.roll-=side*.20*soft;p.twist+=side*.16*soft;p.head[1]-=side*.22*soft;
 }else if(kind==='spin'){
  const u=ease(age/burstAt),turn=Math.sin(Math.PI*u);
  if(!(p.spinning>0))p.body={...p.body,yaw:(p.body.yaw||0)-side*6.2832*u};      // (one turn at a time: see evasion.js)
  p.hip[2]-=.07*turn;p.lean+=.12*turn;p.head[1]-=side*.3*turn;
  p.hands.L=base.hands.L.map((v,k)=>v+([.12,.30,-.22][k]-v)*turn);p.elbows={...base.elbows,L:[-.6,.4,-.4]};
  p.feet={L:p.feet.L.map((v,k)=>mix(v,[-.17,.06,.07][k],turn)),R:p.feet.R.map((v,k)=>mix(v,[.17,-.10,.07][k],turn))};p.knees={L:[-.1,1,.1],R:[.1,1,.1]};p.spinning=turn;
 }
 return p;
}
export function biteMotion(base,plan,age,heading){
 // Exactly the short recorded bite, followed by a foot recovery, not a fall.
 const a=age-.20;if(a<0||a>.56)return base;
 const w=ease(a/.08)*(1-ease((a-.23)/.33)),side=plan.biteSide??(Math.cos(heading)*plan.fake>=0?1:-1);
 const p={...base,hip:[...base.hip],hands:{...base.hands},head:[...base.head]};
 p.hip[2]-=.04*w;p.roll-=side*.30*w;p.twist+=side*.26*w;p.lean+=.08*w;
 p.head[1]+=side*.32*w;
 for(const [hand,sign]of [['L',-1],['R',1]])p.hands[hand]=base.hands[hand].map((v,k)=>v+([sign*.22,.16,.18][k])*w);
 return p;
}
export function applyNeuralMotion(replay,players,clock,{pose,blend}){
 const plans=replay.neuralMotion;if(!plans)return [];
 const actions=[];
 for(const plan of plans.jukes){const age=clock-plan.time,p=players[plan.actor];
  // a juke that begins while he is still held (a broken tackle) waits for the release and then fades in; it
  // used to land at full strength the frame the contact dropped, which threw his free arm across his body
  const hz=replay.data.hz,F=replay.frames;
  if(plan.freeAt===undefined){let k=Math.max(0,Math.round(plan.time*hz));while(k<F.length&&F[k].players[plan.actor]?.engaged)k++;plan.freeAt=k/hz;}
  // and one that is caught by a tackler (or a pile, or a fall) part way through fades out over the hit, as the
  // fade-in above, rather than vanishing in one sample (5 Oct: 'juke-plant' to 'heavy-hit' threw the back's free
  // hand a quarter metre in about one film in sixteen). A spin finishes its turn first: half a turn faded out
  // would unwind him backwards. (Live, the frames past now are not made yet: it is kept only once it is known.)
  let heldFrame=plan.heldFrame;
  if(heldFrame===undefined){
   const held=q=>!q.owner||q.engaged||q.pileBearing||q.recovery,last=Math.ceil((plan.end+.16)*hz);let k=Math.round(plan.freeAt*hz);
   while(k<=last&&k<F.length&&!held(F[k].players[plan.actor]))k++;
   heldFrame=k>last?Infinity:k<F.length?k/hz:undefined;if(heldFrame!==undefined)plan.heldFrame=heldFrame;else heldFrame=Infinity;
  }
  // (a spin that has to wait for his release has missed its moment: its turn ran on in the background, and fading it
  // in swung him from square to half way round in a tenth of a second - the lead weak, seed 1, his free hand 0.34 m a
  // sample. It is played as a shake. 5 Oct.)
  const kind=plan.kind==='spin'&&plan.freeAt>plan.time+.05?'shake':plan.kind,jp=kind===plan.kind?plan:{...plan,kind};
  const heldAt=Math.max(heldFrame,kind==='spin'?plan.time+JUKE_SPIN:0),out=clock<heldAt?1:1-ease((clock-heldAt)/JUKE_OUT),free=p&&!p.engaged&&!p.pileBearing&&!p.recovery;
  if(p&&p.owner&&(free||clock>=heldFrame)&&out>0&&clock<replay.data.duration&&age>=0&&age<plan.end-plan.time+.16){
   const w=(plan.freeAt>plan.time+.5/replay.data.hz?ease((clock-plan.freeAt)/.14):1)*out;
   const hold=ease(age/.10)*(1-ease((age-(plan.end-plan.time-.4))/.30))*w;
   p.heading=angle(p.heading,plan.heading,hold*.85);p.pose=w<1?blend(p.pose,jukeMotion(p.pose,jp,age,p.heading),w):jukeMotion(p.pose,jp,age,p.heading);
   if(free){p.name=age<.2?'juke-plant':clock<plan.end-.4?'juke-'+(kind||'shake'):'juke-burst';actions.push({actor:p.index,name:p.name,kind:kind||'shake'});}
  }
  const d=players[plan.target],lowMiss=(plans.misses||[]).some(m=>m.actor===plan.target&&m.type==='run-through'&&clock>=m.start&&clock<m.end);
  if(plan.bite&&!lowMiss&&d&&!d.engaged&&!d.recovery&&age>=.20&&age<.76&&clock<replay.data.duration){
   d.pose=biteMotion(d.pose,plan,age,d.heading);d.name=age<.50?'juke-bite':'regain-feet';actions.push({actor:d.index,name:d.name});
  }
 }
 for(const plan of plans.misses||[]){
  const age=clock-plan.time;if(clock<plan.start||clock>=plan.end)continue;
  const carrier=players[plan.target],defender=players[plan.actor];
  // the carrier's brush-off comes and goes as the juke does: it waits for him to be free and fades in, fades out
  // when a tackler or a pile catches him, and is gone by the end of its window (5 Oct: it switched on and off in
  // one sample, and a short window could close on it half way; the trap, seed 3, threw his free hand 0.24 m)
  const hz=replay.data.hz,F=replay.frames,held=q=>!q.owner||q.engaged||q.pileBearing||q.recovery;
  if(plan.freeAt===undefined){let k=Math.max(0,Math.round(plan.start*hz));while(k<F.length&&held(F[k].players[plan.target]))k++;if(k<F.length)plan.freeAt=k/hz;}
  let heldFrame=plan.heldFrame;
  if(heldFrame===undefined&&plan.freeAt!==undefined){
   const last=Math.ceil(plan.end*hz);let k=Math.round(plan.freeAt*hz);
   while(k<=last&&k<F.length&&!held(F[k].players[plan.target]))k++;
   heldFrame=k>last?Infinity:k<F.length?k/hz:undefined;if(heldFrame!==undefined)plan.heldFrame=heldFrame;
  }
  heldFrame??=Infinity;
  const free=carrier&&!carrier.recovery&&!carrier.engaged&&!carrier.pileBearing,freeAt=plan.freeAt??Infinity;
  const brush=(freeAt>plan.start+.5/hz?ease((clock-freeAt)/.10):1)*(clock<heldFrame?1:1-ease((clock-heldFrame)/JUKE_OUT))*(1-ease((clock-plan.end+.08)/.08));
  if(carrier?.owner&&clock>=freeAt&&(free||clock>=heldFrame)&&brush>0){
   carrier.pose=brush<1?blend(carrier.pose,brushThrough(carrier.pose,plan,age),brush):brushThrough(carrier.pose,plan,age);
   if(free){carrier.handWeight=0;carrier.partner=-1;carrier.name=plan.type==='run-through'?'run-through':'brush-off';actions.push({actor:carrier.index,name:carrier.name});}
  }
  if(defender&&!defender.recovery&&!defender.engaged&&!defender.pileBearing){
   const action=failedTackleMotion(defender.pose,plan,age,{pose,blend});
   const release=ease((age-.20)/Math.max(.1,plan.duration-.20));
   const hold=ease((clock-plan.start)/.09)*(1-release);
   defender.heading=angle(defender.heading,plan.heading,hold);defender.pose=action.pose;
   defender.name=action.name;defender.handWeight=0;defender.partner=-1;
   actions.push({actor:defender.index,name:defender.name});
  }
 }
 const dive=plans.dive,age=dive?clock-dive.time:Infinity;
 if(dive&&age>=-.34&&age<dive.release+.40){
  const p=players[dive.actor],original=p.pose;
  const action=divingCatchMotion(dive,age,{pose,blend});
  const release=ease((age-dive.release)/.40);
  p.pose=blend(action.pose,canonical(original),release);
  p.heading=angle(angle(dive.start.heading,dive.heading,ease((age+.30)/.22)),p.heading,release);
  p.name=release>0?p.name:action.name;p.handWeight=0;p.partner=-1;p.engaged=false;
  if(p.owner){p.pose.ball=age<.26?'both':'tuckR';if(age>=0&&age<.26)p.pose.catchSecure=ease(age/.26);else delete p.pose.catchSecure;}
  else {p.pose.ball=null;delete p.pose.catchSecure;}
  actions.push({actor:p.index,name:p.name});
 }
 return actions;
}
// Explicit numeric centering/ground weights keep the launch and get-up on one
// timeline. Do not blend back into an unrelated terminal fall halfway through.
function canonical(p){return {...p,body:{...p.body,center:false,centerBlend:p.body?.centerBlend??(p.body?.center?1:0),ground:p.body?.ground??.07,groundBlend:p.body?.groundBlend??(p.body?.ground===undefined?0:1)}};}
export function divingCatchMotion(plan,age,{pose,blend}){
 const start=canonical(plan.start.pose),gather=blend(start,start,0);
 gather.hip[2]-=.11;gather.lean+=.16;gather.head=[.18,0];
 // Straight trailing legs, open hands beyond the helmet, chest parallel to turf.
 const extended=canonical(pose('dive',0));
 extended.hip=[0,0,.93];extended.lean=.015;extended.twist=0;extended.roll=0;extended.lower={weight:0,yaw:0,lean:0,roll:0};
 extended.feet={L:[-.12,-.05,.09],R:[.13,-.02,.12]};extended.knees={L:[-.04,.5,.1],R:[.04,.5,.1]};
 extended.head=[.24,0];extended.hands={L:[-.13,.09,.69],R:[.13,.09,.69]};extended.elbows={L:[-.8,.15,.05],R:[.8,.15,.05]};
 extended.body={...extended.body,pitch:-1.48,roll:0,centerBlend:1,groundBlend:1,ground:.52};
 const loaded=blend(start,gather,ease((age+.34)/.10));
 let p=blend(loaded,extended,ease((age+.24)/.22)),name=age<-.24?'dive-load':'dive-catch';
 if(age>=0){
  const secure=blend(extended,extended,0),w=ease(age/.22);
  secure.hands={L:[-.06,.36,-.20],R:[.32,.31,-.23]};secure.elbows={L:[-.8,.10,-.3],R:[.8,-.5,-.3]};
  secure.body.ground=.30;secure.body.pitch=-1.52;secure.head=[.20,0];
  p=blend(extended,secure,w);name=age<.12?'dive-catch':'dive-land';
  const rest=canonical(pose('down',0,0));rest.body={...rest.body,pitch:-1.52,roll:.06,centerBlend:1,groundBlend:1,ground:.13};
  rest.lean=.015;rest.head=[.15,0];rest.feet={L:[-.16,-.04,.09],R:[.18,.10,.16]};
  rest.hands={L:[-.21,.35,-.26],R:[.33,.30,-.23]};rest.ball='tuckR';
  p=blend(p,rest,ease((age-.16)/.20));if(age>=.36)name='down';
  const up=age-.78;
  if(up>0){
   const kneel=canonical(pose('rise',0));kneel.body.centerBlend=1;kneel.body.groundBlend=1;kneel.body.ground=.07;kneel.ball='tuckR';
   p=blend(rest,kneel,ease(up/.35));name='dive-rise';
   if(up>.35){const rise=canonical(pose('rise',clamp((up-.35)/.55)*2));rise.body.centerBlend=1;rise.body.groundBlend=1;rise.ball='tuckR';p=rise;}
   if(up>.90){const stand=canonical(pose('stand',0,plan.start.style));stand.body.centerBlend=1;stand.body.groundBlend=1;stand.ball='tuckR';p=blend(p,stand,ease((up-.90)/.22));name=up>1.12?'stand':'dive-rise';}
  }
 }
 return {pose:p,name};
}

function brushThrough(base,plan,age){
 const w=1.5*ease((age+.17)/.12)*(1-ease((age-.07)/.25)),s=plan.side;
 const p={...base,hip:[...base.hip],head:[...base.head],hands:{...base.hands},elbows:{...base.elbows}};
 p.lean+=.11*w;p.roll-=s*.12*w;p.twist-=s*.13*w;p.head[0]+=.05*w;
 // Protect the tucked ball; only the free forearm brushes away the reach.
 p.hands.L=base.hands.L.map((v,k)=>v+[-s*.10,.08,-.04][k]*w);p.ball='tuckR';return p;
}
export function failedTackleMotion(base,plan,age,{pose,blend}){
 if(plan.type==='glance'){
  const w=ease((age+.18)/.13)*(1-ease((age-.08)/Math.max(.1,plan.duration-.08))),s=plan.side;
  const p={...base,hip:[...base.hip],head:[...base.head],hands:{...base.hands},elbows:{...base.elbows}};
  p.hip[2]-=.10*w;p.lean+=.28*w;p.roll+=s*.25*w;p.twist+=s*.24*w;
  p.hands.L=base.hands.L.map((v,k)=>v+[-.08,.25,-.11][k]*w);
  p.hands.R=base.hands.R.map((v,k)=>v+[.08,.17,-.14][k]*w);
  p.head[1]-=s*.10*w;return {pose:p,name:age<.14?'miss-glance':'regain-feet'};
 }
 const start=canonical(plan.startPose),live=canonical(base),load=blend(start,start,0);
 load.hip[2]-=.13;load.lean+=.24;load.hands={L:[-.22,.45,-.30],R:[.30,.41,-.29]};
 const reach=canonical(pose('dive',0));
 reach.hip=[0,0,.92];reach.lean=.025;reach.twist=0;reach.roll=0;reach.lower={weight:0,yaw:0,lean:0,roll:0};
 reach.feet={L:[-.17,-.09,.09],R:[.18,-.23,.16]};reach.knees={L:[-.04,.6,.1],R:[.04,.6,.1]};
 reach.hands={L:[-.20,.10,.54],R:[.38,.21,.24]};reach.elbows={L:[-.8,.15,.05],R:[.8,.12,.05]};reach.head=[.22,-plan.side*.10];
 reach.body={...reach.body,pitch:-1.43,roll:plan.side*.27,centerBlend:1,groundBlend:1,ground:.15};
 let p=blend(blend(start,load,ease((age+.20)/.07)),reach,ease((age+.13)/.12)),name='miss-lunge';
 if(age>=0){
  const landed=blend(reach,reach,0);landed.body.ground=.075;landed.body.roll=plan.side*.44;
  landed.hands={L:[-.30,.37,-.06],R:[.30,.35,-.08]};p=blend(reach,landed,ease(age/.12));name='miss-sprawl';
  const knee=canonical(pose('rise',.45));knee.body={...knee.body,centerBlend:1,groundBlend:1,ground:.07};knee.lean+=.18;knee.head=[.18,0];
  if(age>.13){p=blend(p,knee,ease((age-.13)/.22));name='miss-gather';}
  if(age>.34){p=blend(p,live,ease((age-.34)/Math.max(.1,plan.duration-.34)));name='regain-feet';}
 }
 return {pose:p,name};
}
