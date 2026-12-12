// Speed-matched free locomotion on the existing athlete. Simulation roots and
// outcomes stay untouched; support/contact steps live in footwork.js.
import {runPose} from '../opus/poses.mjs';
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>{t=clamp(t);return t*t*(3-2*t);};
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const TAU=Math.PI*2,sides=[['L',-1,0],['R',1,.5]];
// How the run feels. Ground speed always comes from the simulator; these only decide how the body covers it.
// 'steady' is the original cycle. At a smooth 60 frames a second its long, even, low steps read as a slow-motion
// replay. 'lively' covers the same ground with quicker, shorter steps (about a fifth more of them), a shorter
// foot contact, a harder push off the toes, more bounce and lean, and a faster, bigger arm pump: football feet.
const FEELS={
 steady:{cadence:[.9,.18,2.55],stance:[.62,.36,.28],lift:.34,lean:.29,drive:.27,up:.14,back:.06,bounce:.037,flight:.019,twist:.025,heel:.13,toeOff:.23},
 lively:{cadence:[1.02,.222,2.78],stance:[.58,.33,.255],lift:.40,lean:.335,drive:.34,up:.20,back:.10,bounce:.058,flight:.032,twist:.055,heel:.17,toeOff:.34}
};
let feel=FEELS[globalThis.location?new URLSearchParams(globalThis.location.search).get('feel'):null]||FEELS.lively;
export const setRunFeel=name=>{feel=FEELS[name]||FEELS.lively;};
// shape: how the gait covers the ground and carries the body (angular.js blendShape); a plain run by default
const RUN_SHAPE={cadence:1,stride:1,lift:1,height:0,lean:0,yawK:.70,toeK:1,width:.128,noCross:0,run:1,cross:0,ready:0,pedal:0};
export function gaitFor(speed,build='medium',style=0,runningIntent=false,shape=RUN_SHAPE){
 const run=Math.max(ease((speed-1.3)/3),runningIntent?.46*ease(speed/1.3):0),cadence=clamp(feel.cadence[0]+speed*feel.cadence[1],feel.cadence[0],feel.cadence[2])*(build==='lineman'?.96:build==='lean'?1.025:1)*(1+(style-1)*.018)*shape.cadence;
 const stance=mix(feel.stance[0],mix(feel.stance[1],feel.stance[2],ease((speed-4)/4)),run);
 return {run,cadence,stance,stride:clamp(speed*stance/cadence/.91,.10,1.50)*shape.stride,lift:mix(.095,feel.lift,run)*shape.lift,height:.895+(style-1)*.007+shape.height,lean:mix(.10,feel.lean,run)+shape.lean};
}
export function locomotionPose(phase,g,style=0,owner=false,shape=RUN_SHAPE){
 const p=runPose(phase*8,8,{h:g.height,lean:g.lean,stride:g.stride,st:g.stance,lift:g.lift,
  twist:mix(.32,.70,g.run)*(1-.6*shape.pedal-.5*shape.ready),arm:mix(.32,.85,g.run),wide:.035+style*.012,bounce:0,handZ:-.055,elbowOut:.75},owner);
 // Compact bent-arm drive, rather than flared forearms held at the ribs. A shuffle carries the hands ready in
 // front; a backpedal keeps them low with a short pump; a crossover run pumps at about half the amplitude.
 const bob=Math.sin(TAU*phase*2);
 for(const [side,sign,off] of sides){
  if(owner&&side==='R')continue;
  const swing=Math.sin(TAU*(phase+off)-.18),drive=mix(.12,feel.drive,g.run);
  const run=[sign*(.30+style*.008),.13+swing*drive,-.36+mix(.14,feel.up,g.run)*Math.max(0,swing)-mix(.06,feel.back,g.run)*Math.max(0,-swing)];
  const cross=[sign*(.31+style*.008),.14+swing*drive*.55,-.34+.08*Math.max(0,swing)];
  // ready: hands chest-high in front, elbows in, like a man about to break on the ball. pedal: a short, compact
  // pump with the elbows bent, hands no lower than the belt.
  const ready=[sign*(.23+style*.01),.34+.015*bob,-.17+.012*bob];
  const pedal=[sign*.23,.22+.09*swing*Math.max(.5,g.run),-.25+.05*swing];
  p.hands[side]=run.map((v,k)=>v*shape.run+cross[k]*shape.cross+ready[k]*shape.ready+pedal[k]*shape.pedal);
  p.elbows[side]=[sign*.76,-.82,-.32].map((v,k)=>v*(shape.run+shape.cross)+[sign*.80,-.45,-.30][k]*shape.ready+[sign*.78,-.70,-.25][k]*shape.pedal);
 }
 return p;
}
export function plantLocomotion(base,memory,{x,y,heading,vx,vy,phase,gait:g,width=1,height=1.3,previous=base,hz=60,style=0,shape=RUN_SHAPE}){
 const c=Math.cos(heading),s=Math.sin(heading),dt=1/hz;
 const world=(lx,ly)=>[x+c*lx+s*ly,y+s*lx-c*ly];
 const local=a=>[c*(a[0]-x)+s*(a[1]-y),s*(a[0]-x)-c*(a[1]-y)];
 const m=memory.running??={age:0,feet:Object.fromEntries(sides.map(([side])=>{
  const f=previous.feet[side],toe=previous.toes[side];return [side,{point:world(f[0]*width*.91,f[1]*.91),yaw:heading+Math.atan2(toe[0],toe[1]),z:f[2],mode:null}];
 }))};
 m.age+=dt;
 // the direction of travel in the body's frame. A plain run opens the hips most of the way toward it (the old
 // clamp at 37 degrees is gone: a crossover run or a hip flip opens them far more); a shuffle or a backpedal
 // keeps the hips nearly square to the facing and lets the feet do the angle.
 const forward=vx*s-vy*c,lateral=vx*c+vy*s,travelAngle=Math.atan2(lateral,forward);
 const hipYaw=clamp(-travelAngle*shape.yawK,-1.35,1.35)-base.twist*.40;
 const p={...base,hip:[...base.hip],head:[...base.head],feet:{},knees:{},toes:{},ankle:{L:0,R:0},lower:{weight:1,yaw:hipYaw,lean:.035,roll:0}};
 let load=0,support=0,flight=true;
 for(const [side,sign,off] of sides){
  const q=((phase+off)%1+1)%1,f=m.feet[side],stance=q<g.stance;
  const toeYaw=heading+travelAngle*shape.toeK+sign*.055;
  if(stance){
   // Braking can lengthen the stance interval while a boot is mid-swing.
   // Land where that boot actually is; snapping to the old future landing
   // target made a releasing pile member kick half a yard in one frame.
   if(f.mode==='swing'){f.landingZ=f.z;f.landingAge=0;}
   if(f.landingAge!==undefined)f.landingAge+=dt;
   const u=q/g.stance,compression=Math.sin(Math.PI*u);
   if(compression>load){load=compression;support=sign;}
   flight=false;
   // Brief heel acceptance, flat support, then roll over the front of the boot.
   const toeOff=mix(.23,feel.toeOff,g.run);
   // a backpedal lands on the toes and pushes off them too; the heel never fully loads
   p.ankle[side]=mix(.10*(1-ease(u/.20))-toeOff*ease((u-.68)/.32),-.10*(1-ease(u/.25))-.12*ease((u-.6)/.4),shape.pedal);
   const ground=.07+Math.max(0,-Math.sin(p.ankle[side]))*.21+Math.max(0,Math.sin(p.ankle[side]))*.085;
   f.z=Math.max(ground,mix(f.landingZ||ground,ground,ease((f.landingAge||0)/.08)));
   f.mode='stance';
  }else{
   const u=(q-g.stance)/(1-g.stance);
   if(f.mode!=='swing'){f.from=[...f.point];f.fromYaw=f.yaw;f.fromZ=f.z;f.startU=f.mode===null?u:0;}
   const left=(1-q)/g.cadence,half=g.stride*mix(.5,.35,g.run)*.91;
   // in a cut the outside foot plants wide of the hips (the foot away from the new direction)
   const cut=memory.cut,outward=cut&&cut.weight>0&&((cut.side>0&&side==='L')||(cut.side<0&&side==='R'))?sign*.22*cut.weight:0;
   const offset=world((sign*(shape.width+style*.008)+outward)*width*.91+Math.sin(travelAngle)*half,Math.cos(travelAngle)*half);
   let landing=[offset[0]+vx*left,offset[1]+vy*left];
   // In a shuffle the feet never cross: the lead foot steps out, the trail foot only closes to a gap beside it.
   if(shape.noCross>.001){const [lx,ly]=local(landing),gap=.10*width*.91,kept=sign*Math.max(gap,sign*lx);landing=world(lx+(kept-lx)*shape.noCross,ly);}
   // The landing target stays fixed for constant velocity and follows a cut
   // continuously. It is never resampled once that foot is on the turf.
   f.target=landing;
   const swing=clamp((u-f.startU)/Math.max(.001,1-f.startU)),step=ease(swing)**mix(1,1.25,g.run);
   // Recover the heel behind the hip first; then bring the knee through and
   // lower the foot before contact. A symmetric high arc looked like prancing.
   const heel=-feel.heel*g.run*Math.sin(Math.PI*swing)**2*(1-ease((swing-.32)/.36));
   f.point=f.from.map((v,k)=>mix(v,landing[k],step)+[Math.sin(heading+travelAngle),-Math.cos(heading+travelAngle)][k]*heel);
   const peak=1.6/4.3,arc=(swing**1.6*(1-swing)**2.7)/(peak**1.6*(1-peak)**2.7);
   f.z=mix(f.fromZ,.07,ease(swing))+g.lift*mix(Math.sin(Math.PI*swing),arc,g.run);
   f.yaw=f.fromYaw+delta(f.fromYaw,toeYaw)*step;
   p.ankle[side]=mix(-mix(.23,feel.toeOff,g.run)*(1-step)+.10*step-.12*Math.sin(Math.PI*step),-.12*(1-step)-.10*step-.08*Math.sin(Math.PI*step),shape.pedal);
   f.mode='swing';
  }
  const [fx,fy]=local(f.point),angle=delta(heading,f.yaw);
  p.feet[side]=[fx/(width*.91),fy/.91,f.z];
  p.knees[side]=[Math.sin(angle)+sign*.04,Math.cos(angle),.10];p.toes[side]=[Math.sin(angle),Math.cos(angle),0];
 }
 // A soft load and rebound, with the mass passing over the supporting leg.
 // Walking rises over support; running compresses before pushing off.
 const settle=(1-g.run)*.014*load-g.run*feel.bounce*load+(flight?g.run*feel.flight:0);
 p.hip[2]=g.height+settle-(memory.cut?.07*memory.cut.weight*(memory.cut.kind==='speed-cut'?.4:1):0);
 p.hip[0]+=support*.016*load;
 p.hip[1]+=.018*load;
 p.lower.roll=-support*.018*load;
 p.twist+=Math.sin(TAU*phase-.22)*feel.twist*g.run;
 p.head[0]-=.025*load*g.run;
 p.head[1]-=Math.sin(TAU*phase-.30)*.018*g.run;
 // Reach is evaluated per hip, so a long stride lowers the pelvis a little
 // instead of the IK solver lifting a supposedly planted boot off the turf.
 const cs=Math.cos(p.lower.yaw),sn=Math.sin(p.lower.yaw),leg=.94*height*.995;
 let maxHip=1.1;
 for(const [side,sign]of sides){
  const f=p.feet[side],hx=(p.hip[0]+cs*sign*.105)*width,hy=p.hip[1]+sn*sign*.105*width;
  let dx=f[0]*width-hx,dy=f[1]-hy,reach=Math.hypot(dx,dy);
  const limit=Math.sqrt(Math.max(.1,leg*leg-(.79*height-f[2])**2));
  if(reach>limit){dx*=limit/reach;dy*=limit/reach;f[0]=(hx+dx)/width;f[1]=hy+dy;memory.running.feet[side].point=world(f[0]*width*.91,f[1]*.91);reach=limit;}
  maxHip=Math.min(maxHip,(f[2]+Math.sqrt(Math.max(.1,leg*leg-reach*reach)))/height);
 }
 p.hip[2]=Math.min(p.hip[2],maxHip);m.maxHip=maxHip;
 return p;
}
