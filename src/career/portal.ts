// THE TRANSFER PORTAL, A MARKET (6 Oct, the user: "there will need to be some kind of bidding war for transfer portal
// players... the portal was kind of bare"). Players enter at retention (retention.ts: underpaid, blocked or buried on the
// depth chart, unhappy with the program) and, from outside the 68 programs, the Group of Five and FCS players good
// enough to move up (guestTransfers). Then PORTAL_ROUNDS rounds of bidding: every round each program makes or raises its
// offers (cpu/rosterAi createAiPortalOffers; the user on the Recruiting tab), and a player with a clear best offer may
// take it; after the last round everyone left takes his best offer or goes unsigned. What a player weighs
// (portalUtility): the money against his ask, on the same uncapped scale as a recruit, the program's pull, a reason to
// like the place, and the playing time.
import type { CareerPlayer, CareerProgramState, CareerSave, PortalPlayer } from './types';
import { calculateMagnetism, coordinatorRecruitingBonus } from './magnetism';
import { offerAttractiveness, randomName } from './recruiting';
import { deriveSeed, eventRng } from './rng';
import { budgetSummary, cpuPortalReserve } from './economy';
import { GUESTS } from './guests';
import { marketIndexOf, playerMarketValue, updatePositionPrices } from './marketValue';
import { initialDevelopmentOutlook } from './development';
import type { SourcePosition } from './data/programTypes';
import { calculateOverall, generateRatings, generatedWeight } from './ratings';

export const PORTAL_ROUNDS = 4;
/** Before signing day a program keeps this many places for its class (round-2 tester 7: the winter portal filled year-one
 *  rosters to about 80 + the committed few, and Texas Tech signed 0 recruits with $16M left). */
export const CLASS_ROOM = 20;
/** THE WINDOWS (6 Oct, the user: "we cut out the spring and summer practices, but we can have spring and summer portal
 *  sessions"). Winter, after retention: three rounds. Spring, after the late signing day: two rounds, for the players who
 *  lost their place to the new arrivals and last winter's unsigned at their lowered asks. Summer: the rosters are set
 *  and any place still open takes the best transfer left that the program can pay (progression.ts finalizeRosters). */
export const portalRounds = (save: Pick<CareerSave, 'portalWindow'>) => (save.portalWindow === 'SPRING' ? 2 : PORTAL_ROUNDS);
/** A transfer's stars, the way the portal rankings rate him: on what he is now, not what he was in high school. */
export const portalStars = (overall: number) => (overall >= 90 ? 5 : overall >= 80 ? 4 : overall >= 70 ? 3 : 2);

export function portalUtility(save:CareerSave,portal:PortalPlayer,program:CareerProgramState,amount:number,depthOpportunity=50):number{
  const player=save.players[portal.playerId];/* (an empty seat on the staff counts as an average coach: it ruled the program out of the portal entirely) */const avg={ratings:{offenseDeveloper:50,defenseDeveloper:50,recruiter:50,motivator:50}},hc=program.staff.HC??avg,oc=program.staff.OC??avg,dc=program.staff.DC??avg;if(!player)return Number.NEGATIVE_INFINITY;
  const affinity=player.origin?.nativeAffinityByTeam[program.id]??25;return affinity*.15+calculateMagnetism(program.clout,hc.ratings.recruiter)*.30+offerAttractiveness(amount,portal.askingSalary)*.45+depthOpportunity*.10+coordinatorRecruitingBonus(player.position,oc.ratings,dc.ratings);
}
/** Playing time at a program: where he would slot in at his position (a starter's job is worth most). */
export function depthOpportunity(save:CareerSave,program:CareerProgramState,player:CareerPlayer):number{
  let better=0;for(const id of program.roster){const p=save.players[id];if(p&&p.position===player.position&&p.overall>player.overall)better++;}
  return better===0?80:better===1?60:better===2?45:better<=4?30:15;
}
/** The schools' offers to one portal player, and how much he likes each (best first). */
export function portalBoard(save:CareerSave,entry:PortalPlayer){
  const player=save.players[entry.playerId];
  return save.offers.filter(o=>o.kind==='PORTAL'&&o.targetId===entry.playerId&&o.status==='ACTIVE'&&save.programs[o.teamId])
    .map(offer=>{const program=save.programs[offer.teamId]!;return{offer,utility:portalUtility(save,entry,program,offer.amount,player?depthOpportunity(save,program,player):50)+(deriveSeed(save.careerSeed,save.year,entry.playerId,offer.teamId,'portal-choice')%400)/100};})
    .sort((a,b)=>b.utility-a.utility);
}

/** One round of the portal: players with a clear best offer may take it; after the last round everyone decides. */
export function portalRound(save:CareerSave):CareerSave{
  const round=(save.portalRound??0)+1,last=round>=portalRounds(save);
  const programs=Object.fromEntries(Object.entries(save.programs).map(([id,p])=>[id,{...p,roster:[...p.roster]}]));const players={...save.players};const winners=new Map<string,string>();
  const log=[...(save.portalLog??[])];
  // (each program's money now, less what it pays the players who pick it this round)
  const avail=new Map(Object.values(save.programs).map(p=>[p.id,budgetSummary(save,p).available]));
  // (and the places its committed recruits will take: tester 2 - the winter portal filled rosters to 105 before signing day
  // and a whole committed class could not sign)
  const committed=new Map<string,number>();for(const r of save.recruits)if(r.committedTeamId&&r.signingStatus!=='SIGNED')committed.set(r.committedTeamId,(committed.get(r.committedTeamId)??0)+1);
  for(const entry of save.portal){
    // (his money is taken when he picks a school, so he can pick only one that can pay him now - the next best otherwise)
    /* (overnight 7 Oct: with no rival bid a transfer took anything, even $0 - 21 players rated 74-79 signed for nothing. He
      takes no less than 85% of what he is asking now; the ask itself comes down each round) */
    const board=portalBoard(save,entry).filter(row=>row.offer.amount>=entry.askingSalary*.85-5_000&&programs[row.offer.teamId]!.roster.length+Math.max(committed.get(row.offer.teamId)??0,save.portalWindow==='SPRING'?0:CLASS_ROOM)<105&&(avail.get(row.offer.teamId)??0)-(row.offer.teamId===save.userTeamId&&!save.staffRecruits?0:cpuPortalReserve(programs[row.offer.teamId]!))>=row.offer.amount);if(!board.length)continue;
    const best=board[0]!,second=board[1];
    // (he waits for the bidding while it is close; a clear winner he may take at once)
    const clear=!second||best.utility-second.utility>=6;
    const roll=eventRng(save.careerSeed,save.year,entry.playerId,round,'portal-decides').next();
    if(!last&&!(clear?roll<.55:roll<.2))continue;
    const winner=best.offer,old=players[entry.playerId]!;
    players[entry.playerId]={...old,teamId:winner.teamId,salary:winner.amount,requestedSalary:winner.amount,portalStatus:'SIGNED',depthIndex:99};programs[winner.teamId]!.roster.push(entry.playerId);winners.set(entry.playerId,winner.teamId);avail.set(winner.teamId,(avail.get(winner.teamId)??0)-winner.amount);
    log.push({position:old.position,paid:winner.amount,value:old.marketValue});
  }
  const done=(id:string)=>winners.has(id)||last;
  const offers=save.offers.map(offer=>offer.kind==='PORTAL'&&offer.status==='ACTIVE'&&done(offer.targetId)?{...offer,status:(winners.get(offer.targetId)===offer.teamId?'WON':'LOST') as 'WON'|'LOST'}:offer);
  const left=save.portal.filter(e=>!winners.has(e.playerId));
  // (a player nobody has signed yet comes down: a fifth off his ask a round, to about a third of his market value at
  // the least - the market clears, and a program short of money takes a transfer where it would have taken a walk-on)
  const lowered=left.map(e=>{const pl=players[e.playerId];return pl?{...e,askingSalary:Math.max(Math.round(pl.marketValue*.35/5_000)*5_000,5_000,Math.round(e.askingSalary*.8/5_000)*5_000)}:e;});
  if(!last)return{...save,programs,players,offers,portal:lowered,portalRound:round,portalLog:log};
  // (the ones nobody signed stay available, at their lowered asks, until the rosters are set: a program with a place
  // still open after signing day takes the best of them it can pay before it takes a walk-on - the spring window;
  // whoever is left then goes down a level, out of the game - progression.ts finalizeRosters)
  // (what the portal paid sets each position's price for next year)
  const counts:Record<string,number>={};for(const p of Object.values(programs))for(const id of p.roster){const x=players[id];if(x)counts[x.position]=(counts[x.position]??0)+1;}
  return{...save,programs,players,offers,portal:lowered,portalRound:undefined,portalWindow:undefined,portalLog:undefined,positionIndex:updatePositionPrices(save.positionIndex,log,counts),phase:save.portalWindow==='SPRING'?'ROSTER_FINALIZATION':'HIGH_SCHOOL_RECRUITING'};
}
/** Every round at once (the old single step), with each round's offers made by `offerRound`. */
export function resolvePortal(save:CareerSave,offerRound:(s:CareerSave)=>CareerSave=(s)=>s):CareerSave{let s=save,guard=0;while(s.phase==='PORTAL'&&guard++<PORTAL_ROUNDS+1)s=portalRound(offerRound(s));return s;}

/**
 * MOVING UP: the Group of Five and FCS players who enter the portal for a Power Four school each year - in real life
 * a big share of the best transfers. Taken from the guest teams' real rosters (their ratings and positions, a new name:
 * the guest rosters themselves never change), and the better the player the likelier he goes.
 */
export function guestTransfers(save:CareerSave):{players:Record<string,CareerPlayer>;portal:PortalPlayer[]}{
  const players:Record<string,CareerPlayer>={},portal:PortalPlayer[]=[];
  for(const team of GUESTS.values())for(const gp of team.roster){
    if(gp.overall<72||['K','P','LS','FB'].includes(gp.position))continue;
    const rng=eventRng(save.careerSeed,save.year,team.id,gp.id,'moves-up');
    // (about 450 a year, 60 or so of them 84+: the Group of Five's best are much of a real portal's top end)
    const chance=Math.max(.04,Math.min(.65,(gp.overall-68)/22))*(team.subdivision==='FCS'?.75:1);
    if(rng.next()>=chance)continue;
    const id=`up-${save.year}-${team.id}-${gp.id}`,position=gp.position as SourcePosition,cls=rng.next()<.55?'JR' as const:'SO' as const;
    const stars=gp.overall>=84?4:gp.overall>=76?3:2;
    // (a full set of ratings at his overall - the guest rosters carry only what the engine needs, and a missing rating
    // became NaN at the first practice and spread into the budgets)
    const ratings=generateRatings(position,gp.overall,rng),overall=calculateOverall(position,ratings);
    players[id]={id,teamId:null,name:randomName(rng),position,class:cls,recruitingStars:stars,ratings,weight:generatedWeight(position,rng),overall,salary:0,marketValue:Math.round(playerMarketValue(position,overall,stars,cls)*marketIndexOf(save,position)/5000)*5000,requestedSalary:Math.round(playerMarketValue(position,overall,stars,cls)*marketIndexOf(save,position)/5000)*5000,
      developmentOutlook:initialDevelopmentOutlook(stars,deriveSeed(save.careerSeed,id)),trainingProgress:{},developmentMomentum:0,trajectoryMarketPremium:1,originalProgramId:team.id,origin:null,portalStatus:'ENTERED',depthIndex:99,archetype:`${position} transfer`} as CareerPlayer;
    portal.push({playerId:id,previousTeamId:team.id,askingSalary:players[id]!.marketValue});
  }
  return{players,portal};
}
