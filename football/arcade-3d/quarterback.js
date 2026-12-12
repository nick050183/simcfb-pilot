// Drop, crossover, plant and pocket reset on the same rig. No root animation.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export const isPocketIntent=intent=>/^(DROP_BACK|RESET_LAUNCH|CLIMB_POCKET|SLIDE_POCKET|THROW_TO|THROW_AWAY)$/.test(intent);
export function quarterbackSteps(base,memory,{x,y,vx,vy,heading,width=1,height=1.3,hz=60,style=0,previous=base,throwing=false}){
 const dt=1/hz,c=Math.cos(heading),s=Math.sin(heading),speed=Math.hypot(vx,vy);
 const world=(lx,ly)=>[x+c*lx+s*ly,y+s*lx-c*ly];
 const local=v=>[c*(v[0]-x)+s*(v[1]-y),s*(v[0]-x)-c*(v[1]-y)];
 const m=memory.quarterback??={age:0,step:0,next:'R',yaw:0,feet:Object.fromEntries(['L','R'].map(side=>{const f=previous.feet[side];return [side,{point:world(f[0]*width*.91,f[1]*.91),z:f[2],yaw:heading}];}))};
 m.age+=dt;
 const forward=vx*s-vy*c,retreat=forward<-.20,travel=ease(speed/1.1),open=retreat?.70+style*.055:.30;
 m.yaw=mix(m.yaw,-open,.14);
 let swinging=false,load=0;
 for(const side of ['L','R']){
  const f=m.feet[side],step=f.swing;if(!step)continue;
  step.age+=dt;const u=clamp(step.age/step.duration),w=ease(u);
  f.point=step.from.map((v,k)=>mix(v,step.to[k],w));f.z=mix(step.z,.07,w)+step.lift*Math.sin(Math.PI*u);
  f.yaw=step.yaw+delta(step.yaw,step.toYaw)*w;
  if(u>=1){f.swing=null;f.z=.07;m.next=side==='R'?'L':'R';m.step++;m.landed=0;}
  else{load=Math.sin(Math.PI*u);swinging=true;}
 }
 m.landed=(m.landed??1)+dt;
 const desired=side=>{
  const sign=side==='L'?-1:1;
  // The trailing foot crosses narrowly behind the depth step. Once planted,
  // both feet settle in an offset throwing base and stop cycling.
  const cross=retreat&&speed>.6&&side==='L';
  const lx=(cross?.045:sign*.18)*width*.91;
  const ly=(speed>.35?(side==='R'?-.12:.06):(side==='R'?-.20:.19))*.91;
  return world(lx,ly);
 };
 if(!swinging){
  const error=side=>Math.hypot(...m.feet[side].point.map((v,k)=>v-desired(side)[k]));
  let side=m.next;if(error(side==='L'?'R':'L')>error(side)+.26)side=side==='L'?'R':'L';
  const f=m.feet[side],d=desired(side);
  if(error(side)>.105||f.z>.09){
   const duration=clamp(.24-speed*.016,.15,.24),lead=duration*.88;
   let target=[d[0]+vx*lead,d[1]+vy*lead];let [fx,fy]=local(target);
   target=world(clamp(fx,-.40*width,.40*width),clamp(fy,-.65,.57));
   f.swing={from:[...f.point],to:target,z:f.z,yaw:f.yaw,toYaw:heading-m.yaw,age:0,duration,lift:.09+.025*travel+(retreat&&side==='L'?.035:0)};
  }
 }
 const p={...base,hip:[0,-.025,.895-.014*load],head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{...base.elbows},feet:{},knees:{},toes:{},ankle:{L:0,R:0},lower:{weight:1,yaw:m.yaw,lean:.025,roll:0}};
 if(!throwing){
  p.lean=.09+.025*travel;p.roll=Math.sin(m.age*6)*.009*travel;p.twist=m.yaw*.55;
  p.head=[.025,-p.twist+.04*Math.sin(m.age*2.0+style)];
  p.hands={L:[-.07,.36,-.16+style*.012],R:[.14,.35,-.17+style*.012]};
  p.elbows={L:[-.75,-.45,-.35],R:[.75,-.5,-.35]};p.ball='both';
 }
 p.hip[2]-=.009*Math.sin(Math.PI*clamp(m.landed/.13));
 for(const [side,sign]of [['L',-1],['R',1]]){
  const f=m.feet[side];let [fx,fy]=local(f.point),dist=Math.hypot(fx,fy);
  if(dist>.69){fx*=.69/dist;fy*=.69/dist;f.point=world(fx,fy);}
  const angle=delta(heading,f.yaw);
  p.feet[side]=[fx/(width*.91),fy/.91,f.z];p.toes[side]=[Math.sin(angle),Math.cos(angle),0];p.knees[side]=[Math.sin(angle)+sign*.05,Math.cos(angle),.1];
  const foot=p.feet[side],hx=Math.cos(m.yaw)*sign*.105*width,hy=Math.sin(m.yaw)*sign*.105*width;
  const reach=Math.hypot(foot[0]*width-hx,foot[1]-hy),leg=.94*height*.995;
  p.hip[2]=Math.min(p.hip[2],(foot[2]+Math.sqrt(Math.max(.1,leg*leg-reach*reach)))/height);
 }
 m.maxHip=p.hip[2];
 m.action=retreat&&speed>.3?'qb-drop':speed>.30?Math.abs(forward)>.25?'qb-hitch':'qb-reset':'qb-set';
 return p;
}
