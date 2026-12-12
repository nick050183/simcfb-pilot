// The broadcast look: the things around the players that make the picture read as a televised game.
//   turfMaterial   grass with visible blades and patchy wear up close, instead of flat green paint
//   buildCrowd     a seated and standing crowd of people-shaped cards with aisles, instead of coloured boxes
//   createPost     the final picture: gentle highlight glow, a touch of contrast and a soft vignette
//   groundShade    a soft patch of shade under every player so nobody floats on the turf
// Everything is generated here from code and fixed seeds: no downloaded art, and the same frame every time.
import * as T from './vendor/three.module.min.js';

const lcg=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};

// ------------------------------------------------------------------------------------------------ turf
let grass;
function grassTexture(){
 if(grass)return grass;
 const S=512,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d'),rnd=lcg(51907);
 x.fillStyle='#808080';x.fillRect(0,0,S,S);
 // thousands of short blades, light and dark, drawn again across the edges so the tile repeats without a seam
 for(let i=0;i<15000;i++){
  const px=rnd()*S,py=rnd()*S,len=5+rnd()*11,a=-Math.PI/2+(rnd()-.5)*1.5,v=rnd(),shade=v<.5?Math.round(60+v*90):Math.round(140+(v-.5)*170);
  x.strokeStyle=`rgba(${shade},${shade+Math.round((rnd()-.5)*10)},${Math.round(shade*.94)},.5)`;x.lineWidth=.8+rnd()*1.2;
  for(const ox of [-S,0,S])for(const oy of [-S,0,S]){
   if(px+ox<-20||px+ox>S+20||py+oy<-20||py+oy>S+20)continue;
   x.beginPath();x.moveTo(px+ox,py+oy);x.lineTo(px+ox+Math.cos(a)*len,py+oy+Math.sin(a)*len);x.stroke();
  }
 }
 grass=new T.CanvasTexture(c);grass.wrapS=grass.wrapT=T.RepeatWrapping;grass.anisotropy=8;grass.colorSpace=T.NoColorSpace;
 return grass;
}
export function turfMaterial(map){
 const detail=grassTexture(),bump=detail.clone();bump.repeat.set(40,90);bump.needsUpdate=true;
 const m=new T.MeshStandardMaterial({map,roughness:.94,metalness:0,envMapIntensity:.22,bumpMap:bump,bumpScale:1.4});
 m.onBeforeCompile=shader=>{
  shader.uniforms.grassDetail={value:detail};
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform sampler2D grassDetail;')
   .replace('#include <map_fragment>',`#include <map_fragment>
   {
    // blades up close, broad patches from the stands; both average out to no change far away
    vec3 blades=texture2D(grassDetail,vMapUv*vec2(40.,90.)).rgb,patches=texture2D(grassDetail,vMapUv*vec2(3.7,8.3)+.31).rgb;
    diffuseColor.rgb*=mix(vec3(1.),blades*2.,.62)*mix(vec3(1.),patches*2.,.20);
   }`);
 };
 return m;
}

// ------------------------------------------------------------------------------------------------ crowd
function fanSprite(kind){
 const c=document.createElement('canvas');c.width=96;c.height=128;const x=c.getContext('2d');
 const shade=x.createLinearGradient(0,20,0,128);shade.addColorStop(0,'#ffffff');shade.addColorStop(1,'#a9a9a9');
 x.fillStyle=shade;x.strokeStyle=shade;x.lineCap='round';x.lineJoin='round';
 // torso: sloped shoulders into a seated lap
 x.beginPath();x.moveTo(18,128);x.lineTo(20,58);x.quadraticCurveTo(22,38,40,34);x.lineTo(56,34);x.quadraticCurveTo(74,38,76,58);x.lineTo(78,128);x.closePath();x.fill();
 x.lineWidth=15;
 const arm=(pts)=>{x.beginPath();x.moveTo(...pts[0]);for(const p of pts.slice(1))x.lineTo(...p);x.stroke();};
 if(kind===0){arm([[23,48],[15,84],[26,112]]);arm([[73,48],[81,84],[70,112]]);}            // hands in the lap
 if(kind===1){arm([[24,46],[10,22],[14,2]]);arm([[72,46],[86,22],[82,2]]);}                  // both arms up
 if(kind===2){arm([[23,48],[14,82],[26,110]]);arm([[72,46],[88,26],[80,6]]);}                // one arm up
 // a soft shadow line down the middle so the shirt is not a flat patch
 x.globalCompositeOperation='source-atop';x.fillStyle='rgba(0,0,0,.10)';x.fillRect(46,34,4,94);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
}
function headSprite(){
 const c=document.createElement('canvas');c.width=c.height=48;const x=c.getContext('2d');
 x.fillStyle='#ffffff';x.beginPath();x.ellipse(24,26,15,19,0,0,7);x.fill();
 x.globalCompositeOperation='source-atop';x.fillStyle='rgba(0,0,0,.72)';x.beginPath();x.ellipse(24,10,18,12,0,0,7);x.fill();   // hair
 x.fillStyle='rgba(0,0,0,.16)';x.fillRect(0,34,48,14);                                                                          // chin in shade
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;
}
function card(w,h){
 const g=new T.PlaneGeometry(w,h);g.translate(0,h/2,0);
 // light every card as if it leaned back toward the sky, so stands in shade do not go black
 const n=g.attributes.normal;for(let i=0;i<n.count;i++)n.setXYZ(i,0,.82,.57);
 return g;
}
export function buildCrowd(stadium,{ROWS,RISE,RUN}){
 const rnd=lcg(77121);
 const shirts=[['#7a1a28',.24],['#8e2233',.08],['#1b2a44',.17],['#24365a',.06],['#e8e6df',.15],['#2b2b2e',.09],['#6b6f73',.07],['#a88a52',.05],['#3c5a3a',.03],['#8a6a4a',.02],['#b7bfc8',.04]];
 const skin=['#caa07e','#a7734f','#7e5037','#e0b996','#5a3a2a'];
 const pick=()=>{let u=rnd(),acc=0;for(const [c,w] of shirts){acc+=w;if(u<acc)return c;}return shirts[0][0];};
 const seats=[];        // [x, y, z, facing]
 for(const side of [-1,1])for(let r=0;r<ROWS;r++){let n=0;for(let z=-17;z<111;z+=.56,n++){if(n%24<2)continue;seats.push([side*(34+r*RUN),1.0+r*RISE+RISE/2,z,-side*Math.PI/2]);}}
 for(const end of [-1,1]){const z0=end<0?-19:113;for(let r=0;r<ROWS;r++){let n=0;for(let x=-34;x<34;x+=.56,n++){if(n%24<2)continue;seats.push([x,1.0+r*RISE+RISE/2,z0+end*r*RUN,end<0?0:Math.PI]);}}}
 const fans=seats.filter(()=>rnd()<.93).map(s=>{const u=rnd();return {s,kind:u<.70?0:u<.86?2:1,standing:rnd()<.16};});
 const d=new T.Object3D(),c=new T.Color(),made=[];
 for(let kind=0;kind<3;kind++){
  const list=fans.filter(f=>f.kind===kind),mesh=new T.InstancedMesh(card(.56,.74),new T.MeshLambertMaterial({map:fanSprite(kind),alphaTest:.5,side:T.DoubleSide}),list.length);
  list.forEach((f,i)=>{
   const [x,y,z,facing]=f.s,scale=.9+rnd()*.2;f.scale=scale;f.lift=f.standing?.34:0;f.jx=(rnd()-.5)*.10;
   d.position.set(x,y+f.lift,z);d.rotation.set(0,facing+(rnd()-.5)*.3,0);d.scale.set(scale,scale*(f.standing?1.12:1),scale);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
   c.set(pick());c.multiplyScalar(.82+rnd()*.3);mesh.setColorAt(i,c);
  });
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  mesh.frustumCulled=false;stadium.add(mesh);made.push(mesh);
 }
 const heads=new T.InstancedMesh(card(.21,.26),new T.MeshLambertMaterial({map:headSprite(),alphaTest:.5,side:T.DoubleSide}),fans.length);
 fans.forEach((f,i)=>{
  const [x,y,z,facing]=f.s,up=.50*f.scale*(f.standing?1.12:1)+f.lift;
  // a hair in front of the shoulders, toward the field, so the head always draws over the shirt
  d.position.set(x+Math.sin(facing)*.02,y+up,z+Math.cos(facing)*.02);d.rotation.set(0,facing,0);d.scale.setScalar(f.scale);d.updateMatrix();heads.setMatrixAt(i,d.matrix);
  heads.setColorAt(i,c.set(skin[Math.floor(rnd()*skin.length)]));
 });
 heads.instanceMatrix.needsUpdate=true;heads.instanceColor.needsUpdate=true;heads.frustumCulled=false;stadium.add(heads);
 return {fans:fans.length,meshes:[...made,heads]};
}

// ------------------------------------------------------------------------------------------------ the final picture
const VERT='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
export function createPost(renderer){
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));
 quad.frustumCulled=false;scene.add(quad);
 const full=new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4});
 const small=[0,1].map(()=>new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthBuffer:false}));
 const raw=(fragmentShader,uniforms)=>new T.ShaderMaterial({vertexShader:VERT,fragmentShader,uniforms,depthTest:false,depthWrite:false,toneMapped:false});
 // keep only what is brighter than the paper-white of the picture (sunlit helmets, white jerseys, the light banks)
 const bright=raw('uniform sampler2D map;varying vec2 vUv;void main(){vec3 c=texture2D(map,vUv).rgb;float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(1.5,3.4,l),1.);}',{map:{value:null}});
 const blur=raw(`uniform sampler2D map;uniform vec2 step;varying vec2 vUv;void main(){vec3 c=texture2D(map,vUv).rgb*.227;
  c+=(texture2D(map,vUv+step*1.385).rgb+texture2D(map,vUv-step*1.385).rgb)*.316;c+=(texture2D(map,vUv+step*3.231).rgb+texture2D(map,vUv-step*3.231).rgb)*.070;gl_FragColor=vec4(c,1.);}`,{map:{value:null},step:{value:new T.Vector2()}});
 const final=new T.ShaderMaterial({vertexShader:VERT,depthTest:false,depthWrite:false,uniforms:{map:{value:null},glow:{value:null},amount:{value:.38},vignette:{value:.42},saturation:{value:1.06}},
  fragmentShader:`uniform sampler2D map,glow;uniform float amount,vignette,saturation;varying vec2 vUv;
  void main(){
   vec3 c=texture2D(map,vUv).rgb+texture2D(glow,vUv).rgb*amount;
   float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,saturation);
   vec2 q=vUv-.5;c*=1.-vignette*dot(q,q);
   gl_FragColor=vec4(c,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`});
 const size=new T.Vector2();
 function pass(material,target){quad.material=material;renderer.setRenderTarget(target);renderer.render(scene,camera);}
 return {enabled:true,final,render(world,cam){
  renderer.getDrawingBufferSize(size);
  if(full.width!==size.x||full.height!==size.y){full.setSize(size.x,size.y);for(const t of small)t.setSize(Math.max(2,size.x>>2),Math.max(2,size.y>>2));}
  renderer.setRenderTarget(full);renderer.render(world,cam);
  bright.uniforms.map.value=full.texture;pass(bright,small[0]);
  for(const reach of [1,2.2]){
   blur.uniforms.map.value=small[0].texture;blur.uniforms.step.value.set(reach/small[0].width,0);pass(blur,small[1]);
   blur.uniforms.map.value=small[1].texture;blur.uniforms.step.value.set(0,reach/small[0].height);pass(blur,small[0]);
  }
  final.uniforms.map.value=full.texture;final.uniforms.glow.value=small[0].texture;pass(final,null);
 },dispose(){full.dispose();for(const t of small)t.dispose();for(const m of [bright,blur,final])m.dispose();quad.geometry.dispose();}};
}

// ------------------------------------------------------------------------------------------------ shade under the players
export function groundShade(scene,count){
 const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,2,32,32,31);
 g.addColorStop(0,'rgba(0,0,0,1)');g.addColorStop(.55,'rgba(0,0,0,.45)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,64,64);
 const geometry=new T.PlaneGeometry(1,1);geometry.rotateX(-Math.PI/2);
 const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({map:new T.CanvasTexture(c),color:'#0b1a10',transparent:true,opacity:.34,depthWrite:false}),count);
 mesh.frustumCulled=false;mesh.renderOrder=1;scene.add(mesh);
 const d=new T.Object3D();
 return {mesh,
  // (x, z) on the field, how far the body spreads over the turf, and which way it lies
  set(i,x,z,length,width,turn){d.position.set(x,.013,z);d.rotation.set(0,turn,0);d.scale.set(width,1,length);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);},
  done(){mesh.instanceMatrix.needsUpdate=true;},
  dispose(){scene.remove(mesh);mesh.geometry.dispose();mesh.material.map.dispose();mesh.material.dispose();}};
}
