// Angular motion: where a player looks is not where he runs.
//
// The simulator gives each man a position and a velocity, and (for the defence) what he is keyed on: the ball.
// Until now the viewer pointed every free runner along his velocity, so a safety dropping deep ran away from
// the quarterback with his back to the play. A real defender keeps his eyes on the ball and lets his feet solve
// the direction: a backpedal when the ball is in front, a shuffle or a crossover run when it is to the side, and
// only when he must really run does he flip his hips, turn and look back over his shoulder.
//
// This module decides that, per player, from the angle between where he is watching and where he is going:
//
//      |angle| < 50 deg                         run       facing = travel, eyes on the ball inside the head's range
//      50..125 deg, slow (under ~2.6 yd/s)      shuffle   facing = the ball, hips square, feet never cross
//      50..125 deg, fast                        crossover facing = the ball, hips opened toward travel, feet cross
//      > 125 deg, slow (under ~3.4 yd/s)        backpedal facing = the ball, short quick steps backward
//      > 125 deg, fast                          turn      facing = travel (the hip flip), head looks back
//
// Every switch has hysteresis (speed bands and a short dwell) so a noisy velocity sample cannot flicker the
// gait, and the mode weights that drive the body are smoothed, so the arms, lean and hip height cross-fade
// instead of snapping. The facing itself is still rate-limited by the caller (turnFacing). Nothing here moves
// a root, a foot plant or the simulator's velocity.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const DEG=Math.PI/180;
export const GAIT_MODES=['run','crossover','shuffle','backpedal','turn'];
const SIDE_ANGLE=50*DEG,BACK_ANGLE=125*DEG,BAND=8*DEG;
const SHUFFLE_SPEED=2.6,TURN_SPEED=3.8,SPEED_BAND=.45;
export function angularMemory(){return {mode:'run',pending:null,since:0,fresh:true,weights:{run:1,crossover:0,shuffle:0,backpedal:0,turn:0},lookSide:1};}
// memory: this player's angular state. heading: the facing he has now. watch: the direction he should keep his
// eyes on (world angle, same convention as heading). vx, vy: the simulator's velocity. Returns the mode, the
// facing he should turn toward, the smoothed mode weights for the body, and how far the head should turn.
export function chooseGait(memory,{heading,watch,vx,vy,hz=60,eyes=true}){
 const m=memory.angular??=angularMemory(),dt=1/hz,speed=Math.hypot(vx,vy);
 const travel=speed>.25?Math.atan2(vx,-vy):heading;
 let next=m.mode;
 if(!eyes||speed<.25){next='run';}
 else{
  // the angle between where he looks and where he goes, measured from the eyes, not from the (lagging) facing
  const a=Math.abs(delta(watch,travel));
  const side=a>SIDE_ANGLE+(m.mode==='run'?BAND:-BAND),back=a>BACK_ANGLE+(m.mode==='turn'||m.mode==='backpedal'?-BAND:BAND);
  if(!side)next='run';
  else if(back)next=speed>TURN_SPEED+(m.mode==='turn'?-SPEED_BAND:SPEED_BAND)?'turn':'backpedal';
  else next=speed>SHUFFLE_SPEED+(m.mode==='crossover'?-SPEED_BAND:SPEED_BAND)?'crossover':'shuffle';
 }
 // a short dwell: the new mode must hold for a few frames before the body commits to it. His first moving
 // frame commits at once, so a man who leaves the snap backward does not run the wrong way for a tenth of a
 // second and then turn round.
 if(next!==m.mode){
  if(m.pending===next)m.since+=dt;else{m.pending=next;m.since=dt;}
  const dwell=next==='run'||m.mode==='run'?.10:.14;
  if(m.since>=dwell||(m.fresh&&eyes&&speed>.5)){m.mode=next;m.pending=null;m.since=0;}
 }else{m.pending=null;m.since=0;}
 if(eyes&&speed>.5)m.fresh=false;
 // smoothed weights for the body layers (feet are planted by the controller and never snap)
 const rate=1-Math.exp(-dt/.11);let total=0;
 for(const k of GAIT_MODES){m.weights[k]+=((k===m.mode?1:0)-m.weights[k])*rate;total+=m.weights[k];}
 for(const k of GAIT_MODES)m.weights[k]/=total||1;
 // barely moving, he keeps his body on the ball whatever the gait says; only real movement turns him
 const facesTravel=(m.mode==='run'||m.mode==='turn')&&speed>1.0;
 const facing=facesTravel||!eyes?travel:watch;
 // the head: toward the ball, within what a neck allows (the rig's head yaw: + looks left); when he has turned
 // to run with the ball behind him he looks back over the near shoulder, and past the neck's range he simply runs
 // (with the ball behind him he picks a shoulder and looks back over it as far as he can: he finds the ball)
 const want=-delta(heading,watch);
 if(Math.abs(want)>.35&&Math.abs(want)<2.6)m.lookSide=Math.sign(want);
 const look=Math.abs(want)>1.25?m.lookSide*1.25:want;
 return {mode:m.mode,facing,weights:m.weights,look:eyes?look:0,speed,travel};
}
// How each gait covers the ground (multipliers on the running gait) and carries the body. Blended by the mode weights.
export const GAIT_SHAPES={
 //            cadence stride  lift  height  lean   yaw  toe   width  arms
 run:      {cadence:1.00,stride:1.00,lift:1.00,height:0,lean:0,yawK:.70,toeK:1.00,width:.128,arms:'run'},
 turn:     {cadence:1.00,stride:1.00,lift:1.00,height:0,lean:0,yawK:.70,toeK:1.00,width:.128,arms:'run'},
 crossover:{cadence:1.02,stride:.94,lift:.88,height:-.025,lean:-.04,yawK:.74,toeK:.72,width:.150,arms:'cross'},
 shuffle:  {cadence:1.42,stride:.58,lift:.42,height:-.075,lean:.10,yawK:.18,toeK:.22,width:.235,arms:'ready',noCross:1},
 backpedal:{cadence:1.20,stride:.76,lift:.48,height:-.055,lean:.09,yawK:.05,toeK:.05,width:.160,arms:'pedal'}
};
export function blendShape(weights){
 const out={cadence:0,stride:0,lift:0,height:0,lean:0,yawK:0,toeK:0,width:0,noCross:0,run:0,cross:0,ready:0,pedal:0};
 for(const k of GAIT_MODES){
  const w=weights[k]||0;if(w<1e-4)continue;const s=GAIT_SHAPES[k];
  for(const key of ['cadence','stride','lift','height','lean','yawK','toeK','width'])out[key]+=s[key]*w;
  out.noCross+=(s.noCross||0)*w;
  out[s.arms]+=w;
 }
 return out;
}
