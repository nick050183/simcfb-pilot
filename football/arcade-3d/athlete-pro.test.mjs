// The pro athlete: the exported model, the skeleton solver that sits between the simulator's joints and the
// skinned bones, and the per-player fit. None of this can move a player; these tests hold that line.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
import {createSkeleton,HAND_SHAPES} from './skeleton.js';
import {appearanceFor,proLook} from './appearance.js';
import {joints,pose} from './motion.js';
import {setUniformFit} from './rig-fit.js';

const file=readFileSync(new URL('./assets/athlete-pro.glb',import.meta.url));
let gltf,bin;for(let p=12;p<file.length;){const n=file.readUInt32LE(p),kind=file.readUInt32LE(p+4);if(kind===0x4e4f534a)gltf=JSON.parse(file.subarray(p+8,p+8+n).toString());if(kind===0x004e4942)bin=file.subarray(p+8,p+8+n);p+=n+8;}
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16},bytes={5121:1,5123:2,5125:4,5126:4};
function values(id){
 const a=gltf.accessors[id],v=gltf.bufferViews[a.bufferView],n=widths[a.type],size=bytes[a.componentType],stride=v.byteStride||n*size,read={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType];
 return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>bin[read]((v.byteOffset||0)+(a.byteOffset||0)+i*stride+j*size)));
}
const meta=JSON.parse(readFileSync(new URL('./assets/athlete-pro.json',import.meta.url)));
const parents=new Map();gltf.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parents.set(c,i)));
const world=i=>{const n=gltf.nodes[i],m=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(new T.Vector3(...(n.translation||[0,0,0])),new T.Quaternion(...(n.rotation||[0,0,0,1])),new T.Vector3(...(n.scale||[1,1,1])));return parents.has(i)?world(parents.get(i)).multiply(m):m;};
const BONES=['pelvis','spine1','spine2','torso','neck','head',...['L','R'].flatMap(s=>['clav','upper','fore','hand','fing1','fing2','thumb','thigh','shin','foot','toe'].map(n=>s+n))];
const finite=m=>m.elements.every(Number.isFinite);

test('the pro athlete exports every bone, complete skin weights and a real-time triangle budget',()=>{
 assert.equal(gltf.skins.length,1);assert.equal(gltf.skins[0].joints.length,BONES.length);
 assert.deepEqual([...meta.bones].sort(),[...BONES].sort());
 let seen=0;
 for(const mesh of gltf.meshes)for(const p of mesh.primitives){
  const weights=values(p.attributes.WEIGHTS_0),index=values(p.attributes.JOINTS_0);
  assert.ok(p.attributes.COLOR_0!==undefined,'baked shading is exported');
  weights.forEach((w,i)=>{assert.ok(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-4);w.forEach((v,k)=>{assert.ok(Number.isFinite(v)&&v>=0&&v<=1);assert.ok(index[i][k]<BONES.length);});seen++;});
 }
 assert.ok(seen>10000);assert.ok(meta.triangles<46000,'triangles '+meta.triangles);assert.ok(file.length<8*1024*1024);
 // five pieces to draw per player: the small plain parts are one piece coloured from a palette
 assert.deepEqual(meta.materials,['gear','helmet','jersey','pants','visor']);
 assert.equal(gltf.meshes.reduce((n,m)=>n+m.primitives.length,0),5,'one draw call per piece');
 for(const name of ['mask','skin','upperarm','forearm','glove','sock','sock2','cleat','towel','liner'])assert.ok(meta.palette.includes(name),name);
 assert.ok(meta.palette.length<=16);
});
test('bind joints in the model match the solver\'s rest data',()=>{
 for(const [name,[a]] of Object.entries(meta.bind)){
  const i=gltf.nodes.findIndex(n=>n.name===name);assert.ok(i>=0,name);
  assert.ok(new T.Vector3().setFromMatrixPosition(world(i)).distanceTo(new T.Vector3(...a))<1e-4,name+' bind origin');
 }
});
test('the athlete is built to real proportions, not the first athlete\'s arcade ones',()=>{
 let low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity],helmet=[Infinity,-Infinity];
 for(let ni=0;ni<gltf.nodes.length;ni++){
  const n=gltf.nodes[ni];if(n.mesh===undefined)continue;
  for(const p of gltf.meshes[n.mesh].primitives)for(const xyz of values(p.attributes.POSITION)){
   const v=new T.Vector3(...xyz).applyMatrix4(world(ni)).toArray();
   v.forEach((c,k)=>{low[k]=Math.min(low[k],c);high[k]=Math.max(high[k],c);});
   if(gltf.materials[p.material].name==='helmet'){helmet[0]=Math.min(helmet[0],v[0]);helmet[1]=Math.max(helmet[1],v[0]);}
  }
 }
 const inches=yards=>yards*36,helmetWidth=inches(helmet[1]-helmet[0]);
 assert.ok(low[1]>-.01&&low[1]<.02,'stands on the turf');
 assert.ok(inches(high[1])>69&&inches(high[1])<74,'height in helmet '+inches(high[1]).toFixed(1));
 assert.ok(helmetWidth>9&&helmetWidth<10.5,'helmet width '+helmetWidth.toFixed(1));
 // shoulder pads on a medium build span about 24 inches (the first athlete's were 30); read at the pad caps
 let pad=0;
 for(let ni=0;ni<gltf.nodes.length;ni++){
  const n=gltf.nodes[ni];if(n.mesh===undefined)continue;
  for(const p of gltf.meshes[n.mesh].primitives)if(gltf.materials[p.material].name==='jersey')for(const xyz of values(p.attributes.POSITION)){
   const v=new T.Vector3(...xyz).applyMatrix4(world(ni));if(v.y>1.56)pad=Math.max(pad,Math.abs(v.x));
  }
 }
 assert.ok(inches(pad*2)>22&&inches(pad*2)<26,'pad span '+inches(pad*2).toFixed(1));
});

const rig=createSkeleton(meta);
const medium=proLook(appearanceFor({id:'MIKE',team:'defense'}));
const hands={L:{...HAND_SHAPES.relaxed,roll:0},R:{...HAND_SHAPES.relaxed,roll:0}};
test('a rest pose leaves every bone where it was modelled',()=>{
 // the bind pose, written back in pose units (x right, y forward, z up; see the fit in skeleton.js)
 const J=meta.joints,back=p=>[p[0]/.91,p[2]/.91,p[1]/.82],unit={ex:[1,0,0],ey:[0,1,0],ez:[0,0,1]};
 const j={basis:unit,headBasis:unit};
 for(const k of Object.keys(J))j[k]=back(J[k]);
 const neutral={...medium,chest:1,depth:1,waist:1,waistDepth:1,belly:1,arm:1,thigh:1,calf:1,neck:1,hand:1,foot:1,neckLift:0};
 const still={L:{curl:0,thumb:0,roll:0},R:{curl:0,thumb:0,roll:0}},out=rig.solve(j,neutral,still,rig.blank()),identity=new T.Matrix4();
 for(const name of rig.names){
  const worst=Math.max(...out[name].elements.map((v,k)=>Math.abs(v-identity.elements[k])));
  assert.ok(worst<2e-3,name+' moved by '+worst.toFixed(4));
 }
});
test('every pose and build solves to finite, proper bone frames and never moves a simulator joint',()=>{
 setUniformFit('pro');
 const p=new T.Vector3(),q=new T.Quaternion(),s=new T.Vector3(),out=rig.blank();
 for(const id of ['C','RB','WR_L','QB','MIKE','CB_L','DT_L','TE_L']){
  const look=proLook(appearanceFor({id,team:'offense'}));
  for(const name of ['stand','stance','run','sprint','backpedal','shuffle','push','drive','carry','down'])for(let f=0;f<8;f+=.5){
   const source=pose(name,f,0),before=JSON.stringify(source),j=joints(source,look.build);
   rig.solve(j,look,hands,out);
   assert.equal(JSON.stringify(source),before);
   for(const bone of rig.names){
    assert.ok(finite(out[bone]),id+':'+name+':'+bone);
    out[bone].decompose(p,q,s);
    assert.ok(out[bone].determinant()>0,'no mirrored bone '+bone);
    assert.ok(s.x>.4&&s.x<2.2&&s.y>.4&&s.y<2.2&&s.z>.4&&s.z<2.2,id+':'+name+':'+bone+' scale '+s.toArray().map(v=>v.toFixed(2)));
   }
   // the limb bones start exactly on the simulator's joints
   for(const [bone,joint] of [['Lupper','LShoulder'],['Rfore','RElbow'],['Lhand','LHand'],['Rthigh','RHip'],['Lshin','LKnee'],['Rfoot','RAnkle']]){
    const at=rig.rest[bone].head.clone().applyMatrix4(out[bone]),want=new T.Vector3(j[joint][0]*.91,j[joint][2]*.82,j[joint][1]*.91);
    assert.ok(at.distanceTo(want)<1e-6,bone+' is on '+joint);
   }
  }
 }
});
test('elbows, knees and hands turn smoothly through a stride: no flips as a limb straightens',()=>{
 const out=rig.blank(),turn=new T.Quaternion(),last={},p=new T.Vector3(),s=new T.Vector3();
 for(const name of ['run','sprint','backpedal','shuffle','push','drive']){
  for(const k of Object.keys(last))delete last[k];
  for(let f=0;f<=16;f+=.1){
   rig.solve(joints(pose(name,f,0),'medium'),medium,hands,out);
   for(const bone of ['Lupper','Lfore','Lhand','Rupper','Rfore','Rhand','Lthigh','Lshin','Rthigh','Rshin','Lfoot','Rfoot','Lclav','Rclav','spine1','spine2','neck']){
    out[bone].decompose(p,turn,s);
    if(last[bone])assert.ok(last[bone].angleTo(turn)<.5,name+':'+bone+' turned '+last[bone].angleTo(turn).toFixed(2)+' rad in a tenth of a frame');
    (last[bone]??=new T.Quaternion()).copy(turn);
   }
  }
 }
});
test('the solver is a pure function of the pose: the same frame gives the same bones',()=>{
 const a=rig.blank(),b=rig.blank(),source=pose('sprint',3.3,1);
 rig.solve(joints(source,'lean'),medium,hands,a);rig.solve(joints(pose('push',1.2,0),'medium'),medium,hands,b);rig.solve(joints(source,'lean'),medium,hands,b);
 for(const name of rig.names)assert.deepEqual(a[name].elements,b[name].elements,name);
});
test('pro fits stay bounded, stable per player, and keep position identity',()=>{
 const ids=['C','LG','RG','LT','RT','DT_L','NT','DE_R','QB','RB','FB','TE_L','WR_R','CB_L','MIKE','S'];
 for(const id of ids){
  const a={id,team:'offense'},look=proLook(appearanceFor(a));
  assert.deepEqual(look,proLook(appearanceFor({...a,seed:719,index:90})));
  for(const key of ['depth','waist','waistDepth','belly','arm','thigh','calf','neck','hand','foot'])assert.ok(look[key]>.84&&look[key]<1.36,id+':'+key+' '+look[key]);
  assert.equal(typeof look.gear.visor,'boolean');assert.ok([0,1,2,3].includes(look.gear.sleeves));
 }
 const line=proLook(appearanceFor({id:'LT',team:'offense'})),wr=proLook(appearanceFor({id:'WR_R',team:'offense'})),qb=proLook(appearanceFor({id:'QB',team:'offense'}));
 assert.ok(line.thigh>wr.thigh*1.15&&line.belly>1.1&&wr.belly===1);
 assert.equal(qb.gear.gloves,0,'the quarterback throws bare-handed');assert.equal(qb.gear.towel,true);
});
