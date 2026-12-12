import type { CareerPlayer } from './types';
import { eventRng } from './rng';

export interface RetentionAssessment { readonly probability:number;readonly reasons:readonly string[] }
type RetentionPlayer=Pick<CareerPlayer,'salary'|'marketValue'|'position'|'depthIndex'>&Partial<Pick<CareerPlayer,'overall'|'class'>>;
// THE PORTAL'S SIZE (6 Oct, the user: "this game is all about roster management... if anything we want a bigger portal
// than real life"). Real Power Four programs lose about 25 players a year to it and take about 25 (247Sports, 2026:
// 1,238 transfers into its top 50 programs, 7 five-stars, 217 four-stars). Who goes is mostly who is not playing: a
// player's place at his position against its starters - a starter about 1 in 20, the rotation behind him about 1 in 6,
// the backups about 3 in 10, the deep end 4 in 10 - and on top of that an NIL below his market, a program with little
// pull, and a young star's wider market. (It was about 7 a program, and buried players only.)
const STARTERS:Readonly<Record<string,number>>={QB:1,RB:1,FB:1,WR:3,TE:1,OT:2,OG:2,C:1,DT:2,EDGE:2,LB:3,CB:3,S:2,K:1,P:1,LS:1};
export function retentionAssessment(player:RetentionPlayer,magnetism:number):RetentionAssessment{
  const ratio=player.marketValue<=0?1:player.salary/player.marketValue;
  const underpay=Math.max(0,Math.min(1,1-ratio));
  const n=STARTERS[player.position]??1,d=player.depthIndex;
  const role=d<n?'starter':d<n*2?'rotation':d<n*3?'backup':'deep';
  // (+0.3 across the board, 6 Oct: about 25 a program a year moves, a little above a real portal, as the user asked)
  let logit=({starter:-2.65,rotation:-1.3,backup:-.55,deep:0} as const)[role]+underpay*4.4+(75-magnetism)*.018;
  if(player.class==='FR')logit-=.4;
  // (the good ones go too: a starter good enough to start anywhere at a program with little pull, a rotation player
  // good enough to start elsewhere - where most of a real portal's four-stars come from)
  const ovr=player.overall??0;
  if(role==='starter'&&ovr>=84)logit+=Math.max(0,(82-magnetism)*.05);
  // (good players behind a starter, and starters paid under their market, are most of a real portal's four-stars)
  if(role!=='starter'&&ovr>=80)logit+=ovr>=82?1.2:.9;
  if(role==='starter'&&ovr>=82&&underpay>.1)logit+=.6;
  // (a starter paid well under his market renegotiates or tests the portal, however much he likes the place)
  if(role==='starter'&&underpay>.2)logit+=.6;
  if((player.overall??0)>=88&&player.class!=='SR')logit+=.38;
  // (paying over his market keeps him, more the more it is - 6 Oct, the user: "maybe I want him to stay, I'm willing to pay
  // for it": a fifth over his value about halves the odds he goes, half again over cuts them to a fifth, double to a tenth)
  if(ratio>1)logit-=3.3*Math.log2(Math.min(2.5,ratio));
  const probability=Math.max(.015,Math.min(.82,1/(1+Math.exp(-logit))));
  const reasons:string[]=[];
  if(underpay>.25)reasons.push('NIL is well below market');else if(underpay>.08)reasons.push('NIL is below market');
  if(role==='deep')reasons.push('buried on the depth chart');else if(role==='backup')reasons.push('limited path to playing time');else if(role==='rotation')reasons.push('wants to start');
  if(magnetism<55)reasons.push('program situation is unstable');
  if((player.overall??0)>=88&&player.class!=='SR')reasons.push('strong transfer opportunities');
  if(reasons.length===0)reasons.push('reasonably satisfied');
  return{probability,reasons};
}
export function portalProbability(player:RetentionPlayer,magnetism:number):number{return retentionAssessment(player,magnetism).probability;}
export function requestedSalary(player:CareerPlayer,seed:number,year:number):number{const rng=eventRng(seed,year,player.id,'salary-ask');const premium=player.overall>=88&&['FR','SO'].includes(player.class)?.05:0;return Math.round(player.marketValue*(.95+rng.next()*.15+premium)/5_000)*5_000;}
export function entersPortal(player:CareerPlayer,magnetism:number,seed:number,year:number):boolean{return eventRng(seed,year,player.id,'retention').chance(portalProbability(player,magnetism));}
