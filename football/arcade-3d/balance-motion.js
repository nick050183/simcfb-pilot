// Presentation of simulator balance and grounded intervals. A slow speed alone
// is never evidence of a fall; live positions and recovery deadlines stay exact.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
export function balanceResponse(base,{weight,sign=1,owner=false,engaged=false}){
 if(weight<.001)return base;
 const w=weight*(engaged?.42:1),p={...base,hip:[...base.hip],head:[...base.head],hands:{...base.hands},elbows:{...base.elbows}};
 p.hip[2]-=.13*w;p.lean+=.21*w;p.roll+=sign*.12*w;p.head[0]-=.07*w;
 const side=owner?'L':sign<0?'L':'R',s=side==='L'?-1:1;
 p.hands[side]=base.hands[side].map((v,k)=>v+([s*.15,.16,-.07][k])*w);
 p.elbows[side]=base.elbows[side].map((v,k)=>v+([s*.09,.08,0][k])*w);
 return p;
}
export function supportLoss(base,rest,{age,duration=.34,sign=1,owner=false,blend}){
 const u=clamp(age/duration),knee=blend(base,base,0);
 knee.hip[2]-=.23;knee.lean+=.30;knee.roll+=sign*.10;
 knee.body={...knee.body,center:false,centerBlend:base.body.centerBlend??(base.body.center?1:0),groundBlend:base.body.groundBlend??(base.body.ground===undefined?0:1)};
 knee.feet={...knee.feet,L:[...knee.feet.L],R:[...knee.feet.R]};
 const side=sign<0?'L':'R',other=side==='L'?'R':'L';
 knee.feet[side][1]-=.17;knee.feet[other][1]+=.07;
 const hand=owner?'L':side,s=hand==='L'?-1:1;
 knee.hands={...knee.hands,[hand]:[s*.34,.40,-.42]};
 knee.elbows={...knee.elbows,[hand]:[s*.80,.28,-.38]};
 // One knee loses support, free hand braces, then momentum brings the torso
 // over it. The two stages overlap so this is not a pause followed by a flop.
 const loaded=blend(base,knee,ease(u/.47));
 const landed={...rest,body:{...rest.body,center:false,centerBlend:1,groundBlend:1}};
 return blend(loaded,landed,ease((u-.24)/.76));
}
