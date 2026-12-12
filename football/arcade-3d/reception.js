// Upper-body reception layered over the active stride. The simulation remains
// authoritative about receiver, flight, catch time and possession.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
const mix=(a,b,w)=>a+(b-a)*w;
export function receiveMotion(base,catchPose,{look=0,pitch=0,tracking=0,reach=0,secure=0,owner=false,lost=0}={}){
 const p={...base,head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{L:[...base.elbows.L],R:[...base.elbows.R]}};
 const release=1-ease(secure),w=tracking*release,trunk=clamp(look*.43,-.62,.62);
 p.twist=mix(p.twist,trunk,w);
 p.head[1]=mix(p.head[1],clamp(look-trunk,-1.10,1.10),w);
 p.head[0]=mix(p.head[0],clamp(pitch,-.20,.45),w);
 for(const side of ['L','R']){
  p.hands[side]=p.hands[side].map((v,k)=>mix(v,catchPose.hands[side][k],reach));
  p.elbows[side]=p.elbows[side].map((v,k)=>mix(v,catchPose.elbows[side][k],reach));
 }
 if(lost>0){
  const w=Math.sin(Math.PI*clamp(lost));
  p.hands.L[0]-=.12*w;p.hands.R[0]+=.10*w;
  p.hands.L[2]-=.07*w;p.hands.R[2]-=.05*w;p.twist+=.10*w;
 }
 if(owner){
  // Gather to the chest, then tuck. A continuous ball attachment follows this
  // same weight in joints(), rather than jumping from catch hands to the ribs.
  const tuck={L:[-.30,.29,-.22],R:[.35,.35/1.07,-.25/1.16]};
  for(const side of ['L','R'])p.hands[side]=p.hands[side].map((v,k)=>mix(v,tuck[side][k],ease(secure)));
  p.ball='both';p.catchSecure=ease(secure);
 }
 return p;
}


// Use only the unobstructed start of the recorded run after a reception. This
// supplies facing intent while the catch settles; it never changes the path.
// Stop at the first contact so tackle displacement cannot become a running cue.
export function catchRunPlan(data,event){
 if(!event||!['CATCH','INTERCEPTION'].includes(event.type))return null;
 const first=data.frames.findIndex(f=>f.tick===event.tick);if(first<0)return null;
 const actor=event.actor,limit=event.tick+Math.round(.42*data.hz);
 const contact=data.frames.slice(first).find(f=>f.contacts.some(([a,b,kind])=>kind>0&&(a===actor||b===actor)));
 const free=data.frames.slice(first).filter(f=>f.tick<=limit&&f.tick<(contact?.tick??Infinity));
 if(free.length<6)return null;
 const tail=free.slice(-5),vx=tail.reduce((n,f)=>n+f.players[actor][2],0)/tail.length,vy=tail.reduce((n,f)=>n+f.players[actor][3],0)/tail.length;
 if(Math.hypot(vx,vy)<.8)return null;
 return {actor,tick:event.tick,until:Math.min(event.tick+Math.round(.60*data.hz),contact?.tick??Infinity),heading:Math.atan2(vx,-vy)};
}

// Read the actual arrival, not the ball's held position after ownership changes.
// A chest-high catch in stride is never turned into a decorative jump.
export function receptionPlan(data,event,actor=event?.actor){
 if(!event||!['CATCH','INTERCEPTION'].includes(event.type)||actor<0)return null;
 const thrown=data.events.find(e=>e.type==='THROW');if(!thrown)return null;
 const f=data.frames[Math.max(0,event.tick-1)],before=data.frames[Math.max(0,event.tick-2)],v=f?.players[actor];
 if(!v||!f.flight)return null;
 const point=f.ball.map((n,k)=>n+(n-before.ball[k])),time=event.tick/data.hz;
 const speed=Math.hypot(v[2],v[3]),distance=Math.hypot(point[0]-v[0],point[1]-v[1]);
 const opposition=data.actors.map((a,i)=>a.team!==data.actors[actor].team?f.players[i]:null).filter(p=>p&&(p[8]||0)<=time);
 const gap=Math.min(Infinity,...opposition.map(p=>Math.hypot(p[0]-v[0],p[1]-v[1])));
 const contact=data.frames.slice(event.tick).find(f=>f.contacts.some(([a,b])=>a===actor||b===actor)||(f.players[actor][8]||0)>f.tick/data.hz);
 const contactAge=contact?contact.tick/data.hz-time:Infinity,placement=event.placement||thrown.placement;
 const high=point[2]>2.08&&distance<1.65,low=point[2]<1.08;
 const takeoff=data.frames.slice(Math.max(0,event.tick-Math.round(.20*data.hz)),event.tick-Math.round(.07*data.hz));
 const held=takeoff.some(f=>f.contacts.some(([a,b])=>a===actor||b===actor)||(f.players[actor][8]||0)>f.tick/data.hz);
 const style=high?'high-point':low?'scoop':placement==='backShoulder'?'back-shoulder':speed>2.2?(distance>.55?'running-reach':'stride-catch'):gap<1.45?'brace-catch':'set-gather';
 // a ball arriving off to one side at a run is taken with the near hand alone, then brought in with both
 const h=speed>1?Math.atan2(v[2],-v[3]):null,lateral=h===null?0:(point[0]-v[0])*Math.cos(h)+(point[1]-v[1])*Math.sin(h);
 const oneHand=!high&&!low&&h!==null&&Math.abs(lateral)>.38&&point[2]>1.0&&point[2]<2.1?Math.sign(lateral):0;
 return {actor,time,point,speed,distance,style,placement,contested:gap<1.45,contactAge,oneHand,
  // A player already held cannot jump. A defender arriving at the catch can
  // interrupt a jump already underway; contact takes over the body layer.
  jump:high&&!held?clamp((point[2]-1.92)*.62,.10,.36):0,sign:(data.seed+actor)%2?1:-1};
}

export function receptionHands(base,plan,age){
 const p={...base,hands:{...base.hands},elbows:{...base.elbows}};
 const air=receiveLift(plan,age),z=clamp((plan.point[2]-1.59-air*.82)/1.10,-.60,.64);
 const forward=plan.style==='running-reach'?.49:plan.style==='back-shoulder'?.34:.42;
 for(const [side,sign]of [['L',-1],['R',1]]){
  p.hands[side]=[sign*(plan.style==='scoop'?.19:.15),forward,z];
  p.elbows[side]=[sign*.78,.05,z>.3?.15:-.28];
 }
 if(plan.oneHand){
  // the near hand stabs out alone; the far one stays at the chest until the ball is in, then both gather it
  const near=plan.oneHand>0?'R':'L',far=near==='R'?'L':'R',ns=plan.oneHand,gather=ease((age-.02)/.16);
  p.hands[near]=[ns*(.46-.18*gather),forward+.03,z+.02];p.elbows[near]=[ns*.55,.1,z>.2?.2:-.2];
  p.hands[far]=[-ns*.10+ns*.06*gather,.30+.10*gather,z-.22+.12*gather];p.elbows[far]=[-ns*.8,-.2,-.35];
 }
 return p;
}
function receiveLift(plan,age){
 const takeoff=-.18,land=.24;if(age<=takeoff||age>=land)return 0;
 const u=(age-takeoff)/(land-takeoff);return plan.jump*4*u*(1-u);
}
export function receptionBody(base,plan,age){
 if(!plan||age<-.34||age>.53)return base;
 const p={...base,hip:[...base.hip],body:{...base.body}},sign=plan.sign||1;
 const gather=ease((age+.34)/.14)*(1-ease((age+.17)/.13));
 const receive=ease((age+.20)/.16)*(1-ease((age-.05)/.30));
 const landing=ease((age-.18)/.09)*(1-ease((age-.29)/.20));
 const load=plan.jump>0?.10:plan.speed<2.2?.065:.018;
 p.hip[2]-=load*gather+(plan.jump>0?.09:.028)*landing+(plan.speed<2.2&&plan.jump===0?.055:0)*receive;
 p.lean+=(plan.style==='scoop'?.22:plan.style==='back-shoulder'?-.065:.07)*receive;
 p.roll+=sign*(plan.style==='back-shoulder'?.085:.035)*receive;
 p.hip[0]+=sign*.022*receive;
 const lift=receiveLift(plan,age);p.body.lift=(p.body.lift||0)+lift;
 if(p.body.ground!==undefined)p.body.ground+=lift;
 return p;
}
