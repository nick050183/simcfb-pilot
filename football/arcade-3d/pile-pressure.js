// Connected presentation pressure, not a new collision or possession solver.
// Membership needs actual contact or close bodies bearing on an existing contact.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,w)=>a+(b-a)*w;
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const speed=p=>Math.hypot(p[2],p[3]);
export function pressureGroup(raw,actors=[],hz=60){
 const carrier=raw.owner,c=raw.players[carrier],time=raw.tick/hz;
 if(!c||raw.flight||raw.tick<8||(c[8]||0)>time)return null;
 const available=i=>raw.players[i]&&(raw.players[i][8]||0)<=time&&(raw.players[i][9]||0)<=time;
 const links=raw.players.map(()=>[]),direct=new Set(),touching=new Set();
 for(const [a,b,kind] of raw.contacts){
  if(kind===2||!available(a)||!available(b)||gap(raw.players[a],raw.players[b])>1.9)continue;
  links[a].push(b);links[b].push(a);touching.add(a);touching.add(b);
  if(kind===1){if(a===carrier)direct.add(b);if(b===carrier)direct.add(a);}
 }
 const slow=speed(c)<3.2,near=raw.players.map((p,i)=>i).filter(i=>i!==carrier&&available(i)&&gap(c,raw.players[i])<1.10);
 // A back pressing into a live block is already under load, even before WRAP.
 // A huddle, pass pocket or merely nearby free runners cannot start a pile.
 const wall=slow&&near.some(i=>touching.has(i)&&links[i].some(j=>j!==carrier&&gap(c,raw.players[j])<1.85));
 if(direct.size<2&&!(direct.size&&near.some(i=>!direct.has(i)))&&!wall)return null;
 const members=new Map([[carrier,'carrier']]),depth=new Map([[carrier,0]]),queue=[carrier];
 const offense=actors[carrier]?.team;
 for(const i of direct){members.set(i,'tackler');depth.set(i,1);queue.push(i);}
 const physical=(a,b)=>{
  const p=raw.players[a],q=raw.players[b],d=gap(p,q);
  if(d>1.04)return false;
  // Do not catch a free runner just crossing the outside edge of the group.
  const relative=Math.hypot(p[2]-q[2],p[3]-q[3]);
  return relative<3.8||touching.has(a)&&touching.has(b);
 };
 for(let at=0;at<queue.length;at++){
  const a=queue[at];if(depth.get(a)>=3)continue;
  for(let i=0;i<raw.players.length;i++){
   if(members.has(i)||!available(i)||gap(c,raw.players[i])>2.55)continue;
   const linked=links[a].includes(i);
   if(!linked&&!physical(a,i))continue;
   const role=direct.has(i)?'tackler':'support';members.set(i,role);depth.set(i,depth.get(a)+1);queue.push(i);
  }
 }
 if(members.size<3)return null;
 let fx=0,fy=0;
 for(const i of direct){const q=raw.players[i],d=gap(c,q)||1;fx+=(c[0]-q[0])/d;fy+=(c[1]-q[1])/d;}
 const n=Math.max(1,Math.hypot(fx,fy)),flow=[0,0];
 for(const i of members.keys()){flow[0]+=raw.players[i][2]/members.size;flow[1]+=raw.players[i][3]/members.size;}
 const targets=new Map();
 for(const i of members.keys()){
  const p=raw.players[i],same=actors[i]?.team===offense;
  if(direct.has(i)){targets.set(i,carrier);continue;}
  let best=null;
  // Support loads the nearest reachable body, not an arm through three people
  // to the ball carrier. Avoid bindings behind a player's intended pressure.
  const direction=i===carrier?(speed(c)>.75?[c[2],c[3]]:[0,1]):same?[0,1]:[c[0]-p[0],c[1]-p[1]],length=Math.hypot(...direction)||1;
  for(const j of members.keys()){
   if(i===j)continue;const q=raw.players[j],d=gap(p,q),forward=((q[0]-p[0])*direction[0]+(q[1]-p[1])*direction[1])/((d||1)*length);
   if(d>1.40||forward<-.20)continue;
   const score=d-(links[i].includes(j)?.12:0)+(depth.get(j)>depth.get(i)?.18:0)-forward*.20;
   if(!best||score<best.score)best={id:j,score};
  }
  if(best)targets.set(i,best.id);
 }
 return {carrier,members,targets,depth,count:members.size,center:c.slice(0,2),pressure:[fx/n,fy/n],flow,load:clamp(.38+(members.size-3)*.10,.38,1)};
}
export function pressurePose(base,{weight=0,role='support',slot=0,load=.5,age=0,time=0,carrier=0,depth=1,style=0}={}){
 if(weight<.001)return base;
 const p={...base,hip:[...base.hip],head:[...base.head],hands:{L:[...base.hands.L],R:[...base.hands.R]},elbows:{L:[...base.elbows.L],R:[...base.elbows.R]},lower:{...base.lower}};
 const w=clamp(weight),band=(slot+style)%4,owner=role==='carrier';
 // One low-frequency load passes through the group with a short depth delay.
 // Individual boots keep their own support timing, so this is not a group dance.
 const wave=Math.sin((time-depth*.065)*5.1+carrier*.71)*(.013+.014*load);
 const receive=Math.exp(-Math.max(0,age)*6)*Math.sin(Math.max(0,age)*13)*.035;
 const targetHeight=owner?.80:[.81,.88,.76,.85][band];
 const targetLean=owner?.76+load*.17:[.86,.72,.99,.82][band]+load*.07;
 p.hip[2]=mix(p.hip[2],targetHeight-wave-receive,w);
 p.lean=mix(p.lean,targetLean+wave*1.8,w);
 p.hip[1]+=w*(owner?.045:.028);p.twist=mix(p.twist,(band%2?1:-1)*(.07+band*.018),w*.62);
 p.roll=mix(p.roll,(band%2?-.05:.045)+wave*.6,w*.75);
 // Eyes stay up as the torso folds at the hips. Helmets do not point at turf.
 p.head[0]=mix(p.head[0],targetLean*.64,w);p.head[1]*=1-w*.45;
 p.lower.lean=mix(p.lower.lean||0,.16+load*.09,w);p.lower.weight=Math.max(p.lower.weight||0,w);
 if(owner){
  p.hands.L=p.hands.L.map((v,k)=>mix(v,[.15,.38,-.22][k],w));p.elbows.L=[-.9,-.1,-.3];p.ball='tuckR';
 }else{
  for(const [s,sign] of [['L',-1],['R',1]]){
   const high=(band===1&&s==='L')||(band===3&&s==='R');
   p.hands[s]=p.hands[s].map((v,k)=>mix(v,[sign*.29,.37,high?-.03:-.24][k],w));
   p.elbows[s]=[sign*.93,.08,-.22];
  }
 }
 return p;
}
