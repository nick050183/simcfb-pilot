import {legacyMotion,engageMotion,contactBeat} from './contact-motions.js';
import {CONTACT_ADDITIONS} from './contact-additions.js';
// One hundred authored single-athlete contact responses on the existing rig.
// Geometry chooses a compatible family; the seed chooses a stable variation.
// None of these profiles owns a live root, possession, outcome or partner.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const ease=x=>{x=clamp(x);return x*x*(3-2*x);};
const mix=(a,b,w)=>a+(b-a)*w;
const copy=p=>({...p,hip:[...p.hip],head:[...p.head],hands:{L:[...p.hands.L],R:[...p.hands.R]},elbows:{L:[...p.elbows.L],R:[...p.elbows.R]},feet:{L:[...p.feet.L],R:[...p.feet.R]},body:{...p.body}});
// id, label, approach, loading motif, arm finish, leg finish, fall seconds,
// loading emphasis, turning emphasis, defender follow-through.
const rows={
 wrap:[
 ['rib-clamp','Rib clamp','front','compress','cover','stagger',.38,.85,.10,'follow'],
 ['waist-cinch','Waist cinch','any','sink','waist','compact',.43,1.00,.06,'follow'],
 ['near-arm-clamp','Near-arm clamp','side','hook','one-post','trail',.40,.85,.24,'follow'],
 ['staggered-lock','Staggered lock','front','brace','forearm','split',.37,.76,-.12,'follow'],
 ['shoulder-and-rib','Shoulder and rib','side','hinge','cover','offset',.39,.86,.16,'follow'],
 ['low-body-clamp','Low body clamp','front','sink','waist','knee-fold',.44,1.07,.04,'kneel'],
 ['rear-waist-lock','Rear waist lock','rear','hook','waist','trail',.45,.82,-.14,'follow'],
 ['high-low-lock','High-low lock','any','brace','high-low','offset',.40,.78,.12,'follow'],
 ['under-arm-squeeze','Under-arm squeeze','side','uncoil','forearm','compact',.41,.92,-.19,'follow'],
 ['regrip-and-drive','Regrip and drive','any','drive','repost','stagger',.42,.94,.06,'follow']],
 pop:[
 ['square-pad-pop','Square pad pop','front','recoil','cover','split',.28,1.00,.02,'brace'],
 ['near-shoulder-pop','Near-shoulder pop','side','turn','one-post','offset',.30,.94,.26,'brace'],
 ['rising-pad-pop','Rising pad pop','front','uncoil','high-low','trail',.29,1.08,-.07,'brace'],
 ['low-pad-pop','Low pad pop','front','compress','waist','knee-fold',.30,1.10,.04,'kneel'],
 ['braced-sternum-pop','Braced chest pop','front','brace','forearm','stagger',.27,.90,-.11,'brace'],
 ['cross-body-pop','Cross-body pop','side','hook','cross','cross-step',.31,.90,.29,'brace'],
 ['running-shoulder-pop','Running shoulder pop','any','drive','repost','long-trail',.29,.87,.14,'brace'],
 ['late-balance-pop','Balance-breaking pop','any','recoil','one-post','heel-fold',.33,.82,-.22,'kneel'],
 ['short-lever-pop','Short-lever pop','side','compress','forearm','compact',.26,1.05,.18,'brace'],
 ['glancing-rib-pop','Glancing rib pop','side','hinge','cover','scissor',.32,.78,-.27,'brace']],
 push:[
 ['two-hand-collapse','Two-hand collapse','front','compress','forearm','knee-fold',.41,1.04,.02,'kneel'],
 ['shoulder-fold','Shoulder fold','side','hinge','one-post','offset',.38,.91,.21,'follow'],
 ['post-and-tip','Post and tip','front','brace','repost','heel-fold',.43,.79,-.15,'brace'],
 ['low-pad-drive','Low pad drive','front','drive','waist','long-trail',.40,.95,.04,'follow'],
 ['one-arm-steer-down','One-arm steer down','side','hook','cross','cross-step',.44,.76,.32,'kneel'],
 ['forearm-press','Forearm press','front','hinge','forearm','split',.39,.94,-.10,'brace'],
 ['stagger-and-fold','Stagger and fold','any','brace','one-post','stagger',.46,.86,.13,'follow'],
 ['hip-line-push','Hip-line push','side','sink','waist','compact',.42,1.00,-.18,'kneel'],
 ['shoulder-check-down','Shoulder check down','side','turn','cover','scissor',.36,.89,.25,'brace'],
 ['double-post-drive','Double-post drive','front','drive','repost','trail',.43,.96,-.04,'follow']],
 drag:[
 ['waist-trail','Waist trail','rear','hook','waist','long-trail',.46,.84,.04,'follow'],
 ['near-hip-drag','Near-hip drag','side','sink','one-post','offset',.43,.92,.22,'follow'],
 ['rib-cage-pull','Rib-cage pull','rear','recoil','cover','heel-fold',.44,.83,-.11,'follow'],
 ['one-arm-body-drag','One-arm body drag','side','hook','cross','cross-step',.47,.79,.31,'follow'],
 ['low-wrap-trail','Low-wrap trail','rear','sink','waist','knee-fold',.45,1.03,.06,'kneel'],
 ['turning-waist-pull','Turning waist pull','side','turn','high-low','scissor',.48,.86,-.28,'follow'],
 ['stretched-side-drag','Stretched side drag','side','hinge','one-post','long-trail',.44,.82,.18,'follow'],
 ['staggered-body-pull','Staggered body pull','rear','brace','forearm','stagger',.46,.91,-.14,'follow'],
 ['regrip-trailing-drag','Regrip trailing drag','rear','hook','repost','trail',.49,.76,.13,'follow'],
 ['close-body-drag','Close body drag','any','compress','cover','compact',.42,.96,-.07,'follow']],
 turn:[
 ['plant-and-turn','Plant and turn','side','turn','forearm','stagger',.40,.83,.32,'follow'],
 ['quarter-turn-fold','Quarter-turn fold','side','hinge','cover','cross-step',.43,.94,-.30,'follow'],
 ['inside-shoulder-wheel','Inside-shoulder wheel','side','hook','high-low','offset',.42,.87,.28,'follow'],
 ['hip-check-fold','Hip-check fold','side','sink','waist','scissor',.39,1.00,-.22,'kneel'],
 ['oblique-drive','Oblique drive','any','drive','repost','long-trail',.40,.88,.14,'follow'],
 ['clamp-and-pivot','Clamp and pivot','side','compress','forearm','compact',.45,.91,-.26,'follow'],
 ['outside-arm-steer','Outside-arm steer','side','hook','cross','split',.44,.78,.35,'brace'],
 ['staggered-turn-down','Staggered turn down','any','brace','one-post','heel-fold',.46,.85,-.19,'kneel'],
 ['rolling-shoulder-drive','Rolling shoulder drive','side','uncoil','cover','trail',.41,.96,.24,'follow'],
 ['cross-step-fold','Cross-step fold','side','turn','repost','cross-step',.47,.80,-.34,'follow']]
};
export const CONTACT_PROFILES=Object.entries(rows).flatMap(([family,list])=>list.map((r,index)=>{
 const [id,label,approach,motif,arms,legs,duration,load,turn,follow]=r;
 const motion=legacyMotion(family,index);
 return Object.freeze({id,label,family,approach,motif,arms,legs,duration,load,turn,follow:motion.follow,index,motion,cue:motion.cue,added:false});
})).concat(CONTACT_ADDITIONS);
export const contactProfile=id=>CONTACT_PROFILES.find(p=>p.id===id)||null;
export function chooseContact({seed=0,actor=0,other=0,tick=0,forward=0,side=0,closing=0,speed=0,hold=false,forced}){
 if(forced&&contactProfile(forced))return contactProfile(forced);
 const hash=((Math.imul(seed+1,2654435761)^Math.imul(actor+3,2246822519)^Math.imul(other+7,3266489917)^Math.imul(tick+1,668265263))>>>0);
 // forward is the incoming pressure in the carrier's frame: positive means
 // being caught from behind. This prevents front hits selecting rear drags.
 const approach=Math.abs(side)>.57?'side':forward>.25?'rear':'front';
 const options=approach==='rear'?['drag','low','push','throw']:approach==='side'?['turn','push','throw','low','drag']:['push','wrap','low','throw'];
 const family=hold?'wrap':closing>=6.8?'pop':options[hash%options.length];
 let pool=CONTACT_PROFILES.filter(p=>p.family===family&&(p.approach===approach||p.approach==='any'));
 if(!pool.length)pool=CONTACT_PROFILES.filter(p=>p.family===family);
 const pick=Math.imul(hash^(hash>>>16),0x85ebca6b)>>>0;
 return pool[pick%pool.length];
}
const motifs={
 compress:[.085,.16,.025,.08],sink:[.115,.10,.02,-.04],brace:[.035,-.07,.06,.04],hinge:[.045,.25,.08,.10],
 recoil:[.035,-.22,.09,-.06],turn:[.055,.05,.17,.36],hook:[.07,.09,.12,.22],drive:[.065,.24,.035,-.08],uncoil:[-.015,.13,.06,.14]
};
const armTargets={
 cover:[-.05,.34,-.20],waist:[-.26,.42,-.42],'one-post':[-.45,.44,-.27],forearm:[-.33,.37,-.12],
 'high-low':[-.28,.36,.13],repost:[-.37,.48,-.25],cross:[.14,.35,-.18]
};
const legTargets={
 stagger:[.20,.25,-.16,.09],compact:[.09,.30,.04,.20],trail:[.26,.16,-.25,.08],split:[.29,.12,-.18,.21],offset:[.04,.10,.24,.27],
 'knee-fold':[.11,.38,-.24,.08],'cross-step':[.23,.22,-.06,.12],'long-trail':[.34,.16,-.29,.07],'heel-fold':[-.08,.10,.19,.38],scissor:[.26,.13,-.16,.30]
};
export function holdVariation(base,profile,args={}){
 return profile?engageMotion(base,profile,args):base;
}
export function contactLoad(base,profile,{age,owner=false,side=1,power=1,delivering=false,transient=false}={}){
 if(!profile)return base;const p=copy(base),a=motifs[profile.motif];
 const weight=transient?ease((age+.07)/.12)*(1-ease((age-.09)/.31)):Math.sin(Math.PI*clamp(age/(profile.duration*.64)));
 const w=weight*profile.load*power*(delivering?.70:1);
 p.hip[2]-=a[0]*w;p.lean+=(delivering?Math.abs(a[1]):a[1])*w;
 p.roll+=side*a[2]*w;p.twist+=(profile.turn+side*a[3]*.4)*w;p.head[0]+=.06*w;
 const target=armTargets[contactBeat(profile).arm];
 if(owner){p.hands.L=p.hands.L.map((n,k)=>mix(n,target[k],w));p.ball='tuckR';}
 else for(const [s,sign]of [['L',-1],['R',1]]){
  const hand=delivering?[sign*.30,.38,-.18]:[sign*Math.abs(target[0]),target[1],target[2]];
  p.hands[s]=p.hands[s].map((n,k)=>mix(n,hand[k],w));
 }
 return p;
}
export function contactRest(base,profile,{owner=false,side=1,brace=false}={}){
 if(!profile)return base;const p=copy(base),v=legTargets[contactBeat(profile).leg];
 if(!brace){
  p.feet.L=[-.19,v[0],v[1]];p.feet.R=[.20,v[2],v[3]];
  if(side<0){const l=p.feet.L;p.feet.L=[-p.feet.R[0],p.feet.R[1],p.feet.R[2]];p.feet.R=[-l[0],l[1],l[2]];}
  p.twist=profile.motion.pivot*.22;p.head=[.09,profile.motion.pivot*.18];
  p.feet.L[0]=-profile.motion.width;p.feet.R[0]=profile.motion.width;
  if(profile.motion.action==='stumble')p.feet.L[1]+=.24;
  if(profile.motion.action==='chop'||profile.motion.action==='cinch')p.feet.R[2]+=.18;
  p.hands.L=[...armTargets[contactBeat(profile).arm]];
  if(!owner)p.hands.R=[.31,.29,-.24];
 }else{
  p.lean+=profile.motif==='drive'?.11:profile.motif==='brace'?-.10:.015;
  p.hands.L=[-.32,.31,-.32];p.hands.R=[.32,.22,-.25];
 }
 if(owner)p.ball='tuckR';return p;
}
export function contactFall(profile,age){
 if(!profile)return ease(age/.38);
 const u=clamp(age/profile.duration);
 // Pops spend less time loading. Pulls build tension before the hip follows;
 // pushes give first under the pads; turns carry the twist through the fall.
 const shaped=profile.family==='pop'?u**.90:profile.family==='drag'?u**1.16:profile.family==='push'?u**1.04:u;
 return ease(shaped);
}

// [height below chest, half-width around ribs, left/right height stagger].
export function contactGrip(profile,age){
 if(!profile)return null;
 const m=profile.motion,palm=profile.family==='push'||profile.family==='pop',regrip=m.action==='regrip'?Math.sin(Math.PI*clamp((age-.25)/.35)):0;
 return {height:clamp((.94-m.level)*1.25+.08,.06,.75),width:palm?.19:clamp(m.width,.22,.35),stagger:m.action==='post'||m.action==='peel'?.16:m.action==='press'?.23:.025,regrip,palm,oneArm:['post','peel','ankle'].includes(m.action)};
}
