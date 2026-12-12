// The pro athlete's skeleton solver.
//
// The simulator and the motion layers still decide every joint position (pelvis, neck, head, shoulders, elbows,
// hands, hips, knees, ankles, toes). This module does not move any of them. It only works out how the richer
// skeleton should sit BETWEEN those joints, so the body bends the way a body does:
//   - the spine curves between the hips and the chest instead of hinging at the belt;
//   - the neck shares the head's turn;
//   - the shoulder pads rise and roll forward with a raised arm;
//   - the toes stay flat on the turf while the heel lifts;
//   - fingers curl around a ball, open for a block, and hang relaxed on the run.
// Everything is a pure function of the pose, so pause, replay and scrubbing give identical frames.
import * as T from './vendor/three.module.min.js';

const SX=.91,SY=.82;                       // the viewer's fit of pose units to the field (see players.js)
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;
const point=(a,out)=>out.set(a[0]*SX,a[2]*SY,a[1]*SX);
const dir=(a,out)=>out.set(a[0],a[2],a[1]);

export const HAND_SHAPES={relaxed:{curl:.42,thumb:.25},open:{curl:.10,thumb:.0},grip:{curl:.72,thumb:.55},fist:{curl:1,thumb:.7},reach:{curl:.18,thumb:.05}};

export function createSkeleton(meta){
 const rest={},names=Object.keys(meta.bind);
 const tx=new T.Vector3(),ty=new T.Vector3(),tz=new T.Vector3();
 // A bone frame: y runs along the bone, x is its hinge (or right-hand) axis.
 function frame(x,y,origin,out,sx=1,sy=1,sz=1){
  ty.copy(y).normalize();tz.crossVectors(x,ty);
  if(tz.lengthSq()<1e-10)tz.crossVectors(tx.set(0,0,1),ty);
  tz.normalize();tx.crossVectors(ty,tz).normalize();
  const e=out.elements;
  e[0]=tx.x*sx;e[1]=tx.y*sx;e[2]=tx.z*sx;e[3]=0;e[4]=ty.x*sy;e[5]=ty.y*sy;e[6]=ty.z*sy;e[7]=0;
  e[8]=tz.x*sz;e[9]=tz.y*sz;e[10]=tz.z*sz;e[11]=0;e[12]=origin.x;e[13]=origin.y;e[14]=origin.z;e[15]=1;
  return out;
 }
 for(const name of names){
  const [a,b]=meta.bind[name],head=new T.Vector3(...a),tail=new T.Vector3(...b),y=tail.clone().sub(head),length=y.length();
  const m=frame(new T.Vector3(...meta.axis[name]),y,head,new T.Matrix4());
  rest[name]={head,length,inverse:m.clone().invert(),y:y.clone().normalize(),x:new T.Vector3().setFromMatrixColumn(m,0),z:new T.Vector3().setFromMatrixColumn(m,2)};
 }
 const pelvisY=rest.pelvis.head.y,spineLength=meta.joints.neck[1]-pelvisY,shoulderSpan=meta.joints.RShoulder[0]-meta.joints.LShoulder[0],neckRise=rest.neck.head.y-meta.joints.neck[1];
 // scratch
 const P={},pt=k=>P[k]||(P[k]=new T.Vector3());
 const bx=new T.Vector3(),by=new T.Vector3(),bz=new T.Vector3(),lx=new T.Vector3(),ly=new T.Vector3(),lz=new T.Vector3(),hx=new T.Vector3(),hy=new T.Vector3(),hz=new T.Vector3();
 const qB=new T.Quaternion(),qL=new T.Quaternion(),qH=new T.Quaternion(),q=new T.Quaternion(),q2=new T.Quaternion(),basisM=new T.Matrix4();
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),d=new T.Vector3(),h=new T.Vector3(),o=new T.Vector3(),u=new T.Vector3();
 const target=new T.Matrix4(),local=new T.Matrix4(),spin=new T.Matrix4();
 const XA=new T.Vector3(1,0,0),YA=new T.Vector3(0,1,0),ZA=new T.Vector3(0,0,1);
 function basis(src,x,y,z,quat){
  dir(src.ex,x).normalize();dir(src.ez,y).normalize();z.crossVectors(x,y).normalize();y.crossVectors(z,x);
  quat.setFromRotationMatrix(basisM.makeBasis(x,y,z));
 }
 const place=(out,name,origin,x,y,sx,sy,sz)=>out[name].multiplyMatrices(frame(x,y,origin,target,sx,sy,sz),rest[name].inverse);
 // A child that rides its parent rigidly, turned at its own joint about an axis given in the rest pose
 // (finger knuckles, the thumb, the toes).
 function ride(out,name,parent,axis,angle){
  const p=rest[name].head;
  local.makeTranslation(p.x,p.y,p.z);spin.makeRotationAxis(axis,angle);local.multiply(spin);
  spin.makeTranslation(-p.x,-p.y,-p.z);local.multiply(spin);
  out[name].multiplyMatrices(out[parent],local);
 }
 const blank=()=>Object.fromEntries(names.map(n=>[n,new T.Matrix4()]));
 // How a limb bone rolls about its own length. Each bone takes the shortest turn from its rest direction, inside
 // the chest's frame (arms) or the hips' frame (legs), which is how the first athlete did it. Solving a true
 // elbow or knee hinge from the bend looked more anatomical in a still, but the pose data has small
 // frame-to-frame jumps of its own, and a hinge turned every one of them into a visible spin of the whole limb
 // (twice as many jolts as the joints themselves; measured with tools-pop-scan.mjs). This adds none.
 const swingDir=new T.Vector3(),qs=new T.Quaternion(),qi=new T.Quaternion();
 function limbRoll(bone,direction,qFrame,out){
  swingDir.copy(direction).applyQuaternion(qi.copy(qFrame).invert());
  return out.copy(rest[bone].x).applyQuaternion(qs.setFromUnitVectors(rest[bone].y,swingDir)).applyQuaternion(qFrame);
 }

 // j: joints from motion.js (pose units). look: appearance. shape: {L:{curl,thumb,roll},R:{...}}.
 // Fills out[bone] with the matrix that carries the bone's rest pose to its place, in the player's own space.
 function solve(j,look,shape,out){
  for(const k of ['pelvis','neck','head','LShoulder','RShoulder','LElbow','RElbow','LHand','RHand','LHip','RHip','LKnee','RKnee','LAnkle','RAnkle','LToe','RToe'])point(j[k],pt(k));
  basis(j.basis,bx,by,bz,qB);basis(j.pelvisBasis||j.basis,lx,ly,lz,qL);basis(j.headBasis,hx,hy,hz,qH);
  const stretch=P.neck.distanceTo(P.pelvis)/spineLength;
  // The chest is as wide as the player's own shoulder joints, so the pads fit every build.
  const chest=look.chest*P.LShoulder.distanceTo(P.RShoulder)/shoulderSpan;
  // ---- spine: hips to chest in four steps
  for(const [name,t] of [['pelvis',0],['spine1',.34],['spine2',.68],['torso',1]]){
   q.copy(qL).slerp(qB,t);
   a.copy(YA).applyQuaternion(q);b.copy(XA).applyQuaternion(q);
   o.copy(a).multiplyScalar((rest[name].head.y-pelvisY)*stretch).add(P.pelvis);
   // a big man's belly grows forward, not backward: thicken the middle of the spine and slide it ahead
   const belly=1+(look.belly-1)*Math.sin(Math.PI*clamp(t*1.25)),depth=mix(look.waistDepth,look.depth,t)*belly;
   c.crossVectors(b,a).multiplyScalar((belly-1)*.105);o.add(c);
   place(out,name,o,b,a,mix(look.waist,chest,t),stretch,depth);
  }
  // ---- neck and head
  q.copy(qB).slerp(qH,.5);a.copy(YA).applyQuaternion(q);b.copy(XA).applyQuaternion(q);
  o.copy(by).multiplyScalar(neckRise).add(P.neck);
  place(out,'neck',o,b,a,look.neck,1,look.neck);
  o.copy(by).multiplyScalar(look.neckLift).add(P.head);
  place(out,'head',o,hx,hy,1,1,1);
  for(const [S,sg] of [['L',-1],['R',1]]){
   const sh=P[S+'Shoulder'],el=P[S+'Elbow'],ha=P[S+'Hand'],hand=shape[S];
   // ---- collar bone: carries the shoulder pad. A raised arm lifts it; a reaching arm rolls it forward.
   a.copy(el).sub(sh).normalize();
   const up=a.dot(by),fwd=a.dot(bz);
   const lift=.52*smooth((up+.25)/1.15),roll=.20*clamp(fwd)*(1-.6*clamp(up));
   o.copy(rest[S+'clav'].head).applyMatrix4(out.torso);
   // aim the pad at the real shoulder joint (so it fits every build), then add the lift and roll
   c.copy(sh).sub(o);
   const reach=c.length()/rest[S+'clav'].length;
   c.applyQuaternion(q2.copy(qB).invert()).applyAxisAngle(ZA,sg*lift).applyAxisAngle(YA,-sg*roll).applyQuaternion(qB);
   place(out,S+'clav',o,bz,c,look.depth,reach,1);
   // ---- arm
   b.copy(ha).sub(el);
   const foreLength=b.length();b.normalize();
   place(out,S+'upper',sh,limbRoll(S+'upper',a,qB,h),a,look.arm,el.distanceTo(sh)/rest[S+'upper'].length,look.arm);
   place(out,S+'fore',el,limbRoll(S+'fore',b,qB,h),b,look.arm,foreLength/rest[S+'fore'].length,look.arm);
   // ---- hand: continues the forearm (h is still the forearm's); `roll` turns the palm (0 = thumb up)
   u.copy(h).applyAxisAngle(b,sg*(hand.roll||0));
   place(out,S+'hand',ha,u,b,look.hand,look.hand,look.hand);
   const curl=-sg*hand.curl,knuckle=rest[S+'fing1'].z;
   ride(out,S+'fing1',S+'hand',knuckle,curl*1.15);
   ride(out,S+'fing2',S+'fing1',knuckle,curl*1.45);
   ride(out,S+'thumb',S+'hand',rest[S+'hand'].y,sg*hand.thumb*.7);
   // ---- leg
   const hip=P[S+'Hip'],kn=P[S+'Knee'],an=P[S+'Ankle'],toe=P[S+'Toe'];
   a.copy(kn).sub(hip);b.copy(an).sub(kn);
   const thighLength=a.length(),shinLength=b.length();a.normalize();b.normalize();
   place(out,S+'thigh',hip,limbRoll(S+'thigh',a,qL,h),a,look.thigh,thighLength/rest[S+'thigh'].length,look.thigh);
   place(out,S+'shin',kn,limbRoll(S+'shin',b,qL,h),b,look.calf,shinLength/rest[S+'shin'].length,look.calf);
   // ---- foot and toes. The sole lies flat to the hips' "up"; if the foot points along that (a pointed foot in
   // a dive), the shin gives the sole instead. Using the hips' "right" here flipped the foot whenever it turned
   // square to the body.
   a.copy(toe).sub(an).normalize();
   c.crossVectors(ly,a);const flat=c.length();
   d.copy(b).negate();d.crossVectors(d,a);
   if(d.lengthSq()<1e-8)d.copy(lx);else d.normalize();
   if(flat>1e-6)d.lerp(c.multiplyScalar(1/flat),smooth((flat-.15)/.35));
   place(out,S+'foot',an,d,a,look.foot,1,look.foot);
   // heel up with the ball of the foot near the turf: the toes stay flat and the shoe creases
   const pitch=Math.asin(clamp(-a.y,-1,1)),ballHeight=an.y+a.y*.15-.028;
   const bend=clamp(pitch,0,1.0)*(1-smooth((ballHeight-.02)/.10));
   ride(out,S+'toe',S+'foot',XA,-bend);     // the toes turn up about the ball of the foot
  }
  return out;
 }
 return {solve,blank,rest,names};
}
