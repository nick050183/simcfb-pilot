import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './vendor/three.module.min.js';
const file=readFileSync(new URL('./assets/athlete-medium.glb',import.meta.url));
assert.equal(file.readUInt32LE(0),0x46546c67);
let gltf,bin;for(let p=12;p<file.length;){const n=file.readUInt32LE(p),kind=file.readUInt32LE(p+4);if(kind===0x4e4f534a)gltf=JSON.parse(file.subarray(p+8,p+8+n).toString());if(kind===0x004e4942)bin=file.subarray(p+8,p+8+n);p+=n+8;}
const widths={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16},bytes={5121:1,5123:2,5125:4,5126:4};
function values(id){
 const a=gltf.accessors[id],v=gltf.bufferViews[a.bufferView],n=widths[a.type],size=bytes[a.componentType],stride=v.byteStride||n*size,read={5121:'readUInt8',5123:'readUInt16LE',5125:'readUInt32LE',5126:'readFloatLE'}[a.componentType];
 return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>bin[read]((v.byteOffset||0)+(a.byteOffset||0)+i*stride+j*size)));
}
const meta=JSON.parse(readFileSync(new URL('./assets/athlete-medium.json',import.meta.url)));
const parents=new Map();gltf.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parents.set(c,i)));
const world=i=>{const n=gltf.nodes[i],m=n.matrix?new T.Matrix4().fromArray(n.matrix):new T.Matrix4().compose(new T.Vector3(...(n.translation||[0,0,0])),new T.Quaternion(...(n.rotation||[0,0,0,1])),new T.Vector3(...(n.scale||[1,1,1])));return parents.has(i)?world(parents.get(i)).multiply(m):m;};

test('the exported athlete has complete normalized skin weights and valid joint references',()=>{
 assert.equal(gltf.skins.length,1);assert.equal(gltf.skins[0].joints.length,15);
 let seen=0;
 for(const mesh of gltf.meshes)for(const p of mesh.primitives){
  const weights=values(p.attributes.WEIGHTS_0),joints=values(p.attributes.JOINTS_0);
  assert.equal(weights.length,values(p.attributes.POSITION).length);
  weights.forEach((w,i)=>{assert.ok(Math.abs(w.reduce((a,b)=>a+b,0)-1)<1e-5);w.forEach((v,k)=>{assert.ok(Number.isFinite(v)&&v>=0&&v<=1);assert.ok(joints[i][k]<15);});seen++;});
 }
 assert.ok(seen>1000);assert.ok(file.length<5*1024*1024);
});
test('GLB bind joints match the procedural motion adapter coordinates',()=>{
 for(const [name,[a]] of Object.entries(meta.bind)){
  const i=gltf.nodes.findIndex(n=>n.name===name);assert.ok(i>=0,name);
  const p=new T.Vector3().setFromMatrixPosition(world(i));
  assert.ok(p.distanceTo(new T.Vector3(...a))<1e-5,name+' bind origin');
 }
});
test('shoulder pads are covered by cloth, with no exposed-skin material on the pad crowns',()=>{
 let skinCount=0;
 for(let ni=0;ni<gltf.nodes.length;ni++){
  const n=gltf.nodes[ni];if(n.mesh===undefined)continue;
  for(const p of gltf.meshes[n.mesh].primitives){
   if(gltf.materials[p.material].name!=='skin')continue;
   for(const xyz of values(p.attributes.POSITION)){
    const v=new T.Vector3(...xyz).applyMatrix4(world(ni));skinCount++;
    assert.ok(!(Math.abs(v.x)>.20&&Math.abs(v.x)<.38&&v.y>1.60&&v.y<1.67),'skin on shoulder crown');
   }
  }
 }
 assert.ok(skinCount>100);
});

import {appearanceFor} from './appearance.js';
test('position builds are bounded and stable across replay seeds and roster order',()=>{
 const ids=['C','LG','RG','LT','RT','DT_L','NT','DE_R','QB','RB','FB','TE_L','WR_R','CB_L','MIKE','S'];
 for(const id of ids){const a={id,team:'offense'},p=appearanceFor(a);assert.deepEqual(p,appearanceFor({...a,seed:719,index:90}));assert.ok(p.heightInches>=69&&p.heightInches<=79);for(const key of ['height','chest','depth','waist','waistDepth','arm','thigh','calf'])assert.ok(p[key]>.85&&p[key]<1.30,key);}
 const ol=['C','LG','RG','LT','RT'].map(id=>appearanceFor({id,team:'offense'}));assert.equal(new Set(ol.map(p=>p.chest.toFixed(3))).size,5);
 const rb=appearanceFor({id:'RB',team:'offense'}),te=appearanceFor({id:'TE_L',team:'offense'}),wr=appearanceFor({id:'WR_R',team:'offense'});
 assert.ok(rb.heightInches<te.heightInches-4);assert.ok(rb.thigh>wr.thigh);assert.ok(ol.every(p=>p.chest>wr.chest*1.2));
});
