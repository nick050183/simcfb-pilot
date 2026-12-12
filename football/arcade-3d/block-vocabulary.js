// How a man blocks, and how a man takes on a block. Twenty-two ways, chosen once when a block contact begins,
// from the geometry of the meeting (head-up or angled, who was running at whom, pass protection or a run) and a
// stable seed, so the same play always shows the same block and two linemen side by side rarely show the same one.
//
// Each way is a silhouette (pad height, lean, where the hands go) plus an entry (the strike or fit in the first
// quarter second) and a sustain (what keeps moving while the two are locked: re-punches, a shoulder roll, a
// mirror shuffle). It is layered over the existing push loop, planted support steps and the hand-target layer,
// which still aims the palms at the real partner. Nothing here moves a root or decides who wins the block.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;
const pulse=x=>Math.sin(Math.PI*clamp(x));
const copy=p=>({...p,hip:[...p.hip],head:[...p.head],hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]}});
// id, label, who, hip height, lean, hands [x, forward, height] (x is mirrored for the left hand), elbows out,
// entry (the first beat), sustain (what keeps moving), cue
const rows=[
 // ---- the blocker
 ['drive','Drive block','blocker',.70,.86,[.17,.46,-.18],.95,'punch','churn','Hands inside the chest, hips under him, feet churning'],
 ['drive-low','Low drive','blocker',.64,1.00,[.19,.42,-.30],1.0,'dip','churn','Pads under the pads: a lower fit, a slower grind'],
 ['drive-wide','Wide-hand drive','blocker',.72,.80,[.27,.44,-.14],.85,'punch','re-punch','Hands a little wide, resetting them every push'],
 ['reach','Reach block','blocker',.72,.72,[.14,.40,-.20],.90,'hook','swing','The near arm hooks the play-side shoulder; the hips swing round'],
 ['down','Down block','blocker',.66,.98,[.20,.42,-.32],.95,'shoulder','grind','A shoulder into the near hip, head across, driving down the line'],
 ['kickout','Kick-out block','blocker',.74,.92,[.24,.44,-.16],.95,'pop','churn','A puller meets the edge: a pad pop, then wide hands'],
 ['lead','Lead block','blocker',.70,.95,[.22,.40,-.24],.95,'pop','grind','A fullback on a linebacker: shoulder first, then hands'],
 ['stalk','Stalk block','blocker',.86,.32,[.30,.46,.00],.80,'punch','mirror','A receiver on a back: tall, hands high, mirroring his man'],
 ['pass-set','Pass set','blocker',.78,.40,[.18,.48,-.08],.90,'punch','re-punch','Short punch, hands inside, feet alive'],
 ['anchor','Anchor','blocker',.68,.22,[.17,.44,-.16],.95,'sit','brace','Against a bull rush: sit the hips and hold the line'],
 ['double-post','Double team, post','blocker',.70,.84,[.16,.46,-.20],.90,'punch','churn','The first man on a double: square, driving the inside half'],
 ['double-drive','Double team, drive','blocker',.72,.82,[.16,.46,-.20],.90,'hip','churn','The second man: hip to hip with his partner, outside hand low'],
 // ---- the man taking the block
 ['bull','Bull rush','defender',.70,.80,[.16,.48,-.14],.95,'punch','churn','Hands in the chest, drive him back'],
 ['lockout','Lock-out','defender',.78,.52,[.22,.60,-.06],.85,'punch','shake','Arms extended, eyes in the backfield'],
 ['stack','Two-gap stack','defender',.74,.62,[.24,.56,-.08],.90,'punch','shake','Square and wide, controlling the blocker'],
 ['squeeze','Squeeze','defender',.72,.82,[.18,.42,-.22],.95,'shoulder','grind','A linebacker on a lead blocker: inside shoulder down, squeeze the hole'],
 ['spill','Spill','defender',.74,.74,[.22,.44,-.18],.95,'shoulder','grind','Attack the outside shoulder of the puller and turn it back inside'],
 ['edge','Edge rush','defender',.80,.58,[.20,.50,-.10],.90,'long-arm','lean','Long arm on the near shoulder, body leaning round the corner'],
 ['long-arm','Long-arm','defender',.78,.60,[.18,.60,-.08],.90,'long-arm','shake','One arm locked out on the chest, the other free'],
 ['swim-prep','Hand fight','defender',.80,.56,[.22,.46,-.12],.85,'punch','fight','Working the hands for a swim or a rip'],
 ['hold-point','Hold the point','defender',.72,.70,[.20,.46,-.16],.95,'dip','churn','Low and square, not giving ground'],
 ['read','Read and react','defender',.82,.44,[.24,.44,-.14],.85,'punch','shake','Upright, hands on him, reading the back']
];
export const BLOCK_PROFILES=rows.map(([id,label,who,hip,lean,hands,elbow,entry,sustain,cue],index)=>Object.freeze({id,label,who,hip,lean,hands,elbow,entry,sustain,cue,index}));
export const blockProfile=id=>BLOCK_PROFILES.find(p=>p.id===id)||null;
const hash=(seed,actor,other,tick)=>(Math.imul(seed+11,2654435761)^Math.imul(actor+5,2246822519)^Math.imul(other+13,3266489917)^Math.imul(tick+3,668265263))>>>0;
const pick=(h,list)=>list[(Math.imul(h^(h>>>16),0x85ebca6b)>>>0)%list.length];
// blocker: true when the actor is the one blocking. role/otherRole: the position ids. forward/side: where the
// partner is in the actor's frame at the meeting. approach: how fast the actor closed before contact. passPro:
// a pass-protection block. double: another blocker on the same defender. lateral: the actor's sideways speed.
export function chooseBlock({seed=0,actor=0,other=0,tick=0,blocker=true,role='',otherRole='',forward=1,side=0,approach=0,passPro=false,double=false,lateral=0,forced}){
 if(forced&&blockProfile(forced))return blockProfile(forced);
 const h=hash(seed,actor,other,tick),skill=/^(WR|TE)/.test(role)&&/^(CB|S|DB|NB)/.test(otherRole);
 let id;
 if(blocker){
  if(passPro)id=approach<-1.2?'anchor':'pass-set';
  else if(skill)id='stalk';
  else if(double)id=pick(h,['double-post','double-drive']);
  else if(approach>4.2)id=/^(FB|TE)/.test(role)?'lead':'kickout';
  else if(Math.abs(side)>.55)id=Math.abs(lateral)>1.4?'reach':'down';
  else id=pick(h,['drive','drive','drive-low','drive-wide']);
 }else{
  if(passPro){
   if(Math.abs(side)>.45&&/^DE/.test(role))id='edge';
   else id=pick(h,['bull','bull','long-arm','swim-prep','lockout']);
  }else if(/^(MIKE|WILL|SAM|LB|S_|DB)/.test(role))id=pick(h,[approach>3?'spill':'squeeze','read','squeeze']);
  else id=pick(h,['stack','hold-point','lockout','bull','hold-point']);
 }
 return blockProfile(id);
}
// The block layer: entry, silhouette and sustain, applied over the push loop. age: seconds since the contact
// began. side: which side the partner is on (+1 right). strain: how much of a pile load he carries (0..1).
export function blockMotion(base,profile,{age=0,time=0,style=0,side=1,strain=0,closing=0}={}){
 if(!profile)return base;
 const p=copy(base),w=ease(age/.16),s=side>=0?1:-1,v=style%4;
 // the silhouette: pad height, lean and the hands, faded in over the first sixth of a second
 p.hip[2]=mix(p.hip[2],profile.hip,w*.85);p.lean=mix(p.lean,profile.lean,w*.8);
 p.head[0]=mix(p.head[0],Math.max(.08,profile.lean*.55),w);
 for(const [hand,sign] of [['L',-1],['R',1]]){
  const target=[sign*profile.hands[0],profile.hands[1],profile.hands[2]];
  p.hands[hand]=p.hands[hand].map((n,k)=>mix(n,target[k],w*.9));
  p.elbows[hand]=p.elbows[hand].map((n,k)=>mix(n,[sign*profile.elbow,-.2,-.4][k],w));
 }
 // ---- the entry: the first beat of contact
 const beat=pulse(age/.22);
 switch(profile.entry){
  case 'punch':for(const hand of ['L','R'])p.hands[hand][1]+=.13*beat;p.lean+=.05*beat;p.hip[2]-=.02*beat;break;
  case 'dip':p.hip[2]-=.10*pulse((age+.06)/.26);p.lean+=.14*pulse((age+.06)/.26);break;
  case 'pop':p.hip[2]-=.09*beat;p.lean+=.16*beat;p.roll-=s*.10*beat;p.head[0]+=.05*beat;
   for(const hand of ['L','R'])p.hands[hand][1]-=.08*beat;break;
  case 'shoulder':p.roll-=s*.16*beat;p.twist+=s*.14*beat;p.lean+=.10*beat;p.head[1]-=s*.18*beat;
   p.hands[s>0?'R':'L'][1]-=.10*beat;break;
  case 'hook':p.twist+=s*.30*w;p.hip[0]+=s*.06*w;p.roll-=s*.06*w;
   {const near=s>0?'R':'L',far=near==='R'?'L':'R';p.hands[near]=p.hands[near].map((n,k)=>mix(n,[s*.08,.36,-.18][k],w));p.hands[far]=p.hands[far].map((n,k)=>mix(n,[-s*.26,.46,-.16][k],w));}break;
  case 'sit':p.hip[2]-=.06*w;p.hip[1]-=.05*w;p.lean-=.08*w*ease(clamp(closing/2));break;
  case 'hip':p.twist+=s*.22*w;p.hip[0]+=s*.05*w;
   {const inner=s>0?'R':'L',outer=inner==='R'?'L':'R';p.hands[inner]=p.hands[inner].map((n,k)=>mix(n,[s*.12,.46,-.18][k],w));p.hands[outer]=p.hands[outer].map((n,k)=>mix(n,[-s*.34,.28,-.34][k],w));}break;
  case 'long-arm':{const arm=s>0?'R':'L',free=arm==='R'?'L':'R';p.hands[arm]=p.hands[arm].map((n,k)=>mix(n,[s*.14,.64,-.06][k],w));p.elbows[arm]=[s*.6,-.1,-.2];p.hands[free]=p.hands[free].map((n,k)=>mix(n,[-s*.30,.26,-.24][k],w));p.twist-=s*.14*w;p.roll+=s*.08*w;}break;
 }
 // ---- the sustain: what keeps moving while they are locked up
 const t=time*6.2832,on=ease((age-.18)/.14);
 switch(profile.sustain){
  case 'churn':{const beat2=Math.sin(t*.55+style);p.roll+=.03*beat2*on;p.hip[2]-=.012*Math.abs(beat2)*on;p.head[0]+=.02*beat2*on;break;}
  case 're-punch':{const cycle=((time*1.5+style*.29)%1),re=pulse((cycle-.1)/.35)*on;for(const hand of ['L','R'])p.hands[hand][1]+=.10*re;p.lean+=.04*re;break;}
  case 'swing':{const sw=pulse(clamp((age-.15)/.45));p.hip[0]+=s*.05*sw*on;p.twist+=s*.12*sw*on;p.roll-=s*.05*Math.sin(t*.5)*on;break;}
  case 'grind':{const g=Math.sin(t*.45+style*1.3);p.lean+=.04*g*on;p.roll-=s*.04*Math.abs(g)*on;p.hip[2]-=.015*Math.max(0,g)*on;break;}
  case 'mirror':{const m=Math.sin(t*.35+style*2.1);p.hip[0]+=.04*m*on;p.roll+=.05*m*on;p.twist-=.08*m*on;const re=pulse((((time*1.2+style*.31)%1)-.1)/.3)*on;for(const hand of ['L','R'])p.hands[hand][1]+=.08*re;break;}
  case 'brace':{p.hip[2]-=.02*on;p.lean-=.03*Math.max(0,Math.sin(t*.7))*on;break;}
  case 'shake':{const sh=Math.sin(t*.9+style);p.roll+=.025*sh*on;p.twist+=.03*Math.cos(t*.7+style)*on;p.hands.L[2]+=.02*sh*on;p.hands.R[2]-=.02*sh*on;break;}
  case 'lean':{p.twist-=s*.10*on;p.roll+=s*.06*on;p.lean+=.04*Math.sin(t*.5)*on;break;}
  case 'fight':{const cycle=(time*1.45+style*.29)%1,f=pulse((cycle-.12)/.60)*on,hand=v%2?'R':'L',sign=hand==='R'?1:-1;
   if(v===0){p.hands[hand][1]-=.14*f;p.hands[hand][2]+=.09*f;p.twist+=sign*.13*f;}
   if(v===1){p.hands[hand][0]+=sign*.12*f;p.hands[hand][1]+=.09*f;p.lean+=.065*f;}
   if(v===2){p.hands[hand][2]-=.17*f;p.hands[hand][0]-=sign*.09*f;p.roll+=sign*.055*f;}
   if(v===3){p.hands[hand][2]+=.12*f;p.hands[hand][1]-=.11*f;p.hip[2]-=.018*f;p.twist-=sign*.16*f;}break;}
 }
 // under a pile load the whole silhouette sinks and leans a touch more
 p.hip[2]-=.04*strain;p.lean+=.06*strain;
 return p;
}
// Getting off a block (BLOCK_SHED). Six moves, chosen once per shed from the seed and the geometry: a swim goes
// over the top, a rip comes under with the near arm, a spin turns the whole body away round the planted foot,
// a push-pull jerks the blocker's shoulder and steps past, a club-and-swipe knocks the hands down, a bull-through
// simply drives him off. The spin is the one that turns the body: it rotates the figure round its planted foot
// (body yaw) while the simulator carries the root along.
export const SHED_MOVES=['rip','swim','spin','push-pull','club-swipe','bull-through'];
export function chooseShed({seed=0,actor=0,other=0,tick=0,lateral=0,forward=0,build='medium',forced}){
 if(forced&&SHED_MOVES.includes(forced))return forced;
 const h=hash(seed,actor,other,tick);
 if(Math.abs(lateral)>2.6&&forward<1.5)return 'spin';
 if(forward>3.2)return pick(h,['bull-through','rip','club-swipe']);
 if(build==='lineman')return pick(h,['rip','push-pull','bull-through','swim','club-swipe']);
 return pick(h,['rip','swim','swim','push-pull','club-swipe','spin']);
}
export function shedMotion(base,move,{age=0,side=1,style=0}={}){
 const p=copy(base),s=side>=0?1:-1,near=s>0?'R':'L',far=near==='R'?'L':'R',ns=s,fs=-s;
 const w=pulse(age/.40),late=ease((age-.08)/.32);
 switch(move){
  case 'rip':p.twist+=s*.30*w;p.roll+=s*.08*w;p.hip[2]-=.06*w;p.lean+=.06*w;
   p.hands[near]=p.hands[near].map((n,k)=>mix(n,[ns*.17,.40,-.46+.70*late][k],w));p.elbows[near]=[ns*.5,.1,-.6];
   p.hands[far]=p.hands[far].map((n,k)=>mix(n,[fs*.40,.30,-.26][k],w));p.head[1]-=s*.12*w;break;
  case 'swim':p.twist+=s*.26*w;p.lean-=.04*w;
   p.hands[near]=p.hands[near].map((n,k)=>mix(n,[ns*(.28-.30*late),.24+.16*late,.38-.10*late][k],w));p.elbows[near]=[ns*.9,.2,.5];
   p.hands[far]=p.hands[far].map((n,k)=>mix(n,[fs*.36,.44,-.22][k],w));p.head[1]-=s*.10*w;break;
  case 'spin':{const u=ease(age/.46);p.body={...p.body,yaw:(p.body.yaw||0)-s*6.2832*u,pivot:[s*.16,.12,0]};
   p.hip[2]-=.05*w;p.lean+=.10*w;p.twist+=s*.20*w;
   for(const hand of ['L','R'])p.hands[hand]=p.hands[hand].map((n,k)=>mix(n,[(hand==='L'?-1:1)*.30,.26,-.18][k],w));break;}
  case 'push-pull':{const pull=pulse(age/.20),push=pulse((age-.14)/.22);
   p.hands[near]=p.hands[near].map((n,k)=>mix(n,[ns*.22,.46-.22*pull+.26*push,-.14][k],w));p.hands[far]=p.hands[far].map((n,k)=>mix(n,[fs*.22,.44+.20*push,-.16][k],w));
   p.lean+=.10*pull-.06*push;p.twist+=s*.24*push;p.hip[2]-=.04*w;break;}
  case 'club-swipe':{const club=pulse(age/.18),swipe=pulse((age-.10)/.24);
   p.hands[far]=p.hands[far].map((n,k)=>mix(n,[fs*(.40-.30*club),.34,.20-.50*club][k],w));p.hands[near]=p.hands[near].map((n,k)=>mix(n,[ns*(.36-.46*swipe),.36,-.10-.20*swipe][k],w));
   p.twist+=s*.28*swipe;p.roll+=s*.06*w;p.head[1]-=s*.14*w;break;}
  case 'bull-through':p.lean+=.16*w;p.hip[2]-=.08*w;for(const hand of ['L','R'])p.hands[hand][1]+=.14*w;p.head[0]+=.06*w;break;
 }
 return p;
}
