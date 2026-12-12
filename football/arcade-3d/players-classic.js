import * as T from './vendor/three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {clone} from './vendor/SkeletonUtils.js';
import {joints,jerseyFor} from './motion.js';
import {createPlayers as createBaseline,createFootball} from './players-baseline.js';
export {createFootball};
import {appearanceFor} from './appearance.js';
import {materialsFor,preloadKit} from './kit.js';

const assetURL=new URL('./assets/athlete-medium.glb',import.meta.url);
const metaURL=new URL('./assets/athlete-medium.json',import.meta.url);
let asset,meta,pending;
export function preloadPlayers(){
 return pending??=(async()=>{
  [asset,meta]=await Promise.all([new GLTFLoader().loadAsync(assetURL.href),fetch(metaURL).then(r=>{if(!r.ok)throw Error('Player bind data could not load');return r.json();})]);
  await preloadKit();
  asset.scene.updateMatrixWorld(true);
 })();
}
const V=a=>new T.Vector3(a[0]*.91,a[2]*.82,a[1]*.91);
const Y=new T.Vector3(0,1,0);
function basis(b){
 const x=new T.Vector3(b.ex[0],b.ex[2],b.ex[1]).normalize(),y=new T.Vector3(b.ez[0],b.ez[2],b.ez[1]).normalize(),z=new T.Vector3().crossVectors(x,y).normalize();y.crossVectors(z,x);
 return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}
function restFrame(a,b){const d=b.clone().sub(a);return {p:a,q:new T.Quaternion().setFromUnitVectors(Y,d.clone().normalize()),d:d.normalize(),length:a.distanceTo(b)};}
export function createPlayers(scene,actors,style='finished'){
 if(style==='baseline')return createBaseline(scene,actors.map(a=>({...a,team:a.kitTeam??a.team})));
 if(!asset)throw Error('Finished player has not loaded');
 const profiles=actors.map(appearanceFor);
 const models=actors.map((a,i)=>{
  const root=new T.Group(),model=clone(asset.scene),mats=materialsFor(a.kitTeam??a.team,profiles[i],jerseyFor(a.id,a.team,i)),bones={};
  root.name='athlete-'+a.id;root.add(model);scene.add(root);root.updateMatrixWorld(true);
  let shared;      // one skeleton per player, not one per coloured piece (see players.js)
  model.traverse(o=>{
   if(o.isMesh){o.material=mats[o.material.name]||mats.equipment;o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;if(o.isSkinnedMesh){if(shared)o.skeleton=shared;else shared=o.skeleton;}}
   if(o.isBone&&meta.bind[o.name]){
    const [a,b]=meta.bind[o.name].map(v=>new T.Vector3(...v)),rest=restFrame(a,b);
    bones[o.name]={bone:o,rest,bind:o.matrixWorld.clone(),inverse:new T.Matrix4().compose(rest.p,rest.q,new T.Vector3(1,1,1)).invert()};
   }
  });
  return {root,model,mats,bones};
 });
 const attached=[],one=new T.Vector3(1,1,1);
 const m=new T.Matrix4(),delta=new T.Matrix4(),local=new T.Matrix4(),parentInverse=new T.Matrix4();
 function updateBone(entry,p,rotation,scl,rootInverse){
  m.compose(p,rotation,scl);delta.multiplyMatrices(m,entry.inverse).multiply(entry.bind);
  // The GLB armature has a coordinate-system parent. Convert its target world frame
  // to that parent instead of assuming exporter-specific bone axes.
  parentInverse.copy(entry.bone.parent.matrixWorld).premultiply(rootInverse).invert();
  local.multiplyMatrices(parentInverse,delta);
  local.decompose(entry.bone.position,entry.bone.quaternion,entry.bone.scale);
  entry.bone.updateMatrixWorld(true);
 }
 function draw(states){
  attached.length=0;
  for(let i=0;i<states.length;i++){
   const s=states[i],look=profiles[i],model=models[i],j=joints(s.pose,look.build),at=k=>V(j[k]),bodyQ=basis(j.basis),legBasis=j.pelvisBasis||j.basis,legQ=basis(legBasis),headQ=basis(j.headBasis);
   const root=model.root;root.scale.set(1,look.height,1);root.position.set(s.x,Math.max(.010,.19-at('head').y*look.height),-s.y);root.quaternion.setFromAxisAngle(Y,s.heading);root.updateMatrixWorld(true);
   const rootInverse=root.matrixWorld.clone().invert();
   for(const [name,entry] of Object.entries(model.bones)){
    let p,rot,scl=one;
    if(name==='torso'){p=at('pelvis');rot=bodyQ.clone().multiply(entry.rest.q);scl=new T.Vector3(look.chest,at('neck').distanceTo(p)/entry.rest.length,look.depth);}
    else if(name==='pelvis'){p=at('pelvis');rot=legQ.clone().multiply(entry.rest.q);scl=new T.Vector3(look.waist,1,look.waistDepth);}
    else if(name==='head'){p=at('head').add(new T.Vector3(0,look.neckLift,0).applyQuaternion(bodyQ));rot=headQ.clone().multiply(entry.rest.q);}
    else{
     const side=name[0],part=name.slice(1);
     const ends={upper:['Shoulder','Elbow'],fore:['Elbow','Hand'],thigh:['Hip','Knee'],shin:['Knee','Ankle'],foot:['Ankle','Toe'],hand:['Hand','Hand']}[part];
     p=at(side+ends[0]);
     if(part==='foot'){
      const forward=at(side+'Toe').sub(p).normalize(),right=new T.Vector3(legBasis.ex[0],legBasis.ex[2],legBasis.ex[1]).normalize();
      const up=new T.Vector3().crossVectors(forward,right).normalize();right.crossVectors(up,forward);
      rot=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right,up,forward)).multiply(entry.rest.q);
      scl=new T.Vector3(look.foot,1,look.foot);
     }else{
      const end=part==='hand'?p.clone().add(p.clone().sub(at(side+'Elbow')).normalize().multiplyScalar(entry.rest.length)):at(side+ends[1]);
      const frame=part==='thigh'||part==='shin'?legQ:bodyQ;
      const direction=end.clone().sub(p),localDirection=direction.clone().normalize().applyQuaternion(frame.clone().invert());
      const swing=new T.Quaternion().setFromUnitVectors(entry.rest.d,localDirection);
      rot=frame.clone().multiply(swing).multiply(entry.rest.q);
      const girth=part==='thigh'?look.thigh:part==='shin'?look.calf:part==='hand'?look.hand:look.arm;
      scl=new T.Vector3(girth,direction.length()/entry.rest.length,girth);
     }
    }
    updateBone(entry,p,rot,scl,rootInverse);
   }
   const ball=j.ball?V(j.ball):at('RHand').add(new T.Vector3(0,.015,.06));
   ball.axis=V(j.ballAxis||j.basis.ey).transformDirection(root.matrixWorld);
   attached.push(ball.applyMatrix4(root.matrixWorld));
  }
  return attached;
 }
 return {draw,profiles,modelStyle:'finished',dispose(){
  for(const {root,model,mats} of models){scene.remove(root);const skeletons=new Set();model.traverse(o=>{if(o.isSkinnedMesh)skeletons.add(o.skeleton);});for(const s of skeletons)s.dispose();mats.jersey.map.dispose();mats.jersey.roughnessMap.dispose();for(const m of Object.values(mats))m.dispose();}
 }};
}
