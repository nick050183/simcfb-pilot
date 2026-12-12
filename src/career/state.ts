import { PROGRAMS } from './data/programCatalog';
import type { CoachRole } from './data/programTypes';
import { PROGRAM_ECONOMICS } from './data/programEconomics';
import { ensureCheapCoaches, coachMarketScore, coachSalary, generateCoachPool } from './coachMarket';
import { randomFullName } from './names';
import { calculateMagnetism } from './magnetism';
import { playerMarketValue } from './marketValue';
import { eventRng, deriveSeed } from './rng';
import type { CareerClass, CareerCoach, CareerPlayer, CareerProgramState, CareerSave } from './types';
import { requestedSalary } from './retention';
import { budgetSummary, reserveOffer } from './economy';
import { createSeason } from './season';
import { emptyPreparation, initialPracticeCalendar } from './practice';
import { initialDevelopmentOutlook } from './development';
import { generateRecruitingClass, makeRecruitOffer } from './recruiting';

export const CAREER_SAVE_VERSION=6;
function careerClass(value:string):CareerClass{const v=value.toUpperCase();if(v.startsWith('FR'))return'FR';if(v.startsWith('SO'))return'SO';if(v.startsWith('JR'))return'JR';return'SR';}
function contractFactor(seed:number,id:string):number{const rng=eventRng(seed,id,'existing-contract');const roll=rng.next();return roll<.10?rng.range(.65,.85):roll<.80?rng.range(.90,1.02):rng.range(1,1.10);}
function staffCoach(role:CoachRole,programId:string,name:string,ratings:CareerCoach['ratings'],homeState:string):CareerCoach{const salary=coachSalary(role,ratings);return{id:`${programId}-${role.toLowerCase()}`,name,backgroundRole:role,role,ratings,salary,askingSalary:salary,currentTeamId:programId,reputation:Math.round((ratings.motivator+ratings.recruiter+ratings.offenseDeveloper+ratings.defenseDeveloper)/4),almaMaterTeamId:programId,preferredTeamIds:[programId],homeState,contractStartYear:2026,contractEndYear:2028};}

/** HOW THE CAREER STARTS (7 Oct, the owner: no difficulty setting, but a choice): the program as it is; a donor who puts
 *  $10M a year into the budget for five seasons; or a proven builder as head coach - elite developer, good motivator - whose
 *  salary that donor pays for five seasons. */
export type CareerStart = 'as-is' | 'donor' | 'builder';
export const DONOR_PAY = 10_000_000, DONOR_YEARS = 5;
export function createCareer(userTeamId:string,careerSeed:number=deriveSeed('career',userTeamId,Date.now()),start:CareerStart='as-is'):CareerSave{return startWith(createCareer0(userTeamId,careerSeed),start);}
function startWith(save:CareerSave,start:CareerStart):CareerSave{
  if(start==='as-is')return save;const me=save.programs[save.userTeamId]!,through=save.year+DONOR_YEARS-1;
  if(start==='donor')return{...save,programs:{...save.programs,[me.id]:{...me,donor:{pay:DONOR_PAY,through},annualBudget:me.annualBudget+DONOR_PAY,donorPay:DONOR_PAY}}};
  const rng=eventRng(save.careerSeed,'builder');const ratings={offenseDeveloper:93+Math.floor(rng.next()*5),defenseDeveloper:91+Math.floor(rng.next()*5),recruiter:66+Math.floor(rng.next()*10),motivator:82+Math.floor(rng.next()*8)};
  const salary=coachSalary('HC',ratings),old=me.staff.HC;
  const hc={id:`${me.id}-builder`,name:randomFullName(rng),backgroundRole:'HC' as const,role:'HC' as const,ratings,salary,askingSalary:salary,currentTeamId:me.id,reputation:Math.round(coachMarketScore('HC',ratings)),almaMaterTeamId:null,preferredTeamIds:[me.id],homeState:me.state,contractStartYear:save.year,contractEndYear:through};
  return{...save,unemployedCoaches:old?[...save.unemployedCoaches,{...old,role:null,salary:0,currentTeamId:null}]:save.unemployedCoaches,programs:{...save.programs,[me.id]:{...me,staff:{...me.staff,HC:hc},donor:{pay:salary,through},annualBudget:me.annualBudget+salary,donorPay:salary}}};
}
function createCareer0(userTeamId:string,careerSeed:number):CareerSave{
  if(!PROGRAMS.some(program=>program.id===userTeamId))throw new Error(`Unknown Career program ${userTeamId}`);const programs:Record<string,CareerProgramState>={};const players:Record<string,CareerPlayer>={};
  for(const source of PROGRAMS){const economics=PROGRAM_ECONOMICS[source.id];if(!economics)throw new Error(`${source.id} has no Career economics`);const staff=Object.fromEntries((['HC','OC','DC'] as const).map(role=>[role,staffCoach(role,source.id,source.coaches[role].name,source.coaches[role].ratings,source.state)]));
    programs[source.id]={id:source.id,sourceSchool:source.sourceSchool,displayName:source.displayName,nickname:source.nickname,conference:source.conference,city:source.city,state:source.state,colors:source.colors,location:source.location,basePersonnelBudget:economics.basePersonnelBudget,scheduleRevenueBonus:0,annualBudget:economics.basePersonnelBudget,clout:economics.clout,staff,roster:source.roster.map(player=>player.id),preparation:emptyPreparation()};
    for(const sourcePlayer of source.roster){const cls=careerClass(sourcePlayer.class);const marketValue=playerMarketValue(sourcePlayer.position,sourcePlayer.overall,sourcePlayer.recruitingStars,cls);players[sourcePlayer.id]={id:sourcePlayer.id,teamId:source.id,name:sourcePlayer.name,position:sourcePlayer.position,class:cls,recruitingStars:sourcePlayer.recruitingStars,ratings:{...sourcePlayer.ratings},weight:sourcePlayer.weight,overall:sourcePlayer.overall,salary:Math.round(marketValue*contractFactor(careerSeed,sourcePlayer.id)/5_000)*5_000,marketValue,requestedSalary:marketValue,developmentOutlook:initialDevelopmentOutlook(sourcePlayer.recruitingStars,deriveSeed(careerSeed,sourcePlayer.id)),trainingProgress:{},developmentMomentum:0,trajectoryMarketPremium:1,originalProgramId:source.id,origin:null,portalStatus:'NONE',depthIndex:sourcePlayer.depthIndex,archetype:sourcePlayer.archetype};}
  }
  // Fit expensive inherited rosters under 90% of the post-coach budget, never inflate a cheap roster.
  for(const program of Object.values(programs)){const coachPayroll=Object.values(program.staff).reduce((sum,coach)=>sum+(coach?.salary??0),0);const target=Math.max(0,(program.annualBudget-coachPayroll)*.90);const current=program.roster.reduce((sum,id)=>sum+players[id]!.salary,0);if(current>target){const scale=target/current;for(const id of program.roster)players[id]!.salary=Math.max(0,Math.round(players[id]!.salary*scale/5_000)*5_000);}}
  for(const player of Object.values(players))player.requestedSalary=requestedSalary(player,careerSeed,2026);
  const base={version:CAREER_SAVE_VERSION,careerId:`career-${careerSeed.toString(36)}`,careerSeed,year:2026,phase:'REGULAR_SEASON' as const,userTeamId,programs,players,recruits:generateRecruitingClass(careerSeed,2027,PROGRAMS),portal:[],unemployedCoaches:ensureCheapCoaches({careerSeed,year:2026,unemployedCoaches:generateCoachPool(careerSeed)}).unemployedCoaches,offers:[],history:{events:[`2026 Career started at ${programs[userTeamId]!.displayName}.`],champions:[]},season:null as never,archivedGames:[],practice:{...initialPracticeCalendar(),autoPlan:true},staffRecruits:true};
  return{...base,season:createSeason(base)};
}

export function updatePlayerSalary(save:CareerSave,playerId:string,salary:number):CareerSave{const player=save.players[playerId];if(!player||player.teamId!==save.userTeamId)throw new Error('Only a user roster salary can be edited');if(save.phase!=='RETENTION')throw new Error('Player salaries can only be edited during retention');if(!Number.isFinite(salary)||salary<0)throw new Error('Salary must be a number of dollars, not negative');const old=player.salary;const next={...save,players:{...save.players,[playerId]:{...player,salary:Math.round(salary/5_000)*5_000}}};/* (6 Oct: judged by what is really available - it counted every recruit offer out as spent, though an offer costs
 nothing until he commits, so a full board refused every raise with $16M available) */if(salary>old&&budgetSummary(next,next.programs[save.userTeamId]!).available<0)return{...next,players:{...next.players,[playerId]:{...player,salary:old}}};return next;}
export function makeOffer(save:CareerSave,kind:'PORTAL'|'RECRUIT',targetId:string,amount:number):CareerSave{
  if(kind==='RECRUIT'){const cap=recruitOfferCap(save,targetId);if(Math.round(amount/5_000)*5_000>cap)throw new Error(`That is more than you could ever pay him. The most you can offer is ${M(cap)}: next year's room, or three times his ask, whichever is more.`);}
  return kind==='RECRUIT'?makeRecruitOffer(save,save.userTeamId,targetId,amount):reserveOffer(save,{teamId:save.userTeamId,targetId,kind,amount:Math.round(amount/5_000)*5_000});}
/** THE MOST THE USER CAN OFFER A RECRUIT (9 Oct, the owner: no offers you can never match - $20M went out with $7M of next
 *  year's room, behind only a question, and a recruit can commit only to a school with the room for him): next year's room
 *  (for one already committed to you, his own offer counts back in), or three times his ask, whichever is more - a normal
 *  offer stays possible while the room is short, since money frees up as players leave. In steps of $5,000. */
export function recruitOfferCap(save:CareerSave,recruitId:string):number{
  const user=save.userTeamId,r=save.recruits.find(x=>x.id===recruitId);
  const mine=save.offers.find(o=>o.kind==='RECRUIT'&&o.teamId===user&&o.targetId===recruitId&&o.status==='ACTIVE');
  const room=budgetSummary(save,save.programs[user]!).nextYear+(r?.committedTeamId===user?mine?.amount??0:0);
  return Math.floor(Math.max(room,3*(r?.askingSalary??0))/5_000)*5_000;
}

/* (a seat that changes: the user's open hire-away offers for it are withdrawn - each reserved its amount less the seat's
   salary, so firing the head coach with three $8M offers open took the money from $3.0M to -$10.8M) */
const dropCoachOffers=(save:CareerSave,role:CoachRole):CareerSave['offers']=>save.offers.map(o=>o.kind==='COACH'&&o.teamId===save.userTeamId&&o.coachRole===role&&o.status==='ACTIVE'?{...o,status:'WITHDRAWN' as const}:o);
const IN_SEASON_PHASES=new Set(['REGULAR_SEASON','CONFERENCE_CHAMPIONSHIPS','PLAYOFF']);
/** Fire a coach. In the season his pay for the year is still owed (a buyout) - firing the head coach freed $5.2M at once. */
/** The first season of a new coach's contract: next season's when he is hired in the scheduling step, after the season
 *  ended (round-2 tester 8: such a hire got a contract a season shorter). */
export const contractBase = (save: CareerSave): number => (save.phase === 'SCHEDULE_SELECTION' ? save.year + 1 : save.year);
export function fireCoach(save:CareerSave,role:CoachRole):CareerSave{const program=save.programs[save.userTeamId]!;const coach=program.staff[role];if(!coach)return save;const owed=IN_SEASON_PHASES.has(save.phase)?coach.salary:0;return{...save,offers:dropCoachOffers(save,role),programs:{...save.programs,[program.id]:{...program,deadMoney:(program.deadMoney??0)+owed,staff:{...program.staff,[role]:undefined}}},unemployedCoaches:[...save.unemployedCoaches,{...coach,role:null,salary:0,currentTeamId:null,askingSalary:coachSalary(role,coach.ratings)}]};}
const M=(v:number)=>`$${(Math.max(0,v)/1e6).toFixed(2)}M`;
/** Hire a coach out of work into a seat - an empty one, or replacing whoever has it (he goes to the pool, and his salary
 *  counts toward the new one). The salary is the role's price for his ratings; it must fit what is left in the budget (6 Oct:
 *  it missed the money promised to committed recruits, and two hires took the user to -$2.1M). */
export function hireCoach(save:CareerSave,candidateId:string,role:CoachRole,force=false):CareerSave{const index=save.unemployedCoaches.findIndex(c=>c.id===candidateId);if(index<0)throw new Error('That coach is no longer available');const program=save.programs[save.userTeamId]!;const candidate=save.unemployedCoaches[index]!;const outgoing=program.staff[role];const salary=coachSalary(role,candidate.ratings);const owed=outgoing&&IN_SEASON_PHASES.has(save.phase)?outgoing.salary:0;const left=budgetSummary(save,program).available+(outgoing?.salary??0)-owed;if(salary>left&&!force)throw new Error(`${candidate.name} costs ${M(salary)} a year as ${role} and you have ${M(left)} for it${outgoing?(owed?` (${outgoing.name}'s pay is still owed this year - a buyout)`:` (counting ${outgoing.name}'s salary)`):''}`);const hired={...candidate,role,salary,askingSalary:salary,currentTeamId:program.id,contractStartYear:contractBase(save),contractEndYear:contractBase(save)+(role==='HC'?3:2)};const pool=save.unemployedCoaches.filter((_,i)=>i!==index);if(outgoing)pool.push({...outgoing,role:null,salary:0,currentTeamId:null,askingSalary:coachSalary(role,outgoing.ratings)});return{...save,offers:dropCoachOffers(save,role),programs:{...save.programs,[program.id]:{...program,deadMoney:(program.deadMoney??0)+owed,staff:{...program.staff,[role]:hired}}},unemployedCoaches:pool};}
export function promoteCoordinator(save:CareerSave,role:'OC'|'DC'):CareerSave{const program=save.programs[save.userTeamId]!;const coach=program.staff[role];if(!coach)throw new Error(`${role} is vacant`);const promotedSalary=coachSalary('HC',coach.ratings);const otherRole=role==='OC'?'DC':'OC';/* (what is really available: an uncommitted recruit offer costs nothing) */const b0=budgetSummary(save,program);/* (the head coach's salary is freed, his coordinator's seat empties, he is paid as head coach) *//* (in the season the head coach he replaces is still paid this year - fireCoach books it - so it is not freed: round-2 tester 10, a promotion took the money to -$2.27M) */const extra=promotedSalary-(IN_SEASON_PHASES.has(save.phase)?0:program.staff.HC?.salary??0)-coach.salary;if(extra>b0.available)throw new Error(`As head coach ${coach.name} costs ${M(promotedSalary)} a year: ${M(extra)} more than now, and you have ${M(b0.available)} left in the budget`);void otherRole;const withoutHc=fireCoach({...save,offers:dropCoachOffers(save,role)},'HC');const updated=withoutHc.programs[program.id]!;const promoted={...coach,role:'HC' as const,salary:promotedSalary,askingSalary:promotedSalary,contractStartYear:save.year,contractEndYear:save.year+3};return{...withoutHc,programs:{...withoutHc.programs,[program.id]:{...updated,staff:{...updated.staff,HC:promoted,[role]:undefined}}}};}
export function renegotiateCoach(save:CareerSave,role:CoachRole,salary:number,years:number):CareerSave{const program=save.programs[save.userTeamId]!;const coach=program.staff[role];if(!coach)throw new Error(`${role} is vacant`);if(!Number.isInteger(years)||years<1||years>6)throw new Error('Coach contracts must be one to six whole years');if(!Number.isFinite(salary)||salary<0)throw new Error('Coach salary must be a number of dollars');const rounded=Math.round(salary/50_000)*50_000;const available=budgetSummary(save,program).available+coach.salary;if(rounded>available)throw new Error('Coach contract exceeds annual budget');if(rounded<coach.askingSalary)throw new Error(`${coach.name} is asking for ${coach.askingSalary}`);const signed={...coach,salary:rounded,askingSalary:rounded,contractStartYear:save.year,contractEndYear:Math.max(coach.contractEndYear,save.year+years)};return{...save,programs:{...save.programs,[program.id]:{...program,staff:{...program.staff,[role]:signed}}},history:{...save.history,events:[...save.history.events,`${coach.name} signed a ${years}-year ${role} contract.`]}};}
// (6 Oct: the user's head coach can leave when his contract runs out, and the seat is empty until one is hired - the
// screens threw "florida has no head coach"; with nobody there the pull is the program's alone, an average recruiter's)
export function programMagnetism(program:CareerProgramState):number{return calculateMagnetism(program.clout,program.staff.HC?.ratings.recruiter??50);}
