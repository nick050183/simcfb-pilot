// The news over a career year (MEASURE=1): what a user would read, and the offseason report.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxScore } from '../season/box';
import { createCareer } from './state';
import { finishWeek, isOffseason, offseasonStep, runOffseasonDevelopment, type GameRunner } from './run';
const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');
const quick: GameRunner = async (jobs) => jobs.map((j) => { const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue }); g.run(); return boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true); });
describe.runIf(process.env.MEASURE)('the news', () => {
  it('reports a year', async () => {
    let s = createCareer('georgia', 61), g = 0;
    while (!isOffseason(s) && g++ < 30) s = await finishWeek(s, quick);
    while (s.phase !== 'SPRING' && g++ < 60) s = offseasonStep(s);
    s = runOffseasonDevelopment(s);
    const mine = (s.news ?? []).filter((n) => n.mine), by: Record<string, number> = {};
    for (const n of mine) by[n.kind] = (by[n.kind] ?? 0) + 1;
    console.log('phase', s.phase, s.year, '| news for the user:', JSON.stringify(by), '| national:', (s.news ?? []).filter((n) => !n.mine).length);
    for (const k of Object.keys(by)) console.log('  e.g.', mine.find((n) => n.kind === k)!.when, '-', mine.find((n) => n.kind === k)!.text);
    const r = s.offseasonReport!; console.log('report:', r.rows.length, 'players,', r.rows.filter((x) => x.after > x.before).length, 'improved, average', (r.rows.reduce((a, x) => a + x.after - x.before, 0) / r.rows.length).toFixed(1));
    expect(s.phase).toBe('REGULAR_SEASON');
  }, 900_000);
});
