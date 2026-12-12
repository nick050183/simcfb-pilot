import type { CoachRatings, SourcePlayerRatings } from './data/programTypes';
import { chooseSoftmax, type ScoredDecision } from './shared/decision/engine';
import type { CareerPlayer, PracticeAction } from './types';
import { eventRng } from './rng';
import { POSITION_PHYSICAL, POSITION_SKILLS } from './ratings';

export type TrajectoryOutcome='COLLAPSE'|'REGRESS'|'SMALL_REGRESS'|'FLAT'|'SMALL_STEP'|'GOOD_STEP'|'BREAKTHROUGH'|'EXPLOSION';
export interface DevelopmentContext { readonly stars:number;readonly playerClass:CareerPlayer['class'];readonly coachQuality:number;readonly attention:number;readonly currentOutlook:number;readonly recentQuality:number }
const CLASS={FR:1,SO:.90,JR:.75,SR:.55} as const;
const OUTCOMES:readonly TrajectoryOutcome[]=['COLLAPSE','REGRESS','SMALL_REGRESS','FLAT','SMALL_STEP','GOOD_STEP','BREAKTHROUGH','EXPLOSION'];
const BASE:Readonly<Record<TrajectoryOutcome,number>>={COLLAPSE:-3.0,REGRESS:-2.0,SMALL_REGRESS:.2,FLAT:2.5,SMALL_STEP:1.8,GOOD_STEP:-.5,BREAKTHROUGH:-4.2,EXPLOSION:-7.3};
const POSITIVE:Readonly<Record<TrajectoryOutcome,number>>={COLLAPSE:-1.25,REGRESS:-.8,SMALL_REGRESS:-.35,FLAT:0,SMALL_STEP:.4,GOOD_STEP:.8,BREAKTHROUGH:1.05,EXPLOSION:1.2};

export function initialDevelopmentOutlook(stars:number,seed:number):number{
  const bands:Readonly<Record<number,readonly[number,number]>>={5:[82,96],4:[72,91],3:[60,84],2:[48,75],1:[38,68],0:[38,68]};const [low,high]=bands[stars]??bands[0]!;const rng=eventRng(seed,'development-prior');
  const weighted=(rng.next()+rng.next()+rng.next())/3;return Math.max(1,Math.min(99,Math.round(low+(high-low)*weighted)));
}
export function trajectoryOutcomeScores(context:DevelopmentContext):readonly ScoredDecision<TrajectoryOutcome>[]{
  const quality=(context.coachQuality-60)/18+(context.attention-1)*.28+(context.stars-3)*.15+(CLASS[context.playerClass]-.75)*1.4+(context.recentQuality/20)+(context.currentOutlook-65)/90;
  return OUTCOMES.map(action=>({action,baseScore:BASE[action],finalScore:BASE[action]+quality*POSITIVE[action],reasons:[{ruleId:'development-context',delta:quality*POSITIVE[action],reason:'pedigree, coaching, attention, age, recent work, and current trajectory'}]}));
}
function outcomeDelta(outcome:TrajectoryOutcome,rng:ReturnType<typeof eventRng>):number{const range:Readonly<Record<TrajectoryOutcome,readonly[number,number]>>={COLLAPSE:[-18,-10],REGRESS:[-8,-4],SMALL_REGRESS:[-3,-1],FLAT:[-.4,.4],SMALL_STEP:[1,3],GOOD_STEP:[3,6],BREAKTHROUGH:[6,10],EXPLOSION:[10,18]};const [low,high]=range[outcome];return rng.range(low,high);}
const MID:Readonly<Record<TrajectoryOutcome,number>>={COLLAPSE:-14,REGRESS:-6,SMALL_REGRESS:-2,FLAT:0,SMALL_STEP:2,GOOD_STEP:4.5,BREAKTHROUGH:8,EXPLOSION:14};
function expectedDelta(scores:readonly ScoredDecision<TrajectoryOutcome>[]):number{const max=Math.max(...scores.map(x=>x.finalScore));let w=0,e=0;for(const x of scores){const k=Math.exp(x.finalScore-max);w+=k;e+=k*MID[x.action];}return e/w;}
/** The outlook a player of these stars has on average (initialDevelopmentOutlook's bands). */
const OUTLOOK_LEVEL=(stars:number)=>({5:89,4:81,3:72,2:62,1:53,0:53} as Record<number,number>)[stars]??53;
export function attentionMultiplier(index:number):number{return [1,.85,.70,.58,.48][index]??Math.max(.2,.48*Math.pow(.82,index-4));}
// A PLAYER'S CEILING (6 Oct, the user: "a much smaller amount of talented players after 5 years - we don't want that"):
// growth slows as a rating nears what this player can become (his outlook: a typical 5-star about 93, a 4-star 89, a 3-star
// 83, a 2-star 77, each by his own outlook), not as it nears one wall for everybody. It used to slow toward 100 for all alike, steeply
// enough that the 90s were a wall: everyone grew into the 80s, stars stalled at 90, the league converged (85 players
// 90+ at the start, about 30 six years on).
export const ceilingOf=(outlook:number)=>Math.min(99,40+outlook*.6);
export function ratingDiminishingReturn(rating:number,ceiling=86):number{return Math.max(.03,Math.pow(Math.max(0,ceiling+3-rating)/25,1.2));}

export interface ExposureResult { readonly player:CareerPlayer;readonly outcome:TrajectoryOutcome;readonly impulses:Readonly<Partial<Record<keyof SourcePlayerRatings,number>>> }
export function applyPracticeExposure(player:CareerPlayer,action:PracticeAction,coach:CoachRatings,coachQuality:number,stackIndex:number,seedParts:readonly(string|number)[]):ExposureResult{
  const rng=eventRng(...seedParts,player.id,'trajectory');const context:DevelopmentContext={stars:player.recruitingStars,playerClass:player.class,coachQuality,attention:stackIndex+1,currentOutlook:player.developmentOutlook,recentQuality:player.developmentMomentum};
  const scores=trajectoryOutcomeScores(context);const outcome=chooseSoftmax(scores,1,rng);const delta=outcomeDelta(outcome,rng);
  // THE OUTLOOK HOLDS ITS LEVEL (6 Oct): a week's event moves it by its surprise (the event against what this player
  // expects), a fifth as much as it moved before, and it leans back toward his stars' level. Every event used to add in
  // full and the events lean positive, so every outlook ran to 99 within a few years (walk-ons included): the potential
  // on the screens stopped meaning anything, and once growth followed the ceiling, everyone became a star.
  const outlook=Math.max(1,Math.min(99,player.developmentOutlook+(delta-expectedDelta(scores))*.2-(player.developmentOutlook-(player.archetype?.startsWith('Generational')?99:Math.min(97,OUTLOOK_LEVEL(player.recruitingStars)+(coachQuality-65)*.35)))*.003));/* (a staff that develops well raises where his potential settles: +10 at 95, -7 at 45 - 7 Oct) */
  const eventImpulse=outcome==='EXPLOSION'?2.1:outcome==='BREAKTHROUGH'?1.6:outcome==='GOOD_STEP'?1.2:outcome==='COLLAPSE'?.55:outcome==='REGRESS'?.72:1;
  const keys=action.kind==='AWARENESS'?(['AWR'] as const):action.kind==='SKILL'||action.kind==='ABILITY'?POSITION_SKILLS[player.position]:action.kind==='PHYSICAL'?POSITION_PHYSICAL[player.position]:[];
  // Normalized development points: 1.00 realizes one rating point. Physical is
  // slower than football skill, but a heavily funded week must be visible.
  // ratingDiminishingReturn: the nearer his ceiling, the harder the next point.
  const base=action.kind==='PHYSICAL'?.16:action.kind==='AWARENESS'?.20:.24;const coaching=.55+coachQuality/100*.9;const trajectory=.45+outlook/99;const age=CLASS[player.class];const stack=attentionMultiplier(stackIndex);const progress={...player.trainingProgress};const impulses:Partial<Record<keyof SourcePlayerRatings,number>>={};
  const regression=outcome==='COLLAPSE'?-1:outcome==='REGRESS'?-.55:outcome==='SMALL_REGRESS'?-.18:1;
  const ceiling=ceilingOf(outlook);for(const key of keys){const impulse=base*coaching*trajectory*age*stack*eventImpulse*ratingDiminishingReturn(player.ratings[key],ceiling)*regression;progress[key]=(progress[key]??0)+impulse;impulses[key]=impulse;}
  const momentum=Math.max(-20,Math.min(20,player.developmentMomentum*.72+delta*.28));const premium=Math.max(.95,Math.min(1.15,1+momentum/140+(outcome==='EXPLOSION'?.035:outcome==='BREAKTHROUGH'?.02:0)));
  void coach;return{player:{...player,developmentOutlook:outlook,trainingProgress:progress,developmentMomentum:momentum,trajectoryMarketPremium:premium},outcome,impulses};
}

/** Kept as an explicit guard for older imports: annual progression no longer exists. */
export function developPlayer():never{throw new Error('Permanent player development is resolved only through weekly practice');}
