// Adapt recorded neural decisions to the existing 60 Hz presentation contract.
// Native 10 Hz positions, ownership and relationships remain exact at every knot.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,w)=>a+(b-a)*w;
export async function readLabCatalog(){const r=await fetch('./read-lab-films/index.json');if(!r.ok)throw Error('Neural replay catalog could not load.');return r.json();}
export async function loadReadLab(id,catalog){
 const item=catalog.plays.find(p=>p.id===Number(id));if(!item)throw Error('Choose a recorded model play.');
 const response=await fetch('./read-lab-films/'+item.file);if(!response.ok)throw Error('This neural replay could not load.');
 const data=adaptReadLab(await response.json());data.reproduce.filmHash=item.sha256;return data;
}
// Monotone cubic interpolation smooths 10 Hz travel without cutting outside the
// source segment. The velocity is the derivative of the same interpolated path.
export function modelCoordinate(frames,index,column,u){
 const a=frames[index].p[column],b=frames[Math.min(index+1,frames.length-1)].p[column],d=b-a;
 if(!d)return [a,0];
 const slope=k=>{
  if(k===0)return frames[1].p[column]-frames[0].p[column];
  if(k===frames.length-1)return frames[k].p[column]-frames[k-1].p[column];
  const l=frames[k].p[column]-frames[k-1].p[column],r=frames[k+1].p[column]-frames[k].p[column];
  return l*r<=0?0:2*l*r/(l+r);
 };
 let m0=slope(index),m1=slope(Math.min(index+1,frames.length-1));
 const norm=Math.hypot(m0/d,m1/d);if(norm>3){m0*=3/norm;m1*=3/norm;}
 const t=u,t2=t*t,t3=t2*t;
 return [(2*t3-3*t2+1)*a+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b+(t3-t2)*m1,
  (6*t2-6*t)*a+(3*t2-4*t+1)*m0+(-6*t2+6*t)*b+(3*t2-2*t)*m1];
}
const FALL_LEAD=.12;
export function adaptReadLab(film){
 if(film.version!==1||!Array.isArray(film.frames)||film.frames.length<2||film.actors.length!==22)throw Error('Unsupported neural film.');
 const scale=60*film.dt,origin=26.665,actors=film.actors.map(({id,team,slot})=>({id,team,slot})),index=new Map(actors.map((a,i)=>[a.slot,i]));
 const actor=b=>index.get(b)??-1,pass=film.pass,hz=60,events=[],intents=['RUN_ROUTE','PURSUE_CARRIER','BLOCK','CARRY','DROP_BACK','QB_SCRAMBLE','HAND_OFF','ZONE_DROP','PASS_PROTECT'];
 const steps=film.frames.length-1,duration=steps*film.dt,ticks=Math.round(duration*hz);
 const throwing=!!pass&&pass.throw_tick>=0&&pass.throw_tick<=steps,arrival=throwing?Math.min(pass.arrive_tick,steps):-1;
 const placement=pass?.catchName==='moss'?'high':pass?.catchName==='back shoulder'?'backShoulder':pass?.catchName==='leading'?'lead':'regular';
 if(film.handoff>=0&&film.handoff<=steps&&film.playType==='run'){
  const f=film.frames[Math.min(steps,film.handoff)],next=film.frames.slice(film.handoff).find(f=>f.owner!==13&&f.owner>=0);
  events.push({type:'HANDOFF',tick:film.handoff*scale,actor:actor(13),target:actor(next?.owner??f.owner),participants:[]});
 }
 if(throwing){
  events.push({type:'THROW',tick:pass.throw_tick*scale,actor:actor(13),target:actor(pass.target_body),participants:[],placement,throwType:pass.throwName==='bullet'?'bullet':pass.throwName==='lofted'?'lofted':'normal'});
  const type=pass.picked?'INTERCEPTION':pass.caught?'CATCH':'INCOMPLETE',receiver=pass.picked?actor(pass.interceptor):actor(pass.target_body);
  events.push({type,tick:arrival*scale,actor:type==='INCOMPLETE'?-1:receiver,target:actor(pass.target_body),participants:[],placement,
   ...(type==='INCOMPLETE'?{reason:pass.threw_away?'throwaway':pass.breakers.length?'breakup':'miss'}:{})});
 }
 for(const e of film.events){if(e.type==='JUKE')continue;const a=actor(e.actor),target=actor(e.target);if(a<0||target<0)continue;
  events.push({...e,tick:e.tick*scale,actor:a,target,participants:[]});
 }
 const terminal=film.frames.at(-1),carrier=actor(terminal.owner),diving=pass?.catchName==='diving';
 const participants=diving?[]:[...new Set([...(film.finishers||[]),film.tackler,pass?.sacker].map(actor).filter(i=>i>=0))];
 if(['touched','tackled','sacked'].includes(film.end)&&carrier>=0)events.push({type:film.end==='sacked'?'SACK':'TACKLED',tick:ticks,actor:carrier,target:carrier,participants,reason:diving?'diving-catch':'tackled'});
 events.push({type:'DEAD_BALL',tick:ticks,actor:carrier,target:-1,participants:[],reason:['touched','tackled','sacked'].includes(film.end)?'tackled':film.end});
 const frames=[],attention=new Map(),rushers=actors.map((a,i)=>i).filter(i=>[3,4,19,20].includes(actors[i].slot));
 for(let tick=0;tick<=ticks;tick++){
  const raw=tick/scale,k=Math.min(Math.floor(raw),steps-1),u=raw-k,source=film.frames[Math.min(Math.floor(raw),steps)],owner=actor(source.owner);
  const contacts=source.contacts.map(([a,b,kind])=>[actor(a),actor(b),kind]).filter(([a,b])=>a>=0&&b>=0&&a!==b);
  // Source contact links are never synthesized at the whistle.
  const flight=throwing&&raw>=pass.throw_tick&&raw<arrival;
  const players=actors.map((a,i)=>{
   const [x,vx]=modelCoordinate(film.frames,k,i*2,u),[y,vy]=modelCoordinate(film.frames,k,i*2+1,u);
   const link=contacts.find(([a,b])=>a===i||b===i),wrapping=contacts.some(([a,b,kind])=>kind===1&&(a===i||b===i));
   const pocket=a.id==='QB'&&owner===i&&film.playType==='pass'&&(!pass?.tucked||raw<pass.tuck_at);
   const protecting=film.playType==='pass'&&[1,2,5,8,9].includes(a.slot)&&!link;
   let threat=-1;
   if(protecting){const gap=j=>Math.hypot(source.p[j*2]-x,source.p[j*2+1]-y),previous=attention.get(i);
    threat=rushers.reduce((best,j)=>gap(j)<gap(best)?j:best,rushers[0]);
    if(previous!==undefined&&gap(previous)<gap(threat)+.60)threat=previous;attention.set(i,threat);
   }
   const intent=link?2:protecting?8:pocket?4:owner===i?(a.id==='QB'&&pass?.tucked?5:3):a.team==='defense'?(owner>=0?1:7):0;
   return [x-origin,y,vx/film.dt,vy/film.dt,intent,link?(link[0]===i?link[1]:link[0]):protecting?threat:a.team==='defense'?owner:-1,1,(link?1:0)|(wrapping?2:0),0,0];
  });
  let ball=source.ball.map((v,c)=>mix(v,film.frames[Math.min(Math.floor(raw)+1,steps)].ball[c],raw-Math.floor(raw)));
  if(owner>=0)ball=[players[owner][0]+origin,players[owner][1]];
  const f=throwing?clamp((raw-pass.throw_tick)/Math.max(1,arrival-pass.throw_tick)):0;
  const height=flight?mix(1.75,diving?.72:placement==='high'?2.35:1.40,f)+4*f*(1-f)*(pass.throwName==='bullet'?1.25:3.6):1.35;
  frames.push({tick,owner,flight,turnover:!!pass?.picked&&raw>=arrival,ball:[ball[0]-origin,ball[1],height],players,contacts});
 }
 // A final hit can advance the carrier after contact and clear its wrap flag.
 // Time the fall at the last reachable pre-whistle sample, never a fresh distant wrap.
 const finish=events.find(e=>e.type==='TACKLED'||e.type==='SACK');
 if(finish&&participants.length){
  // (5 Oct: the last 0.12 s, not 0.20. Since tacklers take time to bring a man down, someone is in reach through the
  // whole hold, so the fall always began 0.20 s early and was mostly over by the whistle, before the root may move:
  // a de-cleat on the power, seed 9, carried the runner 0.32 m of its 1.25.)
  for(let k=Math.max(0,ticks-Math.round(FALL_LEAD*hz));k<ticks;k++){
   const f=frames[k],p=f.players[carrier];
   if(participants.some(i=>Math.hypot(f.players[i][0]-p[0],f.players[i][1]-p[1])<=1.50)){finish.contactTick=k;break;}
  }
 }
 // Tips are decided by the source's release-time lane. Only a credited defender
 // actually within reach of the rendered ball gets a visible strike.
 const incomplete=events.find(e=>e.type==='INCOMPLETE');
 if(incomplete&&!pass.threw_away){
  const candidates=[...new Set([...pass.breakers,pass.tipper].map(actor).filter(i=>i>=0))];let best=null;
  for(const i of candidates)for(let k=Math.round(pass.throw_tick*scale);k<Math.round(arrival*scale);k++){
   const f=frames[k],p=f.players[i],gap=Math.hypot(f.ball[0]-p[0],f.ball[1]-p[1]);
   if(gap>1.10||f.ball[2]>2.85||f.contacts.some(c=>c[0]===i||c[1]===i))continue;
   if(!best||gap<best.gap)best={actor:i,tick:k,gap,point:[...f.ball]};
  }
  if(best)Object.assign(incomplete,{brokenUpBy:best.actor,breakupTick:best.tick,breakupPoint:best.point,reason:best.tick<arrival*scale-hz*.15?'batted':'breakup'});
 }
 const jukes=film.events.filter(e=>e.type==='JUKE'&&actor(e.actor)>=0).map(e=>({...e,actor:actor(e.actor),target:actor(e.target),time:e.tick*film.dt,end:e.until*film.dt}));
 const dive=diving?{actor:actor(pass.target_body),time:arrival*film.dt,point:[pass.catch[0]-origin,pass.catch[1]],caught:true}:null;
 const kind=film.end==='scored'?'TOUCHDOWN':film.end==='intercepted'?'INTERCEPTION':film.end==='incomplete'?'INCOMPLETE':film.end==='sacked'?'SACK':'TACKLE';
 return {version:4,id:'neural:'+film.id,title:film.title,source:'read-lab neural inference',offenseName:film.title,defenseName:film.coverage,playType:film.playType,
  seed:film.id,appearanceSeed:film.setup?.id??film.id,rosterSeed:42,hz,originX:origin,goalLine:film.model.endZone,duration,actors,intents,frames,events:events.sort((a,b)=>a.tick-b.tick),
  outcome:{kind,yards:film.yards,endTick:ticks},neural:{playId:film.id,model:film.model.name,down:film.down,togo:film.togo,formation:film.formation,coverage:film.coverage,tags:film.tags,jukes,dive,...(film.setup?{setup:film.setup}:{})},
  reproduce:{version:1,neural:film.id,checkpoint:film.model.sha256,seed:film.id}};
}
