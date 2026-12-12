// THE HOLDER (5 Oct). On a field goal or an extra point the holder kneels seven yards behind the line from before the
// snap until the kick: one knee down, the other leg up with the foot planted, hands out in front as the snapper's
// target. He takes the snap, puts the ball down on its point in front of him with one hand on top of it, and holds it
// there until the kicker's foot takes it; then he gets up. The simulator only says where he is and that he has the
// ball (the frame's owner); all of this is drawn here, over whatever the motion layers gave him (motion.js
// sampleReplay calls holderLayer last).
// The ball goes down on the kicker's side of him: the holder and the kicker's run-up are on opposite sides of the spot.
import {bodyBuild} from './rig-fit.js';
import {buildFor} from './appearance.js';
import {HAND_REACH} from './rig-fit.js';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>{x=clamp(x);return x*x*(3-2*x);},mix=(a,b,t)=>a+(b-a)*t;
const lerp=(a,b,t)=>a.map((v,k)=>mix(v,b[k],t));
const PLACE=.30,STAY=.22,RISE=.60;      // seconds: catch to ball down; ball gone to getting up; getting up
// field goals and extra points only (a fake is an ordinary snap and never comes here)
export function holderPlan(data){
 const kind=data.reproduce?.kick?.kind;
 if(!(kind==='fg'||kind==='pat'||(!kind&&data.kick&&/^(Field goal|Extra point)/.test(data.title||''))))return null;
 const F=data.frames,c=F.findIndex(f=>f.owner>=0);if(c<0)return null;
 const actor=F[c].owner;let k=c;while(k<F.length&&F[k].owner===actor)k++;
 const at=F[c].players[actor],snap=F[0].ball,heading=Math.atan2(snap[0]-at[0],-(snap[1]-at[1]));
 // (the body's +x, in the field: cos h, sin h; see players.js, the joints are drawn x, z, y and turned by the heading)
 const kicker=data.actors.findIndex(a=>/(^|_)K\d*$/.test(a.id)&&a.team===data.actors[actor].team);
 const kq=kicker>=0?F[c].players[kicker]:null,lateral=kq?(kq[0]-at[0])*Math.cos(heading)+(kq[1]-at[1])*Math.sin(heading):1;
 return {actor,catchT:c/data.hz,kickT:k<F.length?k/data.hz:Infinity,heading,side:lateral<0?-1:1,build:bodyBuild(buildFor(data.actors[actor].id))};
}
// A point in the body's own frame (x right, y forward, z up, the turf under the pelvis; solved units) put in the torso
// frame the rig takes hands and the ball in, for a torso pitched forward by `lean` (no twist or roll).
function torsoFrame(P,hip,lean,b,hand){
 const H=b.height,W=b.width,ey=[0,Math.cos(lean),-Math.sin(lean)],ez=[0,Math.sin(lean),Math.cos(lean)];
 const top=[hip[0]*W,hip[1]+ez[1]*(.57*H-.035),hip[2]*H+ez[2]*(.57*H-.035)];
 const d=[P[0]-top[0],P[1]-top[1],P[2]-top[2]],v=[d[0],d[1]*ey[1]+d[2]*ey[2],d[1]*ez[1]+d[2]*ez[2]];
 // (a hand target is widened by the build and stretched by the uniform fit, rig-fit.js: undone here so it lands)
 return hand?[v[0]/W,v[1]/HAND_REACH.forward,v[2]/HAND_REACH.vertical]:v;
}
// the kneel: s is the ball's side (+1: his +x). The knee away from the ball is down, the leg on the ball's side up.
function kneel(s,b,{lean,head,ball,ballHand,freeHand,axis}){
 const hip=[s*.03,-.04,.44];
 const p={hip,lean,twist:0,roll:0,head,
  feet:{[s>0?'L':'R']:[-s*.15,-.42,.10],[s>0?'R':'L']:[s*.20,.50,.08]},
  knees:{[s>0?'L':'R']:[-s*.05,1,-.9],[s>0?'R':'L']:[s*.15,1,.7]},
  toes:{[s>0?'L':'R']:[-s*.05,-1,0],[s>0?'R':'L']:[s*.12,1,0]},
  elbows:{L:[-.8,-.3,-.5],R:[.8,-.3,-.5]},
  body:{pitch:0,roll:0,yaw:0,lift:0,pivot:[0,0,0],fwd:0},lower:{weight:0,yaw:0,lean:0,roll:0},ankle:{L:0,R:0}};
 const near=s>0?'R':'L',far=s>0?'L':'R';
 p.hands={[near]:torsoFrame(ballHand,hip,lean,b,true),[far]:torsoFrame(freeHand,hip,lean,b,true)};
 if(ball){p.ball=torsoFrame(ball,hip,lean,b,false);p.ballAxis=axis;}else p.ball=null;
 return p;
}
// where the ball sits on the ground (its centre: it stands on its point) and where it is taken from the snap
const SPOT=s=>[s*.10,.62,.19],CATCH=s=>[s*.02,.50,.82];
export function holderPose(plan,clock){
 const s=plan.side,b=plan.build,since=clock-plan.catchT;
 if(since<0){
  // waiting for the snap: hands out in front, chest high, eyes on the snapper
  const P=CATCH(s);
  return {pose:kneel(s,b,{lean:.42,head:[.55,0],ball:null,ballHand:[P[0]+s*.10,P[1],P[2]],freeHand:[P[0]-s*.12,P[1],P[2]]}),name:'hold-target'};
 }
 // the catch, and the ball brought down onto its point; the free hand comes away once it is down
 const u=ease(since/PLACE),f=ease((since-PLACE*.6)/.25),spot=SPOT(s),P=lerp(CATCH(s),spot,u);
 const kicked=clock>=plan.kickT,top=[P[0],P[1]-.01,P[2]+mix(0,.25,u)];
 const ballHand=lerp([P[0]+s*.10,P[1],P[2]],top,u),freeHand=lerp([P[0]-s*.12,P[1],P[2]],[-s*.20,.34,.40],f);
 const axis=lerp([0,Math.cos(.42),Math.sin(.42)],[0,0,1],u);
 return {pose:kneel(s,b,{lean:mix(.42,.72,u),head:[mix(.55,.20,u),0],ball:kicked?null:P,ballHand,freeHand,axis}),name:kicked?'hold-follow':'hold-ball'};
}
// laid over the sampled players: full weight until a moment after the kick, then he gets up into whatever the motion
// layers have him doing
export function holderLayer(plan,players,clock,{blend,angleMix}){
 const p=players[plan.actor];if(!p)return;
 const w=1-ease((clock-plan.kickT-STAY)/RISE);if(w<=0)return;
 const {pose,name}=holderPose(plan,clock);
 p.pose=blend(pose,p.pose,1-w);p.heading=angleMix(plan.heading,p.heading,1-w);
 p.name=w>.5?name:p.name;p.handWeight=0;p.partner=-1;p.engaged=false;
}
