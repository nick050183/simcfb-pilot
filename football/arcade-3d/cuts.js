// Changes of direction. The simulator does not know a cut happened: it only hands the viewer a path. So the
// viewer reads the path itself: a change of travel direction of 30 degrees or more inside half a second at
// running speed is a cut, and the body is given one. Which kind depends on how sharp it was, how fast he was
// going and whether he slowed first:
//   speed-cut    a shallow bend at speed: lean and a wide outside foot, nothing more
//   plant-cut    the classic: the outside foot plants wide, hips drop, shoulders lead, the body leans in
//   jump-cut     a sharp cut at speed: a short two-footed hop sideways and a re-plant
//   stop-and-go  he slows almost to a stop, chops his feet, and bursts off the other way
//   break        a defender who reverses: plants, drops his hips and drives at the ball
// Everything is a layer over the live gait; the simulator's path is still exactly where he goes.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const DEG=Math.PI/180;
const hash=s=>{let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
export const CUT_KINDS=['speed-cut','plant-cut','jump-cut','stop-and-go','break'];
// data: the film. Returns, per actor, the cuts in it: {tick, time, kind, side, angle, speed}. side is +1 for a
// turn to the player's right. Cuts inside contact, or within 0.4 s of another cut, are not counted.
export function cutPlans(data){
 const hz=data.hz,F=data.frames,W=Math.round(.25*hz),plans=data.actors.map(()=>[]);
 for(let i=0;i<data.actors.length;i++){
  const dir=F.map(f=>{const p=f.players[i],s=Math.hypot(p[2],p[3]);return s>1.2?Math.atan2(p[2],-p[3]):null;});
  const speed=F.map(f=>{const p=f.players[i];return Math.hypot(p[2],p[3]);});
  const touched=F.map(f=>f.contacts.some(([a,b])=>a===i||b===i));
  let last=-999;
  for(let k=W;k<F.length-W;k++){
   const a=dir[k-W],b=dir[k+W];if(a===null||b===null||touched[k]||k-last<.4*hz)continue;
   const change=delta(a,b),angle=Math.abs(change)/DEG;
   if(angle<30)continue;
   // the moment of the cut is where the direction is changing fastest in the window
   let peak=k,rate=0;
   for(let j=k-W+2;j<=k+W-2;j++){if(dir[j-2]===null||dir[j+2]===null)continue;const r=Math.abs(delta(dir[j-2],dir[j+2]));if(r>rate){rate=r;peak=j;}}
   if(peak!==k)continue;                       // only count a window centred on its own peak
   const before=Math.max(...speed.slice(Math.max(0,k-W*2),k)),low=Math.min(...speed.slice(k-W,k+W)),after=Math.max(...speed.slice(k,Math.min(F.length,k+W*2)));
   if(Math.max(before,after)<2.2)continue;
   const h=hash(`${data.seed}:${i}:${k}`),defense=data.actors[i].team==='defense';
   let kind;
   if(angle>110)kind=defense?'break':'stop-and-go';
   else if(low<1.6&&before>3)kind='stop-and-go';
   else if(angle<45&&before>3.8)kind='speed-cut';
   else if(angle>62&&before>3.6)kind=h%3?'jump-cut':'plant-cut';
   else kind='plant-cut';
   // right-handed convention: a positive change of heading is a turn to his left
   plans[i].push({tick:k,time:k/hz,kind,side:change>0?-1:1,angle,speed:before,low});
   last=k;
  }
 }
 return plans;
}
// The body of a cut. age: seconds from the plant (negative before it). Returns the layer and the plant weight
// the foot controller uses to widen the outside foot and drop the hips.
export function cutWeight(cut,age){
 if(!cut)return 0;
 const early=cut.kind==='stop-and-go'?.32:.16,late=cut.kind==='stop-and-go'?.30:.24;
 return ease((age+early)/early)*(1-ease(age/late));
}
export function cutMotion(base,cut,age,{owner=false,scale=1}={}){
 const w=cutWeight(cut,age)*scale;if(w<.005)return base;
 const p={...base,hip:[...base.hip],head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{L:[...base.elbows.L],R:[...base.elbows.R]},feet:{L:[...base.feet.L],R:[...base.feet.R]},body:{...base.body}};
 const s=cut.side,sharp=clamp((cut.angle-30)/60),into=w*(.5+.5*sharp);
 // lean into the new direction (his near shoulder drops), shoulders and eyes turn first
 p.roll+=s*.22*into;p.twist-=s*.26*into;p.head[1]-=s*.38*w;p.lean+=.08*into;
 const outside=s>0?'L':'R',inside=outside==='L'?'R':'L',os=outside==='L'?-1:1;
 switch(cut.kind){
  case 'speed-cut':p.hip[2]-=.03*w;break;
  case 'plant-cut':p.hip[2]-=.09*w;p.hip[0]-=s*.05*w;
   // the outside arm swings across the body, the inside one back
   if(!(owner&&outside==='R'))p.hands[outside]=p.hands[outside].map((n,k)=>mix(n,[os*.08,.30,-.22][k],w*.8));
   if(!(owner&&inside==='R'))p.hands[inside]=p.hands[inside].map((n,k)=>mix(n,[-os*.44,-.08,-.30][k],w*.6));
   break;
  case 'jump-cut':{const hop=Math.sin(Math.PI*clamp((age+.08)/.22));
   // (the boots stay planted: the hop is in the hips and the chest, a quick rise and re-sink)
   p.hip[2]+=.05*hop*w-.07*w*(1-hop);p.lean+=.06*hop*w;p.head[0]+=.04*hop*w;break;}
  case 'stop-and-go':{const brake=ease((age+.32)/.18)*(1-ease((age+.02)/.12)),go=ease(age/.12)*(1-ease((age-.22)/.12));
   p.lean-=.18*brake;p.hip[2]-=.10*brake+.06*go;p.lean+=.22*go;p.head[0]+=.06*go;
   if(!(owner&&outside==='R'))p.hands[outside][0]+=os*.10*brake;if(!(owner&&inside==='R'))p.hands[inside][0]-=os*.10*brake;break;}
  case 'break':{const drive=ease(age/.14);
   p.hip[2]-=.12*w;p.lean+=.20*w*drive;p.head[0]+=.08*w;
   for(const [hand,sign] of [['L',-1],['R',1]])if(!(owner&&hand==='R'))p.hands[hand]=p.hands[hand].map((n,k)=>mix(n,[sign*.26,.36,-.18][k],w*.7));break;}
 }
 if(owner)p.ball='tuckR';
 return p;
}
