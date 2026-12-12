// The players on the field. Three looks are available:
//   'finished'  the pro athlete (assets/athlete-pro.glb), driven by skeleton.js   <- the default
//   'classic'   Astra's first skinned athlete (players-classic.js), kept for comparison
//   'baseline'  the original block figures
// All three are posed from the same simulator-driven joints, so switching the look never changes the play.
import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {clone} from './vendor/SkeletonUtils.js';
import {joints,jerseyFor} from './motion.js';
import {createPlayers as createBaseline} from './players-baseline.js';
import {createFootball} from './football.js';
import {createPlayers as createClassic,preloadPlayers as preloadClassic} from './players-classic.js';
import {appearanceFor,proLook} from './appearance.js';
import {proMaterials,preloadKit} from './kit.js';
import {createSkeleton,HAND_SHAPES} from './skeleton.js';
import {setUniformFit} from './rig-fit.js';
import {groundShade} from './broadcast.js';
export {createFootball};

const assetURL=new URL('./assets/athlete-pro.glb',import.meta.url);
const metaURL=new URL('./assets/athlete-pro.json',import.meta.url);
let asset,meta,rig,pending;
// ({mobile:true}, 5 Oct: assets/athlete-mobile.glb, the same athlete, bones and materials with a third of the
// triangles (decimated in Blender: 43,800 -> 14,500), and the classic model, which a phone never shows, not loaded)
const mobileURL=new URL('./assets/athlete-mobile.glb',import.meta.url);
export function preloadPlayers({mobile=false}={}){
 return pending??=(async()=>{
  [asset,meta]=await Promise.all([new GLTFLoader().loadAsync((mobile?mobileURL:assetURL).href),fetch(metaURL).then(r=>{if(!r.ok)throw Error('Player bind data could not load');return r.json();}),mobile?null:preloadClassic()]);
  await preloadKit();
  asset.scene.updateMatrixWorld(true);asset.lite=mobile;
  rig=createSkeleton(meta);
 })();
}
const Y=new T.Vector3(0,1,0);
const SX=.91,SY=.82;
// What the hands are doing, read from the pose: a carried ball is gripped, hands on a body are open,
// a reach is open, and otherwise the fingers hang in a loose curl.
// The hand opens and turns palm-forward by exactly as much as the motion layer says it is on another body
// (handWeight fades in and out), so fingers never snap between two shapes.
function handShape(s,side,out){
 const ball=s.pose.ball,holds=ball===side||ball==='tuck'+side||ball==='both',relaxed=HAND_SHAPES.relaxed,open=HAND_SHAPES.open;
 if(holds){out.curl=HAND_SHAPES.grip.curl;out.thumb=HAND_SHAPES.grip.thumb;out.roll=0;return out;}
 const w=Math.max(0,Math.min(1,s.handWeight||0)),k=w*w*(3-2*w);
 out.curl=relaxed.curl+(open.curl-relaxed.curl)*k;out.thumb=relaxed.thumb+(open.thumb-relaxed.thumb)*k;out.roll=.9*k;
 return out;
}
// Effort. Real players are never still inside a play: a blocker shudders against his man, hands fight, heads and
// shoulders shake with every step. The motion layers give clean, even poses, which on their own read as rehearsed.
// This adds small, quick, uneven shakes on top while a player is blocking or running, and stops at the whistle.
// It is a fixed function of the time and the player, so pause, replay and scrubbing still match frame for frame,
// and it never moves a player's spot on the field or his planted feet. It is off unless asked for (the user found
// the wobble on runners and tacklers distracting): ?jostle=.5 is the old default, ?jostle=2 a lot.
const JOSTLE=(()=>{const v=new URLSearchParams(globalThis.location?.search||'').get('jostle');return v===null?0:Math.max(0,Math.min(3,+v||0));})();
// Who strains: a man blocking shakes the most, a man running a little. A man wrapping up, in a pile, taking a hit,
// falling, down, getting up, braking, standing or walking does not: shaking there looked like a seizure.
const BLOCK=/^(push|block|punch|rip|shed|stiff)/,MOVING=/^(run|sprint|carry|drive|backpedal|shuffle|juke|cut)/;
function effort(s,i,t,live){
 const name=s.name||'',packed=s.pile||s.pileBearing,blocking=!packed&&BLOCK.test(name);
 const a=JOSTLE*live*(blocking?1:!packed&&MOVING.test(name)?.35:0),p=s.pose;
 if(a<.004)return p;
 // two uneven wobbles per channel, a different pair of speeds and starting points for every player
 const n=(k,f)=>Math.sin(t*f*6.2832+i*1.71+k*2.39)*.6+Math.sin(t*f*10.166+i*.93+k*4.17)*.4;
 const out={...p,hip:[p.hip[0]+.020*a*n(0,3.3),p.hip[1]+.018*a*n(1,4.1),p.hip[2]+.010*a*n(2,5.3)],
  lean:p.lean+.040*a*n(3,3.9),twist:p.twist+.065*a*n(4,3.1),roll:(p.roll||0)+.028*a*n(5,4.7),head:[p.head[0]+.018*a*n(6,5.9),p.head[1]+.022*a*n(7,4.3)]};
 const hold=Math.max(0,Math.min(1,s.handWeight||0));
 if(blocking&&hold>.05){
  // a blocker's hands never rest on his man: they slip, re-grip and jab
  const h=.045*a*hold;
  out.hands={L:[p.hands.L[0]+h*n(8,6.1),p.hands.L[1]+h*n(9,5.2),p.hands.L[2]+h*n(10,6.7)],R:[p.hands.R[0]+h*n(11,5.7),p.hands.R[1]+h*n(12,6.4),p.hands.R[2]+h*n(13,5.0)]};
 }
 return out;
}
export function createPlayers(scene,actors,style='finished'){
 setUniformFit(style==='finished'?'pro':'classic');      // hand and ball clearances follow the body being drawn
 if(style==='baseline')return createBaseline(scene,actors.map(a=>({...a,team:a.kitTeam??a.team})));
 if(style==='classic')return createClassic(scene,actors);
 if(!asset)throw Error('The player model has not loaded');
 const profiles=actors.map(a=>proLook(appearanceFor(a)));
 const models=actors.map((a,i)=>{
  const root=new T.Group(),model=clone(asset.scene),look=profiles[i],mats=proMaterials(a.kitTeam??a.team,look,jerseyFor(a.id,a.team,i)),bones=[];
  root.name='athlete-'+a.id;root.add(model);scene.add(root);root.updateMatrixWorld(true);
  let skeleton;
  model.traverse(o=>{
   if(o.isMesh){
    const name=o.material.name;
    o.material=mats[name]||mats.gear;o.castShadow=name!=='visor';o.receiveShadow=true;o.frustumCulled=false;if(asset.lite){o.castShadow=false;o.receiveShadow=false;}
    if(name==='visor')o.visible=look.gear.visor;
    // The clone gives every piece of the player its own copy of the skeleton, each uploaded to the GPU every
    // frame. They all follow the same bones, so one skeleton per player does the job.
    if(o.isSkinnedMesh){if(skeleton)o.skeleton=skeleton;else skeleton=o.skeleton;}
   }
   if(o.isBone&&meta.bind[o.name]){
    // Bones take a finished matrix each frame. `bind` is the bone at rest in the player's space, and
    // `toParent` converts the player's space to the bone's parent (the exporter's armature node).
    bones.push({name:o.name,bone:o,bind:o.matrixWorld.clone(),toParent:o.parent.matrixWorld.clone().invert()});
    o.matrixAutoUpdate=false;
   }
  });
  return {root,model,mats,bones,out:rig.blank(),shape:{L:{curl:0,thumb:0,roll:0},R:{curl:0,thumb:0,roll:0}}};
 });
 const attached=[],m=new T.Matrix4(),shade=groundShade(scene,actors.length);
 function draw(states,time=0,live=1){
  attached.length=0;
  for(let i=0;i<states.length;i++){
   const s=states[i],look=profiles[i],model=models[i],j=joints(effort(s,i,time,live),look.build),root=model.root;
   root.scale.set(1,look.height,1);root.position.set(s.x,Math.max(.010,.19-j.head[2]*SY*look.height),-s.y);root.quaternion.setFromAxisAngle(Y,s.heading);root.updateMatrixWorld(true);
   handShape(s,'L',model.shape.L);handShape(s,'R',model.shape.R);
   rig.solve(j,look,model.shape,model.out);
   for(const b of model.bones){
    m.multiplyMatrices(model.out[b.name],b.bind);
    b.bone.matrix.multiplyMatrices(b.toParent,m);
    b.bone.matrixWorldNeedsUpdate=true;
   }
   // soft shade on the turf under the body: round under a standing man, long under one lying down
   {
    const lx=(j.head[0]-j.pelvis[0])*SX,lz=(j.head[1]-j.pelvis[1])*SX,c=Math.cos(s.heading),sn=Math.sin(s.heading),wx=lx*c+lz*sn,wz=-lx*sn+lz*c,lie=Math.hypot(wx,wz);
    const cx=j.pelvis[0]*SX+lx*.3,cz=j.pelvis[1]*SX+lz*.3;
    shade.set(i,s.x+cx*c+cz*sn,-s.y-cx*sn+cz*c,1.05+lie*1.5,1.05,Math.atan2(wx,wz));
   }
   const hand=j.ball||j.RHand,ball=new T.Vector3(hand[0]*SX,hand[2]*SY,hand[1]*SX);
   if(!j.ball)ball.add(new T.Vector3(0,.015,.06));
   const axis=j.ballAxis||j.basis.ey;
   ball.axis=new T.Vector3(axis[0]*SX,axis[2]*SY,axis[1]*SX).transformDirection(root.matrixWorld);
   attached.push(ball.applyMatrix4(root.matrixWorld));
  }
  shade.done();
  return attached;
 }
 return {draw,profiles,modelStyle:'finished',dispose(){
  shade.dispose();
  for(const {root,model,mats} of models){
   scene.remove(root);const skeletons=new Set();model.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});for(const s of skeletons)s.dispose();
   for(const mat of Object.values(mats)){for(const key of ['map','roughnessMap'])if(mat[key]&&mat[key].userData.own)mat[key].dispose();mat.dispose();}
  }
 }};
}
