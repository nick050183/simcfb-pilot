// Fit the reusable pose vocabulary to an actual three-dimensional uniform.
// Source sprite targets often sit INSIDE a drawn jersey. Keep the targets outside
// its volume before solving the same independent two-bone limbs.
import {BUILDS} from '../opus/rig.mjs';
// Linemen keep their wide frame, but a 34 inch pad span read as a cartoon; 28 inches is a big real lineman.
const profiles=Object.fromEntries(Object.entries(BUILDS).map(([name,b])=>[name,{
 ...b,height:b.height*1.30,width:b.width*.99,pads:b.pads*(name==='lineman'?.86:.96)
}]));
export const bodyBuild=name=>profiles[name]||profiles.medium;
export const HAND_REACH={forward:1.07,vertical:1.16};
// How far the hands and a carried ball must stay from the body. The first athlete was half again as thick as a
// real player, so its clearances left the pro athlete's arms hanging wide and the ball floating off his ribs.
const FITS={
 classic:{side:.37,sideHigh:.37,front:.35,frontHigh:.35,elbow:.75,tuckHand:[.35,.35,-.25],tuckElbow:[.95,-.75,-.42],tuckBall:[.335,.245,-.32]},
 // the pro athlete is as wide as the first one at the chest pads but much slimmer at the waist and hips
 pro:{side:.30,sideHigh:.37,front:.27,frontHigh:.34,elbow:.72,tuckHand:[.262,.335,-.262],tuckElbow:[.90,-.75,-.45],tuckBall:[.262,.212,-.335]}
};
let fit=FITS.pro;
export const setUniformFit=name=>{fit=FITS[name]||FITS.pro;};
export function fitUniform(p,build='medium'){
 const w=bodyBuild(build).width;
 const r={...p,hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]}};
 for(const [side,sign]of [['L',-1],['R',1]]){
  const h=r.hands[side];
  // Longer athletic arms keep the original gesture, with a lower natural wrist.
  h[1]*=HAND_REACH.forward;h[2]*=HAND_REACH.vertical;
  // Below the armpit the hand either clears the side seam, or reaches in front
  // of the chest. This is a clothing-volume rule, independent of game action.
  const front=Math.max(0,Math.min(1,(h[1]-.12)/.20)),frontWeight=front*front*(3-2*front);
  const upper=Math.max(0,Math.min(1,(.055-h[2])/.10)),lower=Math.max(0,Math.min(1,(h[2]+.70)/.09));
  const weight=upper*upper*(3-2*upper)*lower*lower*(3-2*lower);
  const chest=Math.max(0,Math.min(1,(h[2]+.44)/.14)),high=chest*chest*(3-2*chest);     // 0 at the waist, 1 beside the pads
  const seam=fit.side+(fit.sideHigh-fit.side)*high,clear=fit.front+(fit.frontHigh-fit.front)*high;
  h[0]+=(sign*Math.max(seam,Math.abs(h[0]))-h[0])*(1-frontWeight)*weight;
  h[1]+=(Math.max(clear,h[1])-h[1])*frontWeight*weight;
  r.elbows[side][0]=sign*Math.max(fit.elbow,Math.abs(r.elbows[side][0]));
 }
 if(p.ball==='tuckR'||p.ball==='tuckL'){
  const side=p.ball==='tuckR'?'R':'L',sign=side==='R'?1:-1;
  r.hands[side]=[sign*fit.tuckHand[0],fit.tuckHand[1],fit.tuckHand[2]];
  r.elbows[side]=[sign*fit.tuckElbow[0],fit.tuckElbow[1],fit.tuckElbow[2]];
  r.ball=[sign*fit.tuckBall[0]*w,fit.tuckBall[1],fit.tuckBall[2]];
 }
 return r;
}
