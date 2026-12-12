// THE GAME CAMERAS (5 Oct 2026): the views a player picks from, after the ones Madden offers (Madden 25: Standard,
// Zoom, Wide, All-22, Broadcast, Player Lock; and the Passing Cam that widens on a pass), plus Classic, the higher
// view behind the play of the older games. Every view behind the offence is dynamic:
//   pass   on a pass play, before the throw: wider and higher, to see the routes (the Passing Cam; it can be off)
//   air    the ball in the air: it follows the ball to where it comes down
//   run    someone running with it: in on him
// and the man on the stick is the centre of Player Lock. All of it eased, never a cut. Distances are yards.
import * as T from './vendor/three.module.min.js';

// back: how far behind the focus; up: how high; ahead: where it looks, past the focus; xs: how much it slides with the
// focus across the field (1 all the way, less keeps more of the field in view); fov: the lens (degrees)
export const CAMERAS={
 // (5 Oct, second pass: every view tilted further down - the first had the top third of a phone screen full of stands
 // and sky - and the default brought in, so the players are bigger)
 standard:{name:'Standard',base:{back:9,up:6.5,ahead:4,fov:50,xs:.85},pass:{back:13,up:11.5,ahead:8.5,fov:54,xs:.55},run:{back:7.5,up:5.2,ahead:3.5,fov:50,xs:1}},
 zoom:{name:'Zoom',base:{back:6.5,up:4.4,ahead:3.5,fov:48,xs:1},pass:{back:10,up:8,ahead:7,fov:52,xs:.7},run:{back:5.5,up:3.8,ahead:3,fov:48,xs:1}},
 wide:{name:'Wide',base:{back:13,up:11,ahead:6,fov:52,xs:.65},pass:{back:17,up:15,ahead:10,fov:55,xs:.45},run:{back:11,up:9,ahead:5,fov:52,xs:.85}},
 classic:{name:'Classic',base:{back:9,up:12,ahead:4,fov:46,xs:.8},pass:{back:11,up:15,ahead:7,fov:50,xs:.6},run:{back:8,up:10.5,ahead:3,fov:46,xs:1}},
 all22:{name:'All-22',base:{back:14,up:30,ahead:11,fov:50,xs:.3},pass:{back:14,up:32,ahead:12,fov:50,xs:.3},run:{back:13,up:27,ahead:9,fov:50,xs:.5}},
 broadcast:{name:'Broadcast',side:true,base:{dist:56,up:24,ahead:2,fov:22},pass:{dist:62,up:27,ahead:5,fov:25},run:{dist:52,up:22,ahead:2,fov:21}},      // (a TV camera: high, far back, a long lens)
 lock:{name:'Player Lock',lock:true,base:{back:5,up:3,ahead:5,fov:58,xs:1},pass:{back:6.5,up:3.8,ahead:7,fov:60,xs:1},run:{back:4.6,up:2.8,ahead:5,fov:58,xs:1}},
};
export const CAMERA_ORDER=['standard','zoom','wide','classic','all22','broadcast','lock'];
const mix=(a,b,t)=>a+(b-a)*t;
export function createGameCamera(world){
 let key=load('cam','standard'),passCam=load('passcam','1')!=='0';
 const pos=new T.Vector3(),look=new T.Vector3(),want=new T.Vector3(),wantLook=new T.Vector3();let fov=50,ready=false,lastFraming='base';
 function load(k,d){try{return localStorage.getItem('game.'+k)??d;}catch{return d;}}
 function save(k,v){try{localStorage.setItem('game.'+k,v);}catch{}}
 // ctx: {framing:'base'|'pass'|'run'|'air', focus:{x,y}, ball:[x,y,z], land:{x,y}|null, dt, dir}
 // dir: the way the play goes up the picture, +1 (the team with the ball's way) or -1 (6 Oct: a field goal or extra point
 // is kicked at the posts behind the receiving team, the film's 'offence'; the camera used to look away from them)
 // THE REPLAY VIEW (6 Oct 2026, SimCFB's replay controls): while a play is watched again, a view of its own that is never
 // saved over the player's game camera - one of the views above (key), turned round to look from the other way
 // (reverse: behind the defence), and swung round the point it looks at by a drag (yaw, pitch, in radians) and pulled
 // in or out (zoom, x the distance). view(null) gives the game camera back.
 let ov=null;const off=new T.Vector3();
 function update({framing='base',focus,land=null,dt=1/60,snapCut=false,dir=1}){
  const cam=CAMERAS[ov&&CAMERAS[ov.key]?ov.key:key]||CAMERAS.standard,f=framing==='pass'&&!passCam?'base':framing==='air'?'pass':framing;
  if(ov&&ov.reverse)dir=-dir;
  const P=cam[f]||cam.base;
  // where it looks from: the focus, or (the ball in the air) a point most of the way to where it comes down
  let fx=focus.x,fy=focus.y;
  if(framing==='air'&&land){fx=mix(fx,land.x,.55);fy=mix(fy,land.y,.55);}
  if(cam.side){
   want.set(fx*.5+P.dist*dir,P.up,-(fy+P.ahead*dir));wantLook.set(fx*.85,0,-(fy+P.ahead*dir));
  }else{
   const x=fx*P.xs;
   want.set(x*(cam.lock?1:.9),P.up,-(fy-P.back*dir));wantLook.set(x,.7,-(fy+P.ahead*dir));
  }
  if(ov&&(ov.yaw||ov.pitch||ov.zoom!==1)){
   off.subVectors(want,wantLook);const r0=off.length()||1;
   const yaw=Math.atan2(off.x,off.z)+ov.yaw,pitch=Math.max(.05,Math.min(1.5,Math.asin(Math.max(-1,Math.min(1,off.y/r0)))+ov.pitch)),r=Math.max(3,Math.min(160,r0*ov.zoom));
   want.set(wantLook.x+r*Math.cos(pitch)*Math.sin(yaw),wantLook.y+r*Math.sin(pitch),wantLook.z+r*Math.cos(pitch)*Math.cos(yaw));
  }
  // (a drag or a pinch is followed at once; the play itself, eased as always)
  const hot=ov&&ov.hot>0;if(hot)ov.hot-=dt;
  const rate=hot?18:cam.lock?6:framing==='air'?2.2:framing!==lastFraming?2.4:3.6,k=snapCut||!ready?1:1-Math.exp(-dt*rate);
  pos.lerp(want,k);look.lerp(wantLook,k);fov=mix(fov,P.fov,snapCut||!ready?1:1-Math.exp(-dt*2.5));ready=true;lastFraming=framing;
  const c=world.camera;c.position.copy(pos);c.lookAt(look);if(Math.abs(c.fov-fov)>.01){c.fov=fov;c.updateProjectionMatrix();}
 }
 return {update,
  get key(){return key;},get name(){return (CAMERAS[key]||CAMERAS.standard).name;},get passCam(){return passCam;},
  set(k){if(CAMERAS[k]){key=k;save('cam',k);}},
  next(){const i=CAMERA_ORDER.indexOf(key);key=CAMERA_ORDER[(i+1)%CAMERA_ORDER.length];save('cam',key);return CAMERAS[key].name;},
  setPassCam(on){passCam=!!on;save('passcam',on?'1':'0');},
  reset(){ready=false;},
  // the replay view: view({key, reverse}) starts one (a cut, the drag cleared); view(null) ends it
  view(v){ov=v?{key:v.key||key,reverse:!!v.reverse,yaw:0,pitch:0,zoom:1,hot:0}:null;ready=false;},
  get replayView(){return ov&&{key:ov.key,reverse:ov.reverse,yaw:ov.yaw,pitch:ov.pitch,zoom:ov.zoom};},
  orbit(dyaw,dpitch){if(!ov)return;ov.yaw+=dyaw;ov.pitch=Math.max(-1.4,Math.min(1.4,ov.pitch+dpitch));ov.hot=.25;},
  zoomBy(f){if(!ov)return;ov.zoom=Math.max(.15,Math.min(4,ov.zoom*f));ov.hot=.25;}};
}
