// Small independent movement layers, shared by every player. No paired animation,
// root motion, random sampling at render time, or replacement simulator decisions.
import {runPose,TAU} from '../opus/poses.mjs';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const pulse=t=>Math.sin(Math.PI*clamp(t));
function copy(p){
 return {...p,hip:[...p.hip],head:[...p.head],feet:{L:[...p.feet.L],R:[...p.feet.R]},
  hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]},
  body:{...p.body}};
}
export function walkPose(phase,style=0){
 return runPose(phase*8,8,{h:.90,lean:.08,stride:.46+style*.025,st:.62,lift:.105,
  twist:.30,arm:.46,wide:.025,bounce:.021,handZ:-.045},false);
}

// Generic swipe, over-arm clearance and elbow-through motion. They can be used
// for disengaging, recovering hand position, slipping contact or fighting pressure.
export function releaseMotion(p,age,style=0,sign=1){
 p=copy(p);const u=clamp(age/.31),w=pulse(u),side=sign>0?'R':'L';
 p.twist+=sign*w*[.24,.17,.32][style%3];
 p.roll+=sign*w*.07;
 const start=p.hands[side],targets=[
  [sign*.47,.40,-.30], // swipe down and across
  [sign*.34,.14,.39], // clear above the shoulder
  [sign*.17,.50,-.03] // elbow through, then recover
 ];
 p.hands[side]=start.map((v,k)=>v+(targets[style%3][k]-v)*w);
 p.elbows[side]=p.elbows[side].map((v,k)=>v+([sign*.8,-.35,.25][k]-v)*w);
 p.head[1]-=sign*.12*w;
 return p;
}

export function finishMotion(p,time,style,owner){
 p=copy(p);
 const w=Math.sin(Math.PI*clamp(time/.95));
 p.hip[2]+=.022*w;
 p.twist+=Math.sin(time*6)*.06*w;
 const side=owner?'L':style%2?'L':'R',sign=side==='L'?-1:1;
 p.hands[side]=[sign*(.24+.06*w),.10,.23+.23*w];
 p.elbows[side]=[sign*.65,-.45,-.1];
 p.head[0]+=.08*w;
 if(owner)p.ball='tuckR';
 return p;
}

// Adds anticipation, body weight and follow-through over the common vocabulary.
// Feet are still in root space; this module never touches simulated x/y or outcomes.
export function polishMotion(base,name,c){
 const {time=0,phase=0,speed=0,turn=0,accel=0,style=0,owner=false,contactAge=99,impact=0}=c;
 let p=copy(base);const wave=Math.sin(TAU*phase),breath=Math.sin(time*2.3+style*2.1);
 if(['stand','set','stance','carry','tired'].includes(name)){
  const crouched=name==='stance'||name==='set',a=crouched?.005:.009;
  p.hip[2]+=breath*a;
  p.roll+=Math.sin(time*1.7+style)*.012;
  p.head[1]+=.055*Math.sin(time*1.25+style*1.9);
  p.head[0]+=.012*breath;
  if(!crouched){p.hands.L[2]+=a*breath;p.hands.R[2]-=a*breath;}
 }
 if(['run','sprint','stumble','walk'].includes(name)){
  const stride=clamp(.36+speed/8,.42,1.12),cut=clamp(turn/3.8,-1,1),launch=clamp(accel/16,-1,1);
  for(const side of ['L','R']){
   const sign=side==='L'?-1:1;
   p.feet[side][1]*=stride;
   p.feet[side][0]+=sign*Math.abs(cut)*.055;
  }
  p.roll-=cut*.20;
  p.hip[0]-=cut*.045;
  p.hip[2]-=Math.abs(cut)*.035;
  p.lean+=launch*.08;
  p.head[0]+=launch*.05;p.head[1]-=cut*.17;
  p.twist+=.035*wave*(style-1);
  // Braking lowers the hips and opens the arms without freezing the foot cycle.
  if(launch<-.20){p.hip[2]+=launch*.045;p.hands.L[0]-=.075*-launch;if(!owner)p.hands.R[0]+=.075*-launch;}
  if(name==='stumble'){
   const beat=Math.sin(time*13+style),recover=.5+.5*beat;
   p.roll+=.12*beat;p.hip[2]-=.02*recover;p.hands.L[2]+=.07*recover;
  }
 }
 if(['push','drive','wrap','passset'].includes(name)){
  const recoil=pulse(contactAge/.23)*clamp(impact/7,.18,1);
  p.hip[2]-=.047*recoil;p.lean-=.105*recoil;p.head[0]+=.085*recoil;
  // The same independent pressure cycle reads as blocking, tackling or a pile.
  const strain=Math.sin(time*(7.4+style*.4)+style*2.7);
  p.roll+=.027*strain;p.twist+=.026*Math.cos(time*5.6+style);
  p.hands.L[1]+=.019*strain;p.hands.R[1]-=.019*strain;
 }
 if(owner&&!['throw','lob','zip','catch','highpoint','reachcatch','backshoulder','reach'].includes(name))p.ball='tuckR';
 return p;
}

const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
// Directional compression / follow-through, reusable for a tackle, block or bump.
export function hitMotion(base,age,power,forward,lateral,delivering=false,owner=false){
 const p=copy(base);
 if(age<-.10||age>.4)return p;
 const load=age<0?Math.sin(Math.PI*clamp((age+.10)/.1))*.32:0;
 const snap=age>=0?smooth(age/.065)*(1-smooth((age-.07)/.29)):0;
 const weight=power*snap;
 p.hip[2]-=power*load*.085+weight*(delivering?.10:.13);
 p.lean+=load*.18+(delivering?.22:forward*.40)*weight;
 p.roll+=lateral*weight*.27;
 p.twist+=lateral*weight*.17;
 p.head[0]+=(delivering?.09:-.10)*weight;
 if(!owner){p.hands.L[1]+=.11*weight;p.hands.R[1]+=.11*weight;}
 else {p.hands.L[0]-=.08*weight;p.ball='tuckR';}
 return p;
}

// Three short touchdown personalities. All keep possession in the tucked arm.
export function celebrateMotion(base,time,style=0,owner=true){
 const p=copy(base),fade=smooth(time/.16)*(1-smooth((time-1.05)/.30));
 const side=owner?'L':style%2?'L':'R',sign=side==='L'?-1:1;
 if(style%3===0){
  const hop=Math.sin(Math.PI*clamp((time-.18)/.50));
  p.body.lift+=.24*hop*hop;
  p.hands[side]=[sign*.25,.08,.52];
  p.hip[2]-=.07*Math.sin(Math.PI*clamp(time/.20))*fade;
  p.head[0]+=.15*fade;p.twist+=.09*Math.sin(time*7)*fade;
 }else if(style%3===1){
  const beat=Math.sin(time*11);
  p.hip[0]+=.075*beat*fade;p.roll+=.11*beat*fade;p.twist+=.22*Math.sin(time*7)*fade;
  p.feet.L[2]+=.09*Math.max(0,beat)*fade;p.feet.R[2]+=.09*Math.max(0,-beat)*fade;
  p.hands[side]=[sign*.45,.08,-.03+.08*beat];
 }else{
  const pump=Math.sin(Math.PI*clamp(time/.60));
  p.hands[side]=[sign*(.20+.23*pump),.24+.21*pump,.27+.12*pump];
  p.twist+=sign*.19*pump;p.lean-=.08*pump;p.head[1]-=sign*.16*pump;
 }
 // Fade arms back as well as the hips, so walking can take over without a snap.
 for(const s of ['L','R'])p.hands[s]=p.hands[s].map((v,k)=>base.hands[s][k]+(v-base.hands[s][k])*fade);
 p.elbows[side]=p.elbows[side].map((v,k)=>v+([sign*.8,-.4,-.1][k]-v)*fade);
 if(owner)p.ball='tuckR';
 return p;
}

export function escapeMotion(base,age,style=0,owner=false){
 const p=copy(base),w=Math.sin(Math.PI*clamp(age/.34));
 if(owner){
  p.hands.L=p.hands.L.map((v,k)=>v+([-.60,.43,-.15][k]-v)*w);
  p.roll+=.16*w;p.twist+=.17*w;p.head[1]+=.14*w;p.ball='tuckR';
 }else{
  p.hands.L[0]-=.15*w;p.hands.R[0]+=.13*w;
  p.hands.L[2]+=.19*w;p.roll+=Math.sin(age*17)*.17*w;
 }
 return p;
}


// A compact shoulder check. Hands stay near the player's own pads; there is no
// reach, partner targeting or hold. It releases back into locomotion in 0.36 s.
export function popMotion(base,age,power=1,owner=false){
 const p=copy(base),load=smooth((age+.14)/.14),release=1-smooth((age-.035)/.29),w=load*release;
 if(age<-.14||age>.36)return p;
 p.hip[2]-=.085*w;
 p.lean+=(owner?-.30:.27)*w*power;
 p.twist+=(owner?-.10:.28)*w;
 p.head[0]+=(owner?-.10:.12)*w;
 for(const [side,sign]of [['L',-1],['R',1]]){
  if(owner&&side==='R')continue;
  const guard=[sign*.34,.12,owner?-.22:-.18];
  p.hands[side]=p.hands[side].map((v,k)=>v+(guard[k]-v)*w);
  p.elbows[side]=p.elbows[side].map((v,k)=>v+([sign*.9,-.7,-.4][k]-v)*w);
 }
 if(owner)p.ball='tuckR';
 return p;
}

export function pilePressure(base,{weight=0,role='support',pressure=[0,0],heading=0,age=1,time=0,carrier=0}={}){
 if(weight<.001)return base;
 const p=copy(base),forward=pressure[0]*Math.sin(heading)-pressure[1]*Math.cos(heading),side=pressure[0]*Math.cos(heading)+pressure[1]*Math.sin(heading);
 const arrival=Math.exp(-Math.max(0,age)*5)*Math.sin(Math.max(0,age)*12),sway=Math.sin(time*4.4+carrier*.7)*.014;
 const compress=(role==='carrier'?.075:role==='tackler'?.040:.020)+.025*arrival;
 p.hip[2]-=compress*weight;p.lean+=(role==='tackler'?.09:.03)*weight+forward*(arrival*.07+sway)*weight;
 p.roll+=side*(arrival*.065+sway)*weight;p.hip[0]+=side*.016*weight;p.hip[1]+=forward*.015*weight;
 p.head[0]+=.06*weight;
 if(role==='carrier'){p.hands.L[0]-=.05*weight;p.ball='tuckR';}
 return p;
}

// Small upper-body transitions, deliberately independent of planted feet and root
// motion. Contact, throw/catch and impact layers retain priority in the caller.
export function approachMotion(base,weight,{owner=false,style=0}={}){
 const p=copy(base),w=clamp(weight);
 if(owner){
  // The free glove closes over the front of the tucked ball. Right arm/ball stays put.
  const target=[.24,.36,-.20];
  p.hands.L=p.hands.L.map((v,k)=>v+(target[k]-v)*w);
  p.elbows.L=p.elbows.L.map((v,k)=>v+([-.78,.15,-.37][k]-v)*w);
  p.head[0]+=.045*w;p.ball='tuckR';
 }else{
  for(const [side,sign] of [['L',-1],['R',1]]){
   const target=[sign*(.32+style*.02),.34,-.19+(side==='L'?.025:-.025)*(style-1)];
   p.hands[side]=p.hands[side].map((v,k)=>v+(target[k]-v)*w);
   p.elbows[side]=p.elbows[side].map((v,k)=>v+([sign*.82,-.40,-.32][k]-v)*w);
  }
  p.head[0]+=.06*w;
 }
 return p;
}
export function shoulderCheck(base,age,angle=0){
 const p=copy(base),w=smooth(age/.20)*(1-smooth((age-.42)/.28));
 p.head[1]+=clamp(angle,-.60,.60)*w;p.head[0]+=.055*w;
 return p;
}
export function settleEquipment(base,age,style=0,owner=false){
 const p=copy(base),w=smooth(age/.20)*(1-smooth((age-.58)/.28));
 if(age<0||age>.86)return p;
 if(style%3===0&&!owner){
  // Brief glove/cuff adjustment in front of the stomach.
  for(const [side,sign] of [['L',-1],['R',1]]){
   const target=[sign*.055,.35,-.34+(side==='L'?.04:0)];
   p.hands[side]=p.hands[side].map((v,k)=>v+(target[k]-v)*w);
  }
  p.head[0]-=.12*w;
 }else if(style%3===1){
  // Free hand brushes the opposite pad, then drops naturally back to the side.
  p.hands.L=p.hands.L.map((v,k)=>v+([.25,.36,-.015][k]-v)*w);
  p.elbows.L=p.elbows.L.map((v,k)=>v+([-.68,.05,-.20][k]-v)*w);
  p.head[1]-=.13*w;
 }else{
  // Relax the shoulders and reset the hands without moving the planted legs.
  for(const side of ['L','R'])if(!(owner&&side==='R')){p.hands[side][2]-=.055*w;p.hands[side][1]+=.07*w;}
  p.head[0]-=.085*w;
 }
 if(owner)p.ball='tuckR';
 return p;
}

// Shared contact poses occupy distinct body heights. Feet remain the support
// planner's targets; only the pelvis/torso fold around the pressure point.
export function pileLayer(base,{role='support',slot=0,weight=0,speed=0}={}){
 const p=copy(base),w=weight*(1-.70*clamp((speed-1.2)/2.5));
 if(role==='carrier'){
  p.hip[2]+=(.76-p.hip[2])*w*.65;p.lean+=(.45-p.lean)*w*.55;
 }else if(role==='tackler'){
  const band=slot%3,height=[.62,.86,.70][band],lean=[.84,.44,.68][band];
  p.hip[2]+=(height-p.hip[2])*w;p.lean+=(lean-p.lean)*w;
  p.twist+=(slot%2?-.13:.13)*w;p.roll+=(slot%2?-.09:.09)*w;
  p.head[0]+=.12*w;
 }else{
  p.hip[2]+=(.88-p.hip[2])*w*.5;p.lean+=(.30-p.lean)*w*.7;
 }
 return p;
}
