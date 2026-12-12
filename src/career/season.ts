// ...and the sixty-seven programs nobody is playing recruit for themselves.
import { createAiRecruitOffers } from './cpu/rosterAi';
import { bowlPurse } from './postseason';
import { voteHeisman } from './heisman';
import { advanceRecruitingCycle } from './recruiting';
import { deriveSeed } from './rng';
import type { CareerSave, CareerSeason, RankingRow, RankingSnapshot, SeasonGame, StandingRow, TeamId } from './types';
import { runCoachingCarousel } from './carousel';
import { advanceRegularPracticeWeek } from './practice';
import { commitCareerGameResult, emptySeasonStats } from './gameResults';
import type { BoxScore } from '../season/box';
import type { SideIds } from './gameTypes';
import { regularSeason } from './schedule';
import { GUESTS, guestClout, guestPower } from './guests';

export const REGULAR_SEASON_WEEKS=14;
type Pair=readonly [TeamId,TeamId];
const CROSS:readonly Pair[]=[['florida','florida-state'],['georgia','georgia-tech'],['clemson','south-carolina'],['kentucky','louisville'],['iowa','iowa-state'],['kansas','missouri'],['pittsburgh','west-virginia'],['oklahoma','oklahoma-state'],['tcu','smu'],['nebraska','colorado'],['usc','notre-dame']];
const CONFERENCE:readonly Pair[]=[['alabama','auburn'],['georgia','florida'],['mississippi','mississippi-state'],['texas','texas-am'],['oklahoma','texas'],['tennessee','vanderbilt'],['michigan','ohio-state'],['michigan','michigan-state'],['minnesota','wisconsin'],['indiana','purdue'],['illinois','northwestern'],['washington','oregon'],['usc','ucla'],['florida-state','miami'],['virginia','virginia-tech'],['north-carolina','nc-state'],['duke','north-carolina'],['clemson','florida-state'],['byu','utah'],['arizona','arizona-state'],['kansas','kansas-state'],['baylor','tcu']];
export const PROTECTED_RIVALRIES=Object.freeze([...CROSS,...CONFERENCE]);
const key=(a:string,b:string):string=>a<b?`${a}|${b}`:`${b}|${a}`;
// (SimCFB: memoised - building a schedule asks for the same few thousand hashes over and over)
const HASHES=new Map<string,number>();
const pairHash=(seed:number,a:string,b:string,salt:number):number=>{const k=`${seed}|${key(a,b)}|${salt}`;let h=HASHES.get(k);if(h===undefined){if(HASHES.size>200000)HASHES.clear();h=deriveSeed(seed,key(a,b),salt);HASHES.set(k,h);}return h;};

interface Edge { a:TeamId;b:TeamId;conferenceGame:boolean;protectedRivalry:boolean }
function realizeDegrees(ids:readonly string[],targets:Readonly<Record<string,number>>,required:readonly Pair[],seed:number,allowed:(a:string,b:string)=>boolean):Edge[]{
  for(let attempt=0;attempt<300;attempt+=1){const edges:Edge[]=[];const used=new Set<string>();const remaining={...targets};let valid=true;
    for(const [a,b] of required){if(!(a in remaining)||!(b in remaining)||!allowed(a,b)||remaining[a]!<=0||remaining[b]!<=0){valid=false;break;}used.add(key(a,b));remaining[a]!--;remaining[b]!--;edges.push({a,b,conferenceGame:false,protectedRivalry:true});}
    if(!valid)continue;
    while(Object.values(remaining).some(value=>value>0)){
      const a=[...ids].filter(id=>remaining[id]!>0).sort((x,y)=>remaining[y]!-remaining[x]!||pairHash(seed,x,x,attempt)-pairHash(seed,y,y,attempt))[0];if(!a){valid=false;break;}
      const candidates=ids.filter(b=>b!==a&&remaining[b]!>0&&!used.has(key(a,b))&&allowed(a,b)).sort((x,y)=>remaining[y]!-remaining[x]!||pairHash(seed,a,x,attempt)-pairHash(seed,a,y,attempt));
      const b=candidates[0];if(!b){valid=false;break;}used.add(key(a,b));remaining[a]!--;remaining[b]!--;edges.push({a,b,conferenceGame:false,protectedRivalry:false});
    }
    if(valid)return edges;
  }
  throw new Error('Unable to realize deterministic schedule degree constraints');
}

function conferenceEdges(save:CareerSave,year:number,accEight:string):Edge[]{const result:Edge[]=[];const programs=Object.values(save.programs);for(const conference of ['SEC','Big Ten','ACC','Big 12'] as const){const ids=programs.filter(p=>p.conference===conference).map(p=>p.id).sort();const targets=Object.fromEntries(ids.map(id=>[id,conference==='ACC'&&id===accEight?8:9]));const protectedPairs=CONFERENCE.filter(([a,b])=>ids.includes(a)&&ids.includes(b));const edges=realizeDegrees(ids,targets,protectedPairs,deriveSeed(save.careerSeed,year,conference,'conference'),()=>true);result.push(...edges.map(edge=>({...edge,conferenceGame:true})));}return result;}

function oocEdges(save:CareerSave,year:number,conference:readonly Edge[]):Edge[]{const programs=Object.values(save.programs);const conferenceCount=Object.fromEntries(programs.map(p=>[p.id,conference.filter(e=>e.a===p.id||e.b===p.id).length]));const targets=Object.fromEntries(programs.map(p=>[p.id,12-conferenceCount[p.id]!]));const byId=save.programs;const locked=save.season?.nextSeasonOocSelections?.map(opponent=>[save.userTeamId,opponent] as const)??[];const required=[...CROSS.filter(([a,b])=>byId[a]&&byId[b]),...locked.filter(([a,b])=>!CROSS.some(pair=>key(pair[0],pair[1])===key(a,b)))];return realizeDegrees(programs.map(p=>p.id),targets,required,deriveSeed(save.careerSeed,year,'ooc'),(a,b)=>byId[a]!.conference!==byId[b]!.conference).map(edge=>({...edge,conferenceGame:false}));}

function colorWeeks(edges:readonly Edge[],seed:number):number[]{
  for(let attempt=0;attempt<80;attempt+=1){const colors=Array<number>(edges.length).fill(0);const occupied=new Map<string,Set<number>>();const remaining=new Set(edges.map((_,index)=>index));const order=edges.map(e=>Array.from({length:REGULAR_SEASON_WEEKS},(_,i)=>i+1).sort((a,b)=>pairHash(seed,e.a,e.b,a+attempt*17)-pairHash(seed,e.a,e.b,b+attempt*17)));
    const visit=():boolean=>{if(remaining.size===0)return true;let selected=-1;let options:number[]=[];for(const index of remaining){const e=edges[index]!;const used=new Set([...(occupied.get(e.a)??[]),...(occupied.get(e.b)??[])]);const available=order[index]!.filter(week=>!used.has(week));if(selected<0||available.length<options.length){selected=index;options=available;if(options.length===0)break;}}
      if(options.length===0)return false;const edge=edges[selected]!;remaining.delete(selected);for(const week of options){colors[selected]=week;const aa=occupied.get(edge.a)??new Set<number>();const bb=occupied.get(edge.b)??new Set<number>();aa.add(week);bb.add(week);occupied.set(edge.a,aa);occupied.set(edge.b,bb);if(visit())return true;aa.delete(week);bb.delete(week);}remaining.add(selected);return false;};
    if(visit())return colors;
  }throw new Error(`Unable to place games into ${REGULAR_SEASON_WEEKS} conflict-free weeks`);
}

/** An Euler orientation gives every degree-12 team exactly six home and six away games. */
function orient(edges:readonly Edge[]):Map<number,readonly [string,string]>{const adjacency=new Map<string,{edge:number;other:string}[]>();edges.forEach((edge,index)=>{adjacency.set(edge.a,[...(adjacency.get(edge.a)??[]),{edge:index,other:edge.b}]);adjacency.set(edge.b,[...(adjacency.get(edge.b)??[]),{edge:index,other:edge.a}]);});const unused=new Set(edges.map((_,i)=>i));const result=new Map<number,readonly [string,string]>();while(unused.size){const first=unused.values().next().value as number;let current=edges[first]!.a;const stack:{vertex:string;incoming:number|null}[]=[{vertex:current,incoming:null}];const tour:{vertex:string;incoming:number|null}[]=[];while(stack.length){const item=stack[stack.length-1]!;const next=(adjacency.get(item.vertex)??[]).find(value=>unused.has(value.edge));if(next){unused.delete(next.edge);stack.push({vertex:next.other,incoming:next.edge});}else tour.push(stack.pop()!);}for(let i=tour.length-1;i>0;i-=1){const from=tour[i]!.vertex,to=tour[i-1]!.vertex,edge=tour[i-1]!.incoming;if(edge!==null)result.set(edge,[from,to]);}}return result;}

export function createSeason(save:CareerSave,year=save.year):CareerSeason{
  // SimCFB: the real 2026 schedule, and every year after to the same pattern (schedule.ts)
  const schedule=regularSeason(save,year);
  const accEight=Object.values(save.programs).filter(p=>p.conference==='ACC').map(p=>p.id).sort().find(id=>schedule.filter(g=>g.conferenceGame&&(g.homeTeamId===id||g.awayTeamId===id)).length===8)??'';
  const finalRows=save.season?.rankings?.at(-1)?.rows??[];const previous=Object.fromEntries(Object.keys(save.programs).map(id=>[id,finalRows.find(row=>row.teamId===id)?.rank??null]));const season:CareerSeason={year,week:1,schedule,standings:[],rankings:[],previousFinalPoll:finalRows,accEightGameTeamId:accEight,previousFinalRanking:previous,scheduleHistory:{},nextSeasonOocSelections:[],stats:emptySeasonStats()};return refreshSeason(save,season);}

function blankRows(save:CareerSave):StandingRow[]{return Object.keys(save.programs).map(teamId=>({teamId,wins:0,losses:0,conferenceWins:0,conferenceLosses:0,pointsFor:0,pointsAgainst:0}));}
export function calculateStandings(save:CareerSave,season:CareerSeason):StandingRow[]{const rows=new Map(blankRows(save).map(row=>[row.teamId,{...row}]));for(const game of season.schedule){if(!game.result)continue;const blank={teamId:'',wins:0,losses:0,conferenceWins:0,conferenceLosses:0,pointsFor:0,pointsAgainst:0};const home=rows.get(game.homeTeamId)??{...blank},away=rows.get(game.awayTeamId)??{...blank};home.pointsFor+=game.result.homeScore;home.pointsAgainst+=game.result.awayScore;away.pointsFor+=game.result.awayScore;away.pointsAgainst+=game.result.homeScore;const winner=game.result.winnerId===game.homeTeamId?home:away,loser=winner===home?away:home;winner.wins++;loser.losses++;if(game.conferenceGame){winner.conferenceWins++;loser.conferenceLosses++;}}return [...rows.values()].sort((a,b)=>{const ac=a.conferenceWins/Math.max(1,a.conferenceWins+a.conferenceLosses),bc=b.conferenceWins/Math.max(1,b.conferenceWins+b.conferenceLosses);return bc-ac||b.conferenceWins-a.conferenceWins||b.wins-a.wins||(b.pointsFor-b.pointsAgainst)-(a.pointsFor-a.pointsAgainst)||a.teamId.localeCompare(b.teamId);});}

export function rosterPower(save:CareerSave,teamId:string):number{const players=save.programs[teamId]!.roster.map(id=>save.players[id]!).sort((a,b)=>b.overall-a.overall);const top=players.slice(0,22),depth=players.slice(22,53);return Math.max(1,Math.min(99,Math.round((top.reduce((s,p)=>s+p.overall,0)/top.length)*.8+(depth.reduce((s,p)=>s+p.overall,0)/Math.max(1,depth.length))*.2)));}
export function projectedPower(save:CareerSave,teamId:string,previousRank:number|null):number{const roster=rosterPower(save,teamId),clout=save.programs[teamId]!.clout;if(previousRank===null)return Math.round(roster*.8+clout*.2);const priorStrength=100-previousRank;return Math.max(1,Math.min(99,Math.round(roster*.7+clout*.15+priorStrength*.15)));}
/** Where a nonconference game is played, from the perspective of the program being paid. */
export type OocVenue='HOME'|'AWAY'|'NEUTRAL';

/**
 * WHAT A NONCONFERENCE GAME IS WORTH.
 *
 * A schedule is a bet, and the bet has to be worth making. The old curve ran
 * from $250,000 for a cupcake to $2.5M for the best team in the country and
 * depended on nothing but projected strength, which made the choice almost
 * free: two million dollars against a personnel budget of thirty to fifty is
 * not enough to make anybody schedule a game they might lose, so every program
 * bought the same three tune-ups.
 *
 * Three things decide the real number, and now all three are here.
 *
 *  - STRENGTH, because a game nobody would watch is not worth paying for.
 *  - CLOUT, separately from strength, because national interest is a brand
 *    question as much as a quality one. A blue blood having a bad year still
 *    fills a stadium and still sells a television window; an excellent team
 *    nobody has heard of does not.
 *  - THE VENUE. A visit is a guarantee cheque written to you. A home game is
 *    the gate and nothing else — and you are the one paying the guarantee. A
 *    neutral-site kickoff game is the biggest number on the board, which is
 *    exactly why the real ones exist.
 *
 * The curve is convex on purpose. Getting from a bad opponent to an ordinary
 * one is worth a few hundred thousand; getting from a good one to a top-five
 * one is worth millions, and that is the shape of the tradeoff the user is
 * being asked to price.
 */
export function oocPayout(difficulty:number,clout=difficulty,venue:OocVenue='HOME'):number{
  // What the country will pay attention to: quality, weighted with brand.
  const interest=Math.max(1,Math.min(99,difficulty*.62+clout*.38));
  // (6 Oct: what a game adds to the PLAYERS' money is a share of the gate and the television - real, but not the whole
  // budget. It ran to $7.6M a game, $10M at a neutral site: three neutral games added 70% to a small school's budget)
  const points:readonly [number,number][]=[[1,100000],[20,150000],[40,300000],[55,500000],[65,700000],[75,1000000],[85,1450000],[92,1750000],[99,2000000]];
  let low=points[0]!,high=points[points.length-1]!;
  for(let i=1;i<points.length;i+=1)if(interest<=points[i]![0]){low=points[i-1]!;high=points[i]!;break;}
  const base=low[1]+(high[1]-low[1])*(interest-low[0])/(high[0]-low[0]);
  const venueShare=venue==='NEUTRAL'?1.3:venue==='AWAY'?1.0:.9;
  return Math.round(base*venueShare/50000)*50000;
}

export interface RankingMetrics {readonly teamId:TeamId;readonly score:number;readonly wins:number;readonly losses:number;readonly preseason:number;readonly resume:number;readonly strengthOfSchedule:number;readonly teamStrength:number;readonly reputationWeight:number}
const boundedMargin=(margin:number):number=>12*Math.tanh(Math.abs(margin)/20);
/** Poll-style blend: preseason belief fades smoothly while record, opponent quality and SOS take over. */
export function rankingMetrics(save:CareerSave,season:CareerSeason,week:number):RankingMetrics[]{const completed=season.schedule.filter(game=>game.result&&game.week<=week);const record=new Map(Object.keys(save.programs).map(id=>[id,{wins:0,losses:0}]));const recOf=(id:string)=>{let r=record.get(id);if(!r){r={wins:0,losses:0};record.set(id,r);}return r;};for(const game of completed){const winner=game.result!.winnerId,loser=winner===game.homeTeamId?game.awayTeamId:game.homeTeamId;recOf(winner).wins++;recOf(loser).losses++;}const preseason=new Map(Object.keys(save.programs).map(teamId=>{const prior=season.previousFinalRanking[teamId]??null;const priorPoll=prior===null?save.programs[teamId]!.clout:Math.max(1,101-prior);return[teamId,projectedPower(save,teamId,prior)*.56+save.programs[teamId]!.clout*.29+priorPoll*.15];}));/* (SimCFB: a school outside the Power Four is seen through its roster and its brand, and its wins over nobody count little) */const guestSeen=(id:string)=>{const g=GUESTS.get(id);return g?guestPower(id)*.56+guestClout(g)*.29+20*.15:40;};const opponentQuality=(teamId:string):number=>{if(!save.programs[teamId])return guestSeen(teamId)*.9;const rec=recOf(teamId);const played=rec.wins+rec.losses;const evidence=played?rec.wins/played*100:50;const weight=Math.min(.55,played/12*.55);return preseason.get(teamId)!*(1-weight)+evidence*weight;};return Object.keys(save.programs).map(teamId=>{const rec=record.get(teamId)!,games=completed.filter(game=>game.homeTeamId===teamId||game.awayTeamId===teamId);let resumeTotal=0,sosTotal=0;for(const game of games){const opponent=game.homeTeamId===teamId?game.awayTeamId:game.homeTeamId;const quality=opponentQuality(opponent);sosTotal+=quality;const pointsFor=game.homeTeamId===teamId?game.result!.homeScore:game.result!.awayScore;const pointsAgainst=game.homeTeamId===teamId?game.result!.awayScore:game.result!.homeScore;const won=game.result!.winnerId===teamId;const margin=boundedMargin(pointsFor-pointsAgainst);resumeTotal+=won?48+quality*.42+margin:18+quality*.38-margin*.45;}const played=games.length;const winPct=played?rec.wins/played:.5;const sos=played?sosTotal/played:preseason.get(teamId)!;const resume=played?resumeTotal/played:preseason.get(teamId)!;const teamStrength=rosterPower(save,teamId);const evidence=played?winPct*100*.55+resume*.25+sos*.12+teamStrength*.08:preseason.get(teamId)!;/* (SimCFB: a team that has not played yet has no evidence; it was being scored as a .500 team and fell for a bye) */const reputationWeight=Math.max(.07,.78*Math.exp(-played/3.8));const score=preseason.get(teamId)!*reputationWeight+evidence*(1-reputationWeight);return{teamId,score,wins:rec.wins,losses:rec.losses,preseason:preseason.get(teamId)!,resume,strengthOfSchedule:sos,teamStrength,reputationWeight};});}
const rankingOrder=(a:RankingMetrics,b:RankingMetrics):number=>b.score-a.score||b.wins-a.wins||a.losses-b.losses||b.strengthOfSchedule-a.strengthOfSchedule||a.teamId.localeCompare(b.teamId);
/** Every program in poll order (the Top 25 is the first 25 of these). */
/** THE POLL HAS A MEMORY (overnight 7 Oct): it was scored from scratch each week, so a #1 that won 94-24 fell to #3 and a #1
 *  that lost to #13 fell to #16. Now each week is half last week's score and half this week's evidence, and a team that
 *  won every game since the last poll does not lose score (it can still be passed). */
function pollScores(season:CareerSeason,week:number,raw:RankingMetrics[]):RankingMetrics[]{
  const prior=season.rankings.filter(r=>r.week<week).at(-1);if(!prior)return raw;
  // (round-2 tester 6: a #1 beaten by #11 stayed #1, a top-5 team that lost in September fell out. Every team's score is
  // kept, not only the Top 25's; the first weeks lean harder on last week; and a ranked team that beat a team ranked above
  // it goes ahead of it)
  const prev=new Map<string,number>(Object.entries(prior.all??{}));for(const r of prior.rows)prev.set(r.teamId,r.score);
  const k=week<=4?.7:.5,ranked=new Set(prior.rows.map(r=>r.teamId));
  const recent=season.schedule.filter(g=>g.result&&g.week>prior.week&&g.week<=week);
  const out=raw.map(m=>{const p=prev.get(m.teamId);if(p===undefined)return m;const mine=recent.filter(g=>g.homeTeamId===m.teamId||g.awayTeamId===m.teamId);
    let score=p*k+m.score*(1-k);if(mine.length&&mine.every(g=>g.result!.winnerId===m.teamId))score=Math.max(score,p);return{...m,score};});
  const at=new Map(out.map(m=>[m.teamId,m]));
  for(let pass=0;pass<2;pass++)for(const g of recent){const w=g.result!.winnerId,l=w===g.homeTeamId?g.awayTeamId:g.homeTeamId,W=at.get(w),L=at.get(l);if(!W||!L||!ranked.has(w))continue;if(W.score<=L.score){const n={...W,score:L.score+.01};at.set(w,n);}}
  return out.map(m=>at.get(m.teamId)!);
}
/** THE FINAL POLL, after the title game (overnight 7 Oct: the last poll was week 15's, so the champion finished #2-#11 and
 *  started the next year behind teams it beat): the champion first, the runner-up second, then the playoff losers by
 *  round, then everyone else in poll order - with the season's full records. */
export function finalPollSnapshot(save:CareerSave,week:number):RankingSnapshot{
  const season=save.season,ids=rankedTeamIds(save,season,week),pos=new Map(ids.map((id,i)=>[id,i]));
  const done=season.schedule.filter(g=>g.result);const loser=(g:SeasonGame)=>g.result!.winnerId===g.homeTeamId?g.awayTeamId:g.homeTeamId;
  const tier=new Map<string,number>();
  for(const [type,t] of [['PLAYOFF_FIRST_ROUND',5],['PLAYOFF_QUARTERFINAL',4],['PLAYOFF_SEMIFINAL',3]] as const)for(const g of done)if(g.gameType===type)tier.set(loser(g),t);
  const title=done.find(g=>g.gameType==='NATIONAL_CHAMPIONSHIP');if(title){tier.set(title.result!.winnerId,1);tier.set(loser(title),2);}
  const order=ids.slice().sort((a,b)=>(tier.get(a)??9)-(tier.get(b)??9)||pos.get(a)!-pos.get(b)!);
  const rec=new Map<string,{wins:number;losses:number}>();for(const g of done){for(const id of [g.homeTeamId,g.awayTeamId]){if(!rec.has(id))rec.set(id,{wins:0,losses:0});}rec.get(g.result!.winnerId)!.wins++;rec.get(loser(g))!.losses++;}
  const prior=season.rankings.at(-1);
  return{week,rows:order.slice(0,25).map((teamId,i)=>({teamId,rank:i+1,score:100-i,wins:rec.get(teamId)?.wins??0,losses:rec.get(teamId)?.losses??0,previousRank:prior?.rows.find(r=>r.teamId===teamId)?.rank??null}))};
}
export function rankedTeamIds(save:CareerSave,season:CareerSeason,week:number):TeamId[]{return pollScores(season,week,rankingMetrics(save,season,week)).sort(rankingOrder).map(item=>item.teamId);}
export function calculateRankings(save:CareerSave,season:CareerSeason,week:number):RankingSnapshot{const raw=pollScores(season,week,rankingMetrics(save,season,week)).sort(rankingOrder);const priorSnapshot=season.rankings.at(-1);const all=Object.fromEntries(raw.map(m=>[m.teamId,Math.round(m.score*1000)/1000]));const rows:RankingRow[]=raw.slice(0,25).map((item,index)=>({teamId:item.teamId,score:item.score,wins:item.wins,losses:item.losses,rank:index+1,previousRank:priorSnapshot?.rows.find(r=>r.teamId===item.teamId)?.rank??season.previousFinalRanking[item.teamId]??null}));return{week,rows,all};}
export function refreshSeason(save:CareerSave,season:CareerSeason,rankingWeek=season.week-1):CareerSeason{const standings=calculateStandings(save,season);const snapshot=calculateRankings(save,{...season,standings},rankingWeek);return{...season,standings,rankings:[...season.rankings.filter(r=>r.week!==snapshot.week),snapshot]};}

/** SimCFB: a finished game (box score + name -> id maps) into the season. The page runs the games: the user's on the
 *  simulation, the rest on the quick sim (src/season/worker.ts); see careerWeek.ts. */
export function recordGameBox(save:CareerSave,gameId:string,box:BoxScore,ids:SideIds):CareerSave{return commitCareerGameResult(save,gameId,box,ids).save;}
const postseasonGame=(save:CareerSave,week:number,homeTeamId:TeamId,awayTeamId:TeamId,gameType:NonNullable<SeasonGame['gameType']>,conferenceGame=false):SeasonGame=>({id:`${save.year}-${week}-${gameType.toLowerCase()}-${homeTeamId}-${awayTeamId}`,week,homeTeamId,awayTeamId,conferenceGame,protectedRivalry:false,seed:deriveSeed(save.careerSeed,save.year,week,homeTeamId,awayTeamId,gameType),gameType,result:null});
export function conferenceChampionshipGames(save:CareerSave):SeasonGame[]{const games:SeasonGame[]=[];for(const conference of ['SEC','Big Ten','ACC','Big 12'] as const){const rows=save.season.standings.filter(row=>save.programs[row.teamId]!.conference===conference);if(rows.length>=2)games.push(postseasonGame(save,15,rows[0]!.teamId,rows[1]!.teamId,'CONFERENCE_CHAMPIONSHIP',true));}return games;}
/**
 * THE TWELVE-TEAM PLAYOFF - the real College Football Playoff's format since the 2025 season (kept for 2026-27).
 *
 * SELECTION. In reality the five highest-ranked conference champions are in, plus the seven highest-ranked other
 * teams. This game's playoff programs are the Power Four and the independents (the Group of Five and FCS schools are
 * guests and cannot be selected), and four conferences crown a champion in championship week - so EVERY conference
 * champion the game has (four) is guaranteed a place, and the eight highest-ranked other teams join them.
 * SEEDING. Straight by the week-15 ranking, 1 to 12; the top four seeds are not kept for champions any more. A champion
 * that is in only because it won its conference is seeded where it is ranked (twelfth, in practice).
 * THE BRACKET. Seeds 1-4 have a first-round bye. First round (week 16) on the higher seed's campus: 12 at 5, 11 at 6,
 * 10 at 7, 9 at 8. Quarterfinals (week 17) at neutral bowl sites: 1 v 8/9, 2 v 7/10, 3 v 6/11, 4 v 5/12. Semifinals
 * (week 18, neutral): the 1/8/9 side against the 4/5/12 side, the 2/7/10 side against the 3/6/11 side. The national
 * championship (week 19, neutral).
 * Saves whose playoff already began as eight teams (quarterfinals in week 16, no `playoffField`) finish on that bracket.
 */
export const PLAYOFF_TEAMS=12;
export const PLAYOFF_BYES=4;
export const PLAYOFF_WEEKS={FIRST_ROUND:16,QUARTERFINAL:17,SEMIFINAL:18,CHAMPIONSHIP:19} as const;
/** The champions of championship week (week 15), conference by conference. */
export function conferenceChampions(save:CareerSave,season=save.season):TeamId[]{return season.schedule.filter(game=>game.gameType==='CONFERENCE_CHAMPIONSHIP'&&game.result).map(game=>game.result!.winnerId);}
/** The twelve teams, in seed order (index 0 = the 1 seed). */
export function selectPlayoffField(save:CareerSave,season=save.season):TeamId[]{const order=rankedTeamIds(save,season,15);const champions=conferenceChampions(save,season).filter(id=>order.includes(id));const atLarge=order.filter(id=>!champions.includes(id)).slice(0,Math.max(0,PLAYOFF_TEAMS-champions.length));const field=new Set([...champions,...atLarge]);return order.filter(id=>field.has(id));}
/** The bracket line a seed belongs to: the bye team (1-4) it would meet in the quarterfinals. 5 and 12 are on the 4 line. */
export const playoffLine=(seed:number):number=>seed<=PLAYOFF_BYES?seed:seed<=8?9-seed:seed-8;
const seededGame=(save:CareerSave,week:number,gameType:NonNullable<SeasonGame['gameType']>,a:{teamId:TeamId;seed:number},b:{teamId:TeamId;seed:number},neutral:boolean):SeasonGame=>{const[high,low]=a.seed<=b.seed?[a,b]:[b,a];return{...postseasonGame(save,week,high.teamId,low.teamId,gameType),homeSeed:high.seed,awaySeed:low.seed,...(neutral?{neutral:true}:{})};};
/** The first round, on the higher seed's campus, in bracket order (the 1 line, the 4 line, the 2 line, the 3 line). */
export function playoffFirstRoundGames(save:CareerSave,field:readonly TeamId[]):SeasonGame[]{return([[8,9],[5,12],[7,10],[6,11]] as const).map(([high,low])=>seededGame(save,PLAYOFF_WEEKS.FIRST_ROUND,'PLAYOFF_FIRST_ROUND',{teamId:field[high-1]!,seed:high},{teamId:field[low-1]!,seed:low},false));}
/** THE BOWLS (7 Oct): every team with six wins that is not in the playoff plays one, at a neutral site in the playoff's
 *  first week - the best against the best, not two from one conference, no rematch; a strong Group of Five team fills an odd
 *  place. The best bowls pay the most (postseason.ts). */
export const BOWL_NAMES=['Citrus Bowl','Alamo Bowl','Gator Bowl','Las Vegas Bowl','Holiday Bowl','Music City Bowl','Sun Bowl','Liberty Bowl','Texas Bowl','Pinstripe Bowl','Duke\'s Mayo Bowl','Military Bowl','Independence Bowl','Birmingham Bowl','Armed Forces Bowl','First Responder Bowl','Gasparilla Bowl','Fenway Bowl','Arizona Bowl','Guaranteed Rate Bowl','Hawaii Bowl','Camellia Bowl','Boca Raton Bowl','New Mexico Bowl','Frisco Bowl','Myrtle Beach Bowl','Cure Bowl','Bahamas Bowl'];
export function bowlGames(save:CareerSave,field:readonly TeamId[]):SeasonGame[]{
  const week=PLAYOFF_WEEKS.FIRST_ROUND,inField=new Set(field),order=rankedTeamIds(save,save.season,15);
  const winsOf=(id:TeamId)=>save.season.schedule.filter(g=>g.result&&g.result.winnerId===id).length;
  const met=(a:TeamId,b:TeamId)=>save.season.schedule.some(g=>(g.homeTeamId===a&&g.awayTeamId===b)||(g.homeTeamId===b&&g.awayTeamId===a));
  const pool=order.filter(id=>!inField.has(id)&&winsOf(id)>=6);const games:SeasonGame[]=[];
  while(pool.length>=2){const a=pool.shift()!;let j=pool.findIndex(b=>save.programs[b]!.conference!==save.programs[a]!.conference&&!met(a,b));if(j<0)j=pool.findIndex(b=>!met(a,b));if(j<0)j=0;const b=pool.splice(j,1)[0]!;games.push({...postseasonGame(save,week,a,b,'BOWL'),neutral:true});}
  // (round-2 tester 6: the last pairs fell back to a same-conference game or a rematch; swap partners with another pair)
  const ok=(a:TeamId,b:TeamId)=>save.programs[a]!.conference!==save.programs[b]!.conference&&!met(a,b);
  const pairs=games.map(g=>[g.homeTeamId,g.awayTeamId] as [TeamId,TeamId]);
  for(let i=0;i<pairs.length;i++){if(ok(pairs[i]![0],pairs[i]![1]))continue;for(let j=0;j<pairs.length;j++){if(j===i)continue;const [a,b]=pairs[i]!,[c,d]=pairs[j]!;if(ok(a,d)&&ok(c,b)){pairs[i]=[a,d];pairs[j]=[c,b];break;}if(ok(a,c)&&ok(b,d)){pairs[i]=[a,c];pairs[j]=[b,d];break;}}}
  games.length=0;for(const [a,b] of pairs)games.push({...postseasonGame(save,week,a,b,'BOWL'),neutral:true});
  if(pool.length===1){const a=pool[0]!;const strong=[...GUESTS.values()].filter(g=>g.subdivision!=='FCS'&&!met(a,g.id)).sort((x,y)=>guestPower(y.id)-guestPower(x.id)).slice(0,5);const guest=strong[deriveSeed(save.careerSeed,save.year,'bowl-filler')%Math.max(1,strong.length)];if(guest)games.push({...postseasonGame(save,week,a,guest.id,'BOWL'),neutral:true});}
  return games.slice(0,BOWL_NAMES.length).map((g,i)=>({...g,bowl:BOWL_NAMES[i]!,purse:bowlPurse(i)}));
}
/** The playoff's New Year's bowls: the quarterfinals and semifinals carry their names. */
const NEW_YEARS:Record<string,readonly string[]>={PLAYOFF_QUARTERFINAL:['Rose Bowl','Sugar Bowl','Orange Bowl','Cotton Bowl'],PLAYOFF_SEMIFINAL:['Fiesta Bowl','Peach Bowl']};
/** The next round of the twelve-team bracket, from the field and last week's winners. */
function nextPlayoffRound(save:CareerSave,week:number):SeasonGame[]{const field=save.season.playoffField!;const seedOf=(teamId:TeamId)=>field.indexOf(teamId)+1;const won=save.season.schedule.filter(game=>game.week===week-1&&game.result&&game.gameType!=='BOWL').map(game=>({teamId:game.result!.winnerId,seed:seedOf(game.result!.winnerId)}));const onLines=(lines:readonly number[])=>won.filter(team=>lines.includes(playoffLine(team.seed)));
  if(week===PLAYOFF_WEEKS.QUARTERFINAL)return[1,4,2,3].map((line,i)=>({...seededGame(save,week,'PLAYOFF_QUARTERFINAL',{teamId:field[line-1]!,seed:line},onLines([line])[0]!,true),bowl:NEW_YEARS.PLAYOFF_QUARTERFINAL![i]}));
  if(week===PLAYOFF_WEEKS.SEMIFINAL)return[[1,4],[2,3]].map((lines,i)=>{const[a,b]=onLines(lines);return{...seededGame(save,week,'PLAYOFF_SEMIFINAL',a!,b!,true),bowl:NEW_YEARS.PLAYOFF_SEMIFINAL![i]};});
  return[seededGame(save,week,'NATIONAL_CHAMPIONSHIP',won[0]!,won[1]!,true)];}
/** An old save's eight-team playoff (quarterfinals week 16, semifinals 17, the title 18), finished the way it began. */
function legacyEightTeamRound(save:CareerSave,week:number):SeasonGame[]{const won=save.season.schedule.filter(game=>game.week===week-1).map(game=>game.result?.winnerId).filter((id):id is TeamId=>id!==undefined);return week===17?[postseasonGame(save,17,won[0]!,won[1]!,'PLAYOFF_SEMIFINAL'),postseasonGame(save,17,won[2]!,won[3]!,'PLAYOFF_SEMIFINAL')]:[postseasonGame(save,18,won[0]!,won[1]!,'NATIONAL_CHAMPIONSHIP')];}
/** True for a season whose playoff began as the old eight-team field. */
export const isLegacyEightTeamPlayoff=(season:CareerSeason):boolean=>!season.playoffField&&season.schedule.some(game=>game.gameType==='PLAYOFF_QUARTERFINAL'&&game.week===16);
export const gamePhaseAllowed=(save:CareerSave):boolean=>save.phase==='REGULAR_SEASON'||save.phase==='CONFERENCE_CHAMPIONSHIPS'||save.phase==='PLAYOFF';
/**
 * A week of recruiting, run alongside a week of football.
 *
 * Recruiting is not a phase that happens once between seasons — offers are open
 * all year, and a class is built over months. Career owns the world clock, so
 * this is where a cycle belongs: the CPU proposes its offers through the narrow
 * `cpu/world/rosterAi` entry point, and Career's own `advanceRecruitingCycle`
 * decides what they bought.
 *
 * Before this existed, `createAiRecruitOffers` fired exactly once, on signing
 * day, after the user had spent an entire offseason as the only school in the
 * country making an offer.
 */
function runWeeklyRecruiting(save:CareerSave,week:number):CareerSave{
  return advanceRecruitingCycle(createAiRecruitOffers(save),`${save.year}-week-${week}`);
}

export function advanceCompletedWeek(save:CareerSave):CareerSave{const week=save.season.week;const scheduled=save.season.schedule.filter(game=>game.week===week);if(scheduled.some(game=>game.result===null))throw new Error('All scheduled games must be resolved before advancing the week');const played=scheduled.map(game=>[game.homeTeamId,game.awayTeamId] as const);const history=[...save.history.events,`${save.year} week ${week} completed.`];if(save.phase==='REGULAR_SEASON'&&week<REGULAR_SEASON_WEEKS){const season=refreshSeason(save,{...save.season,week:week+1},week);return runWeeklyRecruiting(advanceRegularPracticeWeek({...save,season,history:{...save.history,events:history}},played),week);}
  if(save.phase==='REGULAR_SEASON'&&week===14){const refreshed=refreshSeason(save,{...save.season,week},week);const base={...save,season:refreshed};return{...base,phase:'CONFERENCE_CHAMPIONSHIPS',season:{...refreshed,week:15,schedule:[...refreshed.schedule,...conferenceChampionshipGames(base)]},/* (7 Oct: championship week, the bowls and every playoff round get a practice week - game prep for the biggest games; it was marked done) */practice:{...save.practice,resolvedThisWeek:false},history:{...save.history,events:[...history,`${save.year} conference championship matchups set.`]}};}
  if(save.phase==='CONFERENCE_CHAMPIONSHIPS'){const refreshed=refreshSeason(save,{...save.season,week},week);const base={...save,season:refreshed};const field=selectPlayoffField(base);/* (the Heisman is voted now, after championship week - heisman.ts; his school gains a point of pull) */const vote=voteHeisman(base,week);const programs=vote?{...base.programs,[vote.winner.teamId]:{...base.programs[vote.winner.teamId]!,clout:Math.min(99,base.programs[vote.winner.teamId]!.clout+1)}}:base.programs;return{...base,programs,phase:'PLAYOFF',practice:{...save.practice,resolvedThisWeek:false},season:{...refreshed,week:PLAYOFF_WEEKS.FIRST_ROUND,playoffField:field,schedule:[...refreshed.schedule,...playoffFirstRoundGames(base,field),...bowlGames(base,field)]},history:{...save.history,heismans:vote?[...(save.history.heismans??[]),vote]:save.history.heismans,events:[...history,`${save.year} twelve-team playoff field selected.`,...(vote?[`${save.year} Heisman Trophy: ${vote.winner.position} ${vote.winner.name}, ${base.programs[vote.winner.teamId]!.sourceSchool}.`]:[])]}};}
  // (the title game ends the season: week 19 for the twelve-team bracket, week 18 for an old save's eight-team one)
  const titleGame=scheduled.find(game=>game.gameType==='NATIONAL_CHAMPIONSHIP');
  if(save.phase==='PLAYOFF'&&!titleGame){/* (the standings count the bowls and the playoff: round-2 tester 6, 46-53 programs' standings disagreed with their schedules) */save={...save,season:{...save.season,standings:calculateStandings(save,save.season)}};const nextWeek=week+1;const games=isLegacyEightTeamPlayoff(save.season)?legacyEightTeamRound(save,nextWeek):nextPlayoffRound(save,nextWeek);return{...save,practice:{...save.practice,resolvedThisWeek:false},season:{...save.season,week:nextWeek,schedule:[...save.season.schedule,...games]},history:{...save.history,events:history}};}
  if(save.phase==='PLAYOFF'&&titleGame){const title=titleGame;const fin=finalPollSnapshot(save,title.week);save={...save,season:{...save.season,standings:calculateStandings(save,save.season),rankings:[...save.season.rankings.filter(r=>r.week!==fin.week),fin]}};const champion=title.result!.winnerId;const runnerUp=title.homeTeamId===champion?title.awayTeamId:title.homeTeamId;const score=`${Math.max(title.result!.homeScore,title.result!.awayScore)}-${Math.min(title.result!.homeScore,title.result!.awayScore)}`;return runCoachingCarousel({...save,phase:'SCHEDULE_SELECTION',history:{...save.history,events:[...history,`${save.year} national champion: ${save.programs[champion]!.sourceSchool}.`],champions:[...save.history.champions,{year:save.year,teamId:champion,runnerUpTeamId:runnerUp,score}]}});}
  throw new Error('Career phase cannot advance a game week');}


export function validateSeason(save:CareerSave,season=save.season):void{const regular=season.schedule.filter(game=>!game.gameType||game.gameType==='REGULAR');const gamesByTeam=new Map<string,SeasonGame[]>();for(const game of regular){if(game.homeTeamId===game.awayTeamId)throw new Error('Self game');for(const id of [game.homeTeamId,game.awayTeamId])gamesByTeam.set(id,[...(gamesByTeam.get(id)??[]),game]);}for(const [id,games] of gamesByTeam){if(new Set(games.map(g=>g.week)).size!==games.length)throw new Error(`${id} plays twice in a week`);}for(const program of Object.values(save.programs)){const games=gamesByTeam.get(program.id)??[];if(games.length!==12)throw new Error(`${program.id} has ${games.length} games`);if(new Set(games.map(g=>g.homeTeamId===program.id?g.awayTeamId:g.homeTeamId)).size!==12)throw new Error(`${program.id} repeats an opponent`);}}
