// Deterministic presentation after the whistle. Never consumed by the simulator.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function postPersonality(actor,seed=0){
 let h=2166136261;for(const c of `${actor.team}:${actor.id}:${seed}`)h=Math.imul(h^c.charCodeAt(0),16777619);
 const random=()=>{h^=h<<13;h^=h>>>17;h^=h<<5;return (h>>>0)/4294967296;};
 return {brake:random(),pause:.75+random()*1.35,gestureDelay:.2+random()*1.1,
  gesture:Math.floor(random()*7),style:Math.floor(random()*3),walk:.70+random()*.55,phase:random()*6.28};
}
// Unload a connected group from the outside inward. These are presentation
// timings, not recovery states in the simulation.
export function planPileRelease(data,frames,end){
 const last=frames.at(-1).players,plans=new Map(),down=new Set(end?[end.actor,...end.participants]:[]);
 const members=last.filter(p=>p.pile?.weight>.10&&!p.recovery&&p.speed<3.2&&!down.has(p.index));
 const radius=p=>{const c=last[p.pile.carrier];return c?Math.hypot(p.x-c.x,p.y-c.y):0;};
 members.sort((a,b)=>radius(b)-radius(a)||a.index-b.index);
 let nextRelease=.25;
 for(const p of members){
  const trait=postPersonality(data.actors[p.index],data.seed),load=p.pile.weight;
  const hold=Math.max(nextRelease,.23+load*.15+trait.brake*.18);
  nextRelease=hold+.105+trait.walk*.035;
  const lift=hold+.18+trait.walk*.10,duration=.65+trait.brake*.28;
  plans.set(p.index,{hold,hands:.38+trait.brake*.15,lift,duration,clear:lift+duration+.12,step:1.10+trait.brake*.30});
 }
 return plans;
}
export function planAftercare(data,frames,end,pileFinish,releases=new Map()){
 const last=frames.at(-1).players,down=new Set(end?[end.actor,...end.participants]:[]);
 const profiles=data.actors.map(a=>postPersonality(a,data.seed));
 const clampSpot=([x,y])=>[clamp(x,-26.1,26.1),clamp(y,data.goalLine-109,data.goalLine+8.4)];
 const brakes=last.map((p,i)=>{
  if(down.has(i)||p.recovery?.end>data.duration)return null;
  const speed=Math.hypot(p.vx,p.vy),release=releases.get(i);let stop=release ? .28+Math.min(3,speed)*.075 : .54+Math.min(10,speed)*.063+profiles[i].brake*.24;
  if(speed>.05){
   const ux=p.vx/speed,uy=p.vy/speed;
   for(const j of down){const q=last[j],dx=q.x-p.x,dy=q.y-p.y,along=dx*ux+dy*uy,across=Math.abs(dx*uy-dy*ux);
    if(along>0&&across<1.05)stop=Math.min(stop,Math.max(.16,2*Math.max(.08,along-1.05)/speed));
   }
   const bounds=[p.vx>0?(26.1-p.x)/p.vx:p.vx<0?(-26.1-p.x)/p.vx:Infinity,p.vy>0?(data.goalLine+8.4-p.y)/p.vy:p.vy<0?(data.goalLine-109-p.y)/p.vy:Infinity];
   stop=Math.min(stop,Math.max(.12,2*Math.min(...bounds)));
  }
  return {stop,release,point:clampSpot([p.x+p.vx*stop*.5,p.y+p.vy*stop*.5])};
 });
 // Reserve separate stopping spots AFTER the whistle. The path bends toward
 // these with zero extra initial velocity; live pursuit lanes remain untouched.
 const stopped=[...down].map(i=>[last[i].x,last[i].y]);
 const order=brakes.map((b,i)=>b?i:-1).filter(i=>i>=0).sort((a,b)=>last[a].speed-last[b].speed||a-b);
 for(const i of order){
  const b=brakes[i],p=last[i],h=Math.hypot(p.vx,p.vy)>.2?Math.atan2(p.vx,-p.vy):p.heading;
  const origin=[...b.point];let best=null;
  for(const lateral of [0,-.55,.55,-1.0,1.0,-1.45,1.45])for(const ahead of [0,-.50,.50]){
   const point=clampSpot([origin[0]+Math.cos(h)*lateral+Math.sin(h)*ahead,origin[1]+Math.sin(h)*lateral-Math.cos(h)*ahead]);
   const gap=Math.min(3,...stopped.map(q=>Math.hypot(point[0]-q[0],point[1]-q[1])));
   const score=Math.min(gap,1.08)*6-Math.hypot(lateral,ahead)*.4;
   if(!best||score>best.score)best={point,score};
  }
  b.point=best.point;b.offset=[best.point[0]-origin[0],best.point[1]-origin[1]];stopped.push(best.point);
 }
 // Reserve clear get-up destinations. Outside bodies clear first, carrier last.
 const exits=new Map(),center=end?last[end.actor]:null;
 const ids=[...down].filter(i=>last[i]).sort((a,b)=>a===end.actor?1:b===end.actor?-1:
  Math.hypot(last[b].x-center.x,last[b].y-center.y)-Math.hypot(last[a].x-center.x,last[a].y-center.y)||a-b);
 const reserved=brakes.flatMap(b=>b?[b.point]:[]);
 ids.forEach((i,rank)=>{
  const p=last[i],owner=i===end.actor,base=owner?p.heading:Math.atan2(p.x-center.x,-(p.y-center.y));
  let best=null;
  for(const distance of (owner?[.35,.85,1.3]:[.85,1.25,1.65,2.05]))for(const angle of [0,.35,-.35,.70,-.70,1.0,-1.0]){
   const spot=clampSpot([p.x+Math.sin(base+angle)*distance,p.y-Math.cos(base+angle)*distance]);
   const gap=Math.min(3,...reserved.map(q=>Math.hypot(spot[0]-q[0],spot[1]-q[1])));
   const score=Math.min(gap,1.15)*5-distance*.25-Math.abs(angle)*.20;
   if(!best||score>best.score)best={spot,score};
  }
  reserved.push(best.spot);
  const recover=pileFinish?(owner?Math.max(1.7,...[...exits.values()].map(e=>e.recover))+.46:1.10+rank*.30+profiles[i].brake*.20):(owner?1.80+Math.min(ids.length,7)*.045:1.03+rank*.13+profiles[i].brake*.06);
  const offset=[best.spot[0]-p.x,best.spot[1]-p.y];
  exits.set(i,{recover,start:recover+.90,duration:1.05+profiles[i].brake*.18,offset});
  const plan=pileFinish?.plans.get(i);if(plan)plan.recover=recover;
 });
 return {profiles,brakes,exits};
}
