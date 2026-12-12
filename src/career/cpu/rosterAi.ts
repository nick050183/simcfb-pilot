// Roster shape is career's; the CPU only decides what to do about the gaps.
import { ROSTER_TARGET, positionNeeds, positionRoom } from '../rosterNeeds';
export { ROSTER_TARGET, positionNeeds };
import type { CareerSave } from '../types';
import { budgetSummary, cpuPortalReserve, releaseOffer, reserveOffer, PORTAL_BID_CAP } from '../economy';
import { POSITION_CAP } from '../data/marketConstants';
import { makeRecruitOffer, recruitById, untargetRecruit, withdrawRecruitOffer } from '../recruiting';
import { deriveSeed } from '../rng';
import { scoreActions,type DecisionRule,type ScoredDecision } from '../shared/decision/engine';

interface RosterCandidateContext{readonly save:CareerSave;readonly teamId:string;readonly playerId:string;readonly count:number;readonly target:number;readonly roomTop:number;readonly asking:number}
const ROSTER_RULES:readonly DecisionRule<RosterCandidateContext,string>[]=[
 {id:'position-need',applies:()=>true,adjustments:c=>[{action:c.playerId,delta:c.count>=c.target?-60:Math.max(-10,(c.target-c.count)*7),reason:`position room ${c.count}/${c.target}`}]},   // (6 Oct: a full room is not a target - it was -10 at most, and rooms filled to 16)
 {id:'starter-upgrade',applies:()=>true,adjustments:c=>{const overall=c.save.players[c.playerId]!.overall;return[{action:c.playerId,delta:(overall-c.roomTop)*2,reason:`${overall} OVR versus ${c.roomTop} room leader`}]}},
 {id:'affordability',applies:()=>true,adjustments:c=>[{action:c.playerId,delta:-c.asking/250_000,reason:'cost against shared personnel budget'}]},
];
export function aiRosterCandidateTrace(save:CareerSave,teamId:string,playerId:string,asking:number):ScoredDecision<string>{const player=save.players[playerId]!;const room=save.programs[teamId]!.roster.map(id=>save.players[id]!).filter(item=>item.position===player.position);const context={save,teamId,playerId,count:room.length,target:ROSTER_TARGET[player.position],roomTop:room.sort((a,b)=>b.overall-a.overall)[0]?.overall??50,asking};return scoreActions(context,[playerId],()=>player.overall,ROSTER_RULES)[0]!;}

/** AI raises the most valuable/needed players first and never crosses its budget. */
/** One program's retention, the staff's way: everybody's deal comes to what he asks this year - down for the overpaid,
 *  then up for the players it values most (overall, and a need at his position), best first, as far as the money goes,
 *  leaving room for the walk-ons that fill the roster. */
export function retainProgram(save:CareerSave,teamId:string):CareerSave{const program=save.programs[teamId];if(!program)return save;const needs=new Set(positionNeeds(save,program.id));const ordered=program.roster.map(id=>save.players[id]).filter(p=>p).sort((a,b)=>(b!.overall+(needs.has(b!.position)?8:0))-(a!.overall+(needs.has(a!.position)?8:0)));
  // (7 Oct: one copy of the players for the program, not a copy of all 7,000 for every deal changed - retention took 12 s)
  const players={...save.players},next={...save,players};let changed=false;const pay=(player:CareerSave['players'][string],salary:number)=>{players[player.id]={...player,salary};changed=true;};
  // (every NIL deal is for a year: first a player paid over what he now asks comes down to his ask - a transfer bid up
  // in a portal war is not paid that forever; that money went missing, and by the second year 2,000 underpaid players
  // left and 1,500 walk-ons filled their places - then the raises, best first, as far as the money goes)
  for(const player of ordered){if(player&&player.salary>player.requestedSalary)pay(player,player.requestedSalary);}
  // (an empty seat on the staff keeps a usual salary back for the coach who fills it - overnight 7 Oct: the raises spent a
  // departed head coach's $6.85M and a 38-rated coach held the seat for seven years)
  const staffReserve=(['HC','OC','DC'] as const).reduce((sum,role)=>sum+(program.staff[role]?0:role==='HC'?3_500_000:1_000_000),0);
  for(const p0 of ordered){const player=p0&&players[p0.id];if(!player)continue;const summary=budgetSummary(next,program);const raise=Math.max(0,player.requestedSalary-player.salary);const finalizationReserve=Math.max(0,105-program.roster.length)*5_000+staffReserve;if(raise>0&&raise<=summary.available-finalizationReserve)pay(player,player.requestedSalary);}
  return changed?next:save;}
// (6 Oct: the user's program is filled in when retention opens - progression.ts, with Auto manage on, or the Roster's
// Auto manage button - and the user's changes stand: retention no longer pays over them)
export function manageAiRetention(save:CareerSave,userTeamId=save.userTeamId):CareerSave{let next=save;for(const program of Object.values(next.programs)){if(program.id===userTeamId)continue;next=retainProgram(next,program.id);}return next;}
/** (8 Oct) The offer just withdrawn was let go because the bidding passed what the program can afford (for the News). */
function pricedOut(save:CareerSave,offerId:string,kind:'RECRUIT'|'PORTAL'):CareerSave{let at=-1;save.offers.forEach((o,i)=>{if(o.id===offerId&&o.kind===kind&&o.status==='WITHDRAWN')at=i;});return at<0?save:{...save,offers:save.offers.map((o,i)=>i===at?{...o,note:'priced-out' as const}:o)};}   // (the newest: an offer id is reused when a staff comes back for him)
export function createAiPortalOffers(save:CareerSave,only?:string):CareerSave{let next=save;
  for(const program of Object.values(save.programs)){if(only!==undefined&&program.id!==only)continue;if(program.id===save.userTeamId&&!save.staffRecruits)continue;
    // (Auto manage never touches a bid the user made or withdrew himself - save.myPicks)
    const hands=program.id===save.userTeamId?save.myPicks??{}:{};
    // (the offers out there, read once for this program: who it has bid on, and the best rival bid on each player)
    const ownBy=new Map<string,CareerSave['offers'][number]>(),rivalBy=new Map<string,number>();
    for(const o of next.offers){if(o.kind!=='PORTAL'||o.status!=='ACTIVE')continue;if(o.teamId===program.id)ownBy.set(o.targetId,o);else rivalBy.set(o.targetId,Math.max(rivalBy.get(o.targetId)??0,o.amount));}
    const mine=(id:string)=>ownBy.get(id);
    let active=ownBy.size;
    // (6 Oct: every transfer at a position it has room at, the best first. It took only players who would start at once
    // - a backup scored too low against its own starter - and filled the rest of its rooms with walk-ons ten points worse)
    const roomNow=positionRoom(next,program.id),openSpots=[...roomNow.values()].reduce((sum,v)=>sum+Math.max(0,v),0);
    const targets=next.portal.filter(item=>{const pl=next.players[item.playerId];return pl&&item.previousTeamId!==program.id&&hands[item.playerId]===undefined&&(roomNow.get(pl.position)??0)>0;})
      .map(item=>({item,score:next.players[item.playerId]!.overall+(deriveSeed(save.careerSeed,save.year,program.id,item.playerId,'ai-portal-board')%100)/25}))
      .sort((a,b)=>b.score-a.score).map(value=>value.item);
    // (it works down the whole portal - past the players others have outbid it for - until it has about two offers out
    // for every open place: every program chased the same best few, so all but the first found them taken and offered nobody)
    let want=Math.round(openSpots*1.8)+2-active;
    const sum0=budgetSummary(next,next.programs[program.id]!),room0=sum0.available;let out=sum0.portalOut;   // (bids are free: its money stands still while it bids)
    // (its room at each position, less the offers it already has out there: eight centers signed in one portal otherwise)
    const posRoom=positionRoom(next,program.id);
    for(const [k,v] of posRoom)posRoom.set(k,Math.max(0,v)*2);   // (about two offers out for every open place: not every one comes good)
    for(const o of ownBy.values()){const pl=next.players[o.targetId];if(pl)posRoom.set(pl.position,(posRoom.get(pl.position)??0)-1);}
    const wealth=Math.max(.85,Math.min(3,room0/Math.max(1,targets.slice(0,Math.max(1,openSpots)).reduce((sum,t)=>sum+t.askingSalary,0))));
    // (a depth player's price: the 35th percentile of what the transfers it could take are asking)
    const asks=targets.map(t=>t.askingSalary).sort((a,b)=>a-b),depthPrice=asks.length?asks[Math.floor(asks.length*.35)]!:50_000;
    for(const target of targets){
      const own=mine(target.playerId),pos=next.players[target.playerId]?.position;
      if(!own&&want<=0)continue;
      if(!own&&pos&&(posRoom.get(pos)??0)<=0)continue;
      const rival=rivalBy.get(target.playerId)??0;
      // (THE PLAN, 6 Oct, the user: "if you're Duke with $2,000,000 and you need 5 players, you're not going to bid $1,800,000
      // on one". Its money is spread over the places it has to fill - a better player is worth a bigger share, up to 2.5
      // places' worth - and it bids past a rival only within that; otherwise it moves on to the next best player.)
      // (it can spend big on one player only if what is left still fills its other open places at a depth player's price;
      // an even split of the money over the places left nobody able to afford a star, and the four-stars went unsigned)
      const spotsLeft=Math.max(1,openSpots-Math.floor(active/2));
      const plan=room0-(spotsLeft-1)*depthPrice;
      const cap=Math.min(target.askingSalary*Math.max(wealth,1.6),plan);
      if(own&&own.amount>=rival)continue;                                         // (leading on money: stand pat)
      const bid=Math.max(target.askingSalary,rival*1.25,(own?.amount??0)*1.2);
      const reserve=Math.max((105-program.roster.length-1)*5_000,cpuPortalReserve(program),0);
      // (bids are free while they stand, but its open bids may come to at most PORTAL_BID_CAP times what it has)
      const room=Math.max(0,room0-reserve)*PORTAL_BID_CAP-(out-(own?.amount??0));
      const amount=Math.round(Math.min(bid,cap,room0-reserve,room)/5_000)*5_000;
      // (0.85 of his ask is as low as it goes - and the rounding to $5,000 put that just under itself, so a program bidding at its
      // floor turned down every player it wanted)
      if(amount<target.askingSalary*.85-5_000||amount<=rival){if(own){next=pricedOut(releaseOffer(next,own.id,'WITHDRAWN'),own.id,'PORTAL');out-=own.amount;active--;ownBy.delete(target.playerId);}continue;}   // (outbid past its means: let him go)
      try{next=reserveOffer(next,{teamId:program.id,targetId:target.playerId,kind:'PORTAL',amount});out+=amount-(own?.amount??0);if(!own){active++;want--;if(pos)posRoom.set(pos,(posRoom.get(pos)??0)-1);}}catch{/* out of room */}
    }
  }return next;}
/**
 * AI RECRUITING POLICY.
 *
 * The sixty-seven programs the user is not coaching recruit for themselves,
 * every cycle, through Career's own mechanics — `makeRecruitOffer` and
 * `withdrawRecruitOffer` — so their offers are validated, budgeted and
 * evaluated exactly like the user's. Nothing here reimplements interest,
 * commitment or money; this file only decides WHO to chase, HOW MUCH to put on
 * the table, and WHEN to stop.
 *
 * It used to be a single pass that fired only on signing day: thirty-five
 * offers at the asking price, every program, in one instant, immediately before
 * the class resolved. So for the whole of the recruiting period the user was
 * the only school in the country making offers, and a lone offer under the old
 * commitment rule was an automatic commitment.
 */
const AI_RECRUITING = {
  /** Most prospects one program actively pursues at a time. */
  boardSize: 26,
  /** Signees a program is trying to land in one class. */
  classTarget: 25,
  /** A scholarship's worth of budget held back per unfilled class place. */
  reservePerOpening: 5_000,
  /**
   * How far above a recruit's asking price a program will go to win a race it
   * is losing. Recruiting budgets are finite and this is where they go.
   * (8 Oct, round 2: in use again - see the plan in createAiRecruitOffers. Measured on two seeds' full cycles, 1.65
   * raised signed pay over the ask about 8-13%; 1.4 raised about 5-10% but answered half as often for a staff like Purdue.)
   */
  maxOverpay: 1.65,
  /** Share of the budget kept back in the season for next year's raises (the players it means to keep). */
  retentionReserve: 0.06,
  /** A high-school recruit is never offered more than this share of his position's ceiling (a QB about $4.5M, a WR $2.5M). */
  freshmanCapShare: 0.7,
  /**
   * A commitment this secure is not worth attacking. Career's scale runs to
   * 200 and erodes from a rival's utility advantage; past this the money spent
   * getting there would be reserved for months and lose anyway.
   */
  hopelessCommitment: 150,
  /** ...and neither is a board position this far behind the leader. */
  hopelessProbability: 0.04,
} as const;

/**
 * What this program thinks of this prospect, before money.
 *
 * Deliberately not the same as Career's `recruitUtility`, which measures what
 * the RECRUIT thinks. A program values a player it needs, who is good, and who
 * has a reason to listen — and a school with no chance should spend its budget
 * somewhere it does.
 */
// SimCFB (5 Oct): a staff recruits at its own level. Everyone chasing the same five-stars left the smaller programs
// losing every race and signing three players; now a prospect far above what the program can land (by its clout)
// is worth less to chase, and the local kids who like the place are worth more.
// (6 Oct: money is reach too - a program with room to spare goes after better players than its brand alone would land)
function targetScore(teamId:string,recruit:CareerSave['recruits'][number],needs:ReadonlySet<string>,clout=75,lift=0):number{
  const affinity=recruit.nativeAffinityByTeam[teamId]??0;
  const standing=recruit.interest.find(row=>row.teamId===teamId)?.probability??0;
  const reach=(clout>=92?5:clout>=84?4.5:clout>=76?4:clout>=66?3.5:3)+lift;
  const stretch=Math.max(0,recruit.stars-reach);
  return recruit.overall+recruit.stars*6-stretch*16+(needs.has(recruit.position)?18:0)+affinity*.6+standing*40;
}

/** Whether chasing this recruit any further is throwing money away. */
function irrational(recruit:CareerSave['recruits'][number],teamId:string):boolean{
  if(recruit.signingStatus==='SIGNED')return true;
  if(recruit.committedTeamId!==null&&recruit.committedTeamId!==teamId&&
     recruit.commitmentStrength>=AI_RECRUITING.hopelessCommitment)return true;
  const rows=recruit.interest;
  if(rows.length<3)return false;
  const mine=rows.find(row=>row.teamId===teamId);
  return mine!==undefined&&mine.probability<AI_RECRUITING.hopelessProbability;
}

/**
 * What to put on the table.
 *
 * The asking price is the opening bid. A program that is behind on a prospect
 * it wants raises — that is the lever a recruiting race actually turns on — and
 * one that is already leading does not pay more to keep leading.
 *
 * SimCFB (6 Oct, the NIL market): how far it will go is set by what it can afford, not by a fixed 1.65x. `capMult`
 * is the program's wealth against its plans (next year's room over what its board would cost at the asking prices):
 * a rich staff outbids everyone (up to 3x), a poor one stays near the ask, and so the money gets spent - the user's
 * "everyone is trying to outbid each other". A rival's money is beaten by a quarter, which is about what it takes on
 * the log scale the recruit judges money by.
 */
function offerAmount(teamId:string,recruit:CareerSave['recruits'][number],available:number,capMult=1.65,reach=0):number{
  const rows=recruit.interest;
  const leader=rows[0];
  const mine=rows.find(row=>row.teamId===teamId);
  const behind=leader!==undefined&&leader.teamId!==teamId;
  const rivalMoney=Math.max(0,...rows.filter(row=>row.teamId!==teamId).map(row=>row.nilOffer));
  const target=behind
    ? Math.max(recruit.askingSalary,rivalMoney*1.25,(mine?.nilOffer??0)*1.2)
    : Math.max(recruit.askingSalary,mine?.nilOffer??0);
  // (7 Oct, the owner: "make sure they are updating the bids when they get outbid". They looked every week, but most staffs
  // are poor against their whole board in the season (capMult at its floor, .85) and stood pat at 85% of the ask - outbid
  // at the ask, they never answered. A staff losing a race goes to his ask at least, if the money is there)
  // (8 Oct, round 2: going to his ask was not an answer - Purdue, $10.8M of room next year, stood at $165K against Syracuse's
  // $380K. Behind on money, it goes as far as its `reach`: what it can really afford for him, see createAiRecruitOffers.
  // Behind for other reasons with the most money on the table already, it does not bid against itself past its usual ceiling)
  const outbid=rivalMoney>(mine?.nilOffer??0);
  return Math.min(target,behind?Math.max(recruit.askingSalary*Math.max(1,capMult),outbid?reach:0):recruit.askingSalary*capMult,POSITION_CAP[recruit.position]*AI_RECRUITING.freshmanCapShare,Math.max(0,available));
}
/** Whether a race it is losing has gone past `ceiling`: another school has at least that much on the table. */
function outOfReach(teamId:string,recruit:CareerSave['recruits'][number],ceiling:number):boolean{
  const leader=recruit.interest[0];
  if(leader===undefined||leader.teamId===teamId)return false;
  return Math.max(0,...recruit.interest.filter(row=>row.teamId!==teamId).map(row=>row.nilOffer))>=ceiling;
}
/** START OVER (7 Oct, the owner): the user's open offers withdrawn and his board cleared - his commitments stay - and the
 *  staff builds a fresh one at once, as Auto manage does every week (in the portal, his bids too). */
export function startOverRecruiting(save:CareerSave):CareerSave{
  const me=save.userTeamId;let next:CareerSave={...save,myPicks:{},staffRecruits:true};
  for(const o of next.offers.filter(x=>x.teamId===me&&x.status==='ACTIVE')){
    if(o.kind==='RECRUIT'){if(next.recruits.find(x=>x.id===o.targetId)?.committedTeamId===me)continue;try{next=withdrawRecruitOffer(next,o.id);}catch{/* resolved */}}
    else if(o.kind==='PORTAL'&&next.phase==='PORTAL')next=releaseOffer(next,o.id,'WITHDRAWN');
  }
  for(const r of next.recruits)if(r.signingStatus!=='SIGNED'&&r.committedTeamId!==me&&(r.targetedTeamIds??[]).includes(me)){try{next=untargetRecruit(next,me,r.id);}catch{/* has an offer */}}
  next=createAiRecruitOffers(next,me);
  return next.phase==='PORTAL'?createAiPortalOffers(next,me):next;
}
/** What a staff keeps back of next year's room for its players' raises at retention, until the portal opens: it
 *  recruits only with what is left (9 Oct, the owner's Florida: the Recruiting tab says so when nothing is left). */
export const retentionKeep=(save:Pick<CareerSave,'phase'|'programs'>,teamId:string):number=>['PORTAL','HIGH_SCHOOL_RECRUITING','ROSTER_FINALIZATION'].includes(save.phase)?0:AI_RECRUITING.retentionReserve*save.programs[teamId]!.annualBudget;
/** THE STAFF'S MONEY FOR AN OFFER (9 Oct, the owner's Florida: Auto manage on, nobody offered, and nothing said why - or
 *  that his own $2.96M offer was part of it): next year's room, less a scholarship's worth for each other open place, half
 *  of every open offer not yet committed (about half of them come good) and what it keeps back for raises. `except`: the
 *  recruit being priced, whose own offer does not count against him. createAiRecruitOffers and the Recruiting tab both use it. */
export function staffRecruitingMoney(save:CareerSave,teamId:string,except?:string,openings?:number){
  const places=openings??AI_RECRUITING.classTarget-save.recruits.filter(recruit=>(recruit.signedTeamId??recruit.committedTeamId)===teamId).length;
  const room=budgetSummary(save,save.programs[teamId]!).nextYear,reserve=Math.max(0,places-1)*AI_RECRUITING.reservePerOpening,keep=retentionKeep(save,teamId);
  const open=save.offers.filter(item=>item.kind==='RECRUIT'&&item.teamId===teamId&&item.status==='ACTIVE'&&item.targetId!==except&&recruitById(save,item.targetId)?.committedTeamId!==teamId);
  const pending=open.reduce((sum,item)=>sum+item.amount,0);
  return {room,reserve,pending,keep,open,openings:places,available:room-reserve-pending*.5-keep};
}
/** Under this much for a new offer, the user's staff is said to have stopped recruiting (it would offer pennies). */
export const STAFF_STOP_BELOW=50_000;
/** The user's Auto-manage staff has stopped making offers in the season: its money for a new one, or null if it has not. */
export function staffStopped(save:CareerSave):ReturnType<typeof staffRecruitingMoney>|null{
  if(!save.staffRecruits||!['REGULAR_SEASON','CONFERENCE_CHAMPIONSHIPS','PLAYOFF'].includes(save.phase))return null;
  const m=staffRecruitingMoney(save,save.userTeamId);return m.openings>0&&m.available<STAFF_STOP_BELOW?m:null;
}
/** How far over the asking prices a program can go: next year's room against what its board would cost. */
export function recruitingWealth(room:number,boardAsks:number):number{return Math.max(.85,Math.min(3,room/Math.max(1,boardAsks)));}

export function createAiRecruitOffers(save:CareerSave,only?:string):CareerSave{
  let next=save;
  for(const program of Object.values(save.programs)){
    if(only!==undefined&&program.id!==only)continue;
    // (SimCFB: the user's own staff recruits too while save.staffRecruits is on)
    if(program.id===save.userTeamId&&!save.staffRecruits)continue;
    // (7 Oct, the owner: Auto manage is a helper and never overrides. What the user did himself - an offer, a prospect put
    // on the board, one withdrawn or taken off - stays as he left it: the staff does not withdraw, re-price or re-add it)
    const hands=program.id===save.userTeamId?save.myPicks??{}:{},own=(id:string)=>hands[id]!==undefined;
    const needs=new Set(positionNeeds(next,program.id));
    // Drop pursuits that have become irrational before spending anything else:
    // the money is reserved while the offer stands, so a hopeless chase is a
    // scholarship this program cannot offer somebody it could still sign.
    for(const offer of next.offers.filter(item=>item.kind==='RECRUIT'&&item.teamId===program.id&&item.status==='ACTIVE')){
      const recruit=next.recruits.find(item=>item.id===offer.targetId);
      if(!own(offer.targetId)&&(recruit===undefined||irrational(recruit,program.id))){
        try{next=withdrawRecruitOffer(next,offer.id);}catch{/* already resolved */}
      }
    }
    // SimCFB (5 Oct): ...and off the board. A withdrawn offer left its prospect on the 35-man board, so a staff that had
    // given up on 35 players could not offer anyone else (Duke signed one player).
    for(const recruit of next.recruits){
      if(recruit.signingStatus==='SIGNED'||own(recruit.id)||!(recruit.targetedTeamIds??[]).includes(program.id))continue;
      if(next.offers.some(o=>o.kind==='RECRUIT'&&o.teamId===program.id&&o.targetId===recruit.id&&o.status==='ACTIVE'))continue;
      try{next=untargetRecruit(next,program.id,recruit.id);}catch{/* still has an offer */}
    }
    // Room is measured in the INCOMING CLASS, not on today's roster. Every
    // program carries 105 players in season and signs its class anyway; gating
    // on the current roster meant nobody in the country ever made an offer,
    // which is precisely the bug this policy exists to fix.
    const claimed=next.recruits.filter(recruit=>
      (recruit.signedTeamId??recruit.committedTeamId)===program.id).length;
    const openings=AI_RECRUITING.classTarget-claimed;
    if(openings<=0)continue;
    // (how flush it is for the class it needs: next year's room against openings at about a 3-star-and-a-half's price)
    const flush=Math.max(0,budgetSummary(next,next.programs[program.id]!).nextYear)/Math.max(1,openings*350_000);
    const lift=Math.max(0,Math.min(1.5,Math.log2(Math.max(1,flush))*.6));
    const room=positionRoom(next,program.id),offersAt=new Map<string,number>();
    for(const o of next.offers)if(o.kind==='RECRUIT'&&o.teamId===program.id&&o.status==='ACTIVE'){const r=next.recruits.find(x=>x.id===o.targetId);if(r&&r.committedTeamId!==program.id)offersAt.set(r.position,(offersAt.get(r.position)??0)+1);}
    // (a position it has filled: its open offers there come off the table)
    for(const o of next.offers.filter(x=>x.kind==='RECRUIT'&&x.teamId===program.id&&x.status==='ACTIVE')){const r=next.recruits.find(x=>x.id===o.targetId);if(r&&!own(r.id)&&r.committedTeamId!==program.id&&(room.get(r.position)??0)<=0){try{next=withdrawRecruitOffer(next,o.id);}catch{/* resolved */}}}
    const pool=next.recruits
      .filter(recruit=>!own(recruit.id)&&(room.get(recruit.position)??0)>0&&!irrational(recruit,program.id)&&((recruit.nativeAffinityByTeam[program.id]??0)>0||recruit.stars<=3+Math.floor(lift)))   // (SimCFB: any 3-star or below is in reach; better ones need a reason to like the place - or the money)
      .map(recruit=>({recruit,score:targetScore(program.id,recruit,needs,program.clout,lift)+
        (deriveSeed(next.careerSeed,next.year,program.id,recruit.id,'ai-recruit-board')%100)/60}))
      .sort((a,b)=>b.score-a.score);
    // (what the class it wants would cost at the asking prices, against next year's room: how hard it can bid)
    const classCost=(rows:typeof pool)=>rows.filter(({recruit})=>recruit.committedTeamId!==program.id).slice(0,openings).reduce((sum,{recruit})=>sum+recruit.askingSalary,0);
    // (raises come at retention: until then keep some back for them)
    const keep=retentionKeep(next,program.id);
    // (8 Oct, round 2 - THE PLAN for a race it is losing, the portal's rule (6 Oct, the owner: "if you're Duke with
    // $2,000,000 and you need 5 players, you're not going to bid $1,800,000 on one"): it can go up to maxOverpay times his
    // ask (more if it is rich), as long as what is left of next year's money still fills its other open places at a
    // depth player's price. It answers a rival up to that, and when the bidding has gone past it, it lets him go and moves
    // on, instead of standing pat at his ask for months. An even share per place was tried: it priced every staff out of
    // the better players, so most of them dropped and the board churned)
    const purse=Math.max(0,budgetSummary(next,next.programs[program.id]!).nextYear-keep);
    const asks=pool.slice(0,openings*2).map(({recruit})=>recruit.askingSalary).sort((a,b)=>a-b);
    const depthPrice=asks.length?asks[Math.floor(asks.length*.35)]!:50_000;
    const wealth0=recruitingWealth(purse,classCost(pool));
    const reach=(recruit:CareerSave['recruits'][number],capMult:number)=>Math.max(0,Math.min(purse-(openings-1)*depthPrice,recruit.askingSalary*Math.max(capMult,AI_RECRUITING.maxOverpay)));
    const ceiling=(recruit:CareerSave['recruits'][number])=>Math.max(recruit.askingSalary*Math.max(1,wealth0),reach(recruit,wealth0));
    for(const offer of next.offers.filter(o=>o.kind==='RECRUIT'&&o.teamId===program.id&&o.status==='ACTIVE'&&!own(o.targetId))){
      const recruit=recruitById(next,offer.targetId);
      if(!recruit||recruit.signingStatus==='SIGNED'||recruit.committedTeamId===program.id||!outOfReach(program.id,recruit,ceiling(recruit)))continue;
      try{next=pricedOut(withdrawRecruitOffer(next,offer.id),offer.id,'RECRUIT');next=untargetRecruit(next,program.id,recruit.id);}catch{/* resolved */}
    }
    const fresh=new Map(next.recruits.map(r=>[r.id,r]));
    const board=pool.map(({recruit,score})=>({recruit:fresh.get(recruit.id)??recruit,score})).filter(({recruit})=>!outOfReach(program.id,recruit,ceiling(recruit)))
      .slice(0,Math.min(AI_RECRUITING.boardSize,openings*2));
    const wealth=recruitingWealth(purse,classCost(board));
    for(const {recruit} of board){
      // (about two offers out for every place left at his position: half of them come good)
      const out=offersAt.get(recruit.position)??0,mine=next.offers.some(o=>o.kind==='RECRUIT'&&o.teamId===program.id&&o.targetId===recruit.id&&o.status==='ACTIVE');
      if(!mine&&out>=Math.max(1,(room.get(recruit.position)??0)*2))continue;
      const existing=next.offers.find(item=>item.kind==='RECRUIT'&&item.teamId===program.id&&item.targetId===recruit.id&&item.status==='ACTIVE');
      // (SimCFB: offers are free and only commitments take money, so a staff counts on about half its open offers committing)
      const available=staffRecruitingMoney(next,program.id,recruit.id,openings).available;
      const amount=offerAmount(program.id,recruit,available,wealth,reach(recruit,wealth));
      if(amount<5_000)continue;
      // Standing pat is a decision too: re-reserving the same number every
      // cycle churns the offer list for nothing.
      if(existing!==undefined&&Math.abs(existing.amount-amount)<5_000)continue;
      try{next=makeRecruitOffer(next,program.id,recruit.id,amount);if(!mine)offersAt.set(recruit.position,out+1);}catch{/* out of room this cycle */}
    }
    // (7 Oct, the owner: "I suspect the PC might just make a bid and forget about it". It did: the board is re-ranked every
    // week, and an offer whose prospect slipped off it was never looked at again - a staff behind on a recruit raised 18% of
    // the time. Every standing offer off this week's board is re-priced the same way: raises only, never lowered or withdrawn here)
    const onBoard=new Set(board.map(({recruit})=>recruit.id));
    for(const offer of next.offers.filter(o=>o.kind==='RECRUIT'&&o.teamId===program.id&&o.status==='ACTIVE'&&!onBoard.has(o.targetId)&&!own(o.targetId))){
      const recruit=recruitById(next,offer.targetId);
      if(!recruit||recruit.signingStatus==='SIGNED'||recruit.committedTeamId||irrational(recruit,program.id))continue;
      const available=staffRecruitingMoney(next,program.id,offer.targetId,openings).available;
      const amount=offerAmount(program.id,recruit,available,wealth,reach(recruit,wealth));
      if(amount<offer.amount+5_000)continue;
      try{next=makeRecruitOffer(next,program.id,recruit.id,amount);}catch{/* out of room this cycle */}
    }
    // SimCFB (5 Oct): signing season, the class is not full: the prospects nobody has offered (the late risers, the
    // overlooked) at their asking price, as real staffs fill out a class. Without it smaller programs, beaten in every
    // race for the players everyone wanted, signed one to five players.
    if(next.phase==='HIGH_SCHOOL_RECRUITING'){
      // (how many it can expect to sign: its commits, and each open offer by its chance with that recruit)
      const expected=next.offers.filter(o=>o.kind==='RECRUIT'&&o.teamId===program.id&&o.status==='ACTIVE').reduce((sum,o)=>{const r=next.recruits.find(x=>x.id===o.targetId);return sum+(!r||r.committedTeamId===program.id?0:(r.interest.find(row=>row.teamId===program.id)?.probability??0));},0);
      const short=Math.round(AI_RECRUITING.classTarget-claimed-expected);
      if(short>0){
        const offeredTo=new Set(next.offers.filter(o=>o.kind==='RECRUIT'&&o.status==='ACTIVE').map(o=>o.targetId));
        const open=next.recruits.filter(r=>r.signingStatus!=='SIGNED'&&!r.committedTeamId&&!offeredTo.has(r.id)&&!own(r.id)&&(room.get(r.position)??0)>0)
          .map(recruit=>({recruit,score:targetScore(program.id,recruit,needs,program.clout)})).sort((a,b)=>b.score-a.score).slice(0,short);
        const weakest=next.offers.filter(o=>o.kind==='RECRUIT'&&o.teamId===program.id&&o.status==='ACTIVE').map(o=>({o,p:next.recruits.find(x=>x.id===o.targetId)?.interest.find(row=>row.teamId===program.id)?.probability??0,c:next.recruits.find(x=>x.id===o.targetId)?.committedTeamId===program.id})).filter(x=>!x.c&&!own(x.o.targetId)).sort((a,b)=>a.p-b.p);
        for(const {recruit} of open){
          // (a full board: give up the longest shot for a prospect it will actually sign)
          if((next.recruits.filter(r=>r.signingStatus!=='SIGNED'&&(r.targetedTeamIds??[]).includes(program.id)).length)>=35){const w=weakest.shift();if(!w)break;try{next=withdrawRecruitOffer(next,w.o.id);next=untargetRecruit(next,program.id,w.o.targetId);}catch{break;}}
          try{next=makeRecruitOffer(next,program.id,recruit.id,recruit.askingSalary);}catch{/* board full */}
        }
      }
    }
  }
  return next;
}
