// Independent, presentation-only support steps. Feet plant in world space;
// the simulator remains authoritative over the player's root and velocity.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const sides=[['L',-1],['R',1]];
export function supportSteps(base,memory,{x,y,heading,vx,vy,width=1,hz=60,engaged=false,strain=0,style=0,previous=base}){
 const dt=1/hz,speed=Math.hypot(vx,vy),c=Math.cos(heading),s=Math.sin(heading);
 const world=(lx,ly)=>[x+c*lx+s*ly,y+s*lx-c*ly];
 const local=v=>[c*(v[0]-x)+s*(v[1]-y),s*(v[0]-x)-c*(v[1]-y)];
 const initial=()=>Object.fromEntries(sides.map(([side])=>{
  const f=previous.feet[side],toe=previous.toes[side];
  return [side,{point:world(f[0]*width*.91,f[1]*.91),z:f[2],yaw:heading+Math.atan2(toe[0],toe[1]),swing:null}];
 }));
 const m=memory.steps??=( {feet:initial(),vx,vy,age:0,next:'R',yaw:0,rest:0} );
 m.age+=dt;m.rest+=dt;if(m.landing)m.landing.age+=dt;m.vx=mix(m.vx,vx,.24);m.vy=mix(m.vy,vy,.24);
 const forward=m.vx*s-m.vy*c,lateral=m.vx*c+m.vy*s,travel=clamp(speed/.65);
 // Open the hips a little toward the travel side. Backward travel stays a
 // backstep; it never requests a 180-degree lower-body twist.
 const yaw=-clamp(Math.atan2(lateral,Math.abs(forward)+.55),-.9,.9)*(engaged?.52:.72)*travel;
 m.yaw+=clamp(delta(m.yaw,yaw)*.16,-2.3*dt,2.3*dt);
 const half=(engaged?.205:.172)+style*.008,cs=Math.cos(m.yaw),sn=Math.sin(m.yaw);
 const desired={};
 for(const [side,sign]of sides){
  const fx=sign*half*width,fy=engaged?-.11+strain*(sign*(style%2?-.085:.085)):-.025;
  desired[side]={point:world((cs*fx-sn*fy)*.91,(sn*fx+cs*fy)*.91),yaw:heading-m.yaw+sign*.07};
 }
 let swinging=false;
 for(const [side]of sides){
  const f=m.feet[side],step=f.swing;if(!step)continue;
  step.age+=dt;const u=clamp(step.age/step.duration),w=ease(u);
  f.point=step.from.map((v,k)=>mix(v,step.to[k],w));f.z=mix(step.z,.07,w)+Math.sin(Math.PI*u)*step.lift;
  f.yaw=step.yaw+delta(step.yaw,step.toYaw)*w;
  if(u>=1){f.swing=null;f.z=.07;m.next=side==='L'?'R':'L';m.rest=0;m.landing={side,age:0};}else swinging=true;
 }
 if(!swinging){
  const error=side=>Math.hypot(...m.feet[side].point.map((v,k)=>v-desired[side].point[k]));
  let side=m.next,other=side==='L'?'R':'L';
  if(m.age<.05)side=lateral<0?'L':'R';
  else if(error(other)>error(side)+.19)side=other;
  const f=m.feet[side],d=desired[side],offset=error(side),turn=Math.abs(delta(f.yaw,d.yaw));
  if(offset>(engaged?.09:.11)||turn>.28||f.z>.09||(engaged&&m.rest>mix(.64,.18+style*.03,strain))){
   const duration=.22-.055*clamp(speed/3),lead=duration*1.5;
   let target=[d.point[0]+m.vx*lead,d.point[1]+m.vy*lead];
   // Aim under the future hip. Clamping to the current hip's side prevents
   // the trailing leg from ever collecting during lateral movement.
   let [tx,ty]=local(target);ty=clamp(ty,-.53,.53);tx=clamp(tx,-.54*width,.54*width);
   target=world(tx,ty);
   f.swing={age:0,duration,from:[...f.point],to:target,z:f.z,yaw:f.yaw,toYaw:d.yaw,lift:(engaged?mix(.045,.025,strain):.065)+.021*clamp(speed,0,2)};
  }
 }
 const p={...base,hip:[...base.hip],head:[...base.head],feet:{},knees:{},toes:{},lower:{weight:1,yaw:m.yaw,lean:engaged?.065:.015,roll:0}};
 // Keep loaded contact, but remove the deep sprite-era squat in traveling poses.
 const oldLean=p.lean;
 if(engaged){p.hip[2]=Math.max(p.hip[2],.81+style*.009);p.lean=clamp(p.lean,.34,.68);}
 else {p.hip[2]=.90+style*.004;p.lean=.13+.055*clamp(forward,-1,1);p.hip[0]*=.15;p.hip[1]=-.018;}
 p.head[0]-=(oldLean-p.lean)*.65;
 const left=m.feet.L.swing,right=m.feet.R.swing;
 const support=left?1:right?-1:0,weight=left?Math.sin(Math.PI*clamp(left.age/left.duration)):right?Math.sin(Math.PI*clamp(right.age/right.duration)):0;
 p.hip[0]+=support*.020*weight;p.hip[2]-=.010*weight;
 // Accept weight briefly after a step lands, then recover over the support leg.
 const landing=m.landing?Math.sin(Math.PI*clamp(m.landing.age/.16)):0;
 p.hip[2]-=landing*(engaged?.009:.014);
 p.roll+=(m.landing?.side==='L'?-1:1)*landing*.008;
 p.head[0]+=landing*.009;
 for(const [side,sign]of sides){
  const f=m.feet[side];
  // A sudden shove can outrun a support step. Let that boot skid a little on
  // the turf rather than pinning it beyond leg reach until the next lift.
  let [fx,fy]=local(f.point);
  const hx=(p.hip[0]+cs*sign*.105)*width*.91,hy=(p.hip[1]+sn*sign*.105*width)*.91;
  const reach=engaged?.56:.43,distance=Math.hypot(fx-hx,fy-hy);
  if(distance>reach){fx=hx+(fx-hx)*reach/distance;fy=hy+(fy-hy)*reach/distance;f.point=world(fx,fy);}
  const angle=delta(heading,f.yaw);
  p.feet[side]=[fx/(width*.91),fy/.91,f.z];
  p.toes[side]=[Math.sin(angle),Math.cos(angle),0];
  p.knees[side]=[Math.sin(angle)+sign*.04,Math.cos(angle),.06];
 }
 return p;
}
