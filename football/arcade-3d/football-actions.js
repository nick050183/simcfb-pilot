// Additional brief accents layered over the existing stepping/contact controls.
const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;
const copy=p=>({...p,hip:[...p.hip],head:[...p.head],hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]}});
export function blockHandwork(base,{age,time,style=0}){
 const p=copy(base),v=style%4,cycle=(time*1.45+style*.29)%1,w=Math.sin(Math.PI*clamp((cycle-.12)/.60))*ease((age-.15)/.22),sign=v%2?1:-1,side=sign>0?'R':'L';
 if(v===0){p.hands[side][1]-=.14*w;p.hands[side][2]+=.09*w;p.twist+=sign*.13*w;}
 if(v===1){p.hands[side][0]+=sign*.12*w;p.hands[side][1]+=.09*w;p.lean+=.065*w;}
 if(v===2){p.hands[side][2]-=.17*w;p.hands[side][0]-=sign*.09*w;p.roll+=sign*.055*w;}
 if(v===3){p.hands[side][2]+=.12*w;p.hands[side][1]-=.11*w;p.hip[2]-=.018*w;p.twist-=sign*.16*w;}
 return p;
}
export function routeRelease(base,{age,style=0}){
 const p=copy(base),w=ease((age-.05)/.10)*(1-ease((age-.23)/.24)),v=style%4,sign=v%2?1:-1;
 if(v===0){p.hands.L=p.hands.L.map((n,k)=>mix(n,[-.37,.35,-.20][k],w));p.twist+=.15*w;}
 if(v===1){p.hip[2]-=.045*w;p.lean+=.10*w;p.hands.R[1]+=.12*w;}
 if(v===2){p.hands.L[2]+=.20*w;p.elbows.L[0]-=.10*w;p.twist-=.19*w;}
 if(v===3){p.hands.R[0]+=.11*w;p.hands.R[1]-=.13*w;p.roll-=sign*.075*w;}
 return p;
}
export function releaseFollow(base,{age,style=0,owner=false}){
 const p=copy(base),w=ease(age/.06)*(1-ease((age-.17)/.23)),v=style%3;
 if(owner)return p;
 if(v===0){p.hands.L[2]+=.14*w;p.hands.R[1]+=.13*w;p.twist+=.19*w;}
 if(v===1){p.hands.R[2]+=.26*w;p.hands.R[0]+=.10*w;p.roll-=.10*w;}
 if(v===2){p.hip[2]-=.05*w;p.lean+=.17*w;p.hands.L[1]-=.20*w;p.twist-=.23*w;}
 return p;
}
// The snap. A lineman does not go from his stance to a run in one frame: his hands come off the turf together,
// his hips rise through the first short step and his pads stay low. The live pose takes over through the first
// quarter second; before that the stance is let go of gradually. age: seconds since the snap. stance: his pre-snap pose.
export function fireOff(live,stance,age){
 if(age>=.26)return live;
 const w=ease(age/.26),p=copy(live),lift=ease(age/.18);
 const out={...p,hip:[...p.hip],head:[...p.head],hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]}};
 out.hip[2]=mix(stance.hip[2]+.03,p.hip[2],w);out.hip[1]=mix(stance.hip[1],p.hip[1],w);
 out.lean=mix(stance.lean-.10,p.lean,w);out.head[0]=mix(stance.head[0]-.15,p.head[0],w);
 for(const [hand,sign] of [['L',-1],['R',1]]){
  // both hands rise together off the ground and into the ready fit, instead of one trailing where it was planted
  const up=[sign*.20,.40,-.22+.06*lift];
  out.hands[hand]=stance.hands[hand].map((v,k)=>mix(mix(v,up[k],lift),p.hands[hand][k],w));
  out.elbows[hand]=p.elbows[hand];
 }
 return out;
}