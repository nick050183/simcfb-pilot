// A regulation college football: 11 inches long, 6.7 inches through the middle, pointed ends, pebbled leather,
// a half stripe near each end and raised laces. The long axis is z, the same as the first ball, so nothing
// that aims or spins the ball had to change. It is drawn 6% over true size so it still reads from the stands.
import * as T from './vendor/three.module.min.js';

function leather(){
 const c=document.createElement('canvas');c.width=512;c.height=256;const x=c.getContext('2d');
 x.fillStyle='#7c3f24';x.fillRect(0,0,512,256);
 // pebble grain, deterministic
 let seed=40961;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<5200;i++){const px=rnd()*512,py=rnd()*256,r=.8+rnd()*1.4;x.fillStyle=rnd()<.5?'rgba(40,18,8,.16)':'rgba(190,120,80,.10)';x.beginPath();x.arc(px,py,r,0,7);x.fill();}
 // two half stripes on the lace side (u from .25 to .75), near the ends
 x.fillStyle='#efece4';for(const v of [.17,.83])x.fillRect(128,v*256-8,256,16);
 // the four panel seams
 x.strokeStyle='rgba(30,14,6,.55)';x.lineWidth=2;for(const u of [0,.25,.5,.75]){x.beginPath();x.moveTo(u*512+1,0);x.lineTo(u*512+1,256);x.stroke();}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=T.RepeatWrapping;t.anisotropy=8;return t;
}
function bump(){
 const c=document.createElement('canvas');c.width=256;c.height=128;const x=c.getContext('2d');
 x.fillStyle='#808080';x.fillRect(0,0,256,128);
 let seed=9173;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<2600;i++){x.fillStyle=rnd()<.5?'rgba(255,255,255,.35)':'rgba(0,0,0,.35)';x.beginPath();x.arc(rnd()*256,rnd()*128,.9+rnd(),0,7);x.fill();}
 const t=new T.CanvasTexture(c);t.wrapS=T.RepeatWrapping;return t;
}
export function createFootball(){
 const group=new T.Group(),S=1.06,R=.093*S,L=.153*S,arc=(L*L+R*R)/(2*R);
 const profile=[];
 for(let k=0;k<=24;k++){const z=-L+2*L*k/24;profile.push(new T.Vector2(Math.max(.0004,Math.sqrt(arc*arc-z*z)-(arc-R)),z));}
 const geometry=new T.LatheGeometry(profile,28);geometry.rotateX(Math.PI/2);          // long axis along z
 const ball=new T.Mesh(geometry,new T.MeshStandardMaterial({map:leather(),bumpMap:bump(),bumpScale:.6,roughness:.72,metalness:0,envMapIntensity:.35}));
 ball.castShadow=true;ball.rotation.z=Math.PI;group.add(ball);
 // laces: a spine and eight cross stitches on top
 const white=new T.MeshStandardMaterial({color:'#f1eee6',roughness:.6});
 const spine=new T.Mesh(new T.BoxGeometry(.009,.006,.112*S),white);spine.position.y=R+.001;group.add(spine);
 for(let k=0;k<8;k++){
  const z=(k-3.5)*.0145*S,r=Math.sqrt(arc*arc-z*z)-(arc-R),lace=new T.Mesh(new T.BoxGeometry(.034,.007,.0055),white);
  lace.position.set(0,r+.002,z);group.add(lace);
 }
 return group;
}
// HOW THE BALL TURNS IN THE AIR (5 Oct). A thrown ball spirals: nose first, spinning about its long axis. A kicked one
// tumbles end over end: the foot strikes it below the middle, so it turns about the level line across its flight, the
// top going back toward the kicker. A long snap spirals like a throw; a punt is a spiral too (as most punters kick it;
// PUNT_SPIRAL false makes it tumble); a kickoff, a field goal, an extra point, and a kick bouncing or rolling loose,
// tumble. Before the kick a kickoff stands on its tee.
// ballSpins(data) labels the frames of a film: null outside a kick film (every flight a spiral, as before), else per
// frame null (held, or lying still) or {mode: 'spiral' | 'tumble' | 'tee', start (the frame it began)}. One tumble
// runs from the kick until somebody has the ball, through its bounces, so the ball never snaps back upright.
// orientBall turns the ball for a label.
export const PUNT_SPIRAL=true;
const SPIRAL=25,TUMBLE=2*Math.PI*4.5;      // radians a second: a pass turns about 4 times a second; a kick 4.5 ends over
export function ballSpins(data){
 if(!data.kick)return null;
 const kind=data.reproduce?.kick?.kind||(/^Kickoff/.test(data.title||'')?'kickoff':/^Punt/.test(data.title||'')?'punt':'fg');
 const F=data.frames,spot=F[0].ball,out=new Array(F.length).fill(null);
 const moved=f=>f.flight||Math.hypot(f.ball[0]-spot[0],f.ball[1]-spot[1])>.25;
 let held=false,kicked=false,seg=null;
 F.forEach((f,i)=>{
  if(f.owner>=0){held=true;seg=null;return;}
  if(!kicked){
   if(kind==='kickoff'){if(!moved(f)){out[i]={mode:'tee',start:0};return;}kicked=true;seg={mode:'tumble',start:i};}
   else if(!held){if(!moved(f))return;seg||={mode:'spiral',start:i};}             // the long snap
   else{kicked=true;seg={mode:kind==='punt'&&PUNT_SPIRAL?'spiral':'tumble',start:i};}
  }else if(!seg||(seg.mode==='spiral'&&!f.flight))seg={mode:'tumble',start:i};   // a punt coming down, a fumble
  out[i]=seg;
 });
 return out;
}
const Z=new T.Vector3(0,0,1),UP=new T.Vector3(0,1,0),side=new T.Vector3(),q=new T.Quaternion(),TEE=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI/2-.12);
// dir: the way the ball is going (world, unit). age: seconds since the label began (a spiral: any clock). key: which
// tumble this is (its start frame): a new one turns on from however the ball was lying when it began.
export function orientBall(ball,mode,dir,age,key){
 if(mode==='tee'){ball.quaternion.copy(TEE);return;}          // (standing on its point on the tee, leaned back a touch)
 if(mode==='tumble'){
  const u=ball.userData;
  if(u.tumble!==key){u.tumble=key;u.from=(u.from||new T.Quaternion()).copy(ball.quaternion);}
  side.set(dir.x,0,dir.z);
  if(side.lengthSq()>1e-6){side.normalize();u.across=(u.across||new T.Vector3()).crossVectors(side,UP).normalize();}
  if(u.across)ball.quaternion.copy(u.from).premultiply(q.setFromAxisAngle(u.across,age*TUMBLE));
  return;
 }
 ball.quaternion.setFromUnitVectors(Z,dir);ball.rotateZ(age*SPIRAL);
}
