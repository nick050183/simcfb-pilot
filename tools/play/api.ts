// THE PLAYTEST API: the career with no screen, for an agent to play. Everything goes through the same career functions
// the app calls (career/run.ts, weekly.ts, recruiting.ts, schedulingMarket.ts, state.ts), and the user's own game is
// played on the full engine the way GameScreen plays it (createGame with the user's side, a 15-minute quarter, the
// practice prep and the venue), either simmed (every decision left to the coach) or called by a policy (a function
// that answers each need() the way the play caller would). The rest of the week runs on the quick sim, as in the app.
//
// Run scripts with vite-node from simcfb/:  npx vite-node tools/play/<script>.ts
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boxScore, type BoxScore } from '../../src/season/box';
import { createCareer, makeOffer } from '../../src/career/state';
import { commitBox, finishWeek, isNeutralSite, isOffseason, jobFor, offseasonStep, practiceIfNeeded, runOffseasonDevelopment, userGameThisWeek, weekGames, type GameRunner } from '../../src/career/run';
import { budgetSummary } from '../../src/career/economy';
import { projectedPower } from '../../src/career/season';
import { MAX_RECRUITING_TARGETS, targetRecruit, untargetRecruit, withdrawRecruitOffer, recruitingNeeds } from '../../src/career/recruiting';
import { acceptOocOffer, oocOffers, oocSelectionLimit } from '../../src/career/schedulingMarket';
import { setUserPlan, aiWeeklyPlan, type WeeklyPlan } from '../../src/career/weekly';
import type { CareerSave, SeasonGame } from '../../src/career/types';

const req = createRequire(import.meta.url);
const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../football/arcade-3d/game') + '/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');
export const B = G.BetterOracle, C = G.FootballCoach;

// ------------------------------------------------------------------ the league's games (and a record of every one)
export interface GameRow {
  year: number; week: number; type: string; id: string; home: string; away: string; neutral: boolean; conf: boolean;
  powH: number; powA: number; hs: number; as: number; ot: boolean; quick: boolean; user: boolean;
  st: { home: Record<string, number>; away: Record<string, number> };
}
export const LEDGER: GameRow[] = [];
function ledger(save: CareerSave, g: SeasonGame, box: BoxScore, pow: Record<string, number>) {
  LEDGER.push({ year: save.year, week: g.week, type: g.gameType ?? 'REGULAR', id: g.id, home: g.homeTeamId, away: g.awayTeamId, neutral: isNeutralSite(g),
    conf: !!g.conferenceGame, powH: pow[g.homeTeamId] ?? 0, powA: pow[g.awayTeamId] ?? 0, hs: box.score.home, as: box.score.away, ot: box.ot, quick: box.quick,
    user: g.homeTeamId === save.userTeamId || g.awayTeamId === save.userTeamId, st: { home: { ...box.stats.home }, away: { ...box.stats.away } } });
}
export const powerOf = (save: CareerSave, id: string) => (save.programs[id] ? projectedPower(save, id, save.season.previousFinalRanking?.[id] ?? null) : 0);
export const quickRunner: GameRunner = async (jobs, onBox) => jobs.map((j) => {
  const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue });
  g.run();
  const box = boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true);
  onBox?.(box);
  return box;
});

// ------------------------------------------------------------------ the user's game
export type Need = { type: string; [k: string]: unknown };
/** A play-calling policy: given the game state and what is needed, the input for step() ({} = the coach's call). */
export type Policy = (s: any, need: Need, user: 'home' | 'away') => any;
export interface PlayedGame { save: CareerSave; box: BoxScore; side: 'home' | 'away'; won: boolean; log: any[]; calls: number }
/** Plays the user's game this week on the full engine. policy null = sim it (the coach makes every call). */
export function playUserGame(save0: CareerSave, policy: Policy | null = null, attempt = (Math.random() * 4294967296) >>> 0): PlayedGame {
  const save = practiceIfNeeded(save0);
  const game = userGameThisWeek(save); if (!game) throw new Error('No game for the user this week');
  if (game.result) throw new Error('The game is already played');
  const job = jobFor(save, game), side = game.homeTeamId === save.userTeamId ? 'home' as const : 'away' as const;
  const g = G.FootballGame.createGame(job.home, job.away, (game.seed ^ attempt) >>> 0, { user: side, quarter: 900, accel: 0, prep: job.prep, ...job.venue });
  let calls = 0, guard = 0;
  while (guard++ < 5000) {
    const nd = g.need();
    if (nd.type === 'final') break;
    let input: any = {};
    if (policy && nd.type !== 'auto') { input = policy(g.state, nd, side) ?? {}; if (input.timeout) { g.timeout(); continue; } calls++; }
    g.step(input);
  }
  const box = boxScore(game.id, game.homeTeamId, game.awayTeamId, g.state, false);
  const pow = { [game.homeTeamId]: powerOf(save, game.homeTeamId), [game.awayTeamId]: powerOf(save, game.awayTeamId) };
  const next = commitBox(save, job, box);
  ledger(save, game, box, pow);
  const other = side === 'home' ? 'away' : 'home';
  return { save: next, box, side, won: box.score[side] > box.score[other], log: g.state.log, calls };
}
/** The rest of the week on the quick sim (and the week moves on). Records every game in LEDGER. */
export async function finishTheWeek(save: CareerSave): Promise<CareerSave> {
  const s0 = practiceIfNeeded(save);
  const pow: Record<string, number> = {};
  for (const g of weekGames(s0)) { pow[g.homeTeamId] = powerOf(s0, g.homeTeamId); pow[g.awayTeamId] = powerOf(s0, g.awayTeamId); }
  const games = new Map(weekGames(s0).filter((g) => !g.result).map((g) => [g.id, g]));
  return finishWeek(s0, quickRunner, (b) => { const g = games.get(b.id); if (g) ledger(s0, g, b, pow); });
}

// ------------------------------------------------------------------ the user's settings
export const setAutoRecruit = (s: CareerSave, on: boolean): CareerSave => ({ ...s, staffRecruits: on });
export const setAutoPractice = (s: CareerSave, on: boolean): CareerSave => ({ ...s, practice: { ...s.practice, autoPlan: on } });
export const setPlan = (s: CareerSave, plan: WeeklyPlan): CareerSave => setUserPlan({ ...s, practice: { ...s.practice, autoPlan: false } }, plan);
export const staffPlan = (s: CareerSave) => aiWeeklyPlan(s, s.userTeamId);
export const setStyle = (s: CareerSave, style: Record<string, string>): CareerSave => ({ ...s, programs: { ...s.programs, [s.userTeamId]: { ...s.programs[s.userTeamId]!, strategy: style } } });

// ------------------------------------------------------------------ recruiting
export const budget = (s: CareerSave) => budgetSummary(s, s.programs[s.userTeamId]!);
export const myBoard = (s: CareerSave) => s.recruits.filter((r) => r.signingStatus !== 'SIGNED' && (r.targetedTeamIds ?? []).includes(s.userTeamId));
export const myOffers = (s: CareerSave, kind: 'RECRUIT' | 'PORTAL' = 'RECRUIT') => s.offers.filter((o) => o.teamId === s.userTeamId && o.kind === kind && o.status === 'ACTIVE');
export const tryDo = (s: CareerSave, f: (s: CareerSave) => CareerSave, errs?: string[]): CareerSave => { try { return f(s); } catch (e) { errs?.push(String((e as Error).message)); return s; } };
export { targetRecruit, untargetRecruit, withdrawRecruitOffer, makeOffer, recruitingNeeds, MAX_RECRUITING_TARGETS };

// ------------------------------------------------------------------ the offseason
export { offseasonStep, runOffseasonDevelopment, isOffseason, oocOffers, oocSelectionLimit, acceptOocOffer, createCareer, userGameThisWeek, weekGames };

// ------------------------------------------------------------------ saves
export const saveTo = (file: string, s: CareerSave) => fs.writeFileSync(file, JSON.stringify(s));
export const loadFrom = (file: string): CareerSave => JSON.parse(fs.readFileSync(file, 'utf8'));
export const recordOf = (s: CareerSave, id = s.userTeamId) => {
  let w = 0, l = 0;
  for (const g of s.season.schedule) if (g.result && (g.homeTeamId === id || g.awayTeamId === id)) { const mine = g.homeTeamId === id ? g.result.homeScore : g.result.awayScore, th = g.homeTeamId === id ? g.result.awayScore : g.result.homeScore; if (mine > th) w++; else l++; }
  return { w, l };
};
export const rankOf = (s: CareerSave, id = s.userTeamId) => s.season.rankings.at(-1)?.rows.find((r) => r.teamId === id)?.rank ?? null;
