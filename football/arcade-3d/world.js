import * as T from './vendor/three.module.min.js';
import {playerEnvironment} from './lighting.js';
import {turfMaterial,buildCrowd,createPost} from './broadcast.js';
import {mergeGeometries} from './vendor/BufferGeometryUtils.js';
const mat=c=>new T.MeshLambertMaterial({color:c});
function box(scene,w,h,d,x,y,z,m){const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.receiveShadow=true;scene.add(o);return o;}
// A gradient sky: hazy at the horizon, clear blue overhead, with a few flat clouds.
function skyDome(){
 const c=document.createElement('canvas');c.width=64;c.height=512;const g=c.getContext('2d');
 const grad=g.createLinearGradient(0,0,0,512);grad.addColorStop(0,'#5d87b8');grad.addColorStop(.45,'#8fb0d0');grad.addColorStop(.52,'#c9d6df');grad.addColorStop(1,'#c9d6df');
 g.fillStyle=grad;g.fillRect(0,0,64,512);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
 const dome=new T.Mesh(new T.SphereGeometry(210,32,16),new T.MeshBasicMaterial({map:t,side:T.BackSide,fog:false,depthWrite:false}));
 dome.renderOrder=-10;return dome;
}
// THE FIELD'S PICTURE (13 Oct): painted into the one canvas a world keeps for it, again whenever the spot of the goal line
// changes. (It used to be a new 1536 x 3072 picture for every goal-line distance, kept for good: the distance goes in tenths
// of a yard, so nearly every snap made one, 24 MB of graphics memory each, and a phone's 3D view was killed by the end of
// the first quarter.) k scales the pen to the canvas: 1 on the desktop's 1536 wide, as before; 2/3 on the phone's 1024.
function paintField(c,goal){
 const k=c.width/1536,x=c.getContext('2d'),sx=c.width/53.33,sy=c.height/120,at=y=>(goal+10-y)*sy;
 x.fillStyle='#2f5b27';x.fillRect(0,0,c.width,c.height);
 for(let y=goal-100;y<goal;y+=5){x.fillStyle=(Math.round((goal-y)/5)%2)?'#35652c':'#2c5424';x.fillRect(0,at(y+5),c.width,5*sy);}
 x.fillStyle='#6f1a26';x.fillRect(0,0,c.width,10*sy);x.fillStyle='#1b2a44';x.fillRect(0,at(goal-100),c.width,10*sy);
 x.strokeStyle='#eeeee6';x.lineWidth=3*k;x.strokeRect(3*k,3*k,c.width-6*k,c.height-6*k);
 for(let y=goal-100;y<=goal;y+=5){
  x.lineWidth=((y===goal||y===goal-100)?7:2)*k;x.beginPath();x.moveTo(0,at(y));x.lineTo(c.width,at(y));x.stroke();
  const v=Math.min(goal-y,100-(goal-y));if(v%10===0&&v>0){
   x.fillStyle='#ecece4';x.font=`700 ${62*k}px "Arial Narrow", Arial`;x.textAlign='center';x.textBaseline='middle';
   const arrow=(ax,ay,dir)=>{if(v===50)return;x.beginPath();x.moveTo(ax,ay-dir*14*k);x.lineTo(ax-7*k,ay-dir*2*k);x.lineTo(ax+7*k,ay-dir*2*k);x.closePath();x.fill();};
   const toward=(goal-y)<50?1:-1;
   x.save();x.translate(8*sx,at(y));x.rotate(Math.PI/2);x.fillText(String(v)[0],-.9*sx,0);x.fillText(String(v)[1],.9*sx,0);arrow(-2.4*sx,0,toward);x.restore();
   x.save();x.translate(45.33*sx,at(y));x.rotate(-Math.PI/2);x.fillText(String(v)[0],-.9*sx,0);x.fillText(String(v)[1],.9*sx,0);x.restore();
  }
 }
 x.fillStyle='#ecece4';for(let y=goal-99;y<goal;y++){for(const a of [.3,23.58,29.75,52.6])x.fillRect(a*sx,at(y),.45*sx,2*k);}
 x.fillStyle='#ecece4';x.font=`800 ${150*k}px "Arial Narrow", Arial`;x.textAlign='center';x.textBaseline='middle';x.fillText('NAVY',c.width/2,at(goal+5));
 x.save();x.translate(c.width/2,at(goal-105));x.rotate(Math.PI);x.fillText('CRIMSON',0,0);x.restore();

 // Low-contrast, deterministic turf grain plus broad mowing variation.
 // Painted lines remain clean; all detail is generated here, with no downloaded art.
 const pixels=x.getImageData(0,0,c.width,c.height),data=pixels.data;
 let random=91713;
 const col=Array.from({length:c.width},(_,i)=>Math.sin(i/k*.027)*2.5+Math.sin(i/k*.008)*2);
 for(let y=0;y<c.height;y++){
  const row=Math.sin(y/k*.031)*2+Math.sin(y/k*.009)*1.5;
  for(let px=0;px<c.width;px++){
   const k=(y*c.width+px)*4;
   if(data[k+1]<data[k]*1.2||data[k+1]<data[k+2]*1.2)continue;
   random=(Math.imul(random,1664525)+1013904223)>>>0;
   const n=((random>>>24)-128)*.042+col[px]+row;
   data[k]+=n*.70;data[k+1]+=n;data[k+2]+=n*.58;
  }
 }
 x.putImageData(pixels,0,0);
}
// THE END ZONES IN A SCHOOL'S COLOURS (5 Oct). Each end zone can be painted in a team's colour with its name across
// it in big letters, as a stadium paints them, so you can tell whose ground it is: at a home game both carry the home
// school, at a neutral site one each. A painted end zone is a sheet laid on the turf inside the goal line, the end line
// and the sidelines (all three stay visible), shaded as the turf is, and it rides with the field as the spot moves.
// In the field's frame (y up the field, the offence going toward +y): 'ahead' is the end zone past the goal line at
// y = goal (the one the team with the ball is going for; on a kick film, the receiving team's), 'behind' the one past
// y = goal - 100. The letters read upright from the field of play, as real ones do.
//   ez.set({ahead: {name, primary, secondary} | null, behind: ...} | null)       null: the plain end zone
function luminance(css){const c=new T.Color(css);return .2126*c.r+.7152*c.g+.0722*c.b;}     // (linear: three converts)
const contrast=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const ZONE={w:53.33-.34,h:10-.35,goal:.15};        // inside the lines: the sidelines .17, the goal line .15, the end line .20
function endZoneTexture({name='',primary='#6f1a26',secondary='#f2f2ea'}){
 const c=document.createElement('canvas');c.width=2048;c.height=Math.round(2048*ZONE.h/ZONE.w);const x=c.getContext('2d'),W=c.width,H=c.height,yd=W/ZONE.w;
 x.fillStyle=primary;x.fillRect(0,0,W,H);
 // the letters in the second colour if it shows on the first, else white or black; edged in whichever stands off them
 const ink=contrast(secondary,primary)>=1.9?secondary:luminance(primary)>.30?'#151515':'#f4f4ee';
 const edge=luminance(ink)>.40?(luminance(primary)>.30?'#151515':new T.Color(primary).multiplyScalar(.35).getStyle()):'#f4f4ee';
 // a band of the second colour a yard inside the edges
 x.strokeStyle=contrast(secondary,primary)>=1.3?secondary:ink;x.lineWidth=.32*yd;x.strokeRect(.9*yd,.9*yd,W-1.8*yd,H-1.8*yd);
 const text=String(name).toUpperCase().trim();
 if(text){
  const size=H*.60;x.font=`900 ${size}px "Arial Black", "Arial Narrow", Arial, sans-serif`;x.textAlign='center';x.textBaseline='middle';
  // long names are narrowed before they are made shorter, so the letters stay tall from the far end of the field
  const room=W-4.6*yd,wide=x.measureText(text).width,squeeze=Math.min(1,room/wide),narrow=Math.max(.55,squeeze),shrink=squeeze/narrow;
  x.save();x.translate(W/2,H/2+size*.04);x.scale(narrow*shrink,shrink);
  x.lineJoin='round';x.lineWidth=size*.10;x.strokeStyle=edge;x.strokeText(text,0,0);x.fillStyle=ink;x.fillText(text,0,0);
  x.restore();
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t;
}
function createEndZones(field){
 const made={},cache=new Map();
 // the turf's own material, its grass laid out for one twelfth of the field's length (turfMaterial sizes it for 120 yards)
 function sheet(where){
  const m=turfMaterial(null),base=m.onBeforeCompile,k=ZONE.h/120;
  m.bumpMap.repeat.set(40,90*k);m.bumpMap.needsUpdate=true;
  m.onBeforeCompile=(s,r)=>{base(s,r);s.fragmentShader=s.fragmentShader.replace('vec2(40.,90.)',`vec2(40.,${(90*k).toFixed(3)})`).replace('vec2(3.7,8.3)',`vec2(3.7,${(8.3*k).toFixed(3)})`);};
  m.customProgramCacheKey=()=>'end-zone-turf';m.polygonOffset=true;m.polygonOffsetFactor=-2;m.polygonOffsetUnits=-2;
  const o=new T.Mesh(new T.PlaneGeometry(ZONE.w,ZONE.h),m);o.receiveShadow=true;o.visible=false;
  // (the field's own frame: +y is up the field, +z is up off the turf; the far end zone runs from 50 to 60)
  const mid=50+ZONE.goal+ZONE.h/2;o.position.set(0,where==='ahead'?mid:-mid,.012);if(where==='behind')o.rotation.z=Math.PI;
  field.add(o);return o;
 }
 function set(spec){
  for(const where of ['ahead','behind']){
   const team=spec&&spec[where];
   if(!team){if(made[where])made[where].visible=false;continue;}
   const key=[team.name,team.primary,team.secondary].join('|');
   if(!cache.has(key)){if(cache.size>=6){const [k,t]=cache.entries().next().value;t.dispose();cache.delete(k);}cache.set(key,endZoneTexture(team));}
   const o=made[where]||=sheet(where);o.material.map=cache.get(key);o.material.needsUpdate=true;o.visible=true;
  }
 }
 function dispose(){
  for(const t of cache.values())t.dispose();cache.clear();
  for(const o of Object.values(made)){o.material.bumpMap?.dispose();o.material.dispose();o.geometry.dispose();}
 }
 return {set,dispose};
}
// THE RENDERER'S HOOKS (13 Oct). three.js hangs a 'dispose' listener from the renderer on every texture, geometry and
// material it draws. On the things shared from one game to the next (the kit's and the turf's cached pictures, the players'
// model) those listeners kept every finished game's renderer, its WebGL context and all its graphics memory, alive for as
// long as the page was open. Each world notes the hooks its renderer adds while it draws, and takes them off in dispose().
let hooking=null;
{
 const P=T.EventDispatcher.prototype,add=P.addEventListener;
 if(!add.worldHooks){
  const noted=function(type,fn){if(hooking&&type==='dispose')hooking.push([new WeakRef(this),fn]);return add.call(this,type,fn);};
  noted.worldHooks=true;P.addEventListener=noted;
 }
}
// The phone profile (5 Oct, play.html: createWorld(canvas, {mobile:true, frameMs:33})): no copy of every frame kept
// for screenshots (a tile GPU pays for it on every frame), no shadow map (the soft shade under each player stays), no
// glow pass, the stadium's few hundred boxes merged into a handful of meshes, and the picture-quality watcher told
// the frame time it is aiming at (a page held to 30 a second is not 'slow'). Without the options nothing changes.
export function createWorld(canvas,{mobile=false,frameMs=null,ratio=null}={}){
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:mobile?'default':'high-performance',preserveDrawingBuffer:!mobile});
 const hooks=[],draw=renderer.render.bind(renderer);
 renderer.render=(s,c)=>{
  const was=hooking;hooking=hooks;try{draw(s,c);}finally{hooking=was;}
  // (a material or a picture already let go has no hook left to take off)
  if(hooks.length>4000){const keep=hooks.filter(([r,fn])=>{const o=r.deref();return !!o&&o.hasEventListener('dispose',fn);});hooks.length=0;hooks.push(...keep);}
 };
 // (a lost context: three.js asks for it back, and nothing is drawn until the page builds a new field - live-field.js)
 let lost=false,disposed=false;canvas.addEventListener('webglcontextlost',()=>{lost=true;});
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.25));renderer.shadowMap.enabled=!mobile;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;
 const scene=new T.Scene(),environment=playerEnvironment(renderer);scene.environment=environment.texture;scene.background=new T.Color('#b9cad8');scene.fog=new T.Fog('#c3d0da',110,260);scene.add(skyDome());
 const camera=new T.PerspectiveCamera(37,1,.1,230);scene.add(new T.HemisphereLight('#cfe0f2','#34452a',.55));
 const key=new T.DirectionalLight('#fff0d8',4.6);key.position.set(-24,34,20);key.castShadow=!mobile;key.shadow.mapSize.set(mobile?1024:4096,mobile?1024:4096);key.shadow.camera.left=-23;key.shadow.camera.right=23;key.shadow.camera.top=23;key.shadow.camera.bottom=-23;key.shadow.camera.near=1;key.shadow.camera.far=90;key.shadow.bias=-.0004;key.shadow.normalBias=.025;key.shadow.radius=2;scene.add(key,key.target);
 const fill=new T.DirectionalLight('#b9d2ec',.35);fill.position.set(20,12,-20);scene.add(fill);
 // a cool back light from the far side picks the players' edges out of the turf, the way stadium light does on TV
 const rim=new T.DirectionalLight('#d5e6ff',.9);rim.position.set(22,15,-30);scene.add(rim);
 const post=createPost(renderer);
 const ground=new T.Mesh(new T.PlaneGeometry(400,400),mat('#95bba2'));ground.rotation.x=-Math.PI/2;ground.position.y=-.84;ground.receiveShadow=true;scene.add(ground);
 const stadium=new T.Group();scene.add(stadium);
 // (the phone's picture is 1024 x 2048: 10.7 MB of graphics memory instead of 24)
 const fieldCanvas=document.createElement('canvas');fieldCanvas.width=mobile?1024:1536;fieldCanvas.height=mobile?2048:3072;
 const fieldMap=new T.CanvasTexture(fieldCanvas);fieldMap.colorSpace=T.SRGBColorSpace;fieldMap.anisotropy=8;
 let painted=null;const paintStats={count:0,ms:0,last:0};
 function paintGoal(n){
  if(painted===n)return;
  const t0=performance.now();paintField(fieldCanvas,n);painted=n;fieldMap.needsUpdate=true;
  paintStats.last=performance.now()-t0;paintStats.ms+=paintStats.last;paintStats.count++;
 }
 paintGoal(3);
 const field=new T.Mesh(new T.PlaneGeometry(53.33,120),turfMaterial(fieldMap));field.rotation.x=-Math.PI/2;field.receiveShadow=true;stadium.add(field);
 // ---------------------------------------------------------------- the stadium
 // A concrete bowl, a full crowd, press box, light towers and a scoreboard: a college stadium, not a toy box.
 const smat=(c,r=.9)=>new T.MeshStandardMaterial({color:c,roughness:r,metalness:0});
 box(stadium,76,.7,156,0,-.4,47,smat('#284d21'));                           // turf apron around the field
 const paint=smat('#e7e7df',.8);
 for(const side of [-1,1])box(stadium,1.8,.02,121.8,side*27.6,.012,47,paint); // the 6-foot sideline border
 for(const end of [-1,1])box(stadium,57,.02,1.8,0,.012,end<0?-13.9:107.9,paint);
 const wall=smat('#1b2230'),padWall=smat('#6f1a26',.7),concreteA=smat('#8b8e8f'),concreteB=smat('#7c7f81'),metal=smat('#aeb3b6',.5),glass=new T.MeshStandardMaterial({color:'#1e2a36',roughness:.15,metalness:.4});
 const ROWS=24,RISE=.46,RUN=.86;
 for(const side of [-1,1]){
  box(stadium,.35,1.25,136,side*33.2,.55,47,padWall);                      // padded front wall
  for(let r=0;r<ROWS;r++)box(stadium,RUN,RISE,138,side*(34+r*RUN),1.0+r*RISE,47,r%2?concreteA:concreteB);
  box(stadium,.5,2.2,138,side*(34+ROWS*RUN+.3),1.0+ROWS*RISE+.8,47,wall);  // back wall
 }
 for(const end of [-1,1]){
  const z0=end<0?-19:113;
  box(stadium,72,1.25,.35,0,.55,z0-end*.8,padWall);
  for(let r=0;r<ROWS;r++)box(stadium,86,RISE,RUN,0,1.0+r*RISE,z0+end*r*RUN,r%2?concreteA:concreteB);
 }
 // The crowd: people-shaped cards in mixed clothes, heavy on the two teams' colours, with aisles between sections.
 const crowd=buildCrowd(stadium,{ROWS,RISE,RUN});
 // Press box above the home side, and four light towers.
 {
  const px=34+ROWS*RUN+3.2,py=1.0+ROWS*RISE+3.2;
  box(stadium,5,5,60,px,py,47,wall);
  const win=new T.Mesh(new T.BoxGeometry(.2,1.8,58),glass);win.position.set(px-2.55,py+.6,47);stadium.add(win);
  box(stadium,6,.4,62,px,py+2.7,47,metal);
  for(const [x,z] of [[-50,-24],[50,-24],[-50,118],[50,118]]){
   const pole=new T.Mesh(new T.CylinderGeometry(.35,.6,34,10),metal);pole.position.set(x,17,z);stadium.add(pole);
   const bank=new T.Mesh(new T.BoxGeometry(8,4.5,.8),new T.MeshStandardMaterial({color:'#dfe4e8',emissive:'#fffbe8',emissiveIntensity:.35,roughness:.4}));
   bank.position.set(x*.97,34.5,z);bank.lookAt(0,0,47);stadium.add(bank);
  }
 }
 // Scoreboard behind the south end zone.
 {
  const c=document.createElement('canvas');c.width=1024;c.height=384;const g=c.getContext('2d');
  g.fillStyle='#0f141c';g.fillRect(0,0,1024,384);
  g.fillStyle='#7a1a28';g.fillRect(40,70,440,120);g.fillStyle='#1b2a44';g.fillRect(544,70,440,120);
  g.fillStyle='#f2f2ea';g.font='800 72px "Arial Narrow", Arial';g.textAlign='center';g.textBaseline='middle';g.fillText('CRIMSON',260,130);g.fillText('NAVY',764,130);
  g.fillStyle='#d8b56a';g.font='700 40px Arial';g.fillText('1ST  15:00',512,285);
  const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;
  const frame=new T.Mesh(new T.BoxGeometry(24,9.5,.8),wall);frame.position.set(0,22,-44);stadium.add(frame);
  const face=new T.Mesh(new T.PlaneGeometry(23,8.6),new T.MeshBasicMaterial({map:t,toneMapped:false}));face.position.set(0,22,-43.55);stadium.add(face);
  for(const x of [-8,8]){const leg=new T.Mesh(new T.BoxGeometry(.8,18,.8),metal);leg.position.set(x,9,-44);stadium.add(leg);}
 }
 // Benches, sideline equipment and pylons.
 const red=smat('#7a1a28'),blue=smat('#1b2a44'),orange=smat('#f06a28',.6);
 for(const side of [-1,1]){
  for(const z of [17,31,45,59,73]){
   box(stadium,.85,.14,5.6,side*30.6,.65,z,metal);
   for(const dz of [-2.2,2.2])box(stadium,.12,.55,.16,side*30.6,.31,z+dz,metal);
  }
  box(stadium,.5,.9,1.1,side*29.6,.45,40,side<0?red:blue);
  for(const z of [-3,-13,97,107]){
   box(stadium,.15,.39,.15,side*26.56,.20,z,orange);
  }
 }

 const los=new T.Mesh(new T.PlaneGeometry(53.33,.075),new T.MeshBasicMaterial({color:'#5ad8ed',transparent:true,opacity:.72,depthWrite:false}));los.rotation.x=-Math.PI/2;los.position.y=.017;scene.add(los);
 const firstDown=los.clone();firstDown.material=new T.MeshBasicMaterial({color:'#f9d66f',transparent:true,opacity:.82,depthWrite:false});firstDown.position.y=.020;firstDown.visible=false;scene.add(firstDown);
 const posts=new T.Group(),yellow=mat('#ffda5b');stadium.add(posts);
 function bar(a,b,r){const start=new T.Vector3(...a),end=new T.Vector3(...b),d=end.clone().sub(start),o=new T.Mesh(new T.CylinderGeometry(r,r,d.length(),8),yellow);o.position.copy(start.add(end).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());o.castShadow=true;posts.add(o);}
 bar([0,0,0],[0,3.5,0],.075);
 const postPad=new T.Mesh(new T.CylinderGeometry(.23,.25,1.9,12),mat('#173d59'));postPad.position.y=.95;posts.add(postPad);bar([-3,3.5,0],[3,3.5,0],.075);for(const x of [-3,3])bar([x,3.5,0],[x,8,0],.07);
 // (goal posts at both ends, 5 Oct: there were only the far ones, and a field goal, which the kick films draw going
 // toward the near end zone, flew at nothing)
 const backPosts=posts.clone();stadium.add(backPosts);
 let goal=3;
 function setGoal(n){stadium.position.x=0;los.position.x=0;firstDown.visible=false;goal=n;paintGoal(n);field.position.z=50-n;stadium.children.filter(o=>o!==field&&o!==posts&&o!==backPosts).forEach(o=>{if(o.userData.baseZ===undefined)o.userData.baseZ=o.position.z;o.position.z=o.userData.baseZ+3-n;});posts.position.set(0,0,-n-10);backPosts.position.set(0,0,110-n);}
 const endZones=createEndZones(field);
 function setMatchSpot(n,originX,distance){setGoal(n);stadium.position.x=26.665-originX;los.position.x=stadium.position.x;firstDown.position.x=stadium.position.x;firstDown.position.z=-Math.min(distance,n);firstDown.visible=distance<n-.05;}
 setGoal(3);
 // (the phone profile: every plain box of the stadium that shares a material becomes one mesh)
 if(mobile){
  const groups=new Map();stadium.updateMatrixWorld(true);
  for(const o of [...stadium.children])if(o.isMesh&&!o.isInstancedMesh&&o!==field&&o.geometry.index&&!o.children.length){
   const g=o.geometry.clone();o.updateMatrix();g.applyMatrix4(o.matrix);for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);
   if(!groups.has(o.material))groups.set(o.material,[]);groups.get(o.material).push(g);stadium.remove(o);
  }
  for(const [m,list] of groups){const g=mergeGeometries(list,false);if(!g)continue;const merged=new T.Mesh(g,m);merged.receiveShadow=false;merged.matrixAutoUpdate=true;stadium.add(merged);}
 }
 const halo=new T.Mesh(new T.RingGeometry(.45,.55,40),new T.MeshBasicMaterial({color:'#fff277',side:T.DoubleSide,transparent:true,opacity:.96,depthWrite:false}));halo.rotation.x=-Math.PI/2;halo.position.y=.022;scene.add(halo);
 const arrow=new T.Mesh(new T.ConeGeometry(.12,.24,3),new T.MeshBasicMaterial({color:'#fff179',depthTest:false,depthWrite:false}));arrow.rotation.x=Math.PI;arrow.renderOrder=30;scene.add(arrow);
 const ballShadow=new T.Mesh(new T.CircleGeometry(.20,16),new T.MeshBasicMaterial({color:'#243c35',transparent:true,opacity:.22,depthWrite:false}));ballShadow.rotation.x=-Math.PI/2;ballShadow.position.y=.03;scene.add(ballShadow);
 const resize=()=>{if(disposed)return;const r=canvas.parentElement.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();};
 const sizer=new ResizeObserver(resize);sizer.observe(canvas.parentElement);resize();
 // Picture quality. The viewer watches its own frame times while a play is running; if the picture is not
 // keeping up it gives up resolution and the glow pass, in steps, rather than stutter. It never steps back up on
 // its own (that would flicker); reload, or force a level with ?quality=0..3 in the address (0 is the sharpest).
 // The last level is for a browser that is not using the graphics card at all (it draws in software): quarter
 // resolution, no shadows, no crowd. It is ugly on purpose; the real fix is to turn graphics acceleration on.
 const QUALITY=mobile?[{ratio:ratio||1.25,post:false},{ratio:1,post:false},{ratio:.85,post:false},{ratio:.7,post:false},{ratio:.5,post:false,bare:true}]:[{ratio:1.25,post:true},{ratio:1,post:true},{ratio:.8,post:false},{ratio:.65,post:false},{ratio:.5,post:false,bare:true}];
 const forced=new URLSearchParams(location.search).get('quality');
 const card=(()=>{const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');return info?String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)):'';})();
 const software=/Basic Render|SwiftShader|llvmpipe|Software/i.test(card);
 let quality=forced!==null&&QUALITY[+forced]?+forced:software?QUALITY.length-1:0,paceMs=16,paceLast=0,paceSince=performance.now();const paceSlow=[];
 function applyQuality(){
  const q=QUALITY[quality];renderer.setPixelRatio(Math.min(devicePixelRatio,q.ratio));post.enabled=q.post;
  renderer.shadowMap.enabled=!q.bare&&!mobile;crowd.meshes.forEach(m=>{m.visible=!q.bare;});
  resize();
 }
 applyQuality();
 function watchPace(){
  const now=performance.now(),dt=now-paceLast;paceLast=now;
  if(dt<4||dt>1500)return;                                 // scrubbing, a hidden tab, or a pause: not a measure of speed
  paceMs+=(Math.min(dt,200)-paceMs)*.04;
  // Step down only when most recent frames are late, not for a few hitches while a play loads.
  paceSlow.push(dt>(frameMs?frameMs*1.3:21.5)?1:0);if(paceSlow.length>90)paceSlow.shift();
  if(now-paceSince<4000||paceSlow.length<45)return;
  if(paceSlow.reduce((a,b)=>a+b,0)>paceSlow.length*.6&&forced===null&&quality<QUALITY.length-2){quality++;paceSlow.length=0;paceSince=now;applyQuality();}
 }
 let zoomW=0,zoomTarget=0,azimuth=.20,elevation=.62,distance=37,focus=new T.Vector3(0,.3,1),mode='broadcast',lab=false;
 // The camera you set is yours: zoom and orbit are remembered per view (and across reloads) and a new play never resets them.
 let views={};try{views=JSON.parse(localStorage.getItem('astra-camera-views')||'{}');}catch{}
 const viewKey=()=>mode+(lab?':lab':':field');
 function saveView(){views[viewKey()]={azimuth,elevation,distance};try{localStorage.setItem('astra-camera-views',JSON.stringify(views));}catch{}}
 let cameraSet=false;
 function setCamera(m,isLab=false,{reset=false}={}){
  if(cameraSet&&!reset&&mode===m&&lab===isLab)return;
  cameraSet=true;mode=m;lab=isLab;
  azimuth=m==='sideline'?1.25:m==='endzone'?0:.20;elevation=m==='sideline'?.38:.62;distance=isLab?(m==='wide'?22:11.8):(m==='wide'?69:m==='follow'?27:m==='close'?10.5:37);if(m==='close')elevation=.40;
  const kept=views[viewKey()];
  if(reset){delete views[viewKey()];try{localStorage.setItem('astra-camera-views',JSON.stringify(views));}catch{}}
  else if(kept)({azimuth,elevation,distance}=kept);
 }
 function cameraFrame(s){
  let target=new T.Vector3(0,.35,lab?-.2:1);
  if(mode==='follow'||mode==='close')target.set(s.camera[0],.6,-s.camera[1]);
  if(!lab&&mode!=='follow'&&mode!=='close'){target.x=s.camera[0]*.42;target.z=-Math.max(-1,s.camera[1]-5);}
  if(lab&&s.players.length===2){target.x=(s.players[0].x+s.players[1].x)*.5;target.z=-(s.players[0].y+s.players[1].y)*.5;}
  if(mode==='wide')target.z=-(goal/2-4);
  focus.copy(target);
  zoomW+=(zoomTarget-zoomW)*.10;const dist=distance*(1-.36*zoomW),el=elevation-.11*zoomW,ce=Math.cos(el);camera.position.copy(focus).add(new T.Vector3(Math.sin(azimuth)*dist*ce,Math.sin(el)*dist,Math.cos(azimuth)*dist*ce));camera.lookAt(focus);
  key.position.copy(focus).add(new T.Vector3(-18,30,16));key.target.position.copy(focus);
 }
 let drag=null;canvas.addEventListener('pointerdown',e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId);});
 canvas.addEventListener('pointermove',e=>{if(!drag)return;azimuth-=(e.clientX-drag[0])*.008;elevation=Math.max(.17,Math.min(1.3,elevation+(e.clientY-drag[1])*.005));drag=[e.clientX,e.clientY];});
 canvas.addEventListener('pointerup',()=>{if(drag)saveView();drag=null;});canvas.addEventListener('pointercancel',()=>drag=null);
 canvas.addEventListener('wheel',e=>{e.preventDefault();distance=Math.max(3.2,Math.min(95,distance*Math.exp(e.deltaY*.001)));saveView();},{passive:false});
 // THE END OF A WORLD (13 Oct): when the page is done with it (a game screen closing, or a lost context being replaced),
 // its pictures and its renderer are let go and the context is given back at once, not whenever the page is closed.
 function dispose(){
  if(disposed)return;disposed=true;
  sizer.disconnect();
  fieldMap.dispose();endZones.dispose();environment.dispose();post.dispose();
  renderer.dispose();
  if(!renderer.getContext().isContextLost())renderer.forceContextLoss();
  for(const [r,fn] of hooks)r.deref()?.removeEventListener('dispose',fn);
  hooks.length=0;
 }
 return {scene,camera,renderer,halo,arrow,ballShadow,setGoal,setMatchSpot,setEndZones:endZones.set,setCamera,cameraFrame,setAction(w){zoomTarget=w;},post,card,software,pace:()=>({quality,frameMs:+paceMs.toFixed(1)}),paintStats,dispose,
  get lost(){return lost||disposed||renderer.getContext().isContextLost();},
  render(){if(lost||disposed)return;watchPace();if(post.enabled)post.render(scene,camera);else renderer.render(scene,camera);},setShadows(on){renderer.shadowMap.enabled=on;},resetFocus(){focus.set(0,.35,lab?-.2:1);}};
}
