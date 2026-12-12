import * as T from './vendor/three.module.min.js';
import {joints,buildFor,jerseyFor} from './motion.js';

const V=a=>new T.Vector3(a[0]*.91,a[2]*.82,a[1]*.91);
const qUp=new T.Vector3(0,1,0),tmp=new T.Object3D(),M=new T.Matrix4(),rootM=new T.Matrix4(),unit=new T.Vector3(1,1,1);
const axis=new T.Vector3(0,1,0),identity=new T.Quaternion();
const geo={
 sphere:new T.SphereGeometry(1,12,8),
 limb:new T.CylinderGeometry(.86,1,1,10,1),
 box:new T.BoxGeometry(1,1,1),plane:new T.PlaneGeometry(1,1),
 glove:new T.SphereGeometry(1,12,8),
 pad:new T.SphereGeometry(1,16,10,0,Math.PI*2,0,Math.PI*.78),
 collar:new T.TorusGeometry(1,.20,6,20),
};

// Rounded, tapered shoulder-to-waist silhouette. The number sits on the flat chest.
function jerseyGeometry(){
 const rings=[[-.5,.75,.87],[-.39,.82,.94],[.27,1,1],[.43,.94,.96],[.5,.76,.79]];
 const cross=[[-.7,-1],[.7,-1],[1,-.66],[1,.66],[.7,1],[-.7,1],[-1,.66],[-1,-.66]];
 const vertices=[],indices=[],uv=[];
 for(const [y,w,d]of rings)for(let k=0;k<cross.length;k++){const [x,z]=cross[k];vertices.push(x*w,y,z*d);uv.push(k/8,y+.5);}
 for(let r=0;r<rings.length-1;r++)for(let k=0;k<8;k++){const a=r*8+k,b=r*8+(k+1)%8;indices.push(a,a+8,b,b,a+8,b+8);}
 for(let k=1;k<7;k++){indices.push(0,k,k+1);const a=(rings.length-1)*8;indices.push(a,a+k+1,a+k);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}
geo.torso=jerseyGeometry();
function helmetGeometry(){
 const g=new T.SphereGeometry(1,24,16),p=g.attributes.position,idx=g.index.array,kept=[];
 for(let k=0;k<idx.length;k+=3){
  const [a,b,c]=idx.slice(k,k+3),y=(p.getY(a)+p.getY(b)+p.getY(c))/3,z=(p.getZ(a)+p.getZ(b)+p.getZ(c))/3;
  if(y<-.56||(y<.15&&z>.36))continue;
  kept.push(a,b,c);
 }
 // Keep the sphere's shared analytic normals: no faceted bands across the shell.
 g.setIndex(kept);return g;
}
geo.helmet=helmetGeometry();
function tube(points,r=.018,segments=16){
 return new T.TubeGeometry(new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v))),segments,r,5,false);
}
function merged(gs){
 const positions=[],normals=[];
 for(const src of gs){const g=src.toNonIndexed();positions.push(...g.attributes.position.array);normals.push(...g.attributes.normal.array);g.dispose();src.dispose();}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));return g;
}
const stripe=[];for(let a=-1.9;a<=1.73;a+=.075)stripe.push([0,Math.cos(a)*.350,Math.sin(a)*.330]);
geo.stripe=tube(stripe,.026,40);
const cages=[];
for(const y of [-.095,-.203])cages.push(tube([[-.282,-.07,.05],[-.25,y,.28],[-.13,y,.352],[0,y,.367],[.13,y,.352],[.25,y,.28],[.282,-.07,.05]],.017,22));
for(const x of [-.125,.125])cages.push(tube([[x,-.075,.347],[x,-.15,.365],[x,-.218,.346]],.014,6));
for(const s of [-1,1])cages.push(tube([[s*.27,.012,.23],[s*.252,-.11,.307],[s*.19,-.245,.305]],.016,8));
geo.cage=merged(cages);
geo.brow=tube([[-.27,.055,.20],[-.18,.063,.287],[0,.065,.309],[.18,.063,.287],[.27,.055,.20]],.019,16);
geo.strap=merged([-1,1].map(s=>tube([[s*.293,-.087,.027],[s*.196,-.249,.21],[s*.052,-.273,.273]],.014,9)));
const emblem=new T.Shape();emblem.moveTo(-.028,.115);emblem.lineTo(.067,.115);emblem.lineTo(.014,.018);emblem.lineTo(.078,.024);emblem.lineTo(-.064,-.12);emblem.lineTo(-.020,-.016);emblem.lineTo(-.074,-.02);emblem.closePath();geo.emblem=new T.ShapeGeometry(emblem);

const mat=(color,roughness=.85)=>new T.MeshStandardMaterial({color,roughness,metalness:0});
function cloth(color){
 const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
 const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,128,128);
 for(let y=0;y<128;y+=3)for(let x=0;x<128;x+=3){ctx.fillStyle=(x+y)%2?'#e4e4e4':'#f2f2f2';ctx.fillRect(x,y,1,2);}
 const map=new T.CanvasTexture(canvas);map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
 const m=mat(color,.91);m.map=map;return m;
}
const teams={
 offense:{jersey:cloth('#bb273b'),shoulder:cloth('#b02638'),dark:mat('#541b29'),helmet:mat('#ebece7',.46),pants:cloth('#e7e8e3'),stripe:mat('#982136'),accent:mat('#e9e7df'),number:'#fff6dc'},
 defense:{jersey:cloth('#eef0ef'),shoulder:cloth('#e3e8ed'),dark:mat('#182b3d'),helmet:mat('#183d5b',.41),pants:cloth('#283e55'),stripe:mat('#274d72'),accent:mat('#c1ccd4'),number:'#17456d'}
};
const shoe=mat('#172739'),sole=mat('#506174'),mask=mat('#243a50',.5),white=mat('#fff5e2'),black=mat('#142637');
const skins=['#efc292','#d49966','#a66a48','#684433'].map(c=>mat(c,.94));
class Batch{
 constructor(scene){this.scene=scene;this.groups=new Map();}
 begin(){for(const v of this.groups.values())v.n=0;}
 emit(g,m,matrix,cast=true){
  const key=g.uuid+m.uuid;let b=this.groups.get(key);
  if(!b){const mesh=new T.InstancedMesh(g,m,512);mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.frustumCulled=false;mesh.castShadow=cast;mesh.receiveShadow=g===geo.torso||g===geo.helmet||g===geo.sphere;mesh.count=0;this.scene.add(mesh);b={mesh,n:0};this.groups.set(key,b);}
  if(b.n>=512)throw Error('Instance capacity');b.mesh.setMatrixAt(b.n++,matrix);
 }
 flush(){for(const {mesh,n}of this.groups.values()){mesh.count=n;mesh.instanceMatrix.needsUpdate=true;}}
}
function basis(b){
 const x=new T.Vector3(b.ex[0],b.ex[2],b.ex[1]).normalize(),y=new T.Vector3(b.ez[0],b.ez[2],b.ez[1]).normalize(),z=new T.Vector3().crossVectors(x,y).normalize();y.crossVectors(z,x);
 return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
}
function numberMaterial(number,team){
 const c=document.createElement('canvas');c.width=256;c.height=192;const x=c.getContext('2d');
 x.textAlign='center';x.textBaseline='middle';x.lineJoin='round';x.font='150px Impact, Arial Black, sans-serif';
 x.strokeStyle=team==='offense'?'#651f2d':'#9aa9ba';x.lineWidth=8;x.strokeText(String(number),128,114);
 x.fillStyle=teams[team].number;x.fillText(String(number),128,114);
 x.font='700 18px Arial';x.fillText(team==='offense'?'ASTRA':'ARCADE',128,31);
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return new T.MeshLambertMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,side:T.FrontSide});
}
export function createPlayers(scene,actors){
 const batch=new Batch(scene),numbers=actors.map((a,i)=>numberMaterial(jerseyFor(a.id,a.team,i),a.team));
 const rootQ=new T.Quaternion();
 const profiles=actors.map((a,i)=>({
  build:buildFor(a.id),team:a.team,skin:skins[(i*3+(a.team==='defense'?1:0))%4],
  wide:buildFor(a.id)==='lineman'?1.19:buildFor(a.id)==='lean'?.90:1,
  sleeve:i%3,socks:i%2,band:i%4===0,towel:a.team==='offense'&&/^(QB|RB|WR)/.test(a.id)
 }));
 const attached=[];
 function add(g,m,pos,scale,q=identity,cast=true){
  tmp.position.copy(pos);tmp.quaternion.copy(q);tmp.scale.set(...scale);tmp.updateMatrix();M.multiplyMatrices(rootM,tmp.matrix);batch.emit(g,m,M,cast);
 }
 function segment(a,b,r,m){const d=b.clone().sub(a);add(geo.limb,m,a.clone().add(b).multiplyScalar(.5),[r,d.length(),r],new T.Quaternion().setFromUnitVectors(qUp,d.normalize()));}
 function draw(states){
  batch.begin();attached.length=0;
  for(let i=0;i<states.length;i++){
   const s=states[i],look=profiles[i],kit=teams[look.team],j=joints(s.pose,look.build),w=look.wide;
   const lift=Math.max(.026,.211-V(j.head).y);
   rootQ.setFromAxisAngle(axis,s.heading);rootM.compose(new T.Vector3(s.x,lift,-s.y),rootQ,unit);
   const at=k=>V(j[k]),pelvis=at('pelvis'),neck=at('neck'),chest=pelvis.clone().lerp(neck,.51),q=basis(j.basis),torsoLength=pelvis.distanceTo(neck)+.045;
   const local=(base,x,y,z)=>base.clone().add(new T.Vector3(x,y,z).applyQuaternion(q));
   add(geo.torso,kit.jersey,chest,[.276*w,torsoLength,.179*w],q);
   add(geo.sphere,kit.pants,pelvis,[.216*w,.150,.158*w],q);
   // Belt and a real neck/collar anchor the padding; actual lighting shades the rib cage.
   add(geo.torso,kit.dark,local(pelvis,0,.095,0),[.224*w,.038,.162*w],q);
   add(geo.box,white,local(pelvis,0,.095,.164*w),[.05,.028,.012],q,false);
   segment(local(neck,0,-.02,0),local(neck,0,.11,0),.081,look.skin);
   const collarQ=q.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),Math.PI/2));
   add(geo.collar,kit.dark,local(neck,0,-.025,0),[.109,.096,.063],collarQ);
   for(const sign of [-1,1])segment(local(neck,sign*.108,-.025,.052),local(neck,0,-.115,.155),.013,kit.accent);
   add(geo.plane,numbers[i],local(chest,0,.012,.188*w),[.350*w,.382,1],q,false);
   const backQ=q.clone().multiply(new T.Quaternion().setFromAxisAngle(axis,Math.PI));
   add(geo.plane,numbers[i],local(chest,0,.012,-.188*w),[.350*w,.382,1],backQ,false);
   if(look.towel){
    const tq=q.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),.08*Math.sin(s.phase*6.28+i)));
    add(geo.box,white,local(pelvis,-.14,-.145,-.175),[.11,.22,.018],tq,false);
   }
   for(const side of ['L','R']){
    const sign=side==='L'?-1:1,sh=at(side+'Shoulder'),el=at(side+'Elbow'),hand=at(side+'Hand'),hip=at(side+'Hip'),knee=at(side+'Knee'),ankle=at(side+'Ankle');
    // A broad cap tapers into the sleeve, rather than a ball at each shoulder.
    add(geo.pad,kit.shoulder,sh,[.145*w,.097,.147],q);
    segment(sh,sh.clone().lerp(el,.43),.108*w,kit.shoulder);
    segment(sh.clone().lerp(el,.29),sh.clone().lerp(el,.38),.112*w,kit.stripe);
    segment(sh.clone().lerp(el,.43),el,.092*w,look.sleeve===2?kit.dark:look.skin);
    const upperQ=new T.Quaternion().setFromUnitVectors(qUp,el.clone().sub(sh).normalize());
    add(geo.sphere,look.sleeve===2?kit.dark:look.skin,sh.clone().lerp(el,.66),[.098*w,.163,.090*w],upperQ);
    add(geo.sphere,look.sleeve===2?kit.dark:look.skin,el,[.087*w,.082,.083*w]);
    segment(el,hand,.068*w,look.sleeve===2?kit.dark:look.skin);
    if(look.sleeve===1)segment(el.clone().lerp(hand,.1),el.clone().lerp(hand,.27),.081*w,white);
    segment(el.clone().lerp(hand,.76),hand,.073*w,white);
    const fore=hand.clone().sub(el).normalize(),hx=new T.Vector3(1,0,0).applyQuaternion(q);
    hx.addScaledVector(fore,-hx.dot(fore));
    if(hx.lengthSq()<.001)hx.set(0,0,1).applyQuaternion(q).addScaledVector(fore,-new T.Vector3(0,0,1).applyQuaternion(q).dot(fore));
    hx.normalize();const hz=new T.Vector3().crossVectors(hx,fore).normalize();
    const hq=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(hx,fore,hz));
    const palm=hand.clone().addScaledVector(fore,.035);
    add(geo.glove,white,palm,[.082*w,.108,.054*w],hq);
    add(geo.sphere,white,palm.clone().add(new T.Vector3(-sign*.067,-.021,.030).applyQuaternion(hq)),[.035,.060,.033],hq);
    add(geo.box,kit.accent,palm.clone().addScaledVector(hz,-.048),[.073,.038,.011],hq,false);
    segment(hip,knee,.131*w,kit.pants);
    const leg=knee.clone().sub(hip).normalize(),lq=new T.Quaternion().setFromUnitVectors(qUp,leg);
    add(geo.box,kit.stripe,hip.clone().lerp(knee,.50).add(new T.Vector3(sign*.122*w,0,0).applyQuaternion(q)),[.023,.365,.058],lq,false);
    add(geo.sphere,kit.pants,knee,[.121*w,.121,.114*w]);
    const forward=new T.Vector3(0,0,1).applyQuaternion(q);
    add(geo.sphere,kit.pants,knee.clone().addScaledVector(forward,.051),[.095*w,.107,.059],q);
    segment(knee,ankle,.083*w,white);
    const sockTop=look.socks?.27:.47;
    segment(knee.clone().lerp(ankle,sockTop),ankle,.079*w,kit.dark);
    segment(knee.clone().lerp(ankle,sockTop),knee.clone().lerp(ankle,sockTop+.09),.086*w,white);
    const fwd=at(side+'Toe').sub(ankle).normalize();
    const right=new T.Vector3(j.basis.ex[0],j.basis.ex[2],j.basis.ex[1]).normalize();
    const up=new T.Vector3().crossVectors(fwd,right).normalize();right.crossVectors(up,fwd).normalize();
    const fq=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right,up,fwd));
    const foot=ankle.clone().addScaledVector(fwd,.055);
    add(geo.sphere,shoe,foot,[.096*w,.066,.165],fq);
    add(geo.box,sole,foot.clone().addScaledVector(up,-.042),[.159*w,.027,.251],fq,false);
    add(geo.sphere,kit.dark,ankle,[.089*w,.080,.084],fq);
    for(const z of [.035,.079])add(geo.box,white,foot.clone().addScaledVector(fwd,z).addScaledVector(up,.060),[.085,.010,.014],fq,false);
   }
   const head=at('head'),hq=basis(j.headBasis),hs=.60,hpos=(x,y,z)=>head.clone().add(new T.Vector3(x,y,z).multiplyScalar(hs).applyQuaternion(hq));
   const helmetPart=(g,m,p,scale,rot=hq,cast=true)=>add(g,m,p,scale.map(v=>v*hs),rot,cast);
   helmetPart(geo.sphere,look.skin,hpos(0,-.025,0),[.218,.275,.227],hq);
   helmetPart(geo.helmet,kit.helmet,head,[.322,.344,.327],hq);
   helmetPart(geo.stripe,kit.stripe,head,[1,1,1],hq);
   helmetPart(geo.brow,kit.dark,head,[1,1,1],hq);
   helmetPart(geo.box,white,hpos(0,.066,.308),[.112,.041,.016],hq,false);
   // Eyes are shaded by the brow, not a single opaque visor across every face.
   for(const sign of [-1,1]){
    helmetPart(geo.box,black,hpos(sign*.09,.015,.236),[.046,.026,.025],hq,false);
    helmetPart(geo.sphere,kit.helmet,hpos(sign*.289,-.071,-.012),[.059,.100,.103],hq);
    const logoQ=hq.clone().multiply(new T.Quaternion().setFromAxisAngle(axis,sign*Math.PI/2));
    helmetPart(geo.emblem,kit.stripe,hpos(sign*.313,.025,-.045),[.9,.9,1],logoQ,false);
    helmetPart(geo.sphere,kit.dark,hpos(sign*.315,-.083,.065),[.011,.022,.023],hq,false);
   }
   helmetPart(geo.sphere,look.skin,hpos(0,-.031,.236),[.040,.052,.042],hq);
   helmetPart(geo.cage,mask,head,[1,1,1],hq);
   helmetPart(geo.strap,white,head,[1,1,1],hq);
   helmetPart(geo.sphere,white,hpos(0,-.258,.261),[.10,.042,.047],hq);
   const localBall=j.ball?V(j.ball):at('RHand').add(new T.Vector3(0,.015,.06));
   localBall.axis=V(j.ballAxis||j.basis.ey).normalize().applyQuaternion(rootQ);
   attached.push(localBall.applyMatrix4(rootM));
  }
  batch.flush();return attached;
 }
 return {draw,dispose(){for(const b of batch.groups.values()){scene.remove(b.mesh);b.mesh.dispose();}for(const m of numbers){m.map.dispose();m.dispose();}},profiles};
}
export function createFootball(){
 const group=new T.Group();group.scale.setScalar(.78);const g=new T.SphereGeometry(1,16,10),leather=mat('#8e4526',.93);
 const ball=new T.Mesh(g,leather);ball.scale.set(.128,.128,.235);ball.castShadow=true;group.add(ball);
 for(const z of [-.136,.136]){const stripe=new T.Mesh(new T.TorusGeometry(.104,.009,5,16),white);stripe.position.z=z;group.add(stripe);}
 const seam=new T.Mesh(new T.BoxGeometry(.023,.012,.154),white);seam.position.y=.127;group.add(seam);
 for(let k=0;k<5;k++){const lace=new T.Mesh(new T.BoxGeometry(.068,.014,.014),white);lace.position.set(0,.132,(k-2)*.028);group.add(lace);}
 return group;
}
