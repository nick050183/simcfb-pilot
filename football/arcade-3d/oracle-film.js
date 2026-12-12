// The authored "better oracle" (the game's 23 run and 23 pass plays vs four calls) as a film the existing 3D viewer can play.
// oracle-sim.js is a copy of experiments/better-oracle/sim.js, oracle-runplays.js and oracle-passplays.js of its
// runplays.js and passplays.js; nothing here is learned or needs a server.
import './oracle-dials.js';     // (the dials saved on dials.html, set before the sim loads)
import './oracle-runplays.js';
import './oracle-passplays.js';
import './oracle-covtracks.js';
import './oracle-tracks/index.js';
import './oracle-sim.js';
import {adaptReadLab} from './read-lab.js';
const B=window.BetterOracle;
const GOAL=50,ORIGIN=26.665;
// fixed viewer identities for the line, the QB and the defence (slot numbers are the viewer's; ids pick the body build)
const FIXED={
 QB:[13,'QB'],LT:[8,'LT'],LG:[1,'LG'],C:[5,'C'],RG:[2,'RG'],RT:[9,'RT'],
 LDE:[19,'DE_L'],LDT:[3,'DT_L'],RDT:[4,'DT_R'],RDE:[20,'DE_R'],MIKE:[21,'MIKE'],LLB:[10,'WILL'],RLB:[11,'SAM'],NB:[10,'DB_R10'],DM:[11,'DB_L11'],RCB:[23,'CB_R'],LCB:[22,'CB_L'],RS:[7,'S_R'],LS:[6,'S_L']
};
// skill players are cast per play: the back in slot 0, a fullback in 12, receivers and tight ends in the rest. A front from
// the game's defensive playbook (any personnel) takes the defensive slots in turn, a body by its position.
const DEF_SLOTS=[19,3,4,20,21,10,11,23,22,7,6];
export function castFor(W){
 const cast=new Map(),free=[15,16,17,18,14,12];
 const lab=!!W.dcall.lab,dslots=DEF_SLOTS.slice(),lbIds=['MIKE','WILL','SAM','MIKE_2','WILL_2'];
 for(const p of W.players){
  if(p.side==='D'&&lab){const s=dslots.shift(),id=p.role==='DE'?'DE_'+p.label:p.role==='DT'?'DT_'+p.label:p.role==='LB'?lbIds.shift()||'LB_'+p.label:p.role==='CB'?'CB_'+p.label:'S_'+p.label;cast.set(p.id,[s,id]);continue;}
  if(FIXED[p.label]){cast.set(p.id,FIXED[p.label]);continue;}
  if(p.role==='RB'){cast.set(p.id,[0,'RB']);continue;}
  if(p.role==='FB'){cast.set(p.id,[12,'FB']);free.splice(free.indexOf(12),1);continue;}
 }
 for(const p of W.players){
  if(cast.has(p.id))continue;
  const s=free.shift();cast.set(p.id,[s,(p.role==='TE'?'TE_':'WR_')+p.label+s]);
 }
 return cast;
}
export const oraclePlays=()=>Object.values(B.PLAYS).filter(p=>p.src).map(p=>({id:p.id,name:p.name,pass:!!p.pass}));
// the game's defensive plays (the trainer's old hand-built 4-3 calls are not offered: an old link to one opens the
// game's 4-3 call of the same coverage)
export const oracleDefenses=()=>B.gameDefenseIds().map(id=>({id,name:B.DEFENSES[id].name,front:B.DEFENSES[id].front}));
export const ORACLE_DEFAULT_DEFENSE='four_three_cover_2';
export const oracleDefenseId=id=>B.OLD_CALLS[id]||(B.gameDefenseIds().includes(id)||(B.DEFENSES[id]&&B.DEFENSES[id].st)?id:ORACLE_DEFAULT_DEFENSE);      // (a special-teams call, st_*, for a fake)
// a defensive play from the game's playbook brings its coverage-lab recording (loaded once, when it is first used)
const loaded=new Set();
export async function oracleLoadDefense(id){
 const d=B.DEFENSES[id];if(!d||!d.lab||loaded.has(id))return;
 await import('./oracle-tracks/'+id+'.js');loaded.add(id);
}
export const ORACLE_DEFAULT_PLAY='r-c2t_inside_zone';
// The playbook: every play set play once (the flipped one is the mirror), with what its diagram needs: where each man
// lines up and the lines to draw (the back's path, pulls, leads, the toss, routes, blocks, the drop).
export function oracleBook(){
 const book=[],r2=v=>Math.round(v*100)/100;
 for(const p of B.RUN_PLAYS){
  const s=Math.sign(p.poa[0])||1,lines=[];
  const carry=p.path.map(q=>q.slice());carry.push([p.poa[0]+s*0.4,p.poa[1]+3.2]);
  for(const q of p.players){
   if(q.pull)lines.push({k:'pull',pts:q.pull.pts});
   else if(q.lead)lines.push({k:'lead',pts:q.lead.pts});
   else if((q.pos==='OL'||q.pos==='TE')&&q.y>-1.6)lines.push({k:'block',pts:[[q.x,q.y],[r2(q.x+s*(p.scheme==='gap'?-0.8:0.8)),r2(q.y+1.1)]]});
   else if(q.pos==='WR')lines.push({k:'block',pts:[[q.x,q.y],[q.x,q.y+1.6]]});
   if(q.toss)lines.push({k:'toss',pts:[[q.x,q.y],p.mesh]});
  }
  lines.push({k:'carry',pts:carry});
  book.push({id:'r-'+p.id,number:p.number,name:p.name,formation:p.formation,kind:'run',scheme:{zone:'Inside zone',wide_zone:'Outside zone',gap:'Gap / pull',iso:'Iso / lead'}[p.scheme]||p.scheme,
   description:p.description,players:p.players.map(q=>({x:q.x,y:q.y,pos:q.pos,label:q.label})),lines});
 }
 for(const p of B.PASS_PLAYS){
  const lines=[];
  for(const q of p.players){
   if(q.route)lines.push({k:q.job==='CHECK_RELEASE'?'check':'route',pts:q.route.pts});
   else if(q.pos==='OL'||q.job==='PROTECT'||q.job==='FAKE_THEN_PROTECT')lines.push({k:'pro',pts:[[q.x,q.y],[q.x,q.y-1.0]]});
   if(q.fake)lines.push({k:'fake',pts:q.fake});
   if(q.drop)lines.push({k:'drop',pts:q.drop});
  }
  book.push({id:'p-'+p.id,number:p.number,name:p.name,formation:p.formation,kind:'pass',scheme:p.playAction?'Play action':'Dropback',
   description:p.description||'',players:p.players.map(q=>({x:q.x,y:q.y,pos:q.pos,label:q.label})),lines});
 }
 const order=f=>['Singleback 12','I Formation','Goal Line Heavy','Shotgun 3 WR','Gun Trips Right','Spread 4 WR','5 Wide Shotgun'].indexOf(f);
 return book.sort((a,b)=>order(a.formation)-order(b.formation)||a.number.localeCompare(b.number,undefined,{numeric:true}));
}
// how a defence lines up against a play (seed 1): each man's spot, his job, his zone, his man, his blitz gap
export async function oracleDefenseLook(play,defense,how){
 await oracleLoadDefense(defense);
 const W=B.createWorld(1,{goal:50,play,defense,tech:how&&how.tech,commit:how&&how.commit,spy:how&&how.spy,line:how&&how.line});
 return {
  offense:W.off.map(p=>({x:p.x0,y:p.y0})),
  // a zone man's drop is the coverage lab's recorded track (its first 2.5 s); a man call draws the matchups
  defense:W.defs.map(d=>{const z=d.trk?null:B._zoneOf(d);const path=d.trk&&!(d.job==="man"&&d.manP)?[0,5,10,15,20,25].map(i=>{const a=(i*(d.trk.n||7)+d.trk.j)*2;return [d.trk.p[a],d.trk.p[a+1]];}):null;
   return {x:d.x0,y:d.y0,role:d.role,label:d.label,spy:!!d.spyCalled,job:d.job,zbox:d.zbox||null,path:d.zbox?null:path,zone:z?{x:z.x,y:z.y,w:z.w,deep:!!z.deep}:null,man:d.manP?{x:d.manP.x0,y:d.manP.y0}:null,gap:d.gapX===undefined?null:d.gapX};}),
 };
}
// how a call is played: the coverage technique (normal, press, cushion) and the commitment (normal, sell out for the
// run, sell out for the pass). Two settings chosen with the call; either can be left at normal.
export const oracleTechs=()=>B.TECHS.map(([id,name])=>({id,name}));
export const oracleCommits=()=>B.COMMITS.map(([id,name])=>({id,name}));
// and two more: a QB spy on the defence (and who he is), and how the offence's QB uses his legs
export const oracleLines=()=>(B.LINES||[]).map(([id,name])=>({id,name}));
export const oracleSpies=()=>B.SPIES.map(([id,name])=>({id,name}));
export const oracleScrambles=()=>B.SCRAMBLES.map(([id,name])=>({id,name}));
export const oracleHow=(tech,commit,spy,scramble,line)=>({line:(B.LINES||[]).some(q=>q[0]===line)?line:'normal',tech:B.TECHS.some(q=>q[0]===tech)?tech:'normal',commit:B.COMMITS.some(q=>q[0]===commit)?commit:'normal',spy:B.SPIES.some(q=>q[0]===spy)?spy:'none',scramble:B.SCRAMBLES.some(q=>q[0]===scramble)?scramble:'normal'});
// the rating groups and tiers (the panel draws from these), and a ratings choice as a short string for the address bar
export const oracleRatingGroups=()=>B.RATING_GROUPS.map(g=>({...g}));
export const oracleRatingTiers=()=>B.RATING_TIERS.map(([id,name,value])=>({id,name,value}));
export function oracleRatingsParse(text){const out={};for(const part of String(text||'').split(',')){const [g,t]=part.split('.');if(!B.RATING_GROUPS.some(q=>q.id===g))continue;if(/^\d+$/.test(t)&&+t>=40&&+t<=99)out[g]=+t;else if(B.RATING_TIERS.some(q=>q[0]===t)&&t!=='standard')out[g]=t;}return out;}
export const oracleRatingsText=r=>B.RATING_GROUPS.filter(g=>r&&r[g.id]&&r[g.id]!=='standard').map(g=>g.id+'.'+r[g.id]).join(',');
// (world: a play already run, e.g. one stepped live by play.html with a human on the stick; the film is built from it)
export function oracleFilm(seed,{play='iz-r',defense='c2',ratings,tech,commit,spy,scramble,line,goal,togo,down,backSpy,world}={}){
 const spot=Number.isFinite(goal)&&goal>0?goal:GOAL,dist=Number.isFinite(togo)&&togo>0?togo:undefined;
 const W=world||B.simulate(seed,{goal:spot,...(dist!==undefined?{togo:dist}:{}),...(down>=1&&down<=4?{down}:{}),...(backSpy?{backSpy:true}:{}),play,defense,ratings,tech,commit,spy,scramble,line}),r=W.result,dt=B.DT,P=W.pass;
 const players=W.players,cast=castFor(W),slot=p=>cast.get(p.id)[0],byLabel=new Map(players.map(p=>[p.label,p]));
 const slotOf=l=>byLabel.has(l)?slot(byLabel.get(l)):-1;
 const actors=players.map(p=>({slot:slot(p),id:cast.get(p.id)[1],team:p.side==='O'?'offense':'defense'}));
 // the last frame is the whistle (the viewer adds its own pile and get-up); an incompletion stays up a moment
 const tail=r.why==='tackle'||r.why==='sack'?0.45:r.why==='incomplete'||r.why==='intercepted'?0.5:0;
 const end=Math.min(W.frames.length-1,Math.max(2,Math.round((r.t+tail)/dt)));
 const handoff=P?-1:Math.round(W.handoffT/dt),byId=new Map(players.map(p=>[p.id,p]));
 const carrierAt=i=>{const id=W.frameCarrier[i];return id>=0?slot(byId.get(id)):-1;};
 const frames=[];
 for(let i=0;i<=end;i++){
  const f=W.frames[i],p=[];
  for(const a of players){p.push(+(f[a.id*6]+ORIGIN).toFixed(4),+f[a.id*6+1].toFixed(4));}
  const contacts=(W.frameEngs[i]||[]).map(([b,d])=>[slot(players[b]),slot(players[d]),0]);
  // everyone holding the ball carrier: the first tackler, the men who joined, and the pile that forms after the whistle
  for(const id of W.frameWraps[i]||[])contacts.push([slot(byId.get(id)),carrierAt(i),1]);
  const n=players.length*6,own=W.frameOwner[i];
  frames.push({p,v:[],owner:own===2?carrierAt(i):own===0?13:-1,ball:[+(f[n]+ORIGIN).toFixed(4),+f[n+1].toFixed(4)],contacts});
 }
 const finishers=r.why==='tackle'||r.why==='sack'?[...new Set(frames.at(-1).contacts.filter(c=>c[2]===1).map(c=>c[0]))]:[];
 const tickOf=t=>Math.min(end,Math.round(t/dt));
 const jukes=W.events.filter(e=>e.kind==='juke'&&e.t/dt<=end).map(e=>({type:'JUKE',tick:tickOf(e.t),actor:carrierAt(tickOf(e.t)),until:tickOf(e.until),fake:e.fake,target:slotOf(e.target),bite:true,...(e.move?{kind:e.move}:{})}));
 // a tackle attempt that fails: the viewer needs the short grab that led up to it, then decides what the miss looks like
 const broken=W.events.filter(e=>e.kind==='broken'&&!e.qb&&byLabel.has(e.who)&&e.t/dt<=end&&W.frameOwner[tickOf(e.t)]===2).map(e=>({type:'BROKEN_TACKLE',tick:tickOf(e.t),actor:slotOf(e.who),target:carrierAt(tickOf(e.t)),wasWrapped:!!e.wrapped}));
 for(const e of broken)if(!e.wasWrapped)for(let k=Math.max(0,e.tick-3);k<e.tick;k++)frames[k].contacts.push([e.actor,e.target,1]);
 const events=broken.concat(jukes).concat(W.events.filter(e=>e.kind==='shed'&&byLabel.has(e.who)&&byLabel.has(e.by)).map(e=>({type:'BLOCK_SHED',tick:tickOf(e.t),actor:slotOf(e.who),target:slotOf(e.by)})).filter(e=>e.tick<=end));
 // what a defender did at the catch (went up for it, swiped or raked at it, hit the receiver) and whether it worked:
 // BALL_PLAY events for the viewer to animate; and each press fight, start to finish
 for(const e of W.events){
  if(e.kind==='play-on-ball'&&byLabel.has(e.who)&&byLabel.has(e.on)&&e.t/dt<=end)events.push({type:'BALL_PLAY',tick:tickOf(e.t),actor:slotOf(e.who),target:slotOf(e.on),how:e.how,won:!!e.won});
  if(e.kind==='press'&&byLabel.has(e.who)&&byLabel.has(e.on)&&e.t/dt<=end)events.push({type:'PRESS',tick:tickOf(e.t),actor:slotOf(e.who),target:slotOf(e.on),until:tickOf(e.t+e.hold),result:e.result});
 }
 let pass=null,endKind=r.why==='touchdown'?'scored':'touched';
 if(P){
  const thrown=P.throwT>=0;
  endKind=r.why==='incomplete'?'incomplete':r.why==='intercepted'?'intercepted':r.why==='sack'?'sacked':r.why==='touchdown'?'scored':'touched';
  pass={throw_tick:thrown?tickOf(P.throwT):-1,arrive_tick:thrown?tickOf(P.arriveT):-1,target_body:P.target?slot(P.target):-1,
   throw_type:P.kind,catch_type:-1,caught:P.result==='caught',picked:P.result==='intercepted',interceptor:P.picker?slot(P.picker):-1,
   sacked:!!P.sacked,sacker:P.sacker?slot(P.sacker):-1,threw_away:!!P.away,scramble:!!P.scramble,tucked:!!P.tucked,tuck_at:P.tucked?tickOf(P.tuckT):1000000,
   catch:P.land?[+(P.land.x+ORIGIN).toFixed(3),+P.land.y.toFixed(3)]:[0,0],breakers:P.breaker?[slot(P.breaker)]:[],tipper:P.tip?slot(P.tip):-1,
   // why it fell (drop, breakup, layout, overthrow, batted) and how far from the receiver; what the interceptor did with it
   hitBy:P.hitBy?slotOf(P.hitBy):-1,stuck:!!P.stuck,leveled:!!P.leveled,
   // caught, then hit: how many ticks the ball was in his hands before the man arrived (the film's arrival is the hit)
   held_ticks:P.heldFor?Math.max(1,Math.round(P.heldFor/dt)):0,caughtFirst:!!P.caughtFirst,
   miss:P.missKind||null,missBy:P.dr===undefined?null:+P.dr.toFixed(2),returnYards:P.returnYards===undefined?null:P.returnYards,returnEnd:P.returnEnd||null,returnTackler:P.returnTackler?slotOf(P.returnTackler):-1,
   throwName:P.kind>=0?['normal','lofted','bullet','back shoulder'][P.kind]:null,catchName:P.catchName||null};
 }
 const src=W.play.src;
 return {
  version:1,id:seed,title:(src&&src.number?src.number+' ':'')+W.play.name+' vs '+W.dcall.name,
  formation:src?src.formation:{single:'Singleback 11 personnel',iform:'I formation',gun:'Shotgun 11 personnel'}[W.play.form],look:0,playType:P?'pass':'run',coverage:W.dcall.name,down:down||1,togo:dist||10,
  actors,events,endTick:end,end:endKind,yards:+r.yards.toFixed(3),handoff,converted:r.yards>=10,tackler:-1,finishers:P&&P.sacked?[slot(P.sacker)]:finishers,dt,frames,
  ...(pass?{pass}:{}),tags:[P?'pass':'run',W.dcall.name,'oracle'],
  setup:{id:seed,coverage:0},
  model:{name:'better-oracle (authored, no learning)',checkpoint:'authored',sha256:'',sourceDigest:'',device:'js',endZone:spot,fieldWidth:53.3}
 };
}

export async function oracleData(seed,options){
 if(options&&options.defense)await oracleLoadDefense(options.defense);
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('Seed must be an integer from 0 to 4294967295.');
 const film=oracleFilm(seed,options),data=adaptReadLab(film);
 if(options&&Number.isFinite(options.goal)&&Number.isFinite(options.togo))data.oracleTogo=options.togo;
 // a pitch is a short lob: give the loose ball an arc and a shadow
 if(data.playType==='run'){
  const air=data.frames.map((f,i)=>f.owner<0?i:-1).filter(i=>i>=0);
  if(air.length>1){const a=air[0],b=air.at(-1);for(const i of air){const u=(i-a)/Math.max(1,b-a);data.frames[i].ball[2]=1.25+.55*Math.sin(Math.PI*u);data.frames[i].flight=true;}}
 }
 // a thrown ball flies as a ball does: how high it climbs depends only on how long it is in the air (a half-second
 // dart barely rises, a two-second deep ball hangs), and it comes down where the catcher is, not a yard beside him
 const air=data.frames.map((f,i)=>f.flight?i:-1).filter(i=>i>=0);
 if(data.playType==='pass'&&air.length>1){
  const a=air[0],n=air.length;
  // (the sim hands the ball over a tick after it arrives: in that gap the ball is already in the catcher's hands)
  let own=-1;for(let i=a+n;i<Math.min(data.frames.length,a+n+12);i++)if(data.frames[i].owner>=0){own=i;break;}
  const who=own>=0?data.frames[own].owner:-1,after=data.frames[Math.min(data.frames.length-1,a+n)];
  // CAUGHT, THEN HIT. The last `held` frames of the flight the ball is not in the air: it is in the receiver's hands
  // while the defender closes. The arc ends on him when he catches it, and the ball rides with him until the hit.
  const P0=film.pass,rcv0=P0?data.actors.findIndex(q=>q.slot===P0.target_body):-1;
  const held=P0&&P0.held_ticks&&rcv0>=0?Math.min(n-2,Math.round(P0.held_ticks*film.dt*data.hz)):0,nf=n-held;
  const T=nf/data.hz,apex=Math.min(9,10.73*T*T/8);          // gravity in yards: the hump of a ball in the air for T seconds
  const done=data.events.find(e=>e.type==='CATCH'||e.type==='INTERCEPTION'||e.type==='INCOMPLETE');
  let h1=data.neural.dive?.72:done&&done.placement==='high'?2.35:1.40;
  const from=data.frames[a].ball.slice(),last=data.frames[a+n-1].ball;
  let to=who>=0&&done&&done.type!=='INCOMPLETE'?[after.players[who][0],after.players[who][1]]:[last[0],last[1]];
  const caughtAt=held?data.frames[a+nf].players[rcv0]:null;
  // AN INCOMPLETION ENDS WHERE IT WAS LOST. A ball that was in his hands (dropped, or knocked away at the catch) comes
  // down on the receiver, not on the simulator's landing spot a yard or two off; a batted ball stops at the man who
  // batted it; only a throw that was really off target carries on past him. And a break-up is shown where the ball
  // ends, by a defender who is there: the adapter picked the first moment the ball passed near him, with the old tall
  // arc, which put an invisible wall several yards short of the receiver.
  const P=film.pass;
  if(done&&done.type==='INCOMPLETE'&&P&&!P.threw_away){
   const at=slot=>data.actors.findIndex(q=>q.slot===slot),rcv=at(P.target_body),kind=P.miss||'layout';
   if(rcv>=0&&(kind==='drop'||kind==='hit'||(kind==='breakup'&&P.missBy!==null&&P.missBy<=1.7)))to=[after.players[rcv][0],after.players[rcv][1]];
   if(kind==='batted')h1=2.2;
   delete done.brokenUpBy;delete done.breakupTick;delete done.breakupPoint;
   // (a ball knocked loose by a hit at the catch is a break-up by the man who hit him)
   const who2=kind==='batted'?at(P.tipper):(kind==='breakup'||kind==='hit')&&P.breakers.length?at(P.breakers[0]):-1;
   if(who2>=0&&Math.hypot(after.players[who2][0]-to[0],after.players[who2][1]-to[1])<=2.2)Object.assign(done,{brokenUpBy:who2,breakupTick:done.tick,breakupPoint:[to[0],to[1],h1],reason:kind==='batted'?'batted':'breakup'});
   else done.reason=kind==='drop'||kind==='breakup'||kind==='hit'?'drop':'miss';
   done.detail=kind==='layout'?'layout-miss':kind;
  }
  if(who>=0&&done&&done.type!=='INCOMPLETE')for(let i=a+n;i<own;i++){const f=data.frames[i];f.ball=[f.players[who][0],f.players[who][1],h1];}
  if(held){
   for(let k=0;k<nf;k++){const u=k/nf;data.frames[a+k].ball=[from[0]+(caughtAt[0]-from[0])*u,from[1]+(caughtAt[1]-from[1])*u,1.75+(1.35-1.75)*u+4*u*(1-u)*apex];}
   for(let k=nf;k<n;k++){const f=data.frames[a+k];f.ball=[f.players[rcv0][0],f.players[rcv0][1],1.30];f.held=rcv0;}
   data.heldCatch={receiver:rcv0,from:a+nf,until:a+n,dislodged:!!P0.caughtFirst};
  }else for(let k=0;k<n;k++){const u=k/n;data.frames[a+k].ball=[from[0]+(to[0]-from[0])*u,from[1]+(to[1]-from[1])*u,1.75+(h1-1.75)*u+4*u*(1-u)*apex];}
  data.ballFlight={seconds:+T.toFixed(3),apex:+apex.toFixed(2)};
 }
 // AN INTERCEPTION RETURN THAT ENDS IN A TACKLE IS A TACKLE: the man who made it brings the returner down (the adapter
 // only knows tackles of the offence's ball carrier, so the return used to stop with everyone standing).
 if(film.pass&&film.pass.picked&&film.pass.returnEnd==='tackle'&&!data.events.some(e=>e.type==='TACKLED')){
  const at=slot=>data.actors.findIndex(q=>q.slot===slot),c=at(film.pass.interceptor),tk=at(film.pass.returnTackler),ticks=data.outcome.endTick;
  if(c>=0&&tk>=0){
   const ev={type:'TACKLED',tick:ticks,actor:c,target:c,participants:[tk],reason:'tackled'};
   for(let k=Math.max(0,ticks-Math.round(.6*data.hz));k<ticks;k++){const f=data.frames[k],q=f.players[c],w=f.players[tk];if(Math.hypot(w[0]-q[0],w[1]-q[1])<=1.5){ev.contactTick=k;break;}}
   const dead=data.events.findIndex(e=>e.type==='DEAD_BALL');data.events.splice(dead<0?data.events.length:dead,0,ev);
  }
 }
 data.source='authored oracle';data.reproduce.oracle=true;data.how=B.TECHS&&options?{tech:options.tech||'normal',commit:options.commit||'normal',spy:options.spy||'none',scramble:options.scramble||'normal',line:options.line||'normal'}:{tech:'normal',commit:'normal',spy:'none',scramble:'normal',line:'normal'};data.ratings=options&&options.ratings?{...options.ratings}:{};
 return data;
}

// ---------------------------------------------------------------- THE KICKING GAME on film (3 Oct)
// A kick (B.simulateKick: kickoff, punt, field goal, extra point) as the same film. The sim draws a kick from the
// receiving team's side: they are 'offense' here (crimson) and run up the field; the kicking team is 'defense'.
// k = { kind, kick, call, goal, from, kicker, punter, ratings: { kick, ret }, returner } (see the sim).
const KICK_O_SLOTS=[0,14,15,16,17,18,12,1,2,5,8,9,13],KICK_D_SLOTS=[19,3,4,20,21,10,11,23,22,7,6];
const kickBody=p=>p.role==='OL'?'C':p.role==='CB'?'CB':p.role==='S'?'S':p.role==='WR'?'WR':p.role==='RB'?'RB':p.role==='QB'?'DB':'LB';
export function oracleKickFilm(seed,k={}){
 const W=B.simulateKick(seed,k),K=W.kick,r=W.result,dt=B.DT,players=W.players;
 const cast=new Map(),os=KICK_O_SLOTS.slice(),ds=KICK_D_SLOTS.slice();
 if(K.ret){cast.set(K.ret.id,[os.shift(),'RB']);}
 for(const p of players){if(cast.has(p.id))continue;const s=p.side==='O'?os.shift():ds.shift();cast.set(p.id,[s,kickBody(p)+'_'+p.label+s]);}
 const slot=p=>cast.get(p.id)[0],byId=new Map(players.map(p=>[p.id,p])),byLabel=new Map(players.map(p=>[p.label,p]));
 const slotOf=l=>byLabel.has(l)?slot(byLabel.get(l)):-1;
 const actors=players.map(p=>({slot:slot(p),id:cast.get(p.id)[1],team:p.side==='O'?'offense':'defense'}));
 const why=r.why,tackled=why==='tackle',tail=tackled?0.45:0.3;
 const end=Math.min(W.frames.length-1,Math.max(2,Math.round((r.t+tail)/dt)));
 const holder=i=>{const id=W.frameHolder?W.frameHolder[i]:-1;return id>=0&&byId.has(id)?slot(byId.get(id)):-1;};
 const carrierAt=i=>{const id=W.frameCarrier[i];return id>=0&&byId.has(id)?slot(byId.get(id)):-1;};
 const frames=[];
 for(let i=0;i<=end;i++){
  const f=W.frames[i],p=[];
  for(const a of players){p.push(+(f[a.id*6]+ORIGIN).toFixed(4),+f[a.id*6+1].toFixed(4));}
  const contacts=(W.frameEngs[i]||[]).map(([b,d])=>[slot(players[b]),slot(players[d]),0]);
  for(const id of W.frameWraps[i]||[])contacts.push([slot(byId.get(id)),carrierAt(i),1]);
  const n=players.length*6;
  frames.push({p,v:[],owner:holder(i),ball:[+(f[n]+ORIGIN).toFixed(4),+f[n+1].toFixed(4)],contacts});
 }
 const finishers=tackled?[...new Set(frames.at(-1).contacts.filter(c=>c[2]===1).map(c=>c[0]))]:[];
 const tickOf=t=>Math.min(end,Math.round(t/dt));
 const run=e=>W.frameHolder&&W.frameHolder[tickOf(e.t)]>=0;
 const events=W.events.filter(e=>e.kind==='broken'&&byLabel.has(e.who)&&e.t/dt<=end&&run(e)).map(e=>({type:'BROKEN_TACKLE',tick:tickOf(e.t),actor:slotOf(e.who),target:carrierAt(tickOf(e.t)),wasWrapped:!!e.wrapped}));
 for(const e of events)if(!e.wasWrapped)for(let j=Math.max(0,e.tick-3);j<e.tick;j++)frames[j].contacts.push([e.actor,e.target,1]);
 for(const e of W.events){
  if(e.kind==='juke'&&e.t/dt<=end)events.push({type:'JUKE',tick:tickOf(e.t),actor:carrierAt(tickOf(e.t)),until:tickOf(e.until),fake:e.fake,target:slotOf(e.target),bite:true});
  if(e.kind==='shed'&&byLabel.has(e.who)&&byLabel.has(e.by)&&e.t/dt<=end)events.push({type:'BLOCK_SHED',tick:tickOf(e.t),actor:slotOf(e.who),target:slotOf(e.by)});
 }
 const name={kickoff:'Kickoff',punt:'Punt',fg:'Field goal',pat:'Extra point'}[K.kind]+(K.kind==='kickoff'?' ('+K.style+')':'');
 const call=(B.KICK_CALLS[K.kind].find(q=>q[0]===K.call)||[0,K.call])[1];
 return {
  version:1,id:seed,title:name+' vs '+call,formation:name,look:0,playType:'run',coverage:call,down:1,togo:10,
  actors,events,endTick:end,end:why==='touchdown'?'scored':tackled?'tackled':'whistle',yards:+(r.yards||0).toFixed(3),handoff:-1,converted:false,tackler:-1,finishers,dt,frames,
  tags:['kick',K.kind,K.call,'oracle'],setup:{id:seed,coverage:0},
  model:{name:'better-oracle (authored, no learning)',checkpoint:'authored',sha256:'',sourceDigest:'',device:'js',endZone:100,fieldWidth:53.3},
  kick:{z:W.frameBallZ.slice(0,end+1),outcome:K.outcome,result:K.result,returner:K.ret?slot(K.ret):-1},
 };
}
export async function oracleKickData(seed,k){
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('Seed must be an integer from 0 to 4294967295.');
 const film=oracleKickFilm(seed,k),data=adaptReadLab(film),z=film.kick.z,scale=60*film.dt;
 // the ball's height is the kick's own: up off the foot, the hang, the bounces; a man who has it carries it
 for(const f of data.frames){
  if(f.owner>=0)continue;
  const raw=f.tick/scale,i=Math.min(Math.floor(raw),z.length-1),j=Math.min(i+1,z.length-1),h=z[i]+(z[j]-z[i])*(raw-i);
  f.ball[2]=Math.max(0.12,h);f.flight=h>0.6;
 }
 data.kick={outcome:film.kick.outcome,result:film.kick.result};
 data.source='authored oracle';data.reproduce.oracle=true;data.reproduce.kick=k;
 data.how={tech:'normal',commit:'normal',spy:'none',scramble:'normal',line:'normal'};data.ratings={};
 return data;
}

// ---------------------------------------------------------------- one play, many times
// The play run on N seeds in a row (no film is built: only how each snap ended), in small slices so the page stays
// alive, and the numbers that describe the lot. Yards are scored as the sweep scores them: an incompletion or an
// interception is 0, a sack is the loss.
export function oracleOutcome(seed,{play,defense,ratings,tech,commit,spy,scramble,line}={}){
 const W=B.simulate(seed,{goal:GOAL,play,defense,ratings,tech,commit,spy,scramble,line}),r=W.result,P=W.pass;
 const yards=r.why==='incomplete'||r.why==='intercepted'?0:+r.yards.toFixed(1);
 const kind=!P?(r.why==='touchdown'?'td':'run'):P.sacked?'sack':P.result==='intercepted'?'int':P.away?'away':P.throwT>=0?(P.result==='caught'?(r.why==='touchdown'?'td':'catch'):'inc'):r.why==='touchdown'?'td':'qbrun';
 const row={seed,yards,kind,pass:!!P,td:r.why==='touchdown',tackler:r.tackler||null,time:+r.t.toFixed(2)};
 if(P)Object.assign(row,{thrown:P.throwT>=0&&!P.away,target:P.target?P.target.label:null,air:P.land&&P.target?+P.land.y.toFixed(1):null,out:P.throwT>=0?+P.throwT.toFixed(2):null,
  scramble:!!P.scramble,jump:!!P.jump,hot:!!P.hotThrow,outlet:!!P.wasOutlet,rushed:!!P.pressThrow,throwName:P.kind>=0?['normal','lofted','bullet','back shoulder'][P.kind]:null,
  hit:P.hitBy||null,stuck:!!P.stuck,leveled:!!P.leveled,caughtFirst:!!P.caughtFirst,miss:P.missKind||null,by:P.byLabel||null,returnYards:P.returnYards===undefined?null:P.returnYards,returnEnd:P.returnEnd||null});
 return row;
}
export async function oracleSample(seed0,n,options,onProgress,cancelled){
 if(options&&options.defense)await oracleLoadDefense(options.defense);
 const rows=[];let mark=performance.now();
 for(let i=0;i<n;i++){
  rows.push(oracleOutcome((seed0+i)>>>0,options));
  if(performance.now()-mark>24){if(onProgress)onProgress(i+1,n);await new Promise(r=>setTimeout(r,0));if(cancelled&&cancelled())return null;mark=performance.now();}
 }
 if(onProgress)onProgress(n,n);
 return rows;
}
export function oracleSampleStats(rows){
 const ys=rows.map(r=>r.yards).sort((a,b)=>a-b),n=ys.length,sum=ys.reduce((a,b)=>a+b,0);
 const q=p=>{if(!n)return 0;const i=(n-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return ys[lo]+(ys[hi]-ys[lo])*(i-lo);};
 const share=f=>n?rows.filter(f).length/n:0;
 const mean=n?sum/n:0,sd=n?Math.sqrt(ys.reduce((a,y)=>a+(y-mean)*(y-mean),0)/n):0;
 const out={n,mean,median:q(.5),p10:q(.1),p25:q(.25),p75:q(.75),p90:q(.9),min:ys[0]??0,max:ys[n-1]??0,sd,
  stuffed:share(r=>r.yards<=0),four:share(r=>r.yards>=4),ten:share(r=>r.yards>=10),twenty:share(r=>r.yards>=20),td:share(r=>r.td),pass:rows.some(r=>r.pass)};
 const kinds={};for(const r of rows)kinds[r.kind]=(kinds[r.kind]||0)+1;out.kinds=kinds;
 if(out.pass){
  const th=rows.filter(r=>r.thrown),caught=th.filter(r=>r.kind==='catch'||(r.kind==='td'&&r.thrown));
  out.attempts=th.length;out.comp=th.length?caught.length/th.length:0;out.ypa=th.length?caught.reduce((a,r)=>a+r.yards,0)/th.length:0;
  out.sack=share(r=>r.kind==='sack');out.int=th.length?th.filter(r=>r.kind==='int').length/th.length:0;out.scramble=share(r=>r.scramble);
  out.ballOut=th.length?th.reduce((a,r)=>a+r.out,0)/th.length:0;out.air=th.length?th.reduce((a,r)=>a+(r.air||0),0)/th.length:0;
  const t={};for(const r of th)t[r.target]=(t[r.target]||0)+1;
  out.targets=Object.entries(t).sort((a,b)=>b[1]-a[1]).map(([label,c])=>({label,share:c/th.length,caught:th.filter(r=>r.target===label&&(r.kind==='catch'||r.kind==='td')).length/c}));
 }else{
  const t={};for(const r of rows)if(r.tackler)t[r.tackler]=(t[r.tackler]||0)+1;
  out.tacklers=Object.entries(t).sort((a,b)=>b[1]-a[1]).map(([label,c])=>({label,share:c/n}));
 }
 return out;
}
