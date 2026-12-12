import {chooseContact} from './contact-vocabulary.js';
// Contact descriptors come from replay relationships and pre-contact velocity.
// They decorate the replay; they never change a live position or outcome.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function collectImpacts(data){
 const hits=[],last=new Map();let previous=new Set();
 for(let k=0;k<data.frames.length;k++){
  const f=data.frames[k],before=data.frames[Math.max(0,k-3)],now=new Set();
  for(const [a,b,kind]of f.contacts){
   const key=[Math.min(a,b),Math.max(a,b),kind].join(':');now.add(key);
   if(previous.has(key)||f.tick-(last.get(key)??-999)<data.hz*.65)continue;
   const p=before.players[a],q=before.players[b];if(!p||!q)continue;
   const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy)||1,dir=[dx/length,dy/length];
   const closing=Math.max(0,(p[2]-q[2])*dir[0]+(p[3]-q[3])*dir[1]);
   if(closing<1.2)continue;
   const power=clamp((closing-1.2)/9.0,.08,1),pa=f.players[a],pb=f.players[b];
   hits.push({style:kind===2?'pop':kind===1&&closing>=6.8?'power':'drive',time:f.tick/data.hz,tick:f.tick,a,b,kind,power,closing,dir,x:(pa[0]+pb[0])/2,y:(pa[1]+pb[1])/2});
   last.set(key,f.tick);
  }
  previous=now;
 }
 // An immediate sack can terminate before its wrap link reaches a frame.
 for(const e of data.events.filter(e=>e.type==='SACK')){
  const b=e.actor,a=e.participants[0];if(a===undefined||hits.some(h=>(h.a===a&&h.b===b||h.a===b&&h.b===a)&&Math.abs(h.tick-e.tick)<data.hz*.25))continue;
  const f=data.frames[Math.min(e.tick,data.frames.length-1)],before=data.frames[Math.max(0,Math.min(e.tick-4,data.frames.length-1))],p=before.players[a],q=before.players[b];
  if(!p||!q)continue;const dx=q[0]-p[0],dy=q[1]-p[1],n=Math.hypot(dx,dy)||1,dir=[dx/n,dy/n],closing=Math.max(0,(p[2]-q[2])*dir[0]+(p[3]-q[3])*dir[1]);
  if(closing<1.2)continue;
  hits.push({style:closing>=6.8?'power':'drive',time:e.tick/data.hz,tick:e.tick,a,b,kind:1,power:clamp((closing-1.2)/9,.08,1),closing,dir,x:(f.players[a][0]+f.players[b][0])/2,y:(f.players[a][1]+f.players[b][1])/2});
 }
 for(const h of hits){
  if(h.kind===0)continue;
  const f=data.frames[Math.min(h.tick,data.frames.length-1)],actor=f.owner>=0?f.owner:h.b,other=actor===h.a?h.b:h.a,p=f.players[actor],sign=actor===h.b?1:-1;
  const angle=Math.hypot(p[2],p[3])>.5?Math.atan2(p[2],-p[3]):Math.PI,dx=h.dir[0]*sign,dy=h.dir[1]*sign;
  h.profile=chooseContact({seed:data.seed,actor,other,tick:h.tick,forward:dx*Math.sin(angle)-dy*Math.cos(angle),side:dx*Math.cos(angle)+dy*Math.sin(angle),closing:h.closing,speed:Math.hypot(p[2],p[3]),forced:data.contactVariant});
 }
 // At most one decorative burst in a 0.16 s cluster. Other contacts still react.
 for(const h of hits)h.flair=h.power>(h.kind>0?.34:.83)&&!hits.some(q=>q!==h&&Math.abs(q.time-h.time)<.16&&(q.power>h.power||q.power===h.power&&(q.a<h.a||q.a===h.a&&q.b<h.b||q.a===h.a&&q.b===h.b&&q.time<h.time)));
 return hits;
}
export function activeImpacts(hits,t){return hits.filter(h=>t-h.time>=-.10&&t-h.time<.62).map(h=>({...h,age:t-h.time}));}
// every hit a man is still feeling at t (or bracing for: 0.14 s early), earliest first; impactFor is the one that leads
export function impactsFor(hits,actor,t){
 return hits.filter(h=>(h.a===actor||h.b===actor)&&t-h.time>=-.14&&t-h.time<(h.style==='pop'?1:.40)).sort((a,b)=>a.time-b.time);
}
export function impactFor(hits,actor,t){
 return impactsFor(hits,actor,t).sort((a,b)=>b.power-a.power||b.time-a.time)[0]||null;
}
// how much of a hit's reaction is showing at this age: 0 before it lands and once it has passed, 1 at its peak (the
// envelopes of heavyImpact, hitMotion and popMotion)
export function impactWeight(h,age){
 const s=x=>{x=clamp(x);return x*x*(3-2*x);};
 if(h.style==='pop')return s((age+.14)/.14)*(1-s((age-.035)/.29));
 if(age<0)return 0;
 return h.style==='power'?s(age/.045)*(1-s((age-.10)/.26)):s(age/.065)*(1-s((age-.07)/.29));
}
