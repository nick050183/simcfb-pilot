import {receptionBody} from './reception.js';
// The simulator names the breaker. These gestures never pick a new defender,
// award an interception, or move either athlete to manufacture a contest.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
export const BREAKUP_STYLES=['high-swat','over-shoulder-rake','across-body-swat','two-hand-bat','low-rake','closeout-reach','punch-through','leap-tip'];
export function passDefensePlan(data){
 const e=data.events.find(e=>e.type==='INCOMPLETE'&&Number.isInteger(e.brokenUpBy)&&e.brokenUpBy>=0);
 if(!e)return null;
 const tick=e.breakupTick??e.tick,f=data.frames[Math.max(0,tick-1)],before=data.frames[Math.max(0,tick-2)],def=f.players[e.brokenUpBy];
 if(!def||!f.flight)return null;
 const point=e.breakupPoint??f.ball.map((v,k)=>v+(v-before.ball[k])),dx=point[0]-def[0],dy=point[1]-def[1],distance=Math.hypot(dx,dy);
 const seed=((data.seed>>>0)+Math.imul(e.brokenUpBy+1,31)+e.tick)>>>0;
 const style=e.reason==='batted'?(seed%2?3:0):distance>1.45?5:point[2]>2.3&&distance<1.15?7:point[2]>2.05?0:point[2]<1.25?4:seed%3===2?6:1+seed%2;
 const speed=Math.hypot(f.ball[0]-before.ball[0],f.ball[1]-before.ball[1])||1;
 return {actor:e.brokenUpBy,receiver:e.target,tick,time:tick/data.hz,style,name:BREAKUP_STYLES[style],reason:e.reason,
  point,previous:f.ball,distance,flight:[(f.ball[0]-before.ball[0])/speed,(f.ball[1]-before.ball[1])/speed],seed};
}
export function passBreakMotion(base,plan,{age,x,y,heading}){
 if(age<-.30||age>.60)return base;
 const p={...base,hip:[...base.hip],head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{L:[...base.elbows.L],R:[...base.elbows.R]}},v=plan.style;
 const load=ease((age+.30)/.24),release=1-ease((age-.10)/.46),w=load*release;
 const dx=plan.point[0]-x,dy=plan.point[1]-y,c=Math.cos(heading),s=Math.sin(heading);
 const lateral=dx*c+dy*s,forward=dx*s-dy*c,look=Math.atan2(lateral,forward),side=plan.side||(lateral<0?'L':'R'),sign=side==='L'?-1:1;
 const trunk=clamp(-look*.36,-.56,.56);
 p.twist=mix(p.twist,trunk,w);p.head[1]=mix(p.head[1],clamp(-look-trunk,-1.0,1.0),w);
 p.head[0]=mix(p.head[0],clamp((plan.point[2]-1.75)*.35,-.18,.36),w);
 p.hip[2]-=.035*Math.sin(Math.PI*ease((age+.30)/.28))*release;
 p.lean+=clamp(forward*.045,-.035,.10)*w;p.roll-=sign*.045*w;
 const strike=ease((age+.06)/.16),height=clamp((plan.point[2]-1.78)/1.10,-.48,.62);
 // Sweep through the ball line, then recover. A distant credited disruption
 // is a reaching closeout; it never stretches a hand across several yards.
 let target=[sign*.36,.40,height];
 if(v===0)target=[sign*(.28+.15*strike),.22+.15*strike,.64-.30*strike];
 if(v===1)target=[sign*(.28-.18*strike),.41,height+.15-.20*strike];
 if(v===2)target=[sign*(.50-.62*strike),.42,height+.10-.13*strike];
 if(v===3)target=[sign*.20,.32,.62-.42*strike];
 if(v===4)target=[sign*.30,.43,-.18-.38*strike];
 if(v===5)target=[sign*.45,.41,height+.07];
 if(v===6)target=[sign*.15,.40+.20*strike,height+.04];
 if(v===7)target=[sign*(.26-.10*strike),.28,.52+.26*strike];
 p.hands[side]=p.hands[side].map((n,k)=>mix(n,target[k],w));p.elbows[side]=p.elbows[side].map((n,k)=>mix(n,[sign*.84,.05,-.04][k],w));
 const other=side==='L'?'R':'L',os=-sign;
 const support=v===3?[os*.23,.34,.58-.40*strike]:v===6?[os*.15,.40+.20*strike,height+.04]:[os*.37,.18,-.27];
 p.hands[other]=p.hands[other].map((n,k)=>mix(n,support[k],w*(v===3||v===6?1:.65)));
 if(v===6){p.elbows[side]=[sign*.5,-.05,-.1];p.elbows[other]=[os*.5,-.05,-.1];p.lean+=.08*w;}
 return receptionBody(p,{style:plan.point[2]<1.1?'scoop':'brace-catch',speed:2.3,jump:v===7?.30:plan.point[2]>2.08&&plan.distance<1.5?clamp((plan.point[2]-2.02)*.48,0,.26):0,sign},age);
}
// The sim clears flight at the whistle (a batted ball can reset to [0,0,0]).
// Complete that final centimetre of flight, then a short visual deflection and
// turf bounce. Possession, result and every live root remain simulator-owned.
export function breakupBall(plan,clock,hz){
 const age=clock-plan.time;if(age<-1/hz)return null;
 if(age<0)return plan.previous.map((v,k)=>mix(v,plan.point[k],clamp(1+age*hz)));
 const side=plan.seed%2?1:-1,f=plan.flight;
 const vx=f[0]*.9-f[1]*side*.65,vy=f[1]*.9+f[0]*side*.65,h=Math.max(.13,plan.point[2]);
 const fall=(Math.sqrt(4+19.6*(h-.12))-2)/9.8;
 const t=Math.min(age,fall),first=[plan.point[0]+vx*t,plan.point[1]+vy*t,Math.max(.12,h-2*t-4.9*t*t)];
 if(age<=fall)return first;
 const bounce=age-fall,land=clamp(bounce/.50),drift=.25*(1-(1-land)**2);
 return [first[0]+vx*drift,first[1]+vy*drift,.12+.14*Math.sin(Math.PI*clamp(bounce/.28))];
}

// A rare continuation of a real arrival, not a random late hit. The incomplete
// result is already final; this only finishes momentum visible at that instant.
export function receiverCollisionPlan(data,defense){
 if(!defense||defense.reason!=='breakup'||defense.receiver<0)return null;
 const f=data.frames[defense.tick],before=data.frames[Math.max(0,defense.tick-5)],r=f?.players[defense.receiver];
 if(!r||(r[8]||0)>defense.time||Math.hypot(defense.point[0]-r[0],defense.point[1]-r[1])>1.5)return null;
 let best=null;
 for(let actor=0;actor<data.actors.length;actor++){
  if(data.actors[actor].team!=='defense')continue;
  const d=f.players[actor],b=before.players[actor],q=before.players[defense.receiver];
  if((d[8]||0)>defense.time||(d[9]||0)>defense.time||f.contacts.some(c=>c[0]===actor||c[1]===actor))continue;
  const dx=r[0]-d[0],dy=r[1]-d[1],gap=Math.hypot(dx,dy);
  if(gap>1.30||gap<.20)continue;
  const vx=b[2]-q[2],vy=b[3]-q[3],closing=(vx*dx+vy*dy)/gap;
  if(closing<4.6)continue;
  const hitAt=Math.max(0,Math.min(.10,(gap-.82)/closing)),separation=Math.hypot(dx-vx*hitAt,dy-vy*hitAt);
  if(separation>.86)continue; // a glancing fly-by is not a body collision
  const dir=[dx/gap,dy/gap],mx=q[2]*.45+dir[0]*closing,my=q[3]*.45+dir[1]*closing,n=Math.hypot(mx,my)||1;
  const plan={actor,receiver:defense.receiver,time:defense.time+hitAt,delay:hitAt,closing,power:clamp((closing-2)/9,.3,1),direction:[mx/n,my/n],gap,separation,tick:defense.tick};
  if(!best||plan.closing>best.closing)best=plan;
 }
 return best;
}
