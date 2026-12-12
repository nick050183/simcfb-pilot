import type { CollegeProgram, SourcePosition } from './data/programTypes';
import { HIGH_SCHOOLS, type HighSchool } from './data/highSchools';
import { ELITE_STATE_WEIGHTS, RECRUIT_COUNTS } from './data/pipelineWeights';
import { playerMarketValue, recruitAsk } from './marketValue';
import { nativeAffinity } from './affinity';
import { deriveSeed, eventRng, integer, pick, weightedPick } from './rng';
import type { Rng } from './shared/rng';
import { calculateOverall, generateRatings, generatedWeight } from './ratings';
import type { AffinityPersonality, CareerOffer, CareerPlayer, CareerProgramState, CareerSave, Recruit, RecruitInterest, TeamId } from './types';
import { calculateMagnetism, coordinatorRecruitingBonus } from './magnetism';
import { releaseOffer, reserveOffer } from './economy';

const DEFENSIVE_POSITIONS=new Set<SourcePosition>(['DT','EDGE','LB','CB','S']);
function recruitingSide(position:SourcePosition):'offense'|'defense'{return DEFENSIVE_POSITIONS.has(position)?'defense':'offense';}
export const MAX_RECRUITING_TARGETS=35;
const OPEN_MARKET_UTILITY=62;

const FIRST=FIRST_NAMES;
const LAST=LAST_NAMES;
/** A generated player's name (the recruits' pools): for players who come from outside the 68 programs. */
export function randomName(rng:Rng):string{return `${pick(rng,FIRST)} ${pick(rng,LAST)}`;}
const POSITION_SHARE: Readonly<Record<SourcePosition,number>>={QB:6,RB:7,FB:1,WR:13,TE:6,OT:8,OG:7,C:3,DT:8,EDGE:9,LB:10,CB:11,S:8,K:1,P:1,LS:1};
const BANDS: Readonly<Record<number,readonly [number,number]>>={5:[72,84],4:[65,79],3:[57,74],2:[49,67],0:[42,61]};
import { initialDevelopmentOutlook } from './development';
import { FIRST_NAMES, LAST_NAMES, uniqueName } from './names';
import { budgetSummary } from './economy';
import { positionRoom } from './rosterNeeds';

function positionPool():SourcePosition[]{
  const entries=(Object.entries(POSITION_SHARE) as [SourcePosition,number][]).map(([position,share])=>({position,exact:1800*share/100,count:Math.floor(1800*share/100)}));
  let left=1800-entries.reduce((sum,item)=>sum+item.count,0); entries.sort((a,b)=>(b.exact-b.count)-(a.exact-a.count)||a.position.localeCompare(b.position));
  for(let i=0;i<left;i+=1) entries[i]!.count+=1;
  return entries.flatMap(item=>Array.from({length:item.count},()=>item.position));
}
function starsPool():number[]{return Object.entries(RECRUIT_COUNTS).flatMap(([stars,count])=>Array.from({length:count},()=>Number(stars))).sort((a,b)=>b-a);}
function stateWeight(stars:number,state:string):number{return (ELITE_STATE_WEIGHTS[state]??0)+(stars>=4?0:stars===3?3:8);}
function personality(seed:number):AffinityPersonality{const roll=eventRng(seed,'personality').next();return roll<.34?'HOMEBODY':roll<.78?'BALANCED':'NATIONAL';}
function schoolFor(stars:number,rng:ReturnType<typeof eventRng>):HighSchool{const states=[...new Set(HIGH_SCHOOLS.map(school=>school.state))];const state=weightedPick(rng,states,value=>stateWeight(stars,value));return weightedPick(rng,HIGH_SCHOOLS.filter(school=>school.state===state),school=>school.talentWeight);}
function homeFor(school:HighSchool,stars:number,seed:number):HighSchool{if(!school.nationalAcademy)return school;const rng=eventRng(seed,'academy-home');let home=schoolFor(stars,rng);if(home.nationalAcademy)home=HIGH_SCHOOLS.find(candidate=>candidate.state===home.state&&!candidate.nationalAcademy)??home;return home;}

/** GENERATIONAL TALENT (7 Oct, the owner: "Cam Newton dragged a decent Auburn team to the title"): in about half the classes
 *  the best five-star quarterback (a third of the time, running back) is a generational prospect - higher ratings now, an
 *  outlook of 99 (a ceiling near 99; development aims there, development.ts), the price to match, marked by his archetype. */
export const isGenerational=(p:{archetype?:string}):boolean=>!!p.archetype?.startsWith('Generational');
function withGenerational(careerSeed:number,year:number,list:Recruit[]):Recruit[]{
  const rng=eventRng(careerSeed,year,'generational');if(rng.next()>=.5)return list;const pos=rng.next()<.67?'QB':'RB';
  /* (round-2 tester 7: a class with no five-star at the position skipped it - about one class in four; the best four-star is raised) */const pick=list.filter(r=>r.stars===5&&r.position===pos).sort((a,b)=>b.overall-a.overall)[0]??list.filter(r=>r.stars>=4&&r.position===pos).sort((a,b)=>b.overall-a.overall)[0]??list.filter(r=>r.stars>=4&&(r.position==='QB'||r.position==='RB')).sort((a,b)=>b.overall-a.overall)[0];if(!pick)return list;
  const ratings=generateRatings(pick.position,integer(rng,84,88),rng),overall=calculateOverall(pick.position,ratings);
  return list.map(r=>r.id!==pick.id?r:{...r,stars:5,ratings,overall,initialDevelopmentOutlook:99,archetype:`Generational ${r.position}`,askingSalary:recruitAsk(r.position,overall,5,99)});
}
export function generateRecruitingClass(careerSeed:number,year:number,programs:readonly CollegeProgram[],cloutOf?:(id:string)=>number|undefined):Recruit[]{
  // (no two alike in a class - names.ts)
  const taken=new Set<string>();const list=generateRecruitingClass0(careerSeed,year,programs,cloutOf).map(r=>{const name=uniqueName(taken,r.name,eventRng(careerSeed,year,r.id,'name'));taken.add(name);return name===r.name?r:{...r,name};});
  return withGenerational(careerSeed,year,list);}
function generateRecruitingClass0(careerSeed:number,year:number,programs:readonly CollegeProgram[],cloutOf?:(id:string)=>number|undefined):Recruit[]{
  // (7 Oct, the owner: every EDGE and DT in the first class was 3 stars or below. The positions were "shuffled" by sorting
  // on a hash of their slot, and that hash hardly moves from one slot to the next, so the positions stayed in blocks against
  // the stars: one class had no 4- or 5-star QB or EDGE at all, and 129 two-star receivers. A real shuffle now; and a kicker,
  // punter, snapper or fullback is never above 3 stars - he trades places with a 3-star or below at another position)
  const stars=starsPool(),posRng=eventRng(careerSeed,year,'positions'),positions=positionPool();
  for(let i=positions.length-1;i>0;i--){const j=Math.floor(posRng.next()*(i+1));[positions[i],positions[j]]=[positions[j]!,positions[i]!];}
  const SPECIALISTS=new Set<SourcePosition>(['K','P','LS','FB']);
  for(let i=0;i<positions.length;i++)if(SPECIALISTS.has(positions[i]!)&&(stars[i]??0)>3){let j=0;do{j=Math.floor(posRng.next()*positions.length);}while((stars[j]??0)>3||SPECIALISTS.has(positions[j]!));[positions[i],positions[j]]=[positions[j]!,positions[i]!];}
  return stars.map((star,index)=>{const seed=deriveSeed(careerSeed,year,'recruit',index);const rng=eventRng(seed);const position=positions[index]??'WR';
    const school=schoolFor(star,rng);const home=homeFor(school,star,seed);const band=BANDS[star]??BANDS[0]!;
    const target=integer(rng,band[0],band[1]);const ratings=generateRatings(position,target,rng);const overall=calculateOverall(position,ratings);const recruitPersonality=personality(seed);const outlook=initialDevelopmentOutlook(star,seed);
    const affinity=nativeAffinity({homeState:home.state,homeLat:home.lat,homeLon:home.lon},recruitPersonality,programs,seed,cloutOf);
    return {id:`recruit-${year}-${String(index+1).padStart(4,'0')}`,name:`${pick(rng,FIRST)} ${pick(rng,LAST)}`,position,stars:star,ratings,overall,weight:generatedWeight(position,rng),archetype:`${position} prospect`,initialDevelopmentOutlook:outlook,highSchoolId:school.id,homeCity:home.city,homeState:home.state,homeLat:home.lat,homeLon:home.lon,nativeAffinityByTeam:affinity,personality:recruitPersonality,askingSalary:recruitAsk(position,overall,star,outlook),targetedTeamIds:[],relationshipByTeam:{},committedTeamId:null,commitmentStrength:0,interest:[],signingStatus:'UNSIGNED',signedTeamId:null};
  });
}

/** Deterministic overflow walk-on used only when the published 1,800-player board is exhausted. */
export function generateLateAddition(careerSeed:number,year:number,programId:string,serial:number,position:SourcePosition,programs:readonly CollegeProgram[]):Recruit{
  const program=programs.find(item=>item.id===programId);if(!program)throw new Error(`Unknown late-addition program ${programId}`);const seed=deriveSeed(careerSeed,year,programId,serial,'late-addition');const rng=eventRng(seed);const local=HIGH_SCHOOLS.filter(school=>school.state===program.state);const school=local.length>0?pick(rng,local):weightedPick(rng,HIGH_SCHOOLS,school=>school.talentWeight);const target=integer(rng,42,58);const ratings=generateRatings(position,target,rng);const overall=calculateOverall(position,ratings);const recruitPersonality:'HOMEBODY'='HOMEBODY';
  return{id:`walk-on-${year}-${programId}-${serial}`,name:`${pick(rng,FIRST)} ${pick(rng,LAST)}`,position,stars:0,ratings,overall,weight:generatedWeight(position,rng),archetype:`${position} walk-on`,initialDevelopmentOutlook:initialDevelopmentOutlook(0,seed),highSchoolId:school.id,homeCity:school.city,homeState:school.state,homeLat:school.lat,homeLon:school.lon,nativeAffinityByTeam:nativeAffinity({homeState:school.state,homeLat:school.lat,homeLon:school.lon},recruitPersonality,programs,seed),personality:recruitPersonality,askingSalary:playerMarketValue(position,overall,0,'FR'),targetedTeamIds:[],relationshipByTeam:{},committedTeamId:null,commitmentStrength:0,interest:[],signingStatus:'UNSIGNED',signedTeamId:null};
}

// MONEY COUNTS WITHOUT A CEILING (6 Oct, the user: "if USC offers an o-lineman $200,000 and we offer $2,000,000, no
// matter how much he likes USC he is going to be interested"). The offer against his ask, on a log scale: 75 at his
// ask, +40 for every doubling (2x is worth about the gap between a blue blood's pull and a small school's; 10x wins
// him almost anywhere), and down toward nothing below half his ask. It used to stop at 1.5x his ask (99), so money
// past that bought nothing and budgets went unspent.
export function offerAttractiveness(offer:number,ask:number):number{if(offer<=0)return 0;const ratio=ask<=0?2:offer/ask;return Math.max(0,75+40*Math.log2(ratio));}
// SimCFB (5 Oct): `attention` is the share of the staff's weekly effort this recruit gets (a long board spreads it thin);
// home and region still matter, a little less than before (affinity .35 -> .27), the program's pull a little more (.30 -> .36).
export function recruitUtility(recruit:Recruit,program:CareerProgramState,amount:number,depthOpportunity=50,relationship=recruit.relationshipByTeam?.[program.id]??0,attention=1):number{/* (an empty seat on the staff counts as an average coach: recruits ignored the program entirely) */const avg={ratings:{offenseDeveloper:50,defenseDeveloper:50,recruiter:50,motivator:50}},hc=program.staff.HC??avg,oc=program.staff.OC??avg,dc=program.staff.DC??avg;const side=recruitingSide(recruit.position);const active=Math.min(15,(program.preparation.recruitingEffort*.08+program.preparation.recruitingEffortBySide[side]*.12)*attention);return (recruit.nativeAffinityByTeam[program.id]??0)*.27+calculateMagnetism(program.clout,hc.ratings.recruiter)*.36+offerAttractiveness(amount,recruit.askingSalary)*.30+depthOpportunity*.05+coordinatorRecruitingBonus(recruit.position,oc.ratings,dc.ratings)+active+relationship*.35;}

function softmaxInterest(rows:readonly Omit<RecruitInterest,'probability'>[],committedTeamId:TeamId|null,commitmentStrength:number):RecruitInterest[]{
  if(rows.length===0)return[];const adjusted=rows.map(row=>({...row,adjusted:row.utility+(row.teamId===committedTeamId?Math.min(COMMITMENT.maxLoyaltyBonus,Math.max(0,commitmentStrength-COMMITMENT.threshold)):0)}));const max=Math.max(OPEN_MARKET_UTILITY,...adjusted.map(row=>row.adjusted));const weights=adjusted.map(row=>Math.exp((row.adjusted-max)/8));const openWeight=Math.exp((OPEN_MARKET_UTILITY-max)/8);const total=openWeight+weights.reduce((sum,value)=>sum+value,0);return adjusted.map((row,index)=>({teamId:row.teamId,utility:row.utility,nilOffer:row.nilOffer,recruitingEffort:row.recruitingEffort,probability:weights[index]!/total})).sort((a,b)=>b.probability-a.probability||a.teamId.localeCompare(b.teamId));
}

/**
 * COMMITMENT IS A THRESHOLD, NOT A RANKING.
 *
 * The old rule committed a recruit to the leader of his board as soon as the
 * leader held 70% of the softmax probability or led the runner-up by 14 points
 * of utility, with a missing runner-up scored as zero. Both halves are the same
 * mistake: a recruit with exactly ONE offer has a leader holding 100% of a
 * one-row board and leading a runner-up who does not exist, so the first school
 * to declare interest signed him on the spot, whatever the offer was and
 * whatever he thought of the place. That is the "0% interest to committed
 * instantly" report, and it also meant CPU programs could never get into a race
 * they had not already won.
 *
 * What decides a commitment is how good the best offer is IN ABSOLUTE TERMS —
 * against what the recruit wants, from a program he has a reason to like, with
 * money against his asking price and staff time against his attention — and
 * only then how far clear of the field it is. That is what `recruitUtility`
 * already measures, so the threshold is expressed in its units.
 *
 * Nothing about it is instant, either. `commitmentStrength` accrues over
 * recruiting cycles, so a school builds a position rather than buying one, and
 * a rival with a better pitch erodes it before it can take it.
 */
const COMMITMENT = {
  /**
   * The utility at which an offer is genuinely tempting.
   *
   * `recruitUtility` runs roughly 0-110: native affinity contributes up to 35,
   * program magnetism up to 30, the NIL offer against his ask up to 30, with
   * coordinator fit and weekly recruiting effort on top. Sixty-two is a real
   * offer from a program that suits him — below it, interest goes up and a
   * commitment does not follow.
   */
  temptation: OPEN_MARKET_UTILITY,
  /** How hard a tempting offer pulls, per point of utility above temptation. */
  temptationPull: 1.55,
  /** ...and how much of the pull comes from being clear of the field. */
  marginPull: 1.15,
  /** Every additional suitor is a reason to wait. */
  suitorPatience: 2.6,
  /** Bounds on one cycle's movement, so nothing is decided in a single week. */
  perCycle: { min: -22, max: 34 },
  /** Strength at which he commits. There is no ceiling above it — see below. */
  threshold: 100,
  /** ...and the seeded chance he acts on it in the cycle he reaches it. */
  declareChance: 0.55,
  /** How fast a better rival offer erodes an existing commitment. */
  erosion: 0.55,
  /**
   * A COMMITMENT IS A BANK BALANCE, NOT A FLAG.
   *
   * `commitmentStrength` used to clamp at 200 against a threshold of 100, and
   * heavy recruiting reached the ceiling in six cycles: measured, the track was
   * 32, 64, 95, 127, 159, 191, 200, 200, 200... and every cycle after the sixth
   * bought nothing at all. Chasing a recruit for ten cycles and for forty
   * produced the IDENTICAL commitment, so a rival needed exactly as long to
   * take a prospect a school had courted for a season as one it had courted for
   * a month. That is the "recruiting after commitment is useless" report.
   *
   * The surplus above `threshold` is now unbounded and IS the relationship:
   * every cycle of continued investment is one more cycle a rival has to
   * out-recruit before the balance falls back through the threshold and the
   * commitment breaks. Nothing rolls a decommit — a flip is a school being
   * out-worked for long enough, which is what it is in life.
   *
   * Only the BOARD is capped, because a probability display has to stay
   * readable and 900 points of loyalty and 200 points of loyalty are both
   * simply "he is not listening to you".
   */
  maxLoyaltyBonus: 60,
} as const;

// how many recruits each program is working (targets and offers): its staff's attention is spread over them
const BOARDS=new WeakMap<object,Map<string,number>>();
function boardSizes(save:CareerSave):Map<string,number>{let m=BOARDS.get(save.recruits);if(m)return m;m=countBoards(save);BOARDS.set(save.recruits,m);return m;}
/* (7 Oct, signing day froze the page: every offer made, withdrawn or taken off the board counted all 1,800 boards and
   7,000 offers again - 5,000 times a signing day. Where each recruit is in the list is the same for every list made from
   the last by changing a recruit, so it is kept while the ids match; and a count is the last count with what changed
   since - the recruits that are new objects, the offers added or taken out - or counted in full when much changed.) */
let ID_LIST:readonly string[]=[],ID_AT=new Map<string,number>(),ID_SEEN:readonly Recruit[]|null=null;
function recruitAt(recruits:readonly Recruit[]):Map<string,number>{if(recruits===ID_SEEN)return ID_AT;ID_SEEN=recruits;if(recruits.length!==ID_LIST.length||recruits.some((r,i)=>r.id!==ID_LIST[i])){ID_LIST=recruits.map(r=>r.id);ID_AT=new Map();for(let i=0;i<recruits.length;i++)ID_AT.set(recruits[i]!.id,i);}return ID_AT;}
/** A recruit by his id (one recruit an id), without a search of the 1,800. */
export function recruitById(save:Pick<CareerSave,'recruits'>,id:string):Recruit|undefined{const i=recruitAt(save.recruits).get(id);return i===undefined?undefined:save.recruits[i];}
let LAST_COUNT:{recruits:readonly Recruit[];offers:readonly CareerOffer[];sizes:Map<string,number>}|null=null;
function countBoards(save:CareerSave):Map<string,number>{const m=(LAST_COUNT&&countSince(LAST_COUNT,save))??countAll(save);LAST_COUNT={recruits:save.recruits,offers:save.offers,sizes:m};return m;}
/** What one offer adds to its school's count: an active one to an unsigned recruit not on that school's board. */
const offerCounts=(o:CareerOffer,r:Recruit|undefined)=>o.kind==='RECRUIT'&&o.status==='ACTIVE'&&!!r&&r.signingStatus!=='SIGNED'&&!(r.targetedTeamIds??[]).includes(o.teamId);
function countSince(last:{recruits:readonly Recruit[];offers:readonly CareerOffer[];sizes:Map<string,number>},save:CareerSave):Map<string,number>|null{
  const R0=last.recruits,R1=save.recruits,O0=last.offers,O1=save.offers;if(R0.length!==R1.length)return null;
  const changed:number[]=[];for(let k=0;k<R1.length;k++)if(R0[k]!==R1[k]){if(R0[k]!.id!==R1[k]!.id||changed.length>=24)return null;changed.push(k);}
  // (the offers taken out and put in: any split that turns the old list into the new one counts right)
  const removed:CareerOffer[]=[],added:CareerOffer[]=[];let i=0,j=0;
  while(i<O0.length&&j<O1.length){if(O0[i]===O1[j]){i++;j++;continue;}if(removed.length+added.length>64)return null;if(O0[i+1]===O1[j]){removed.push(O0[i++]!);continue;}if(O0[i]===O1[j+1]){added.push(O1[j++]!);continue;}removed.push(O0[i++]!);added.push(O1[j++]!);}
  while(i<O0.length)removed.push(O0[i++]!);while(j<O1.length)added.push(O1[j++]!);if(removed.length+added.length>64)return null;
  const m=new Map(last.sizes),add=(t:string,d:number)=>{const v=(m.get(t)??0)+d;if(v)m.set(t,v);else m.delete(t);};
  const at=recruitAt(R1),ids=new Set(changed.map(k=>R1[k]!.id)),boardOf=(r:Recruit,d:number)=>{if(r.signingStatus==='SIGNED')return;const teams=r.targetedTeamIds??[];for(let n=0;n<teams.length;n++)if(teams.indexOf(teams[n]!)===n)add(teams[n]!,d);};
  // a changed recruit: his own board, and every offer to him, as they were and as they are
  for(const k of changed){boardOf(R0[k]!,-1);boardOf(R1[k]!,1);}
  if(changed.length){const old=new Map(changed.map(k=>[R0[k]!.id,R0[k]!])),now=new Map(changed.map(k=>[R1[k]!.id,R1[k]!]));const one=changed.length===1?R1[changed[0]!]!.id:null,his=(o:CareerOffer)=>(one!==null?o.targetId===one:ids.has(o.targetId));for(const o of O0)if(his(o)&&offerCounts(o,old.get(o.targetId)))add(o.teamId,-1);for(const o of O1)if(his(o)&&offerCounts(o,now.get(o.targetId)))add(o.teamId,1);}
  // an offer taken out or put in, to a recruit who did not change
  const here=(o:CareerOffer)=>{const n=at.get(o.targetId);return n===undefined?undefined:R1[n];};
  for(const o of removed)if(!ids.has(o.targetId)&&offerCounts(o,here(o)))add(o.teamId,-1);
  for(const o of added)if(!ids.has(o.targetId)&&offerCounts(o,here(o)))add(o.teamId,1);
  return m;
}
function countAll(save:CareerSave):Map<string,number>{const m=new Map<string,number>();for(const r of save.recruits){if(r.signingStatus==='SIGNED')continue;const teams=r.targetedTeamIds??[];for(let i=0;i<teams.length;i++){const t=teams[i]!;if(teams.indexOf(t)===i)m.set(t,(m.get(t)??0)+1);}}const at=recruitAt(save.recruits);/* (an offer to a recruit not on that staff's board counts too; a map, not a search of 1,800 recruits an offer) */for(const o of save.offers)if(o.kind==='RECRUIT'&&o.status==='ACTIVE'){const i=at.get(o.targetId),r=i===undefined?undefined:save.recruits[i]!;if(r&&r.signingStatus!=='SIGNED'&&!(r.targetedTeamIds??[]).includes(o.teamId))m.set(o.teamId,(m.get(o.teamId)??0)+1);}return m;}
export const attentionShare=(boardSize:number)=>Math.min(1,12/Math.max(1,boardSize));
/** The rows of a recruit's board, before they are normalized into probabilities. */
type InterestRow=Omit<RecruitInterest,'probability'>&{readonly offered:boolean};
// (7 Oct, signing day froze the page for 20 s: each of 1,800 recruits searched all 7,000 offers for his. The active
// recruiting offers by recruit, in their order, one pass a list of offers - a list of offers is never changed once made.
// A list asked once (one offer made, one recruit looked at) is searched as before)
const RECRUIT_OFFERS=new WeakMap<readonly CareerOffer[],Map<string,CareerOffer[]>|null>();
function activeRecruitOffers(save:CareerSave,recruitId:string):readonly CareerOffer[]{let m=RECRUIT_OFFERS.get(save.offers);if(m===undefined){RECRUIT_OFFERS.set(save.offers,null);return save.offers.filter(offer=>offer.kind==='RECRUIT'&&offer.targetId===recruitId&&offer.status==='ACTIVE');}if(m===null){m=new Map();for(const offer of save.offers)if(offer.kind==='RECRUIT'&&offer.status==='ACTIVE'){const list=m.get(offer.targetId);if(list)list.push(offer);else m.set(offer.targetId,[offer]);}RECRUIT_OFFERS.set(save.offers,m);}return m.get(recruitId)??[];}
function interestRows(save:CareerSave,recruit:Recruit,sizes?:Map<string,number>):InterestRow[]{
  const offers=activeRecruitOffers(save,recruit.id);
  const teams=new Set<string>([...(recruit.targetedTeamIds??[]),...offers.map(offer=>offer.teamId)]);
  return[...teams].map(teamId=>{
    const program=save.programs[teamId];if(!program)throw new Error(`Unknown recruiting program ${teamId}`);
    const offer=offers.find(item=>item.teamId===teamId);const relationship=recruit.relationshipByTeam?.[teamId]??0;
    return{teamId,utility:recruitUtility(recruit,program,offer?.amount??0,50,relationship,attentionShare((sizes??boardSizes(save)).get(teamId)??1)),nilOffer:offer?.amount??0,recruitingEffort:relationship,offered:offer!==undefined};
  });
}

/**
 * How much closer to committing one recruiting cycle takes this recruit.
 *
 * Positive only when the leading offer is genuinely tempting; negative when the
 * board is a set of offers none of which he actually wants, which is how a
 * recruit stays on the market instead of settling for the first school to call.
 * Exported because the UI wants to explain a board and the CPU wants to know
 * whether another dollar on an offer is buying anything.
 */
export function commitmentPressure(
  rows:readonly (Omit<RecruitInterest,'probability'>&{readonly offered?:boolean})[],
  /**
   * The school he is ALREADY committed to, if any.
   *
   * Without this the cycle asked the same question of a committed recruit that
   * it asks of an open one — "how tempting is the best offer on the board" —
   * and the best offer on the board might be the school trying to TAKE him. A
   * rival out-recruiting the incumbent therefore drove the incumbent's own
   * commitment strength up, which is exactly backwards and is why a raid could
   * never land no matter how much better the challenger's pitch was.
   *
   * Committed, the question is instead how well the incumbent is holding him:
   * his own pull, and how far clear of the field he still is. That gap is
   * SIGNED here, so a rival who has become the better offer pulls the recruit
   * back off the commitment rather than further onto it.
   */
  incumbentTeamId:TeamId|null=null,
):number{
  const ranked=[...rows].sort((a,b)=>b.utility-a.utility);
  const offered=ranked.filter(row=>row.offered!==false);
  const leader=incumbentTeamId===null
    ?offered[0]
    :offered.find(row=>row.teamId===incumbentTeamId);
  if(!leader)return -COMMITMENT.perCycle.max;
  const runner=ranked.find(row=>row.teamId!==leader.teamId);
  const temptation=(leader.utility-COMMITMENT.temptation)*COMMITMENT.temptationPull;
  const gap=runner===undefined?6:leader.utility-runner.utility;
  const margin=(incumbentTeamId===null?Math.max(0,gap):gap)*COMMITMENT.marginPull;
  const patience=Math.max(0,ranked.length-1)*COMMITMENT.suitorPatience;
  return Math.max(COMMITMENT.perCycle.min,Math.min(COMMITMENT.perCycle.max,temptation+margin-patience));
}

/**
 * Recompute a recruit's board from active offers and persistent program effort.
 *
 * This is a VIEW. It moves probabilities, it drops a commitment whose school
 * has withdrawn, and it erodes one a better rival has out-recruited — all of
 * which are consequences of the offers on the table right now. It never creates
 * a commitment, because a commitment is something that happens over time and
 * this function is called every time anybody touches an offer.
 */
export function evaluateRecruitInterest(save:CareerSave,recruitId:string):Recruit{
  const recruit=save.recruits.find(item=>item.id===recruitId);if(!recruit)throw new Error('Recruit is unavailable');if(recruit.signingStatus==='SIGNED')return recruit;
  return recruitView(save,recruit);
}
function recruitView(save:CareerSave,recruit:Recruit,sizes?:Map<string,number>):Recruit{
  const raw=interestRows(save,recruit,sizes);
  let committedTeamId=recruit.committedTeamId;let strength=recruit.commitmentStrength??0;
  if(committedTeamId){
    const incumbent=raw.find(row=>row.teamId===committedTeamId&&row.offered);
    const challenger=raw.filter(row=>row.teamId!==committedTeamId).sort((a,b)=>b.utility-a.utility)[0];
    if(!incumbent){committedTeamId=null;strength=0;}
    else if(challenger){strength=Math.max(0,strength+(incumbent.utility-challenger.utility)*COMMITMENT.erosion);if(strength<COMMITMENT.threshold){committedTeamId=null;}}
  }else if(raw.length===0)strength=0;
  return{...recruit,committedTeamId,commitmentStrength:strength,interest:softmaxInterest(raw,committedTeamId,strength)};
}

/** (7 Oct: one recruit at a time, it built a new list of 1,800 for each and counted every staff's board again - 20 s of
 *  signing day. A recruit's view changes only his own commitment and probabilities, never a board or an offer, so all of
 *  them against the same save is the same board: the counts once (the first recruit's as before, from the cache).) */
export function refreshRecruitingBoard(save:CareerSave):CareerSave{const fresh=countBoards(save);return{...save,recruits:save.recruits.map((recruit,i)=>recruit.signingStatus==='SIGNED'?recruit:recruitView(save,recruit,i===0?boardSizes(save):fresh))};}

/**
 * One recruiting cycle: everybody's position moves, and a few recruits decide.
 *
 * Career owns this because it is a mechanic rather than a policy — who to chase
 * and what to spend belongs to the user and to `cpu/world/rosterAi`, and what
 * that buys belongs here. Called once per week of the season and several times
 * across the offseason recruiting phase, so a class comes together over months
 * instead of at one signing-day instant.
 */
export function advanceRecruitingCycle(save:CareerSave,label='weekly'):CareerSave{
  const refreshed=refreshRecruitingBoard(save);
  // SimCFB: a commitment reserves his NIL, so a school can only take commitments it can pay for. What each program
  // has left this cycle, less what this cycle's new commitments already took.
  const room=new Map<string,number>();
  const left=(teamId:string)=>{if(!room.has(teamId))room.set(teamId,budgetSummary(refreshed,refreshed.programs[teamId]!).nextYear);return room.get(teamId)!;};
  // (and a computer program takes one only where it has room at his position; the user's own choices are the user's)
  const posRoom=new Map<string,Map<SourcePosition,number>>();
  const cpu=(teamId:string)=>teamId!==refreshed.userTeamId||!!refreshed.staffRecruits;
  const fits=(teamId:string,pos:SourcePosition,id?:string)=>{if(!cpu(teamId)||(teamId===refreshed.userTeamId&&id!==undefined&&refreshed.myPicks?.[id]==='keep'))return true;if(!posRoom.has(teamId))posRoom.set(teamId,positionRoom(refreshed,teamId));return(posRoom.get(teamId)!.get(pos)??0)>0;};
  const recruits=refreshed.recruits.map(recruit=>{
    if(recruit.signingStatus==='SIGNED')return recruit;
    const rows=interestRows(refreshed,recruit);
    if(rows.length===0)return recruit.commitmentStrength===0?recruit:{...recruit,commitmentStrength:0};
    const strength=Math.max(0,recruit.commitmentStrength+commitmentPressure(rows,recruit.committedTeamId));
    if(recruit.committedTeamId!==null){
      // Already committed: the cycle measures how well his school is HOLDING
      // him — its own pull, signed against the best rival on the board — so a
      // week of continued investment adds to the balance and a week of being
      // out-recruited spends it. Falling back through the threshold is a
      // decommitment, and it is the only way one happens.
      return strength<COMMITMENT.threshold
        ?{...recruit,committedTeamId:null,commitmentStrength:strength,interest:softmaxInterest(rows,null,strength)}
        :{...recruit,commitmentStrength:strength};
    }
    const offered=[...rows].filter(row=>row.offered).sort((a,b)=>b.utility-a.utility);
    const best=offered[0];
    const leader=offered.find(row=>left(row.teamId)>=row.nilOffer&&fits(row.teamId,recruit.position,recruit.id));
    const ready=strength>=COMMITMENT.threshold;
    const declares=leader!==undefined&&ready&&eventRng(refreshed.careerSeed,refreshed.year,recruit.id,label,'declare').next()<COMMITMENT.declareChance;
    // (his favourite cannot pay him: he holds off for them while the gap is small, or goes to the next school that can)
    const waitingOn=ready&&best!==undefined&&best!==leader?best.teamId:null;
    const holds=waitingOn!==null&&leader!==undefined&&best!.utility-leader.utility<6;
    const committedTeamId=declares&&leader&&!holds?leader.teamId:null;
    if(committedTeamId){room.set(committedTeamId,left(committedTeamId)-leader!.nilOffer);const pr=posRoom.get(committedTeamId);if(pr)pr.set(recruit.position,(pr.get(recruit.position)??0)-1);}
    return{...recruit,committedTeamId,commitmentStrength:strength,waitingOn,interest:softmaxInterest(rows,committedTeamId,strength)};
  });
  return{...refreshed,recruits};
}

/**
 * Career validation/execution entry point for user or CPU recruiting policy.
 *
 * An offer reserves the money and improves the school's position on the board.
 * It does not, on its own, produce a commitment — see `advanceRecruitingCycle`.
 */
export function makeRecruitOffer(save:CareerSave,teamId:string,recruitId:string,amount:number):CareerSave{
  const recruit=save.recruits.find(item=>item.id===recruitId);if(!recruit||recruit.signingStatus==='SIGNED')throw new Error('Recruit is unavailable');assertBoardRoom(save,teamId,recruit);const targeted={...save,recruits:save.recruits.map(item=>item.id===recruitId?{...item,targetedTeamIds:[...new Set([...(item.targetedTeamIds??[]),teamId])]}:item)};const reserved=reserveOffer(targeted,{teamId,targetId:recruitId,kind:'RECRUIT',amount:Math.round(amount/5_000)*5_000});const evaluated=evaluateRecruitInterest(reserved,recruitId);return{...reserved,recruits:reserved.recruits.map(item=>item.id===recruitId?evaluated:item)};
}

function boardSize(save:CareerSave,teamId:string):number{return save.recruits.filter(recruit=>recruit.signingStatus!=='SIGNED'&&(recruit.targetedTeamIds??[]).includes(teamId)).length;}
function assertBoardRoom(save:CareerSave,teamId:string,recruit:Recruit):void{if(!(recruit.targetedTeamIds??[]).includes(teamId)&&boardSize(save,teamId)>=MAX_RECRUITING_TARGETS)throw new Error(`Recruiting board is full (${MAX_RECRUITING_TARGETS} targets maximum)`);}
export function targetRecruit(save:CareerSave,teamId:string,recruitId:string):CareerSave{const recruit=save.recruits.find(item=>item.id===recruitId);if(!recruit||recruit.signingStatus==='SIGNED')throw new Error('Recruit is unavailable');assertBoardRoom(save,teamId,recruit);const next={...save,recruits:save.recruits.map(item=>item.id===recruitId?{...item,targetedTeamIds:[...new Set([...(item.targetedTeamIds??[]),teamId])]}:item)};const evaluated=evaluateRecruitInterest(next,recruitId);return{...next,recruits:next.recruits.map(item=>item.id===recruitId?evaluated:item)};}

export interface RecruitingNeed{readonly position:SourcePosition;readonly outgoingSeniors:number;readonly incoming:number;readonly remaining:number}
export function recruitingNeeds(save:CareerSave,teamId:string):RecruitingNeed[]{const counts=new Map<SourcePosition,{outgoing:number;incoming:number}>();for(const id of save.programs[teamId]?.roster??[]){const player=save.players[id];if(player?.class==='SR'){const row=counts.get(player.position)??{outgoing:0,incoming:0};row.outgoing+=1;counts.set(player.position,row);}}for(const recruit of save.recruits){if(recruit.signedTeamId!==teamId&&recruit.committedTeamId!==teamId)continue;const row=counts.get(recruit.position)??{outgoing:0,incoming:0};row.incoming+=1;counts.set(recruit.position,row);}return[...counts.entries()].filter(([,row])=>row.outgoing>0).map(([position,row])=>({position,outgoingSeniors:row.outgoing,incoming:row.incoming,remaining:Math.max(0,row.outgoing-row.incoming)})).sort((a,b)=>b.remaining-a.remaining||b.outgoingSeniors-a.outgoingSeniors||a.position.localeCompare(b.position));}

export function untargetRecruit(save:CareerSave,teamId:string,recruitId:string):CareerSave{if(save.offers.some(offer=>offer.kind==='RECRUIT'&&offer.teamId===teamId&&offer.targetId===recruitId&&offer.status==='ACTIVE'))throw new Error('Withdraw the active offer before removing this target');const next={...save,recruits:save.recruits.map(item=>item.id===recruitId?{...item,targetedTeamIds:(item.targetedTeamIds??[]).filter(id=>id!==teamId)}:item)};const evaluated=evaluateRecruitInterest(next,recruitId);return{...next,recruits:next.recruits.map(item=>item.id===recruitId?evaluated:item)};}

export function rejectRecruitCommitment(save:CareerSave,teamId:string,recruitId:string):CareerSave{const recruit=save.recruits.find(item=>item.id===recruitId);if(!recruit||recruit.signingStatus==='SIGNED'||recruit.committedTeamId!==teamId)throw new Error('Only an unsigned recruit committed to this program can be rejected');const offer=save.offers.find(item=>item.kind==='RECRUIT'&&item.teamId===teamId&&item.targetId===recruitId&&item.status==='ACTIVE');const released=offer?releaseOffer(save,offer.id,'WITHDRAWN'):save;const next={...released,recruits:released.recruits.map(item=>item.id===recruitId?{...item,committedTeamId:null,commitmentStrength:0,targetedTeamIds:(item.targetedTeamIds??[]).filter(id=>id!==teamId),relationshipByTeam:{...(item.relationshipByTeam??{}),[teamId]:-80}}:item)};const evaluated=evaluateRecruitInterest(next,recruitId);return{...next,recruits:next.recruits.map(item=>item.id===recruitId?evaluated:item)};}

/** Withdraw through Career and immediately refresh the recruit's public board. */
export function withdrawRecruitOffer(save:CareerSave,offerId:string):CareerSave{
  const offer=save.offers.find(item=>item.id===offerId&&item.kind==='RECRUIT'&&item.status==='ACTIVE');if(!offer)throw new Error('Active recruit offer is unavailable');const released=releaseOffer(save,offerId,'WITHDRAWN');const evaluated=evaluateRecruitInterest(released,offer.targetId);return{...released,recruits:released.recruits.map(item=>item.id===offer.targetId?evaluated:item)};
}

export type SigningDayStage='EARLY'|'LATE';
export interface SigningDayResult{readonly save:CareerSave;readonly signedRecruitIds:readonly string[];readonly remainingRecruitIds:readonly string[]}
/** (7 Oct: signing day copied all 7,000 players, 1,800 recruits and 7,000 offers for each of ~1,000 signings. It signs into
 *  the one working copy resolveSigningDay makes: the same changes, in the same order.) */
function signRecruit(save:CareerSave,at:number,offerAt:readonly number[],recruit:Recruit,teamId:string,amount:number):boolean{const program=save.programs[teamId];if(!program||program.roster.length>=105)return false;const playerId=`${teamId}-${save.year}-${recruit.id}`;if(save.players[playerId])return false;/* (unique on his new roster - names.ts) */const player={id:playerId,teamId,name:uniqueName(new Set(program.roster.map(id=>save.players[id]?.name).filter((n):n is string=>!!n)),recruit.name,eventRng(save.careerSeed,save.year,recruit.id,'roster-name')),position:recruit.position,class:'FR' as const,recruitingStars:recruit.stars,ratings:recruit.ratings,weight:recruit.weight,overall:recruit.overall,salary:amount,marketValue:recruit.askingSalary,requestedSalary:recruit.askingSalary,developmentOutlook:recruit.initialDevelopmentOutlook,trainingProgress:{},developmentMomentum:0,trajectoryMarketPremium:1,originalProgramId:teamId,origin:{highSchoolId:recruit.highSchoolId,homeCity:recruit.homeCity,homeState:recruit.homeState,homeLat:recruit.homeLat,homeLon:recruit.homeLon,nativeAffinityByTeam:recruit.nativeAffinityByTeam},portalStatus:'NONE' as const,depthIndex:99,archetype:recruit.archetype};(save.players as Record<string,CareerPlayer>)[playerId]=player as CareerPlayer;(save.programs as Record<string,CareerProgramState>)[teamId]={...program,roster:[...program.roster,playerId]};const item=save.recruits[at]!;(save.recruits as Recruit[])[at]={...item,committedTeamId:teamId,commitmentStrength:Math.max(100,item.commitmentStrength),signingStatus:'SIGNED',signedTeamId:teamId};for(const i of offerAt){const offer=save.offers[i]!;if(offer.kind==='RECRUIT'&&offer.status==='ACTIVE')(save.offers as CareerOffer[])[i]={...offer,status:offer.teamId===teamId?'WON' as const:'LOST' as const};}return true;}

/** First day deterministically leaves about 15% of viable targets; late day resolves all. */
/**
 * The run-up to a signing day, not the day itself.
 *
 * Commitments accrue over cycles now, so a signing period that jumped straight
 * to the ceremony would sign a class of recruits who had never decided
 * anything. These are the visits and the calls between the last game and the
 * first fax: four cycles of everybody's position moving, which is enough for a
 * clear leader to close and not enough for a marginal one to.
 */
const SIGNING_RUN_UP_CYCLES = 4;

export function resolveSigningDay(save:CareerSave,stage:SigningDayStage):SigningDayResult{
  let next=refreshRecruitingBoard(save);
  for(let cycle=0;cycle<SIGNING_RUN_UP_CYCLES;cycle+=1)next=advanceRecruitingCycle(next,`${stage}-${cycle}`);
  /* (the working copy signRecruit writes into, and where each recruit and each recruit's offers are in it) */next={...next,players:{...next.players},programs:{...next.programs},recruits:next.recruits.slice(),offers:next.offers.slice()};const recruitAt=new Map<string,number>();next.recruits.forEach((item,i)=>{if(!recruitAt.has(item.id))recruitAt.set(item.id,i);});const offersOf=new Map<string,number[]>();next.offers.forEach((offer,i)=>{const list=offersOf.get(offer.targetId);if(list)list.push(i);else offersOf.set(offer.targetId,[i]);});
  const signed:string[]=[];/* (6 Oct: a school signs only what it can pay - next year's room, less what this signing day already spent; his own commitment was paid for when he made it) */const room=new Map<string,number>();const roomOf=(t:string)=>{if(!room.has(t))room.set(t,budgetSummary(next,next.programs[t]!).nextYear);return room.get(t)!;};const posRoom=new Map<string,Map<SourcePosition,number>>();const fits=(t:string,pos:SourcePosition,id?:string)=>{if(t===next.userTeamId&&(!next.staffRecruits||(id!==undefined&&next.myPicks?.[id]==='keep')))return true;if(!posRoom.has(t))posRoom.set(t,positionRoom(next,t));return(posRoom.get(t)!.get(pos)??0)>0;};for(const original of next.recruits.filter(item=>item.signingStatus!=='SIGNED')){const at=recruitAt.get(original.id)!,recruit=next.recruits[at]!,offerAt=offersOf.get(recruit.id)??[];const offers=offerAt.map(i=>next.offers[i]!).filter(offer=>offer.kind==='RECRUIT'&&offer.targetId===recruit.id&&offer.status==='ACTIVE'&&next.programs[offer.teamId]!.roster.length<105&&(offer.teamId===recruit.committedTeamId||(roomOf(offer.teamId)>=offer.amount&&fits(offer.teamId,recruit.position,recruit.id))));if(!offers.length)continue;if(stage==='EARLY'&&deriveSeed(next.careerSeed,next.year,recruit.id,'late-signing')%100<15)continue;let teamId=recruit.committedTeamId&&offers.some(offer=>offer.teamId===recruit.committedTeamId)?recruit.committedTeamId:null;if(!teamId){const board=recruit.interest.filter(row=>offers.some(offer=>offer.teamId===row.teamId));if(!board.length)continue;const rng=eventRng(next.careerSeed,next.year,recruit.id,stage,'signing-choice');const roll=rng.next();let cursor=0;teamId=(board.find(row=>(cursor+=row.probability)>=roll)??board[0]!).teamId;}const offer=offers.find(item=>item.teamId===teamId);if(!offer)continue;const done=signRecruit(next,at,offerAt,recruit,teamId,offer.amount);if(done&&teamId!==recruit.committedTeamId){room.set(teamId,roomOf(teamId)-offer.amount);const pr=posRoom.get(teamId);if(pr)pr.set(recruit.position,(pr.get(recruit.position)??0)-1);}if(done)signed.push(recruit.id);}
  const remaining=next.recruits.filter(item=>item.signingStatus!=='SIGNED'&&(offersOf.get(item.id)??[]).some(i=>{const offer=next.offers[i]!;return offer.kind==='RECRUIT'&&offer.targetId===item.id&&offer.status==='ACTIVE';})).map(item=>item.id);return{save:stage==='LATE'?{...next,phase:'ROSTER_FINALIZATION'}:next,signedRecruitIds:signed,remainingRecruitIds:remaining};}

export function resolveRecruiting(save:CareerSave):CareerSave{
  return resolveSigningDay(save,'LATE').save;
}
