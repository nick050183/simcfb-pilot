// THE LIVE FIELD (5 Oct 2026): the 3D field a phone game is played on. One snap at a time, simulated live with a
// thumb on one player (sim.js THE HUMAN), drawn with the replay's own motion system run live (live-motion.js); or a
// finished film (a kick, a play the CPU runs while you watch) played back with the full replay.
//   const field = await createField(canvas)
//   field.lineUp({seed, play, defense, goal, togo, ratings})      a snap set up; field.hike() starts it
//   field.stick = {x, y, sprint}                                   the stick, in field yards (field.toField turns
//                                                                  a screen direction into that)
//   field.throwTo(label), field.move('stop'|'spin'|'dive')         the buttons
//   field.playFilm(data, {rate})                                   a film (oracleData / oracleKickData) instead
//   field.frame(dt)                                                once per animation frame: steps and draws
//   field.on = (kind, info) => {}                                  'hike' 'throw' 'catch' 'incomplete' 'pick' 'hit'
//                                                                  'tackle' 'whistle' 'touchdown' 'handoff' 'move'
//   field.setEndZones({ahead, behind})                             the end zones in a school's colours (world.js):
//                                                                  each {name, primary, secondary} (CSS colours) or
//                                                                  null for the plain one; field.setEndZones(null)
//                                                                  puts both back. It stays until changed (films and
//                                                                  snaps never reset it).
//     Which is which: the picture always has the team with the ball going up the field, toward the far end zone.
//     'ahead'  = the end zone the team with the ball is going for (on a kick film, the RECEIVING team's way: the
//                kicking team kicks toward 'behind'; a field goal is kicked at the 'behind' posts).
//     'behind' = the end zone the team with the ball is coming from.
//     A home game: both the home school. A neutral site: one end zone each, so which school is 'ahead' changes with
//     the direction the team with the ball is going (e.g. by quarter), as in a real stadium.
// While nobody is steering (the ball in the air, the back waiting for the handoff, a man wrapped up, after the
// whistle) the simulator is allowed to run up to LOOKAHEAD seconds ahead of the picture, so the bodies know what
// is coming; while the human steers, it is one 0.05 s step ahead, as little as can be.
import * as T from './vendor/three.module.min.js';
import {createWorld} from './world.js';
import {createPlayers,createFootball,preloadPlayers} from './players.js';
import {ballSpins,orientBall} from './football.js';
import {prepareReplay,sampleReplay,clamp,ease} from './motion.js';
import {createImpactEffects} from './effects.js';
import {createLiveMotion} from './live-motion.js';
import {createGameCamera} from './game-camera.js';
import {kitVersion} from './kit.js';

const B=globalThis.BetterOracle,DT=B.DT,PRE=1.15,LOOKAHEAD=.6,WINDUP=.18,ORIGIN=26.665;
export async function createField(canvas,{mobile=false,frameMs=null}={}){
 const world=createWorld(canvas,{mobile,frameMs});world.setCamera('follow',false,{reset:true});
 const ball=createFootball();world.scene.add(ball);
 // (the ring and the arrow over the man with the ball, big enough to see from the game camera on a phone)
 world.halo.scale.setScalar(1.35);world.arrow.scale.setScalar(2.6);
 const gcam=createGameCamera(world);
 const effects=createImpactEffects(world.scene);
 await preloadPlayers({mobile});
 let snap=null,film=null,models=null,modelKey='',camAt=null,on=()=>{};
 const stick={x:0,y:0,sprint:false},v3=new T.Vector3(),Z=new T.Vector3(0,0,1);
 function setModels(actors){
  const key=actors.map(a=>a.id+a.team).join()+'|kit'+kitVersion;     // (a new kit: setTeamKits, kit.js)
  if(models&&key===modelKey)return;
  models?.dispose();models=createPlayers(world.scene,actors,'finished');modelKey=key;
 }
 function lineUp({seed,play,defense,goal=50,togo=10,ratings,down,tech,commit,line,spy,scramble,backSpy}){
  film=null;
  const W=B.liveWorld(seed,{goal,togo,play,defense,ratings,tech,commit,line,spy,scramble,...(down?{down}:{}),...(backSpy?{backSpy:true}:{})});
  const live=createLiveMotion(W,{seed,goal,title:play});
  live.onHit=h=>later(h.time,'hit',h);
  live.ingest();
  setModels(live.actors);
  world.setMatchSpot(goal,ORIGIN,togo);
  snap={W,live,seed,goal,togo,renderT:-.4,mode:'pre',result:null,pendingThrow:null,seen:0,flags:{},pending:[],whistled:false};
  camAt=null;
  return snap;
 }
 function hike(){if(snap&&snap.mode==='pre'){snap.mode='live';snap.renderT=0;on('hike');}}
 // whom the human has and whether he is steering him right now
 function controlled(){
  const W=snap.W;if(W.dead)return false;
  const v=B.humanView(W);if(v.player<0)return false;
  return true;
 }
 function throwTo(label){
  if(!snap||snap.mode!=='live'||snap.pendingThrow)return false;
  const W=snap.W,v=B.humanView(W),r=v.receivers.find(q=>q.label===label);
  if(!v.canThrow||!r||!r.live)return false;
  const at=W.t+WINDUP;snap.pendingThrow={label,at};snap.live.windup(label,at);
  return true;
 }
 function move(kind){if(snap&&snap.mode==='live'&&snap.W.human&&snap.W.phase==='run'&&controlled()){snap.W.human.move=kind;return true;}return false;}
 // ---------------------------------------------------------------- stepping
 function advance(dt){
  const s=snap,W=s.W,live=s.live;
  s.renderT+=dt;
  let steps=0;
  while(steps<6&&!(live.end!==null&&live.ready())){
   const ctl=controlled();
   if(W.t>=s.renderT+(ctl?DT:LOOKAHEAD))break;
   if(ctl){
    const k=s.pendingThrow&&!W.pass?.scramble?.35:1;
    W.human.x=stick.x*k;W.human.y=stick.y*k;W.human.sprint=stick.sprint&&k===1;
   }else{W.human.x=0;W.human.y=0;W.human.sprint=false;}
   if(s.pendingThrow&&W.t>=s.pendingThrow.at-1e-6){
    if(W.phase==='pre'&&!W.dead){W.human.throwTo=s.pendingThrow.label;s.throwAsked=true;}else live.cancelWindup();
    s.pendingThrow=null;
   }
   B.step(W);steps++;
   live.ingest();
   if(s.throwAsked){s.throwAsked=false;if(!(W.pass&&W.pass.throwT>=0))live.cancelWindup();}
   news();
   if(W.dead&&!s.result){s.result=B.liveFinish(W);live.whistle(s.result);}
  }
  if(s.renderT>W.t-1e-6&&!s.result)s.renderT=W.t;
  // after the whistle the bodies are built ahead of the picture a little each frame, so the end-of-play plans can
  // be made before the tackle that ends it is drawn
  if(s.result&&!live.full){
   live.build(Math.floor(s.renderT*60)+2+(s.extra=(s.extra||0)+2));
   if(live.ready()){
    const full=live.finalize(s.result);
    // FORWARD PROGRESS (5 Oct): a tackled runner is credited where he comes to rest, falling forward and all, never
    // less than the spot at the whistle. (The spot used to be where he was at the whistle; a back wrapped up at speed
    // then slid and fell up to a yard and a half on, and the yards on the screen were not the yards he got.)
    if(s.result.why==='tackle'){
     const ci=W.players.indexOf(W.rb),rest=sampleReplay(full,PRE+full.data.duration+.6).players[ci];      // (down, before he gets up)
     if(rest&&rest.y>s.result.yards){s.result.fallForward=+(rest.y-s.result.yards).toFixed(2);s.result.yards=rest.y;if(rest.y>=s.goal)s.result.why='touchdown';}
    }
   }
  }
  if(s.result&&s.mode==='live'&&s.renderT>=s.result.t)s.mode='over';
 }
 // the moments worth a sound or a word, as they happen in the simulator
 // (5 Oct: every one of these is heard and shown when the PICTURE gets there, not when the simulator does. While nobody
 // steers the simulator runs up to LOOKAHEAD s ahead, and the whistle used to blow while the runner on the screen was
 // still on his feet. The whistle on a tackle waits for him to be down: the fall is drawn from WHISTLE_DOWN s after the
 // simulator's whistle.)
 const WHISTLE_DOWN=.55;
 function later(t,kind,info){snap.pending.push({t,kind,info});}
 function news(){
  const s=snap,W=s.W,f=s.flags;
  for(;s.seen<W.events.length;s.seen++){
   const e=W.events[s.seen];
   if(e.kind==='throw')later(e.t,'throw',e);
   else if(e.kind==='juke'&&e.human)later(e.t,'move',e);
  }
  const P=W.pass;
  if(P&&P.result&&!f.landed){f.landed=true;later(P.arriveT,P.result==='caught'?'catch':P.result==='intercepted'?'pick':'incomplete',P);}
  if(!W.play.pass&&W.phase!=='pre'&&!f.handoff){f.handoff=true;later(W.handoffT,'handoff');}
  if(W.dead&&!f.dead){f.dead=true;const r=W.result,down=r.why==='tackle'||r.why==='sack';later(r.t+(down?WHISTLE_DOWN:.05),r.why==='touchdown'?'touchdown':down?'tackle':'whistle',r);}
 }
 function release(){
  const s=snap;if(!s.pending.length)return;
  s.pending.sort((a,b)=>a.t-b.t);
  while(s.pending.length&&s.pending[0].t<=s.renderT){const e=s.pending.shift();if(e.kind==='tackle'||e.kind==='whistle'||e.kind==='touchdown')s.whistled=true;on(e.kind,e.info);}
 }
 // ---------------------------------------------------------------- drawing
 function draw(s,{live=1,focus=null,wide=false,view=null}={}){
  const hands=models.draw(s.players,performance.now()/1000,live);
  const held=s.owner>=0&&hands[s.owner];
  if(held){ball.position.copy(held);ball.quaternion.setFromUnitVectors(Z,held.axis);}
  else{
   // in the air: a throw spirals, a kick tumbles end over end (football.js orientBall; s.spin is the film's label)
   ball.position.set(s.ball[0],Math.max(.13,s.ball[2]),-s.ball[1]);
   // (a kick that bounces or rolls keeps tumbling along the ground)
   const spin=s.spin||{mode:'spiral',at:0},clock=s.time??performance.now()/1000;
   if(spin.mode==='tee')orientBall(ball,'tee');
   else if((s.flight||spin.mode==='tumble')&&s.lastBall){v3.set(s.ball[0]-s.lastBall[0],s.ball[2]-s.lastBall[2],-(s.ball[1]-s.lastBall[1]));if(v3.lengthSq()>1e-8)orientBall(ball,spin.mode,v3.normalize(),spin.mode==='tumble'?clock-spin.at:clock,spin.at);}
  }
  world.ballShadow.visible=!!(s.flight||s.looseBall);world.ballShadow.position.set(s.ball[0],.035,-s.ball[1]);
  effects.update({...s,impacts:s.impacts||[]},true);
  // the camera (game-camera.js): before the snap and while the QB has it on a pass, the wider passing view; the ball in
  // the air, after it; a man running with it, in on him. Player Lock rides with the man on the stick.
  const f=focus||(s.owner>=0?s.players[s.owner]:{x:s.ball[0],y:s.ball[1]});
  const v=view||{},pre=!(s.sim>0),qbHas=v.pass&&s.owner>=0&&s.owner===v.qb&&!v.tucked;
  const framing=s.flight?'air':pre?(v.pass?'pass':'base'):qbHas?'pass':s.owner>=0?'run':'base';
  const center=gcam.key==='lock'&&v.control>=0&&s.players[v.control]?s.players[v.control]:s.flight?{x:s.ball[0],y:s.ball[1]}:f;
  if(!camAt)camAt=[center.x,center.y];camAt[0]=center.x;camAt[1]=center.y;
  world.cameraFrame({camera:camAt,players:s.players});      // (it also keeps the light on the play)
  gcam.update({framing,focus:center,land:v.land||null,dt:s.dt||1/60,dir:v.kickDir||1});
  world.render();
  return hands;
 }
 // who has the ball: the yellow ring under him and the arrow over his head (as the replay viewer shows it); before the
 // ball is out, the man you steer has the ring
 function carrierMark(s,ci=-1){
  const who=s.owner>=0?s.owner:ci,on=who>=0&&!(s.post>.6);
  world.halo.visible=on;world.arrow.visible=on&&s.owner>=0;
  if(on){const p=s.players[who];world.halo.position.set(p.x,.025,-p.y);world.arrow.position.set(p.x,2.35,-p.y);}
 }
 let lastBall=null;
 function frame(dt){
  if(film){
   film.t=Math.min(film.t+dt*film.rate,film.replay.duration);
   const s=sampleReplay(film.replay,film.t);s.dt=dt;s.lastBall=lastBall;lastBall=s.ball;
   if(film.spins){const k=film.spins[Math.min(film.spins.length-1,Math.floor(s.sim*film.data.hz))];s.spin=k&&{mode:k.mode,at:PRE+k.start/film.data.hz};}
   // (what a film does, for the sounds: the snap, the throw, the catch or the drop, the hits, the whistle)
   const pv=film.prev;
   if(pv){
    if(pv.sim<=0&&s.sim>0)on('hike');
    if(!pv.flight&&s.flight)on('throw');
    if(pv.flight&&!s.flight)on(s.owner>=0?(s.outcome.kind==='INTERCEPTION'?'pick':'catch'):'incomplete');
    for(const h of s.impacts||[])if(h.age>=0&&h.age<dt*film.rate+1e-6)on('hit',h);
    if(pv.post<0&&s.post>=0)on(s.outcome.kind==='TOUCHDOWN'?'touchdown':s.outcome.kind==='TACKLE'||s.outcome.kind==='SACK'?'tackle':'whistle',{kind:s.outcome.kind,film:true});
   }
   film.prev={sim:s.sim,flight:s.flight,post:s.post};
   carrierMark(s);draw(s,{live:s.post>=0?Math.max(0,1-s.post/.25):1,view:film.view});
   return {film:true,done:film.t>=film.replay.duration,post:s.post,s};
  }
  if(!snap){world.render();return null;}
  if(snap.mode!=='pre'){advance(dt);release();}
  const s=snap.live.sample(snap.mode==='pre'?-.4:snap.renderT);s.dt=dt;s.lastBall=lastBall;lastBall=s.ball;
  const v=B.humanView(snap.W),ci=v.player>=0&&!snap.W.dead?snap.W.players.findIndex(p=>p.id===v.player):-1;
  carrierMark(s,ci);
  const W=snap.W,P=W.pass;
  draw(s,{live:s.post>=0?Math.max(0,1-s.post/.25):1,focus:ci>=0?s.players[ci]:null,
   view:{pass:!!W.play.pass,qb:W.players.indexOf(W.qb),tucked:!!(P&&P.tucked),control:ci,land:P&&P.throwT>=0&&P.land?P.land:null}});
  snap.view=v;snap.sample=s;
  return {film:false,mode:snap.mode,post:s.post,s,view:v,controlled:ci,afterWhistle:snap.result?snap.renderT-snap.result.t:-1,
   done:!!(snap.live.full&&snap.renderT>=snap.live.full.duration-PRE)};
 }
 function playFilm(data,{rate=1}={}){
  snap=null;setModels(data.actors);
  const replay=prepareReplay(data);
  // (a field goal or an extra point: the camera behind the kicker, looking at the posts - the film's 'offence' is the
  // receiving team, so its way up the field is away from them)
  const kickKind=data.kick?(data.reproduce?.kick?.kind||(/^Kickoff/.test(data.title||'')?'kickoff':/^Punt/.test(data.title||'')?'punt':'fg')):null;
  film={data,replay,spins:ballSpins(data),t:0,rate,view:{pass:data.playType==='pass',qb:data.actors.findIndex(a=>a.id==='QB'),control:-1,kickDir:kickKind==='fg'||kickKind==='pat'?-1:1}};camAt=null;lastBall=null;
  ball.userData.tumble=undefined;ball.quaternion.identity();      // (lying along the field until somebody moves it)
  if(data.oracleTogo)world.setMatchSpot(data.goalLine,data.originX,data.oracleTogo);else world.setGoal(data.goalLine);
  return film;
 }
 // a screen direction (right, down, as a thumb drags) in field yards: up the screen is the way the camera looks
 function toField(sx,sy){
  world.camera.getWorldDirection(v3);
  let fx=v3.x,fy=-v3.z;const fl=Math.hypot(fx,fy)||1;fx/=fl;fy/=fl;
  return {x:fy*sx-fx*sy,y:-fx*sx-fy*sy};
 }
 // where a player's head is on the screen (for the symbols over the receivers)
 function screenOf(i,h=2.35){
  const s=snap?.sample||null;if(!s||!s.players[i])return null;
  v3.set(s.players[i].x,h,-s.players[i].y).project(world.camera);
  if(v3.z>1)return null;
  return {x:(v3.x+1)/2*canvas.clientWidth,y:(1-v3.y)/2*canvas.clientHeight};
 }
 // back to a snap after watching something else (its replay)
 function restore(s){film=null;snap=s;setModels(s.live.actors);world.setMatchSpot(s.goal,ORIGIN,s.togo);camAt=null;}
 // (13 Oct: the field is done with - its game screen closed, or its context lost and a new field built in its place)
 function dispose(){snap=null;film=null;try{models?.dispose();}catch(e){console.error(e);}models=null;world.dispose();}
 return {world,camera:gcam,lineUp,hike,frame,throwTo,move,playFilm,toField,screenOf,restore,setEndZones:spec=>world.setEndZones(spec),dispose,
  get lost(){return world.lost;},
  stick,set on(f){on=f||(()=>{});},get snap(){return snap;},get film(){return film;},clearFilm(){film=null;}};
}
