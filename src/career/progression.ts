import type { CareerSave, Recruit, SeasonSummary } from './types';
import { marketIndexOf, nextMarketIndex, playerMarketValue } from './marketValue';
import { boosterMoney, boosterVerdict } from './boosters';
import { postseasonPay } from './postseason';
import { uniqueName } from './names';
import { requestedSalary, entersPortal, retentionAssessment } from './retention';
import { deriveSeed, eventRng } from './rng';
import { programMagnetism } from './state';
import { generateLateAddition, generateRecruitingClass } from './recruiting';
import { PROGRAMS } from './data/programCatalog';
import { PROGRAM_ECONOMICS } from './data/programEconomics';
// The 67 computer programs manage their own retention at this phase boundary.
import { manageAiRetention, retainProgram } from './cpu/rosterAi';
import { positionNeeds, ROSTER_MINIMUM } from './rosterNeeds';
import { budgetSummary } from './economy';
import type { SourcePosition } from './data/programTypes';
import { createSeason, oocPayout, projectedPower, type OocVenue } from './season';
import { guestPayout } from './schedulingMarket';
import { initialPracticeCalendar } from './practice';
import { resolveExpiredCoachContracts } from './carousel';
import { ensureCheapCoaches } from './coachMarket';
import { guestTransfers } from './portal';
import { healAll } from './injuries';

const NEXT={FR:'SO',SO:'JR',JR:'SR'} as const;

/**
 * The class that signs in the coming offseason is the class the user has been
 * recruiting all season, so this boundary must not throw that work away.
 *
 * `generateRecruitingClass` is a pure function of (seed, year), so regenerating
 * here produces the same 1,800 names — but as fresh objects with empty interest
 * and no commitments, which silently erased a season of offers. Recruit ids
 * carry the class year, so an existing board that already IS next year's class
 * is kept exactly as it stands; only a genuinely new class is generated.
 */
function carryRecruitingBoard(save:CareerSave,classYear:number):Recruit[]{
  const existing=save.recruits[0];
  return existing?.id.startsWith(`recruit-${classYear}-`)===true
    ? save.recruits
    : generateRecruitingClass(save.careerSeed,classYear,PROGRAMS);
}

export function beginNextOffseason(save:CareerSave):CareerSave{save=ensureCheapCoaches(save);save=resolveExpiredCoachContracts(save);
  // (the season's results move each program's clout and budget before the new year's money is set)
  {const moved=seasonClout(save);const ups=Object.entries(moved).filter(([,m])=>Math.abs(m.delta)>=3).sort((a,b)=>b[1].delta-a[1].delta);
   save={...save,programs:Object.fromEntries(Object.entries(save.programs).map(([id,p])=>[id,{...p,clout:moved[id]!.clout,basePersonnelBudget:moved[id]!.budget}])),
     history:{...save.history,events:[...save.history.events,...ups.map(([id,m])=>`${save.year} ${save.programs[id]!.sourceSchool}'s pull ${m.delta>0?'rose':'fell'} ${Math.abs(m.delta)} to ${Math.round(m.clout)}.`)]}};}
  // (the price level for the new year: the players who stay and the class about to sign, at a level of 1, against what
  // the programs have for players)
  const idx0=marketIndexOf(save);let supply=0,demand=0;
  for(const p of Object.values(save.programs))supply+=p.basePersonnelBudget+(p.scheduleRevenueBonus??0)-Object.values(p.staff).reduce((sum,c)=>sum+(c?.salary??0),0);
  for(const p of Object.values(save.players)){if(!p.teamId||p.class==='SR')continue;demand+=playerMarketValue(p.position,p.overall,p.recruitingStars,NEXT[p.class as 'FR'|'SO'|'JR'])*p.trajectoryMarketPremium*(save.positionIndex?.[p.position]??1);}
  const board=carryRecruitingBoard(save,save.year+1);for(const r of board)if(r.signingStatus!=='SIGNED')demand+=r.askingSalary/idx0*.95;
  const idx=nextMarketIndex(idx0,supply,demand);save={...save,marketIndex:idx};
  // (a new year: everybody is healed)
  const players=healAll(save.players);let programs=Object.fromEntries(Object.entries(save.programs).map(([id,p])=>[id,{...p,annualBudget:p.basePersonnelBudget,roster:p.roster.filter(playerId=>players[playerId]?.class!=='SR')} ]));
  for(const [id,player] of Object.entries(players)){if(player.class==='SR'){delete players[id];continue;}const team=player.teamId?programs[player.teamId]:undefined;if(!team)continue;const nextClass=NEXT[player.class];const advanced={...player,class:nextClass,marketValue:Math.round(playerMarketValue(player.position,player.overall,player.recruitingStars,nextClass)*player.trajectoryMarketPremium*idx*(save.positionIndex?.[player.position]??1)/5000)*5000};players[id]={...advanced,requestedSalary:requestedSalary(advanced,save.careerSeed,save.year+1),portalStatus:'NONE'};}
  const recruits=board.map(r=>r.signingStatus==='SIGNED'?r:{...r,askingSalary:Math.max(5_000,Math.round(r.askingSalary*idx/idx0/5_000)*5_000)});const carriedRecruitIds=new Set(recruits.map(recruit=>recruit.id));
  // Portal and coach offers still expire with the season. A recruit offer is a
  // standing declaration of interest, so it survives into the phase where it is
  // finally answered — provided its target is still on the board.
  const draft={...save,year:save.year+1,phase:'RETENTION' as const,players,programs,recruits,portal:[],offers:save.offers.filter(o=>o.status==='ACTIVE'&&o.kind==='RECRUIT'&&carriedRecruitIds.has(o.targetId))/* (6 Oct: settled offers - won, lost, withdrawn - were kept forever: 39,000 of them, 6 MB of a five-year save) */,archivedGames:[...save.archivedGames,...save.season.schedule.filter(game=>game.result!==null)],history:{...save.history,events:[...save.history.events,`${save.year+1} offseason began: ${save.recruits.filter(recruit=>recruit.signedTeamId===save.userTeamId).length} incoming recruits retained on roster; prior pool archived and a new 1,800-player class generated.`]}};const season=createSeason(draft,draft.year);programs=Object.fromEntries(Object.entries(programs).map(([id,program])=>{const opponents=season.schedule.filter(game=>!game.conferenceGame&&(game.homeTeamId===id||game.awayTeamId===id)).map(game=>({id:game.homeTeamId===id?game.awayTeamId:game.homeTeamId,venue:(game.neutral?'NEUTRAL':game.homeTeamId===id?'HOME':'AWAY') as OocVenue}));/* (overnight 7 Oct: neutral games were priced home or away - $5.80M shown, $3.90M paid) *//* (and what last season's bowl or playoff run earned - postseason.ts - for this year only) */const post=postseasonPay(save.season.schedule,id);/* (and the boosters' money - boosters.ts) */const verdict=boosterVerdict(save,id),boost=boosterMoney(program,verdict);/* (the career's starting donor, while his years last) */const donor=program.donor&&save.year+1<=program.donor.through?program.donor.pay:0;const bonus=donor+boost.pay+post+opponents.reduce((sum,opponent)=>sum+(draft.programs[opponent.id]?oocPayout(projectedPower(draft,opponent.id,season.previousFinalRanking[opponent.id]??null),draft.programs[opponent.id]!.clout,opponent.venue):guestPayout(opponent.id,opponent.venue)),0);/* (6 Oct: never below what it already owes - its coaches, the players who stay, the recruits who committed in the season
 against an estimate of this money: the boosters cover what was promised) */const owed=Object.values(program.staff).reduce((t,c)=>t+(c?.salary??0),0)+program.roster.reduce((t,pid)=>t+(players[pid]?.salary??0),0)+draft.offers.filter(o=>o.teamId===id&&o.status==='ACTIVE'&&(o.kind!=='RECRUIT'||recruits.some(r=>r.id===o.targetId&&r.committedTeamId===id&&r.signingStatus!=='SIGNED'))).reduce((t,o)=>t+o.amount,0);
    return[id,{...program,scheduleRevenueBonus:bonus,annualBudget:Math.max(program.basePersonnelBudget+bonus,Math.ceil(owed/50_000)*50_000),deadMoney:0,postseasonPay:post,donorPay:donor,boosterMood:boost.mood,boosterPay:boost.pay,boosterWhy:verdict.why}];}));/* (retention opens: the user's salaries as they stand, and with Auto manage on the staff's raises filled in) */const opened={...refreshDepth({...draft,programs}),season,retentionBase:Object.fromEntries((programs[draft.userTeamId]?.roster??[]).map(pid=>[pid,players[pid]?.salary??0]))};return draft.staffRecruits?retainProgram(opened,draft.userTeamId):opened;}
/**
 * DEPTH, AS IT STANDS (6 Oct): each player's place at his position (0 = the starter), by the coach's depth chart where
 * he set one and otherwise by overall. `depthIndex` was set once from the real rosters and never again, and every
 * player who arrived later (recruits, transfers, walk-ons) carried 99 for good - "buried on the depth chart" at every
 * retention, starters included, so they left at two and a half times the rate.
 */
export function refreshDepth(save:CareerSave):CareerSave{
  const players={...save.players};
  for(const program of Object.values(save.programs)){
    const byPos=new Map<string,CareerSave['players'][string][]>();
    for(const id of program.roster){const p=players[id];if(!p)continue;if(!byPos.has(p.position))byPos.set(p.position,[]);byPos.get(p.position)!.push(p);}
    for(const [pos,list] of byPos){
      const order=program.depthChart?.[pos]??[];const rank=new Map(order.map((id,i)=>[id,i]));
      list.sort((a,b)=>(rank.has(a.id)?rank.get(a.id)!:999)-(rank.has(b.id)?rank.get(b.id)!:999)||b.overall-a.overall||a.id.localeCompare(b.id));
      list.forEach((p,i)=>{if(p.depthIndex!==i)players[p.id]={...p,depthIndex:i};});
    }
  }
  return{...save,players};
}
export function resolveRetention(save:CareerSave):CareerSave{let managed=manageAiRetention(refreshDepth(save));const players={...managed.players};const programs=Object.fromEntries(Object.entries(managed.programs).map(([id,p])=>[id,{...p,roster:[...p.roster]}]));const portal:CareerSave['portal']=[];
  for(const program of Object.values(programs)){const magnetism=programMagnetism(program);for(const id of [...program.roster]){const player=players[id];if(!player||!entersPortal(player,magnetism,managed.careerSeed,managed.year))continue;program.roster=program.roster.filter(playerId=>playerId!==id);players[id]={...player,teamId:null,portalStatus:'ENTERED'};portal.push({playerId:id,previousTeamId:program.id,askingSalary:player.requestedSalary});}}
  // (and the Group of Five and FCS players moving up)
  const up=guestTransfers(managed);Object.assign(players,up.players);portal.push(...up.portal);
  return{...managed,players,programs,portal,phase:'PORTAL',portalRound:0,portalWindow:'WINTER'};
}
/**
 * THE SPRING WINDOW (see portal.ts): after the late signing day, the players who lost their place to the new arrivals
 * (the depth chart as it now stands; about a third as likely to go as at retention) join last winter's unsigned.
 */
export function openSpringPortal(save:CareerSave):CareerSave{
  const s0=refreshDepth(save);const players={...s0.players};const programs=Object.fromEntries(Object.entries(s0.programs).map(([id,p])=>[id,{...p,roster:[...p.roster]}]));const portal=[...s0.portal];
  for(const program of Object.values(programs)){const magnetism=programMagnetism(program);for(const id of [...program.roster]){const player=players[id];if(!player||player.portalStatus==='SIGNED'||player.class==='FR')continue;   // (not the ones who just arrived)
    if(eventRng(s0.careerSeed,s0.year,player.id,'spring-portal').next()>=retentionAssessment(player,magnetism).probability*.33)continue;
    program.roster=program.roster.filter(x=>x!==id);players[id]={...player,teamId:null,portalStatus:'ENTERED'};portal.push({playerId:id,previousTeamId:program.id,askingSalary:player.requestedSalary});}}
  return{...s0,players,programs,portal,phase:'PORTAL',portalRound:0,portalWindow:'SPRING'};
}
export function applySeasonCloutChange(save:CareerSave,summary:SeasonSummary):CareerSave{void summary;return save;}

/**
 * WINNING MATTERS (6 Oct, the user). A program's clout - its pull with recruits and transfers, its players' patience,
 * the polls' first look, what a game against it pays - never moved: Purdue after a title was the Purdue of 2026. Now
 * each season moves it: a title, the playoff, a top-10 or top-25 finish and a conference title raise it; a losing
 * season lowers it; and so does winning less than a program of its standing is expected to (4 + clout/16 wins, as the
 * coaching carousel judges its coaches). It leans back a little each year toward the brand it started with (6%), so a
 * blue blood's bad years cost it slowly and a small school's run has to be kept up. The budget follows the clout
 * (boosters give to winners: 1.2% a point), leaning back toward its own start the same way.
 */
export function seasonClout(save:CareerSave):Record<string,{clout:number;budget:number;delta:number}>{
  const out:Record<string,{clout:number;budget:number;delta:number}>={};
  const rows=save.season.rankings.at(-1)?.rows??[],title=save.history.champions.find(c=>c.year===save.year);
  const post=save.season.schedule.filter(g=>g.result&&g.gameType&&g.gameType!=='REGULAR');
  // (the twelve-team field: the first round and the bye teams' quarterfinals - a first-round loser made the playoff too)
  const inPlayoff=new Set(post.filter(g=>g.gameType==='PLAYOFF_FIRST_ROUND'||g.gameType==='PLAYOFF_QUARTERFINAL').flatMap(g=>[g.homeTeamId,g.awayTeamId]));
  const confChamps=new Set(post.filter(g=>g.gameType==='CONFERENCE_CHAMPIONSHIP').map(g=>g.result!.winnerId));
  for(const p of Object.values(save.programs)){
    let wins=0,losses=0;
    for(const g of save.season.schedule)if(g.result&&(g.homeTeamId===p.id||g.awayTeamId===p.id)){if(g.result.winnerId===p.id)wins++;else losses++;}
    const rank=rows.find(r=>r.teamId===p.id)?.rank??null;
    let d=0;
    if(title?.teamId===p.id)d+=4;else if(title?.runnerUpTeamId===p.id)d+=3;else if(inPlayoff.has(p.id))d+=2;
    if(rank!==null)d+=rank<=5?1.5:rank<=10?1:.5;
    if(confChamps.has(p.id))d+=.7;
    if(wins>=10)d+=.3;
    if(losses>=8)d-=2;else if(losses>wins)d-=1;
    d+=(wins-(4+p.clout/16))*.25;
    // (near the top a brand has little left to gain; near the bottom little left to lose)
    d*=d>0?Math.min(1,(100-p.clout)/20):Math.min(1,(p.clout-30)/30);
    const base=PROGRAM_ECONOMICS[p.id]?.clout??p.clout;
    d+=(base-p.clout)*.08;
    const clout=Math.max(35,Math.min(99,Math.round((p.clout+d)*10)/10));
    const start=PROGRAM_ECONOMICS[p.id]?.basePersonnelBudget??p.basePersonnelBudget;
    const budget=Math.max(start*.6,Math.round((p.basePersonnelBudget*(1+(clout-p.clout)*.012)+(start-p.basePersonnelBudget)*.06)/50_000)*50_000);
    out[p.id]={clout,budget,delta:Math.round((clout-p.clout)*10)/10};
  }
  return out;
}

/** Fill formation-critical rooms and then the 105 cap with named late additions from the real recruit pool. */
export function finalizeRosters(save:CareerSave):CareerSave {
  const programs=Object.fromEntries(Object.entries(save.programs).map(([id,p])=>[id,{...p,roster:[...p.roster]}]));const players={...save.players};const recruits=save.recruits.map(r=>({...r}));
  // (tester 2: programs were served in catalog order from one leftover pool - Wake Forest, 64th, got 0 transfers and 13
  // walk-ons while the first schools took the best. A fresh order each year)
  const order=Object.values(programs).sort((a,b)=>deriveSeed(save.careerSeed,save.year,a.id,'summer-order')-deriveSeed(save.careerSeed,save.year,b.id,'summer-order'));
  for(const program of order){
    const minimums:Readonly<Partial<Record<SourcePosition,number>>>=ROSTER_MINIMUM;
    const counts=():Partial<Record<SourcePosition,number>>=>program.roster.reduce((result,id)=>{const position=players[id]!.position;result[position]=(result[position]??0)+1;return result;},{} as Partial<Record<SourcePosition,number>>);
    // (6 Oct: cut only as many as the missing positions need room for - it cut one for every missing man even with open
    // spots, and threw when nobody was spare, which froze the career at finalization)
    let cuts=Math.max(0,program.roster.length+(Object.entries(minimums) as [SourcePosition,number][]).reduce((sum,[pos,min])=>sum+Math.max(0,min-(counts()[pos]??0)),0)-105);
    for(const [needed,minimum] of Object.entries(minimums) as [SourcePosition,number][]){const shortage=Math.max(0,minimum-(counts()[needed]??0));for(let index=0;index<shortage;index+=1){if(cuts<=0)break;cuts--;const current=counts();const cut=program.roster.map(id=>players[id]!).filter(player=>(current[player.position]??0)>(minimums[player.position]??1)).sort((a,b)=>a.overall-b.overall||b.depthIndex-a.depthIndex)[0];if(!cut)break;program.roster=program.roster.filter(id=>id!==cut.id);players[cut.id]={...cut,teamId:null,portalStatus:'ENTERED'};}}
    while(program.roster.length<105){const current=counts();const required=(Object.entries(minimums) as [SourcePosition,number][]).find(([position,minimum])=>(current[position]??0)<minimum)?.[0];const needs=positionNeeds({...save,programs,players},program.id);const preferred=required??needs[0]??'WR';
      // (a transfer still on the market first: the best of them at the position that it can pay, at his lowered ask)
      {const money=budgetSummary({players,offers:save.offers},program).available;const pick=save.portal.filter(e=>{const pl=players[e.playerId];return pl&&!pl.teamId&&pl.position===preferred&&e.askingSalary<=money;}).sort((x,y)=>players[y.playerId]!.overall-players[x.playerId]!.overall)[0];
       if(pick){const pl=players[pick.playerId]!;players[pl.id]={...pl,teamId:program.id,salary:pick.askingSalary,requestedSalary:pick.askingSalary,portalStatus:'SIGNED',depthIndex:99};program.roster.push(pl.id);continue;}}const candidate=recruits.filter(r=>r.committedTeamId===null&&r.position===preferred).sort((a,b)=>/* (the best left first - it took the lowest-starred) */b.stars-a.stars||b.overall-a.overall||(b.nativeAffinityByTeam[program.id]??0)-(a.nativeAffinityByTeam[program.id]??0))[0]??generateLateAddition(save.careerSeed,save.year,program.id,program.roster.length,preferred,PROGRAMS);
      const available=budgetSummary({players,offers:save.offers},program).available;/* (a program that has spent everything still fields 105: the last walk-ons come for nothing) */const pay=available>=5_000?5_000:0;const id=`${program.id}-${save.year}-late-${candidate.id}`;candidate.committedTeamId=program.id;players[id]={id,teamId:program.id,name:uniqueName(new Set(program.roster.map(pid=>players[pid]?.name).filter((n):n is string=>!!n)),candidate.name,eventRng(save.careerSeed,save.year,id,'roster-name')),position:candidate.position,class:'FR',recruitingStars:candidate.stars,ratings:candidate.ratings,weight:candidate.weight,overall:candidate.overall,salary:pay,marketValue:Math.round(playerMarketValue(candidate.position,candidate.overall,candidate.stars,'FR')*marketIndexOf(save,candidate.position)/5000)*5000,requestedSalary:Math.round(playerMarketValue(candidate.position,candidate.overall,candidate.stars,'FR')*marketIndexOf(save,candidate.position)/5000)*5000,developmentOutlook:candidate.initialDevelopmentOutlook,trainingProgress:{},developmentMomentum:0,trajectoryMarketPremium:1,originalProgramId:program.id,origin:{highSchoolId:candidate.highSchoolId,homeCity:candidate.homeCity,homeState:candidate.homeState,homeLat:candidate.homeLat,homeLon:candidate.homeLon,nativeAffinityByTeam:candidate.nativeAffinityByTeam},portalStatus:'NONE',depthIndex:99,archetype:candidate.archetype};program.roster.push(id);
    }
  }
  // (6 Oct: the next class goes on the board now, for the whole offseason and season. It used to be made only when the
  // next offseason began and signed weeks later, so after the first year nobody recruited in the season at all: the
  // board held last year's signed class)
  const idx=marketIndexOf(save);
  const nextClass=generateRecruitingClass(save.careerSeed,save.year+1,PROGRAMS,(id)=>save.programs[id]?.clout).map(r=>({...r,askingSalary:Math.max(5_000,Math.round(r.askingSalary*idx/5_000)*5_000)}));
  // (the class is done: every offer still out is settled, and settled offers are not kept)
  const offers=save.offers.filter(o=>o.status==='ACTIVE'&&o.kind!=='RECRUIT');
  // (the transfers nobody took go down a level, out of the game)
  for(const e of save.portal)if(!players[e.playerId]?.teamId)delete players[e.playerId];
  return{...refreshDepth({...save,programs,players}),offers,portal:[],recruits:nextClass,phase:'SPRING',/* (round-2 tester 7: a new calendar dropped the user's Auto manage and standing plan - every season after the first was played on the even 3-3-3 plan, about 1.7 wins a year) */practice:{...initialPracticeCalendar('SPRING'),autoPlan:save.practice.autoPlan??true,weeklyPlan:save.practice.weeklyPlan??null},history:{...save.history,events:[...save.history.events,`${save.year} rosters finalized; spring practice opened.`]}};
}
