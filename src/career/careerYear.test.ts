// A whole career year with no screen: the 2026 season week by week (practice, every game on the quick sim, the
// Top 25), the conference championships and the playoff, then every offseason step (non-conference scheduling,
// retention, the portal, both signing days, roster finalization, spring, summer and preseason practice) into 2027.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxScore } from '../season/box';
import { createCareer } from './state';
import { finishWeek, isOffseason, offseasonStep, type GameRunner } from './run';
import { validateCareer } from './validation';
import { budgetSummary } from './economy';

const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');

const quickRunner: GameRunner = async (jobs, onBox) => jobs.map((j) => {
  const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue });
  g.run();
  const box = boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true);
  onBox?.(box);
  return box;
});

describe('a career year', () => {
  it('plays the 2026 season and the offseason into 2027', async () => {
    let s = createCareer('georgia', 20261005);
    expect(Object.keys(s.programs)).toHaveLength(68);
    expect(s.programs['notre-dame']!.roster).toHaveLength(105);
    const phases: string[] = [s.phase];
    let guard = 0;
    while (!isOffseason(s) && guard++ < 30) {
      s = await finishWeek(s, quickRunner);
      if (phases[phases.length - 1] !== s.phase) phases.push(s.phase);
    }
    expect(s.phase).toBe('SCHEDULE_SELECTION');
    expect(s.history.champions).toHaveLength(1);
    const played = s.season.schedule.filter((g) => g.result);
    expect(played.length).toBe(s.season.schedule.length);
    // the user's season stats came through, keyed by player id
    const qb = Object.values(s.season.stats.players).filter((p) => s.players[p.playerId]?.teamId === 'georgia').sort((a, b) => b.passingYards - a.passingYards)[0]!;
    expect(qb.passingYards).toBeGreaterThan(1000);
    guard = 0;
    while (s.phase !== 'REGULAR_SEASON' && guard++ < 60) {
      const before = s.phase;
      s = offseasonStep(s);
      if (s.phase !== before) phases.push(s.phase);
    }
    expect(s.phase).toBe('REGULAR_SEASON');
    expect(s.year).toBe(2027);
    expect(s.season.schedule.filter((g) => g.homeTeamId === 'georgia' || g.awayTeamId === 'georgia')).toHaveLength(12);
    for (const p of Object.values(s.programs)) expect(p.roster.length).toBeLessThanOrEqual(105);
    expect(() => validateCareer(s)).not.toThrow();
    console.log('phases:', phases.join(' -> '));
    console.log('champion 2026:', s.history.champions[0]);
    // (the signed class is on the rosters now: the board holds the next class from the moment the rosters are set)
    const signedBy = (t: string) => Object.values(s.players).filter((p) => p.teamId === t && p.id.startsWith(`${t}-2027-recruit-`)).map((p) => ({ stars: p.recruitingStars, position: p.position }));
    const signed = signedBy('georgia');
    console.log('georgia signed', signed.length, 'recruits:', signed.map((r) => `${r.stars}* ${r.position}`).join(', '));
    expect(signed.length).toBeGreaterThan(10);
    // (History's numbers: the 2026 final ranking and the 2027 class - yearLog.ts)
    expect(s.yearLog?.[2026]).toHaveProperty('finalRank');
    expect(s.yearLog?.[2027]?.classCommits).toBeGreaterThan(10);
    console.log('year log:', JSON.stringify(s.yearLog));
    const over = Object.values(s.programs).filter((p) => budgetSummary(s, p).available < 0).map((p) => `${p.id} ${Math.round(budgetSummary(s, p).available / 1e3)}K`);
    console.log('over budget:', over.length, over.slice(0, 6).join(', '));
    const classes = Object.values(s.programs).map((p) => ({ id: p.id, n: signedBy(p.id).length, stars: signedBy(p.id).reduce((a, r) => a + r.stars, 0) })).sort((a, b) => b.stars - a.stars);
    console.log('top classes:', classes.slice(0, 8).map((c) => `${c.id} ${c.n} (${(c.stars / Math.max(1, c.n)).toFixed(2)}*)`).join(', '));
    console.log('bottom classes:', classes.slice(-4).map((c) => `${c.id} ${c.n}`).join(', '));
    console.log('georgia roster', s.programs.georgia!.roster.length, 'freshmen', s.programs.georgia!.roster.filter((id) => s.players[id]!.class === 'FR').length);
  }, 240_000);
});
