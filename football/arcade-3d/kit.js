import * as T from './vendor/three.module.min.js';
import {drawJerseyNumber} from './jersey-numbers.js';
// Broadcast-realistic kits: deep, slightly desaturated team colours, no arcade lettering,
// real trim (sleeve stripes, shoulder numbers, pant stripes) and a little wear from the turf.
const palettes={
 offense:{jersey:'#8a1c2c',panel:'#7c1826',pants:'#e8e4d8',helmet:'#e9e6de',mask:'#8e949b',accent:'#8a1c2c',equipment:'#ebe8e0',cleat:'#18181c',sock:'#8a1c2c',number:'#f4f0e6',outline:'#141414',stripe:'#8a1c2c',logo:'#8a1c2c'},
 defense:{jersey:'#efefea',panel:'#e3e4df',pants:'#1b2a44',helmet:'#1b2a44',mask:'#c7ccd2',accent:'#1b2a44',equipment:'#efeee8',cleat:'#18181c',sock:'#1b2a44',number:'#1b2a44',outline:'#b08a45',stripe:'#b08a45',logo:'#efefea'}
};
// TEAM KITS (5 Oct, SimCFB): a page can dress each side in a team's colours with setTeamKits({offense, defense}),
// each {primary, secondary, home, mark}, or go back to the kits above with setTeamKits(null). The home team wears its
// colour; the visitors wear white with their colour as the trim, so the two sides always read apart. mark is the
// helmet and chest letter. kitVersion changes on every call, so a field knows to rebuild its players.
const DEFAULT_KITS={offense:palettes.offense,defense:palettes.defense};
export let kitVersion=0;
export function setTeamKits(kits){
 for(const side of ['offense','defense'])palettes[side]=kits&&kits[side]?teamKit(kits[side]):DEFAULT_KITS[side];
 kitVersion++;
}
const luma=hex=>{const [r,g,b]=bytes(hex);return (.299*r+.587*g+.114*b)/255;};
function teamKit({primary,secondary,home,mark}){
 const p=primary,s=secondary||'#efefea',ink=luma(p)>.6?'#141414':'#f4f0e6';
 const trim=luma(s)>.85||Math.abs(luma(s)-luma(p))<.12?ink:s;
 const kit=home
  ?{jersey:p,panel:tint(p,.9),pants:luma(s)>.55?s:'#e8e4d8',helmet:p,mask:'#8e949b',accent:p,equipment:'#ebe8e0',cleat:'#18181c',sock:p,number:ink,outline:'#141414',stripe:trim,logo:trim}
  :{jersey:'#efefea',panel:'#e3e4df',pants:p,helmet:p,mask:'#c7ccd2',accent:p,equipment:'#efeee8',cleat:'#18181c',sock:p,number:p,outline:luma(s)>.85?'#141414':s,stripe:p,logo:ink};
 return {...kit,mark:mark||null,key:'|'+[p,s,home?1:0,mark||''].join('|')};
}
// (the cached helmet and pants pictures are per kit, so two teams' kits never mix)
const kitKey=team=>team+(palettes[team].key||'');
// Natural skin tones; the shader adds a soft warm sheen so it does not read as plastic.
const skins=['#c99b7a','#a6724f','#7e5037','#553628'];
let fabric;
const helmetMaps={},pantsMaps={};
export async function preloadKit(){
 const loader=new T.TextureLoader();
 const [normal,roughness]=await Promise.all(['normal','roughness'].map(n=>loader.loadAsync(new URL(`./assets/materials/terlenka-${n}-1k.jpg`,import.meta.url).href)));
 for(const t of [normal,roughness]){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(6,9);t.flipY=false;t.anisotropy=8;}
 fabric={normal,roughness};
}
function canvasTexture(c){const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.anisotropy=8;return t;}
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
// Grass and dirt smudges: faint, irregular, mostly low on the body. Deterministic per player.
function wear(x,w,h,seed,{from=.45,count=9,alpha=.10}={}){
 const r=rng(seed);
 for(let i=0;i<count;i++){
  const cx=r()*w,cy=h*(from+r()*(1-from)),rx=6+r()*26,ry=3+r()*12;
  x.fillStyle=r()<.55?`rgba(70,95,45,${alpha*(.4+r())})`:`rgba(95,75,55,${alpha*(.4+r())})`;
  x.beginPath();x.ellipse(cx,cy,rx,ry,r()*Math.PI,0,Math.PI*2);x.fill();
 }
}
// Mesh fabric: a fine, low-contrast perforation over the body panels.
function mesh(x,x0,y0,w,h,alpha){
 x.fillStyle=`rgba(0,0,0,${alpha})`;
 for(let y=y0;y<y0+h;y+=6)for(let xx=x0+((y/6)%2)*3;xx<x0+w;xx+=6)x.fillRect(xx,y,1.4,1.4);
}
function logo(x,cx,cy,size,team){
 const kit=palettes[team];x.save();x.translate(cx,cy);x.scale(size/100,size/100);
 if(kit.mark){
  // a team kit: the school's letter, block type with a keyline
  x.font='900 86px "Arial Black", Impact, sans-serif';x.textAlign='center';x.textBaseline='middle';x.lineJoin='round';
  x.lineWidth=12;x.strokeStyle=kit.outline;x.strokeText(kit.mark,0,5);x.fillStyle=kit.logo;x.fillText(kit.mark,0,5);
 }else if(team==='offense'){
  // a heavy block C with a thin dark keyline
  x.lineWidth=24;x.lineCap='butt';x.strokeStyle=kit.outline;x.beginPath();x.arc(0,0,33,.62,Math.PI*2-.62);x.stroke();
  x.lineWidth=17;x.strokeStyle=kit.logo;x.beginPath();x.arc(0,0,33,.66,Math.PI*2-.66);x.stroke();
 }else{
  // a five-point star with a gold keyline
  x.beginPath();for(let k=0;k<10;k++){const a=-Math.PI/2+k*Math.PI/5,r=k%2?19:46;x.lineTo(Math.cos(a)*r,Math.sin(a)*r);}x.closePath();
  x.lineWidth=7;x.strokeStyle=kit.outline;x.stroke();x.fillStyle=kit.logo;x.fill();
 }
 x.restore();
}
function uniformTexture(number,team){
 const kit=palettes[team],c=document.createElement('canvas');c.width=512;c.height=1024;const x=c.getContext('2d');
 x.fillStyle=kit.jersey;x.fillRect(0,0,512,1024);
 for(let side=0;side<2;side++){
  const left=side*256,cx=left+128;
  // quiet side panels of the same colour in a different knit
  x.fillStyle=kit.panel;
  for(const flip of [false,true]){x.save();x.translate(flip?left+256:left,0);x.scale(flip?-1:1,1);x.beginPath();x.moveTo(0,200);x.lineTo(26,250);x.lineTo(22,500);x.lineTo(30,758);x.lineTo(0,758);x.closePath();x.fill();x.restore();}
  mesh(x,left,200,26,560,.05);mesh(x,left+230,200,26,560,.05);
  drawJerseyNumber(x,number,cx,side?210:232,side?150:132,side?420:382,{fill:kit.number,outline:kit.outline,trim:null});
  if(!side)logo(x,left+128,150,20,team);
 }
 // sleeves: two stripes and a shoulder number
 x.fillStyle=kit.jersey;x.fillRect(0,779,512,245);
 for(const [y,h] of [[930,12],[952,12]]){x.fillStyle=team==='offense'?'#f1ede3':kit.stripe;x.fillRect(0,y,512,h);}
 for(const u of [.25,.75])drawJerseyNumber(x,number,u*512,812,40,78,{fill:kit.number,outline:kit.outline});
 wear(x,512,758,number*977+(team==='offense'?1:2),{from:.55,count:10,alpha:.08});
 return canvasTexture(c);
}
function uniformRoughness(number){
 const c=document.createElement('canvas');c.width=512;c.height=1024;const x=c.getContext('2d');
 x.fillStyle='#d8d8d8';x.fillRect(0,0,512,1024);
 // tackle twill numbers are smoother and shinier than the mesh around them
 for(let side=0;side<2;side++)drawJerseyNumber(x,number,side*256+128,side?210:232,side?150:132,side?420:382,{fill:'#8a8a8a'});
 const t=canvasTexture(c);t.colorSpace=T.NoColorSpace;return t;
}
function helmetTexture(team){
 const kit=palettes[team],c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d');x.fillStyle=kit.helmet;x.fillRect(0,0,1024,512);
 // side decals only; the centre stripe is real geometry
 for(const cx of [256,768])logo(x,cx,318,team==='offense'?112:120,team);
 return canvasTexture(c);
}
function pantsTexture(team){
 const kit=palettes[team],c=document.createElement('canvas');c.width=256;c.height=512;const x=c.getContext('2d');
 x.fillStyle=kit.pants;x.fillRect(0,0,256,512);
 // a pair of narrow side stripes
 const s1=team==='offense'?kit.jersey:kit.stripe,s2=team==='offense'?kit.outline:'#efefea';
 x.fillStyle=s1;x.fillRect(114,0,10,512);x.fillRect(132,0,10,512);x.fillStyle=s2;x.fillRect(124,0,8,512);
 x.strokeStyle='rgba(0,0,0,.07)';x.lineWidth=2;
 for(const cx of [64,192]){x.beginPath();x.roundRect(cx-24,330,48,120,20);x.stroke();}
 wear(x,256,512,team==='offense'?31:47,{from:.35,count:14,alpha:team==='offense'?.13:.06});
 return canvasTexture(c);
}
export function materialsFor(team,appearance,number){
 const kit=palettes[team],mats={};
 for(const name of ['jersey','pants','skin','helmet','mask','accent','equipment','cleat','sock']){
  const props={color:name==='skin'?skins[appearance.skin]:kit[name],roughness:name==='mask'?.38:name==='cleat'?.42:.80,vertexColors:true};
  mats[name]=name==='helmet'?new T.MeshPhysicalMaterial({...props,roughness:team==='defense'?.34:.26,metalness:team==='defense'?.30:0,clearcoat:1,clearcoatRoughness:.07,envMapIntensity:1.1})
   :['jersey','pants'].includes(name)?new T.MeshPhysicalMaterial({...props,roughness:.84,sheen:.25,sheenColor:'#ffffff',sheenRoughness:.6,envMapIntensity:.30})
   :name==='skin'?new T.MeshPhysicalMaterial({...props,roughness:.55,sheen:.35,sheenColor:'#ffb49a',sheenRoughness:.45,envMapIntensity:.35})
   :new T.MeshStandardMaterial({...props,envMapIntensity:.45});
 }
 mats.jersey.color.set('#fff');mats.jersey.map=uniformTexture(number,team);mats.jersey.normalMap=fabric.normal;mats.jersey.normalScale.set(.30,.30);mats.jersey.roughnessMap=uniformRoughness(number);
 mats.helmet.color.set('#fff');mats.helmet.map=helmetMaps[kitKey(team)]??=helmetTexture(team);
 mats.pants.color.set('#fff');mats.pants.map=pantsMaps[kitKey(team)]??=pantsTexture(team);mats.pants.normalMap=fabric.normal;mats.pants.normalScale.set(.22,.22);mats.pants.roughnessMap=fabric.roughness;mats.pants.roughness=.78;mats.pants.sheen=.35;
 mats.mask.metalness=.55;mats.mask.roughness=.36;mats.mask.envMapIntensity=.9;
 mats.equipment.roughness=.62;mats.accent.roughness=.55;mats.cleat.metalness=.05;
 mats.sock.normalMap=fabric.normal;mats.sock.normalScale.set(.25,.25);mats.sock.roughness=.9;
 return mats;
}

// ------------------------------------------------------------------------------------------------ the pro athlete
// Texture layouts match art/build-athlete-pro.py:
//   jersey 1024x1024: front panel (left half, top 70%), back panel (right half, top 70%), then along the bottom
//   the two sleeve bands (left quarter, second quarter) and the two shoulder tops (third and fourth quarters).
//   pants  512x512: one leg unrolled, the outside seam down the middle.   helmet 1024x512: left side, right side.
const proHelmets={},proPants={};
let proFabric;
function fabricCopy(repeatX,repeatY){
 const n=fabric.normal.clone();n.repeat.set(repeatX,repeatY);n.needsUpdate=true;return n;
}
function proJersey(number,team){
 const kit=palettes[team],c=document.createElement('canvas');c.width=1024;c.height=1024;const x=c.getContext('2d');
 x.fillStyle=kit.jersey;x.fillRect(0,0,1024,1024);
 const H=717;
 for(let side=0;side<2;side++){
  const left=side*512;
  // side panels in a second knit, under the arms and down the ribs
  x.fillStyle=kit.panel;
  for(const edge of [0,1]){x.save();x.translate(edge?left+512:left,0);x.scale(edge?-1:1,1);x.beginPath();x.moveTo(0,250);x.lineTo(46,300);x.lineTo(38,500);x.lineTo(52,H);x.lineTo(0,H);x.closePath();x.fill();x.restore();}
  mesh(x,left,250,44,H-250,.05);mesh(x,left+468,250,44,H-250,.05);
  if(side===0){
   // front: the school name over an 8 inch number
   x.fillStyle=kit.number;x.font='800 30px "Arial Narrow", Arial';x.textAlign='center';x.textBaseline='middle';
   x.save();x.translate(left+256,158);x.scale(1,1.25);x.fillText(team==='offense'?'CRIMSON':'NAVY',0,0);x.restore();
   drawJerseyNumber(x,number,left+256,192,150,200,{fill:kit.number,outline:kit.outline});
  }else drawJerseyNumber(x,number,left+256,188,196,268,{fill:kit.number,outline:kit.outline});
 }
 // sleeve bands: two stripes above the cuff
 for(const [y,h] of [[922,16],[950,16]]){x.fillStyle=team==='offense'?'#f1ede3':kit.stripe;x.fillRect(0,y,512,h);}
 // shoulder tops: the small "TV" number, read from behind the player
 for(const [left,turn] of [[512,-1],[768,1]]){x.save();x.translate(left+128,824);x.rotate(turn*Math.PI/2);x.scale(1,1.2);drawJerseyNumber(x,number,0,-40,84,80,{fill:kit.number,outline:kit.outline});x.restore();}
 wear(x,1024,H,number*977+(team==='offense'?1:2),{from:.5,count:16,alpha:.07});
 const t=canvasTexture(c);t.userData.own=true;return t;
}
function proHelmet(team){
 const kit=palettes[team],c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d');x.fillStyle=kit.helmet;x.fillRect(0,0,1024,512);
 for(const [cx,flip] of [[232,1],[512+280,-1]]){x.save();x.translate(cx,262);x.scale(flip,1);logo(x,0,0,team==='offense'?150:160,team);x.restore();}
 return canvasTexture(c);
}
function proPantsTexture(team){
 const kit=palettes[team],c=document.createElement('canvas');c.width=512;c.height=512;const x=c.getContext('2d');
 x.fillStyle=kit.pants;x.fillRect(0,0,512,512);
 const s1=team==='offense'?kit.jersey:kit.stripe,s2=team==='offense'?kit.outline:'#efefea';
 x.fillStyle=s1;x.fillRect(236,0,14,512);x.fillRect(262,0,14,512);x.fillStyle=s2;x.fillRect(250,0,12,512);
 wear(x,512,512,team==='offense'?31:47,{from:.3,count:18,alpha:team==='offense'?.12:.06});
 return canvasTexture(c);
}
const tint=(hex,k)=>'#'+new T.Color(hex).multiplyScalar(k).getHexString();
// Cloth relief. Folds, seams and the edges of the pads under the fabric are painted as a height picture
// (white = raised), then turned into a normal map so the light catches them. One map per garment, shared by all.
function reliefTexture(w,h,paint,strength){
 const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
 x.fillStyle='#808080';x.fillRect(0,0,w,h);paint(x);
 // a faint knit so flat areas are not glassy
 const src=x.getImageData(0,0,w,h).data,H=new Float32Array(w*h);let seed=88213;
 for(let i=0;i<w*h;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;H[i]=src[i*4]/255+((seed>>>24)/255-.5)*.018;}
 const out=x.createImageData(w,h),d=out.data;
 for(let y=0;y<h;y++)for(let px=0;px<w;px++){
  const l=H[y*w+Math.max(0,px-1)],r=H[y*w+Math.min(w-1,px+1)],u=H[Math.max(0,y-1)*w+px],dn=H[Math.min(h-1,y+1)*w+px];
  let nx=(l-r)*strength,ny=(dn-u)*strength,nz=1;const n=Math.hypot(nx,ny,nz);nx/=n;ny/=n;nz/=n;
  const k=(y*w+px)*4;d[k]=nx*127.5+127.5;d[k+1]=ny*127.5+127.5;d[k+2]=nz*127.5+127.5;d[k+3]=255;
 }
 x.putImageData(out,0,0);
 const t=new T.CanvasTexture(c);t.colorSpace=T.NoColorSpace;t.flipY=false;t.anisotropy=8;return t;
}
// a soft ridge (or, with a dark colour, a soft crease) along a curve
function fold(x,points,width,light,blur=width*1.6){
 x.save();x.lineCap='round';x.lineJoin='round';x.lineWidth=width;x.strokeStyle=light;x.shadowColor=light;x.shadowBlur=blur;
 x.beginPath();x.moveTo(points[0][0],points[0][1]);
 for(let i=1;i<points.length-1;i++){const [a,b]=points[i],[c2,d]=points[i+1];x.quadraticCurveTo(a,b,(a+c2)/2,(b+d)/2);}
 x.lineTo(...points.at(-1));x.stroke();x.restore();
}
function jerseyRelief(){
 return reliefTexture(1024,1024,x=>{
  const hi='rgba(255,255,255,.55)',lo='rgba(0,0,0,.50)',H=717;
  for(const left of [0,512]){
   const back=left>0,X=u=>left+256+u*256,Yv=v=>v*H;      // u: -1..1 across the panel, v: 0 top .. 1 bottom
   // the bottom edge of the shoulder pads shows through as a soft step across the chest and the shoulder blades
   fold(x,[[X(-.92),Yv(.40)],[X(-.6),Yv(back?.44:.50)],[X(0),Yv(back?.47:.545)],[X(.6),Yv(back?.44:.50)],[X(.92),Yv(.40)]],9,'rgba(0,0,0,.42)',16);
   fold(x,[[X(-.9),Yv(.375)],[X(-.6),Yv(back?.415:.47)],[X(0),Yv(back?.44:.515)],[X(.6),Yv(back?.415:.47)],[X(.9),Yv(.375)]],10,'rgba(255,255,255,.40)',14);
   // pull lines from each armpit across the ribs
   for(const s of [-1,1])for(const [dy,len,drop] of [[.0,.52,.10],[.035,.44,.16],[.075,.34,.20]]){
    fold(x,[[X(s*.86),Yv(.47+dy)],[X(s*(.86-len*.5)),Yv(.50+dy+drop*.45)],[X(s*(.86-len)),Yv(.52+dy+drop)]],5,hi);
    fold(x,[[X(s*.86),Yv(.482+dy)],[X(s*(.86-len*.5)),Yv(.512+dy+drop*.45)],[X(s*(.86-len)),Yv(.532+dy+drop)]],4,lo);
   }
   // the shirt bunches where it tucks into the belt
   for(const [v,amp,ph] of [[.80,.012,0],[.835,.016,1.7],[.87,.012,3.1],[.90,.018,4.4],[.925,.010,5.2]]){
    const pts=[];for(let i=0;i<=8;i++){const u=-.9+1.8*i/8;pts.push([X(u),Yv(v+amp*Math.sin(u*5.2+ph)+.012*u*u)]);}
    fold(x,pts,4,hi);fold(x,pts.map(([a,b])=>[a,b+5]),3.5,lo);
   }
   // the spine channel (back) and the placket line under the collar (front)
   if(back)fold(x,[[X(0),Yv(.50)],[X(.01),Yv(.66)],[X(0),Yv(.88)]],12,'rgba(0,0,0,.28)',22);
   else fold(x,[[X(0),Yv(.06)],[X(0),Yv(.16)]],5,lo);
   // side seams
   for(const s of [-1,1])fold(x,[[X(s*.84),Yv(.52)],[X(s*.80),Yv(.72)],[X(s*.80),Yv(.97)]],2.5,lo,4);
  }
  // sleeves: a hem ridge and two stretch lines round the arm
  for(const y of [880,905]){fold(x,[[0,y],[256,y+4],[512,y]],4,hi);fold(x,[[0,y+5],[256,y+9],[512,y+5]],3.5,lo);}
  fold(x,[[0,1002],[512,1002]],5,hi);
  // shoulder tops: the pad's seam and stitched yoke
  for(const left of [512,768]){fold(x,[[left+10,768],[left+128,760],[left+246,768]],4,lo,6);fold(x,[[left+10,892],[left+128,900],[left+246,892]],5,hi);}
 },2.4);
}
function pantsRelief(){
 return reliefTexture(512,512,x=>{
  const hi='rgba(255,255,255,.5)',lo='rgba(0,0,0,.5)';
  // u: 0 inside of the leg, .5 outside seam, quarter = front, three quarters = back.  v: 0 waist .. 1 hem
  const X=u=>u*512,Yv=v=>v*512,front=.75,back=.25;
  // thigh board and knee pad outlines under tight fabric
  x.save();x.strokeStyle='rgba(0,0,0,.34)';x.lineWidth=5;x.shadowColor='rgba(0,0,0,.34)';x.shadowBlur=8;
  x.beginPath();x.roundRect(X(front)-52,Yv(.36),104,Yv(.27),30);x.stroke();
  x.beginPath();x.roundRect(X(front)-46,Yv(.735),92,Yv(.13),26);x.stroke();
  x.restore();
  x.save();x.fillStyle='rgba(255,255,255,.16)';x.shadowColor='rgba(255,255,255,.16)';x.shadowBlur=14;
  x.beginPath();x.roundRect(X(front)-46,Yv(.37),92,Yv(.25),26);x.fill();x.beginPath();x.roundRect(X(front)-40,Yv(.745),80,Yv(.11),22);x.fill();x.restore();
  // seams: outside, inside
  for(const u of [.5,.0,1])fold(x,[[X(u),0],[X(u),512]],2.5,lo,4);
  // creases behind the knee and across the seat
  for(const [v,a] of [[.70,10],[.725,-8],[.755,9],[.785,-7]])for(const off of [0])fold(x,[[X(back)-70,Yv(v)+a],[X(back),Yv(v)],[X(back)+70,Yv(v)-a]],4,v%.05>.02?hi:lo);
  for(const [v,a] of [[.30,14],[.335,-10]])fold(x,[[X(back)-80,Yv(v)+a],[X(back),Yv(v)+a*.2],[X(back)+80,Yv(v)-a]],5,lo,10);
  // pull lines from the crotch and the fly lacing at the top of the front
  for(const [v,a] of [[.26,26],[.30,34],[.34,30]])fold(x,[[X(1)-6,Yv(v)],[X(.86),Yv(v)+a*.5],[X(.78),Yv(v)+a]],4,hi);
  for(const [v,a] of [[.26,26],[.30,34]])fold(x,[[X(0)+6,Yv(v)],[X(.14),Yv(v)+a*.5],[X(.22),Yv(v)+a]],4,hi);
  // waistband
  fold(x,[[0,Yv(.035)],[512,Yv(.035)]],4,hi);fold(x,[[0,Yv(.06)],[512,Yv(.06)]],4,lo);
  // hem elastic
  fold(x,[[0,Yv(.955)],[512,Yv(.955)]],5,lo);fold(x,[[0,Yv(.975)],[512,Yv(.975)]],5,hi);
 },2.2);
}
// The order of the gear palette, as written by art/build-athlete-pro.py (assets/athlete-pro.json: palette).
const GEAR=['accent','belt','equipment','sock','sock2','cleat','upperarm','forearm','glove','skin','eye','liner','mask','towel'];
const bytes=hex=>{const n=parseInt(hex.slice(1),16);return [n>>16&255,n>>8&255,n&255];};
function paletteTexture(data,colorSpace){
 const t=new T.DataTexture(data,16,1,T.RGBAFormat);t.colorSpace=colorSpace;t.magFilter=t.minFilter=T.NearestFilter;t.generateMipmaps=false;t.needsUpdate=true;t.userData.own=true;return t;
}
export function proMaterials(team,look,number){
 const kit=palettes[team],gear=look.gear,skin=skins[look.skin],mats={};
 const cloth=(color,roughness,extra={})=>new T.MeshPhysicalMaterial({color,roughness,vertexColors:true,sheen:.3,sheenColor:'#ffffff',sheenRoughness:.6,envMapIntensity:.30,...extra});
 proFabric??={jersey:jerseyRelief(),pants:pantsRelief()};
 mats.jersey=cloth('#fff',.82,{map:proJersey(number,team),normalMap:proFabric.jersey,normalScale:new T.Vector2(1,1)});
 mats.pants=cloth('#fff',.74,{map:proPants[kitKey(team)]??=proPantsTexture(team),normalMap:proFabric.pants,normalScale:new T.Vector2(1,1),sheen:.4});
 // Every small plain part is one piece that reads its colour, roughness and metalness from a 16-cell palette,
 // so a player costs five draw calls instead of eighteen. [colour, roughness, metalness, shown]
 const sleeve=['#16161a','#f0eee8',kit.sock][gear.sleeveColour];
 const cells={
  accent:[kit.accent,.6,0],belt:[team==='offense'?'#15151a':tint(kit.stripe,.9),.5,0],equipment:[kit.equipment,.6,0],
  sock:[gear.socks===1?'#eeece6':kit.sock,.9,0],sock2:[gear.socks===2?kit.sock:'#eeece6',.9,0],cleat:[gear.cleats?'#ecebe6':'#18181c',.42,.05],
  // arms: bare, or a compression sleeve in a team or neutral colour
  upperarm:gear.sleeves===1||gear.sleeves===3?[sleeve,.72,0]:[skin,.55,0],forearm:gear.sleeves>=1?[sleeve,.72,0]:[skin,.55,0],
  glove:gear.gloves===0?[skin,.55,0]:[['#16161a','#f0eee8',kit.sock][gear.gloves-1],.62,0],
  skin:[skin,.55,0],eye:['#120d0a',.35,0],liner:['#101114',.85,0],mask:[kit.mask,.36,.55],towel:['#eeece6',.92,0,gear.towel]};
 const colour=new Uint8Array(64),surface=new Uint8Array(64);
 GEAR.forEach((name,i)=>{
  const [hex,rough,metal,shown=true]=cells[name],[r,g,b]=bytes(hex);
  colour.set([r,g,b,shown?255:0],i*4);surface.set([0,Math.round(rough*255),Math.round(metal*255),255],i*4);
 });
 const surfaceMap=paletteTexture(surface,T.NoColorSpace);
 mats.gear=new T.MeshStandardMaterial({color:'#fff',map:paletteTexture(colour,T.SRGBColorSpace),roughness:1,metalness:1,roughnessMap:surfaceMap,metalnessMap:surfaceMap,vertexColors:true,alphaTest:.5,envMapIntensity:.5});
 mats.helmet=new T.MeshPhysicalMaterial({color:'#fff',map:proHelmets[kitKey(team)]??=proHelmet(team),vertexColors:true,roughness:team==='defense'?.32:.24,metalness:team==='defense'?.25:0,clearcoat:1,clearcoatRoughness:.06,envMapIntensity:1.15});
 mats.visor=new T.MeshPhysicalMaterial({color:'#0c1016',roughness:.05,metalness:.4,transparent:true,opacity:.72,envMapIntensity:1.6,side:T.DoubleSide,vertexColors:false});
 return mats;
}
