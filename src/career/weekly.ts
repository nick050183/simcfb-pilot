// THE WEEKLY PLAN (SimCFB, 5 Oct; replaces the August career's fifteen practice tokens). Two decisions a week:
// 1. How the staff splits its week: GAME PREP / DEVELOPMENT / RECRUITING (percentages; in the offseason there is no
//    game, so it is development against recruiting).
//    - Game prep sets how much this week's game plan counts (its intensity).
//    - Development: every player grows every week anyway (his hidden outlook, his class, his coordinator, the time of
//      year, starters from playing); the development share speeds it up for the whole roster.
//    - Recruiting is the week's recruiting effort, spread over everyone on the board (a long board, thin attention).
// 2. The GAME PLAN: 21 focus points over the seven units the simulation plays (QB, RB, receivers, O-line, D-line,
//    linebackers, secondary). Three each is even and changes nothing; a unit with more plays better this week, a unit
//    with fewer plays worse (engine.js opts.prep). It lasts one game.
// Every program plans its week the same way: the CPU staffs choose their own splits and game plans (aiWeeklyPlan),
// some evenly, some leaning on a unit, a few going all in on one.
import { applyPracticeExposure } from './development';
import { calculateOverall } from './ratings';
import { eventRng } from './rng';
import { marketIndexOf, playerMarketValue } from './marketValue';
import { evaluateRecruitInterest } from './recruiting';
import { GUESTS } from './guests';
import { nextOpponent, sideForPosition, MAX_WEEKLY_RATING_GAINS_PER_PLAYER, PRACTICE_PHASE_WEEKS } from './practice';
import { simTeam } from './simTeams';
import type { SourcePlayerRatings, SourcePosition } from './data/programTypes';
import type { CareerPlayer, CareerSave, PlayerPracticeChange, PracticeAction, PracticePhase, PracticeWeekResult, CareerProgramState } from './types';

export type Unit = 'qb' | 'rb' | 'wr' | 'ol' | 'dl' | 'lb' | 'db';
export const UNITS: readonly Unit[] = ['qb', 'rb', 'wr', 'ol', 'dl', 'lb', 'db'];
export const UNIT_NAME: Record<Unit, string> = { qb: 'Quarterback', rb: 'Running backs', wr: 'Receivers and TEs', ol: 'Offensive line', dl: 'Defensive line', lb: 'Linebackers', db: 'Secondary' };
export const FOCUS_TOTAL = 21, FOCUS_MAX = 9;
/** What the week's focus is worth in rating points at intensity 1, as the engine plays it (engine.js FOCUS_UP, FOCUS_DOWN,
 *  FOCUS_EXP): points above three count FOCUS_UP each with diminishing returns, points below cost FOCUS_DOWN each.
 *  (9 Oct, the owner: "more prep never makes a unit worse" - the intensity (game prep, the head coach) grows only the gains;
 *  the cost of a point below three is flat.) */
export const FOCUS_UP = 2.0, FOCUS_DOWN = 0.55, FOCUS_EXP = 0.7, FOCUS_K = FOCUS_DOWN;
export interface WeekSplit { game: number; dev: number; rec: number }
export interface GamePlan { focus: Record<Unit, number>; intensity: number }
export interface WeeklyPlan { split: WeekSplit; focus: Record<Unit, number>; splitPreset?: string; focusPreset?: string; customSplit?: WeekSplit; customFocus?: Record<Unit, number>; why?: string }

export const EVEN: Record<Unit, number> = { qb: 3, rb: 3, wr: 3, ol: 3, dl: 3, lb: 3, db: 3 };
export const FOCUS_PRESETS: Record<string, { name: string; focus: Record<Unit, number> }> = {
  EVEN: { name: 'Balanced', focus: EVEN },
  RUN: { name: 'Run the ball', focus: { qb: 2, rb: 5, wr: 2, ol: 6, dl: 2, lb: 2, db: 2 } },
  PASS: { name: 'Throw it', focus: { qb: 5, rb: 2, wr: 5, ol: 3, dl: 2, lb: 2, db: 2 } },
  STOP_RUN: { name: 'Stop the run', focus: { qb: 2, rb: 2, wr: 2, ol: 3, dl: 6, lb: 4, db: 2 } },
  STOP_PASS: { name: 'Stop the pass', focus: { qb: 2, rb: 2, wr: 2, ol: 3, dl: 4, lb: 2, db: 6 } },
};
export const SPLIT_PRESETS: Record<string, { name: string; season: WeekSplit; offseason: WeekSplit }> = {
  BALANCED: { name: 'Balanced', season: { game: 40, dev: 35, rec: 25 }, offseason: { game: 0, dev: 70, rec: 30 } },
  WIN_NOW: { name: 'Win this week', season: { game: 65, dev: 20, rec: 15 }, offseason: { game: 0, dev: 85, rec: 15 } },
  // (9 Oct, the owner: "Steve Spurrier isn't going to be recruiting when the next game is UF vs FSU and it's #1 vs #2" - the whole
  // week on this game: the focus counts 1.6x. No game in the offseason, so there it is the Win-this-week split.)
  ALL_IN: { name: 'All in', season: { game: 100, dev: 0, rec: 0 }, offseason: { game: 0, dev: 85, rec: 15 } },
  BUILD: { name: 'Build the team', season: { game: 20, dev: 60, rec: 20 }, offseason: { game: 0, dev: 85, rec: 15 } },
  RECRUIT: { name: 'Recruiting push', season: { game: 25, dev: 25, rec: 50 }, offseason: { game: 0, dev: 45, rec: 55 } },
};
export const inSeason = (phase: PracticePhase) => phase === 'REGULAR_SEASON';
/** A team has a game this week (in season; on a bye week it does not). */
export const gameWeek = (save: CareerSave, teamId: string) => inSeason(save.practice.phase) && !!save.season?.schedule.some((g) => g.week === save.season.week && !g.result && (g.homeTeamId === teamId || g.awayTeamId === teamId));
/** A bye week: no game to prepare for, so the game-prep time goes to development (the plan itself is kept for next week). */
export const byeSplit = (s: WeekSplit): WeekSplit => ({ game: 0, dev: s.dev + s.game, rec: s.rec });
export const defaultPlan = (phase: PracticePhase): WeeklyPlan => ({ split: { ...(inSeason(phase) ? SPLIT_PRESETS.BALANCED.season : SPLIT_PRESETS.BALANCED.offseason) }, focus: { ...EVEN }, splitPreset: 'BALANCED', focusPreset: 'EVEN' });
/** How much the game plan counts: more of the week on game prep, bigger swings (0.6 at none, 1 at 40%, 1.3 at 70%). */
/** A STARVED UNIT PAYS (7 Oct, testers 1 and 2): 0 points in four units cost each only 1.65 rating points, so one plan (QB 9,
 *  OL 6, WR 6, the rest 0) beat every other anywhere - a bottom-three program won 10 a year with it. Points below the even 3
 *  count twice as far below it: the lopsided plan's edge over an even one fell from +6.3 to +2.6 points (a balanced plan +2.0;
 *  tools/play/planfx.ts). The engine's FOCUS_DOWN is unchanged. */
export const PLAN_DOWN_K = 2;
export const effectivePlanPoints = (v: number): number => (v < 3 ? 3 - (3 - v) * PLAN_DOWN_K : v);
/** DEVELOPMENT, ONE NUMBER A SIDE (7 Oct, the owner: "it's a combo of the two" - Urban Meyer struggled without Dan Mullen):
 *  the head coach's and that side's coordinator's developer ratings, averaged (an empty seat counts 45). It sets how fast
 *  the side's players grow and leans their potential up or down (development.ts). The head coach's ratings did nothing. */
export const sideDevelopment = (staff: CareerProgramState['staff'], side: 'offense' | 'defense'): number => {
  const key = side === 'offense' ? 'offenseDeveloper' : 'defenseDeveloper', coord = side === 'offense' ? staff.OC : staff.DC;
  return Math.round(((staff.HC?.ratings[key] ?? 45) + (coord?.ratings[key] ?? 45)) / 2);
};
export const intensityOf = (split: WeekSplit) => Math.round((0.6 + split.game / 100) * 100) / 100;
/** THE HEAD COACH PREPARES THE TEAM (7 Oct, the owner: "the motivator rating should be how well he prepares the team - a
 *  major multiplier on the practice points; an elite motivator can put all his points in the O-line and have a pedestrian
 *  line play lights out"). His motivator scales what the week's game plan is worth: x0.6 at 30, x1.0 at 58, x1.8 at 90, x2.0
 *  at 99 (an empty seat prepares like a 45). Measured (tools/play/motivatorfx.ts, a QB 9 / OL 6 / WR 6 plan on the quick
 *  sim): about +4.5 points a game for an elite motivator over an average one, +6.5 over a poor one. It was 45% of a head
 *  coach's price and did nothing. */
export const motivatorMultiplier = (motivator: number | undefined): number => { const m = Math.max(30, Math.min(99, motivator ?? 45)); return Math.round((m <= 58 ? .6 + (m - 30) / 28 * .4 : 1 + (m - 58) / 41) * 100) / 100; };
export const focusEffect = (points: number, intensity: number) => { const d = points - 3; return Math.round((d > 0 ? FOCUS_UP * Math.pow(d, FOCUS_EXP) * intensity : d * FOCUS_DOWN) * 10) / 10; };
export function validatePlan(plan: WeeklyPlan): string | null {
  const s = plan.split;
  if ([s.game, s.dev, s.rec].some((v) => !Number.isFinite(v) || v < 0) || Math.round(s.game + s.dev + s.rec) !== 100) return 'The week has to add up to 100%.';
  const f = UNITS.map((u) => plan.focus[u] ?? 0);
  if (f.some((v) => !Number.isInteger(v) || v < 0 || v > FOCUS_MAX)) return `Each unit takes 0 to ${FOCUS_MAX} focus points.`;
  if (f.reduce((a, b) => a + b, 0) > FOCUS_TOTAL) return `The game plan has ${FOCUS_TOTAL} points to spend.`;   // (fewer is allowed: points held back are points not spent)
  return null;
}

// ------------------------------------------------------------------ the CPU staffs' plans (and the user's, on auto)
// HOW MUCH THIS GAME MATTERS (6 Oct, the user: "they focus more on game during big games, more on recruiting when the
// game doesn't matter, or the season is lost"). 0 (a lost season's cupcake) to about 1.5 (a contender's late rivalry
// with a top-10 team): the opponent (FCS, Group of Five, Power Four, ranked, top 10), a rivalry, a conference game, and
// what is still to play for (two losses or fewer: a contender, more so late; five or more: the season is over).
export function gameStakes(save: CareerSave, teamId: string): { stakes: number; why: string; lost: boolean; biggest: boolean } {
  const week = save.season.week, g = save.season.schedule.find((x) => x.week === week && !x.result && (x.homeTeamId === teamId || x.awayTeamId === teamId));
  let losses = 0, wins = 0;
  for (const x of save.season.schedule) if (x.result && (x.homeTeamId === teamId || x.awayTeamId === teamId)) { if (x.result.winnerId === teamId) wins++; else losses++; }
  const lost = losses >= 5;
  if (!g) return { stakes: 0, why: 'no game this week', lost, biggest: false };
  const opp = g.homeTeamId === teamId ? g.awayTeamId : g.homeTeamId;
  const rows = save.season.rankings[save.season.rankings.length - 1]?.rows ?? [], rank = rows.find((r) => r.teamId === opp)?.rank ?? 99;
  const guest = GUESTS.get(opp), oppName = save.programs[opp]?.sourceSchool ?? guest?.sourceSchool ?? opp;
  let stakes = guest ? (guest.subdivision === 'FCS' ? 0.1 : 0.3) : rank <= 10 ? 1.0 : rank <= 25 ? 0.8 : 0.55;
  if (g.protectedRivalry) stakes += 0.3;
  if (g.conferenceGame) stakes += 0.1;
  if (losses <= 2 && wins + losses >= 4 && week >= 9) stakes *= 1.2;          // (a contender, late)
  if (lost) stakes *= 0.45;
  const label = guest ? `${oppName} (${guest.subdivision === 'FCS' ? 'FCS' : 'Group of Five'})` : `${rank <= 25 ? `#${rank} ` : ''}${oppName}`;
  // THE BIGGEST GAMES (9 Oct, the owner: for a title game, a playoff, #1 vs #2, a rivalry with a ranked team, a staff puts the
  // whole week on it): a conference championship, a playoff or bowl game, two top-10 teams, or a rivalry that is a big game anyway.
  const mine = rows.find((r) => r.teamId === teamId)?.rank ?? 99, type = g.gameType ?? 'REGULAR';
  const title = type === 'CONFERENCE_CHAMPIONSHIP' ? ', the conference title game' : type === 'BOWL' ? ', a bowl game' : type !== 'REGULAR' ? ', the playoff' : '';
  const biggest = !lost && !guest && (!!title || (rank <= 10 && mine <= 10) || (!!g.protectedRivalry && stakes >= 0.95));
  if (biggest) stakes = Math.max(stakes, 1.0);
  const why = lost ? `the season is gone (${wins}-${losses}): building and recruiting` : stakes >= 0.95 ? `a big game: ${label}${g.protectedRivalry ? ', a rivalry' : ''}${title}${!title && rank <= 10 && mine <= 10 ? ', top ten against top ten' : ''}` : stakes < 0.45 ? `a game it should win: ${label}` : `a normal week: ${label}`;
  return { stakes, why, lost, biggest };
}
export function aiWeeklyPlan(save: CareerSave, teamId: string): WeeklyPlan {
  const phase = save.practice.phase, rng = eventRng(save.careerSeed, save.year, phase, save.practice.week, teamId, 'weekly-plan');
  const roll = rng.next();
  // the split for the stakes: big games are won in the film room, cupcakes and lost seasons go to the future
  const st = inSeason(phase) ? gameStakes(save, teamId) : null;
  const odds: [string, number][] = !st || st.why === 'no game this week' ? [['BALANCED', 0.5], ['BUILD', 0.3], ['RECRUIT', 0.2]]
    : st.lost ? [['RECRUIT', 0.45], ['BUILD', 0.4], ['BALANCED', 0.15]]
      // (9 Oct: a big game is won in the film room - most staffs put the whole week on it, the rest most of it; the biggest of
      // all, every staff)
      : st.biggest ? [['ALL_IN', 1]]
        : st.stakes >= 0.95 ? [['ALL_IN', 0.7], ['WIN_NOW', 0.3]]
        : st.stakes < 0.45 ? [['RECRUIT', 0.4], ['BUILD', 0.35], ['BALANCED', 0.25]]
          : [['BALANCED', 0.6], ['WIN_NOW', 0.2], ['BUILD', 0.1], ['RECRUIT', 0.1]];
  let acc = 0, preset = odds[odds.length - 1]![0];
  for (const [k, w] of odds) { acc += w; if (roll < acc) { preset = k; break; } }
  const base = inSeason(phase) ? SPLIT_PRESETS[preset].season : SPLIT_PRESETS[preset].offseason;
  const jig = preset === 'ALL_IN' ? (rng.next(), 0) : Math.round((rng.next() - 0.5) * 10);   // (all in is all in: no jitter, and the same random stream)
  let split = inSeason(phase) ? { game: base.game + jig, dev: base.dev - jig, rec: base.rec } : { game: 0, dev: base.dev + jig, rec: base.rec - jig };
  const playing = gameWeek(save, teamId);
  if (inSeason(phase) && !playing) split = byeSplit(split);
  let focus = { ...EVEN };
  const opp = playing ? nextOpponent(save, teamId) : null;
  if (opp) {
    // THE STAFF'S FOCUS (6 Oct): the points go where the game is decided - the matchups that are close, the passing ones
    // weighted more (passing decides more games) - and come off the ones already won or already lost. Every phase is a
    // unit-weighted edge as the game plays it (quick.js edgeOf), ours against theirs.
    const us = simTeam(save, teamId).team.ratings as Record<string, number>, them = simTeam(save, opp).team.ratings as Record<string, number>;
    const phases: { edge: number; w: number; units: [Unit, number][] }[] = [
      { edge: (us.rb! + 2 * us.ol!) / 3 - (2 * them.dl! + them.lb!) / 3, w: 1.0, units: [['rb', 1 / 3], ['ol', 2 / 3]] },
      { edge: (2 * us.qb! + us.wr! + us.ol!) / 4 - (2 * them.db! + them.dl! + them.lb!) / 4, w: 1.3, units: [['qb', 0.5], ['wr', 0.25], ['ol', 0.25]] },
      { edge: (2 * us.dl! + us.lb!) / 3 - (them.rb! + 2 * them.ol!) / 3, w: 1.0, units: [['dl', 2 / 3], ['lb', 1 / 3]] },
      { edge: (2 * us.db! + us.dl! + us.lb!) / 4 - (2 * them.qb! + them.wr! + them.ol!) / 4, w: 1.3, units: [['db', 0.5], ['dl', 0.25], ['lb', 0.25]] },
    ];
    // (a close matchup - between a little behind and a little ahead - is where points win it)
    const need = (e: number) => Math.max(0.08, 1 - Math.abs(e + 1) / 12);
    const score: Record<Unit, number> = { qb: 0, rb: 0, wr: 0, ol: 0, dl: 0, lb: 0, db: 0 };
    for (const p of phases) for (const [u, share] of p.units) score[u] += p.w * need(p.edge) * share * (0.85 + rng.next() * 0.3);
    const sum = UNITS.reduce((a, u) => a + score[u], 0) || 1;
    // (how far a staff goes with it: most commit, some hedge back toward three each)
    const commitK = 0.55 + rng.next() * 0.45;
    const want = Object.fromEntries(UNITS.map((u) => [u, 3 + (FOCUS_TOTAL * score[u] / sum - 3) * commitK])) as Record<Unit, number>;
    focus = Object.fromEntries(UNITS.map((u) => [u, Math.max(0, Math.min(FOCUS_MAX, Math.round(want[u])))])) as Record<Unit, number>;
    // (round to exactly the points there are: add to the most wanted, take from the least)
    let diff = FOCUS_TOTAL - UNITS.reduce((a, u) => a + focus[u], 0);
    while (diff !== 0) {
      const order = UNITS.slice().sort((x, y) => (want[y] - focus[y]) - (want[x] - focus[x]));
      const u = diff > 0 ? order.find((x) => focus[x] < FOCUS_MAX) : order.reverse().find((x) => focus[x] > 0);
      if (!u) break;
      focus[u] += diff > 0 ? 1 : -1; diff += diff > 0 ? -1 : 1;
    }
    if (validatePlan({ split, focus })) focus = { ...EVEN };
  }
  return { split, focus, splitPreset: preset, focusPreset: 'AI', why: st ? (playing ? (preset === 'ALL_IN' ? `${st.why} - all in on game prep` : st.why) : 'a bye week: development and recruiting') : 'the offseason: development and recruiting' };
}

// ------------------------------------------------------------------ one week for one program
const UNIT_OF: Partial<Record<SourcePosition, Unit>> = { QB: 'qb', RB: 'rb', FB: 'rb', WR: 'wr', TE: 'wr', OT: 'ol', OG: 'ol', C: 'ol', DT: 'dl', EDGE: 'dl', LB: 'lb', CB: 'db', S: 'db' };
const STARTERS: Partial<Record<SourcePosition, number>> = { QB: 1, RB: 1, FB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, DT: 2, EDGE: 2, LB: 3, CB: 3, S: 2, K: 1, P: 1, LS: 1 };
/** Development points a week realise, before the share and the season: tuned so a balanced year grows a freshman ~8. */
const GROWTH = 1.15;
const KINDS: PracticeAction['kind'][] = ['ABILITY', 'AWARENESS', 'PHYSICAL'];

/** players: the week's one working copy of the players (runWeek's), written into - each program changes only its own. */
function resolveWeek(save: CareerSave, teamId: string, plan: WeeklyPlan, players: CareerSave['players'] = { ...save.players }): { save: CareerSave; result: PracticeWeekResult } {
  const program = save.programs[teamId]!, phase = save.practice.phase, week = save.practice.week;
  const playing = gameWeek(save, teamId), split = inSeason(phase) && !playing ? byeSplit(plan.split) : plan.split;
  const dev = split.dev / 100, rec = split.rec / 100;
  // how much a week grows players: the time of year, the development share
  const season = inSeason(phase) ? 0.9 : 1;
  const share = 0.45 + 1.1 * dev;
  // who starts (they also grow from game snaps in the season)
  const starters = new Set<string>();
  const byPos = new Map<SourcePosition, CareerPlayer[]>();
  for (const id of program.roster) { const p = players[id]!; if (!byPos.has(p.position)) byPos.set(p.position, []); byPos.get(p.position)!.push(p); }
  for (const [pos, list] of byPos) list.sort((a, b) => b.overall - a.overall).slice(0, STARTERS[pos] ?? 1).forEach((p) => starters.add(p.id));
  const changes: PlayerPracticeChange[] = [];
  for (const id of program.roster) {
    const start = players[id]!;
    if (!start) continue;
    if (start.injury && start.injury.weeks > 0) continue;   // (hurt: he does not practise)
    const side = sideForPosition(start.position);
    const coach = (side === 'offense' ? program.staff.OC : program.staff.DC) ?? program.staff.HC;
    if (!coach) continue;
    const quality = sideDevelopment(program.staff, side);
    const play = inSeason(phase) && starters.has(id) ? 1.25 : 1;
    const scale = GROWTH * season * share * play;
    let p = start;
    const earned: Partial<Record<keyof SourcePlayerRatings, number>> = {};
    const outlooks: number[] = [];
    for (const kind of KINDS) {
      const before = { ...p.trainingProgress };
      const x = applyPracticeExposure(p, { kind, side } as PracticeAction, coach.ratings, quality, 0, [save.careerSeed, save.year, phase, week, teamId, kind]);
      // (the exposure's own growth, scaled to this week's plan; its trajectory roll stands)
      const progress = { ...x.player.trainingProgress };
      for (const [k, v] of Object.entries(x.impulses) as [keyof SourcePlayerRatings, number][]) { progress[k] = (before[k] ?? 0) + v * scale; earned[k] = (earned[k] ?? 0) + v * scale; }
      p = { ...x.player, trainingProgress: progress };
      outlooks.push(x.player.developmentOutlook - (outlooks.length ? 0 : start.developmentOutlook));
    }
    // progress becomes rating points (at most MAX_WEEKLY_RATING_GAINS_PER_PLAYER a week), as the August practice did
    const ratings = { ...p.ratings } as Record<keyof SourcePlayerRatings, number>, progress = { ...p.trainingProgress };
    let gains = 0;
    const changed: Partial<Record<keyof SourcePlayerRatings, readonly [number, number]>> = {};
    for (const key of (Object.keys(progress) as (keyof SourcePlayerRatings)[]).sort((a, b) => (progress[b] ?? 0) - (progress[a] ?? 0))) {
      const raw = progress[key] ?? 0;
      if (raw >= 1 && gains < MAX_WEEKLY_RATING_GAINS_PER_PLAYER && ratings[key] < 99) { changed[key] = [ratings[key], ratings[key] + 1]; ratings[key] += 1; progress[key] = raw - 1; gains++; }
      else if (raw <= -1) { const loss = Math.min(1, Math.floor(-raw), ratings[key]); if (loss) { changed[key] = [ratings[key], ratings[key] - loss]; ratings[key] -= loss; progress[key] = raw + loss; } }
    }
    const overall = Math.max(0, Math.min(99, start.overall + calculateOverall(p.position, ratings) - calculateOverall(p.position, start.ratings)));
    const marketValue = Math.round(playerMarketValue(p.position, overall, p.recruitingStars, p.class) * p.trajectoryMarketPremium * marketIndexOf(save, p.position) / 5000) * 5000;
    players[id] = { ...p, ratings, trainingProgress: progress, overall, marketValue };
    if (teamId === save.userTeamId) {
      const dOut = p.developmentOutlook - start.developmentOutlook;
      changes.push({ playerId: id, changedRatings: changed, progressEarned: earned, overallBefore: start.overall, overallAfter: overall, marketValueBefore: start.marketValue, marketValueAfter: marketValue,
        outlookDirection: dOut >= 6 ? 2 : dOut >= 2 ? 1 : dOut <= -6 ? -2 : dOut <= -2 ? -1 : 0, event: dOut >= 6 ? 'BREAKTHROUGH' : dOut >= 2 ? 'STRONG' : dOut <= -4 ? 'SETBACK' : gains ? 'STEADY' : 'FLAT' });
    }
  }
  let next: CareerSave = { ...save, players };
  // recruiting: the week's effort (the share, the staff's recruiter ratings), spread over the board
  const hc = program.staff.HC, oc = program.staff.OC, dc = program.staff.DC;
  const q = (r?: number) => 0.6 + (r ?? 50) / 100 * 0.8;
  const effort = rec * 16;
  const hcE = effort * 0.4 * q(hc?.ratings.recruiter) * 1.15, offE = effort * 0.3 * q(oc?.ratings.recruiter), defE = effort * 0.3 * q(dc?.ratings.recruiter);
  const recruiting = hcE + offE + defE;
  const prep = { ...program.preparation, recruitingEffortBySide: { offense: program.preparation.recruitingEffortBySide.offense + offE, defense: program.preparation.recruitingEffortBySide.defense + defE },
    recruitingEffort: program.preparation.recruitingEffort + recruiting, motivationByOpponent: {}, playFamiliarity: {},
    gamePlan: playing ? { focus: { ...plan.focus }, intensity: intensityOf(split) } : null } as typeof program.preparation;
  const offered = new Set(next.offers.filter((o) => o.kind === 'RECRUIT' && o.teamId === teamId && o.status === 'ACTIVE').map((o) => o.targetId));
  const board = next.recruits.filter((r) => r.signingStatus !== 'SIGNED' && ((r.targetedTeamIds ?? []).includes(teamId) || offered.has(r.id)));
  const attention = Math.min(1, 12 / Math.max(1, board.length));
  const recruitingChanges: { recruitId: string; relationshipBefore: number; relationshipAfter: number; interestBefore: number; interestAfter: number }[] = [];
  const boardIds = new Set(board.map((r) => r.id));
  let recruits = next.recruits.map((r) => {
    if (!boardIds.has(r.id)) return r;
    const before = r.relationshipByTeam?.[teamId] ?? 0;
    const sideE = sideForPosition(r.position) === 'offense' ? offE : defE;
    const diminishing = Math.max(0.2, 1 - Math.max(0, before) / 125), receptive = 0.75 + (r.nativeAffinityByTeam[teamId] ?? 0) / 99 * 0.35;
    const after = Math.max(-80, Math.min(100, before + (hcE + sideE) * attention * diminishing * receptive));
    if (after !== before && teamId === save.userTeamId) recruitingChanges.push({ recruitId: r.id, relationshipBefore: before, relationshipAfter: after, interestBefore: r.interest.find((i) => i.teamId === teamId)?.probability ?? 0, interestAfter: 0 });
    return after === before ? r : { ...r, relationshipByTeam: { ...(r.relationshipByTeam ?? {}), [teamId]: after } };
  });
  next = { ...next, recruits, programs: { ...next.programs, [teamId]: { ...next.programs[teamId]!, preparation: prep } } };
  if (teamId === save.userTeamId) for (const c of recruitingChanges) {
    const ev = evaluateRecruitInterest(next, c.recruitId);
    recruits = next.recruits.map((r) => (r.id === c.recruitId ? ev : r)); next = { ...next, recruits };
    c.interestAfter = ev.interest.find((i) => i.teamId === teamId)?.probability ?? 0;
  }
  return { save: next, result: { year: next.year, phase, week, teamId, playerChanges: changes, recruitingEffort: recruiting, recruitingChanges, motivationAdded: 0, focusedPlays: [] } };
}

function advanceCalendar(save: CareerSave): CareerSave {
  const { phase, week } = save.practice;
  if (phase === 'REGULAR_SEASON') return { ...save, practice: { ...save.practice, resolvedThisWeek: true } };
  if (week < PRACTICE_PHASE_WEEKS[phase]) return { ...save, practice: { ...save.practice, week: week + 1, resolvedThisWeek: false } };
  const nextPhase: PracticePhase = phase === 'SPRING' ? 'SUMMER' : phase === 'SUMMER' ? 'PRESEASON' : 'REGULAR_SEASON';
  return { ...save, phase: nextPhase, practice: { ...save.practice, phase: nextPhase, week: 1, resolvedThisWeek: false } };
}
/** The user's standing plan (kept week to week until changed), or the default for the time of year. */
export function userPlan(save: CareerSave): WeeklyPlan {
  const p = save.practice.weeklyPlan;
  if (!p) return defaultPlan(save.practice.phase);
  // (the season and the offseason split differently: a plan made for one, used in the other, keeps its preset)
  const preset = p.splitPreset && SPLIT_PRESETS[p.splitPreset];
  const split = preset ? { ...(inSeason(save.practice.phase) ? preset.season : preset.offseason) } : inSeason(save.practice.phase) || p.split.game === 0 ? p.split : { game: 0, dev: p.split.dev + p.split.game, rec: p.split.rec };
  return { ...p, split };
}
export function setUserPlan(save: CareerSave, plan: WeeklyPlan): CareerSave {
  const err = validatePlan(plan); if (err) throw new Error(err);
  return { ...save, practice: { ...save.practice, weeklyPlan: plan } };
}
/** Which week this is: a change made under Auto manage holds for this one only. */
export const weekKey = (save: CareerSave) => `${save.year}-${save.practice.phase}-${save.practice.week}-${save.season?.week ?? 0}`;
/** THIS WEEK'S PLAN, as practice will run it (7 Oct, the owner: Auto manage is a helper, it never overrides): under Auto
 *  manage the staff's plan, or the user's changes to it this week; otherwise the user's standing plan. */
export function currentPlan(save: CareerSave): WeeklyPlan {
  const o = save.practice.override;
  if (save.practice.autoPlan && o && o.at === weekKey(save)) return o.plan;
  return save.practice.autoPlan ? aiWeeklyPlan(save, save.userTeamId) : userPlan(save);
}
/** A change to this week's plan: under Auto manage it stands for this week and the staff plans the next; otherwise it
 *  is the user's standing plan. */
export function setWeekPlan(save: CareerSave, plan: WeeklyPlan): CareerSave {
  if (!save.practice.autoPlan) return setUserPlan(save, plan);
  const err = validatePlan(plan); if (err) throw new Error(err);
  return { ...save, practice: { ...save.practice, override: { at: weekKey(save), plan } } };
}
/** One week for every program (the user's plan, the CPU staffs' own), then the calendar moves on. */
export function runWeek(save: CareerSave, plan: WeeklyPlan = currentPlan(save)): CareerSave {
  if (save.practice.resolvedThisWeek) throw new Error('This week is already done');
  const err = validatePlan(plan); if (err) throw new Error(err);
  let next = save;
  const results: PracticeWeekResult[] = [];
  // (7 Oct: one copy of the players for the week, not a copy of all 7,000 for each of 68 programs - the offseason's 17
  // weeks took 7 s)
  const players = { ...save.players };
  for (const teamId of Object.keys(save.programs).sort()) {
    const r = resolveWeek(next, teamId, teamId === save.userTeamId ? plan : aiWeeklyPlan(next, teamId), players);
    next = r.save;
    if (teamId === save.userTeamId) results.push(r.result);
  }
  return advanceCalendar({ ...next, practice: { ...next.practice, seasonWeekDone: save.season?.week, lastResults: [...results, ...next.practice.lastResults].slice(0, 12) } });
}
