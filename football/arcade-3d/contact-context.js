// Presentation-only contact context. Relationships and positions come from the sim.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function turnFacing(current,target,contact=false,hz=60){
 const error=angleDelta(current,target),step=error*(1-Math.exp(-(contact?18:13)/hz));
 return current+clamp(step,-(contact?9:8)/hz,(contact?9:8)/hz);
}
// Facing is intent, not displacement: a slow pursuing player can be driven
// backward or sideways. Separate enter/exit speeds and distances keep a single
// noisy velocity sample from spinning him around. This never changes sim roots.
export function carrierAttention(memory,{owner,distance,speed,interested,hz=60}){
 if(!memory.attention||memory.attention.owner!==owner)
  memory.attention={owner,active:false,slow:0,fast:0};
 const a=memory.attention,dt=1/hz;
 if(!interested||owner<0||distance>7.5){a.active=false;a.slow=0;a.fast=0;return false;}
 a.slow=speed<2.6?a.slow+dt:0;
 a.fast=speed>3.6?a.fast+dt:0;
 if(!a.active&&distance<5.5&&a.slow>=.08)a.active=true;
 if(a.active&&a.fast>=.14)a.active=false;
 return a.active;
}
// The carrier keeps his running line through small recoil, including before a
// formal wrap. Sustained travel can redirect him; a backward nudge cannot.
// Keep this memory across contact entry/release so those events do not reset intent.
export function carrierDriveFacing(memory,{vx,vy,hz=60,engaged=true,launchHeading}){
 const dt=1/hz,m=memory.carrierDrive??={vx:0,vy:0,moving:0,reverse:0,active:false,target:memory.heading};
 const w=1-Math.exp(-dt/(engaged?.12:.035));m.vx+=(vx-m.vx)*w;m.vy+=(vy-m.vy)*w;
 // Catch-facing is temporary. A known catch-to-run path can turn immediately
 // as the ball is gathered instead of waiting for reverse-running hysteresis.
 if(!engaged&&Number.isFinite(launchHeading)){
  m.active=true;m.reverse=0;
  m.target+=clamp(angleDelta(m.target,launchHeading)*(1-Math.exp(-12*dt)),-7.2*dt,7.2*dt);
  return m.target;
 }
 const speed=Math.hypot(m.vx,m.vy),direction=Math.atan2(m.vx,-m.vy);
 const reverse=Math.abs(angleDelta(memory.heading,direction))>Math.PI*.72;
 const committed=speed>(reverse?2.2:engaged?.8:.65);
 m.moving=committed?m.moving+dt:Math.max(0,m.moving-dt*2);
 m.reverse=reverse&&committed?m.reverse+dt:0;
 if(!m.active&&m.moving>=(engaged?.18:.07))m.active=true;
 if(speed<.45){m.active=false;m.moving=0;}
 // Recheck reversals even after running is established: being active is not
 // permission to spin toward the next backward collision velocity sample.
 if(!m.active||(reverse&&m.reverse<(engaged?.38:.32))){m.target=memory.heading;return memory.heading;}
 // An open runner has one bounded body turn downstream. A second target
 // smoothing stage made cuts read as extended sideways shuffles. Reversal
 // hysteresis above still rejects contact recoil and backward nudges.
 if(!engaged){m.target=direction;return m.target;}
 const error=angleDelta(m.target,direction),rate=2.8;
 m.target+=clamp(error*(1-Math.exp(-(engaged?5:9)*dt)),-rate*dt,rate*dt);
 return m.target;
}
export function primaryContact(contacts,owner,previous){
 // A real tackle takes precedence even when a stale block still exists in the sim.
 return contacts.find(c=>c.kind===1&&c.other===owner)||contacts.find(c=>c.kind===1&&c.other===previous)||contacts.find(c=>c.kind===1)||contacts.find(c=>c.other===previous)||contacts[0];
}
export {pressureGroup as pileContext} from './pile-pressure.js';
// One finish plan for the actual tackle participants, with individualized support.
export function pileFinishPlan(frames,end){
 if(!end||end.participants.length<2)return null;
 const last=frames.at(-1),carrier=last.players[end.actor];
 const ids=[...new Set(end.participants)].filter(i=>i!==end.actor&&last.players[i]&&Math.hypot(last.players[i].x-carrier.x,last.players[i].y-carrier.y)<2.2);
 if(ids.length<2)return null;
 ids.sort((a,b)=>Math.hypot(last.players[a].x-carrier.x,last.players[a].y-carrier.y)-Math.hypot(last.players[b].x-carrier.x,last.players[b].y-carrier.y)||a-b);
 // Moving tackles follow carrier momentum. A stalled pile yields to the
 // resultant contact pressure, rather than always falling forward or backward.
 const tail=frames.slice(-12),vx=tail.reduce((sum,f)=>sum+f.players[end.actor].vx,0)/tail.length,vy=tail.reduce((sum,f)=>sum+f.players[end.actor].vy,0)/tail.length;
 let dx=vx,dy=vy;
 if(Math.hypot(vx,vy)<.6){dx=0;dy=0;for(const i of ids){const p=last.players[i],d=Math.hypot(carrier.x-p.x,carrier.y-p.y)||1;dx+=(carrier.x-p.x)/d;dy+=(carrier.y-p.y)/d;}}
 const direction=Math.hypot(dx,dy)>.05?Math.atan2(dx,-dy):carrier.heading,alignment=Math.cos(carrier.heading-direction);
 const variant=Math.abs(alignment)<.4?2:alignment>0?0:1;
 const plans=new Map([[end.actor,{role:'carrier',delay:0,layer:0,recover:1.58+(ids.length-1)*.30,variant,sign:-Math.sign(Math.sin(carrier.heading-direction))||1,direction,offset:[Math.sin(direction)*.16,-Math.cos(direction)*.16]}]]);
 ids.forEach((i,rank)=>{const p=last.players[i],near=Math.hypot(p.x-carrier.x,p.y-carrier.y)<1.12;
  const d=Math.hypot(p.x-carrier.x,p.y-carrier.y)||1,speed=Math.hypot(p.vx,p.vy);
  // a man still arriving at speed when the whistle goes does not kneel beside the pile: he launches onto it
  const launch=rank>0&&speed>3.2&&d>1.0&&d<2.4,pull=launch?Math.min(.95,d-.55):Math.min(.22,Math.max(0,d-.70)*.5);
  plans.set(i,{role:rank===0&&near?'across':launch?'launch':'kneel',delay:launch?0:.045+rank*.045,rank,layer:0,recover:(launch?1.35:1.10)+(ids.length-1-rank)*.30,
   offset:[(carrier.x-p.x)/d*pull+Math.sin(direction)*.10,(carrier.y-p.y)/d*pull-Math.cos(direction)*.10],
   sign:Math.sign(Math.sin(p.heading-carrier.heading))||(rank%2?1:-1),speed});
 });
 return {carrier:end.actor,plans};
}
