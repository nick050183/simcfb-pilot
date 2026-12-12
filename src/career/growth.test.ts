// How much players grow in a year (the 2026 season and the offseason to the 2027 opener): the average overall gained by
// every player still on a roster, by his 2026 class. Development is tuned to this (it is a measurement, printed).
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxScore } from '../season/box';
import { createCareer } from './state';
import { finishWeek, isOffseason, offseasonStep, type GameRunner } from './run';

const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');
const quick: GameRunner = async (jobs) => jobs.map((j) => { const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue }); g.run(); return boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true); });

// (a measurement: MEASURE=1 npx vitest run growth)
describe.runIf(process.env.MEASURE)('player growth in a year', () => {
  it('measures it', async () => {
    let s = createCareer('georgia', 777);
    const start = new Map(Object.values(s.players).map((p) => [p.id, { ovr: p.overall, cls: p.class }]));
    let guard = 0;
    while (!isOffseason(s) && guard++ < 30) s = await finishWeek(s, quick);
    const midSeason = new Map(Object.values(s.players).map((p) => [p.id, p.overall]));
    while (s.phase !== 'REGULAR_SEASON' && guard++ < 90) s = offseasonStep(s);
    const by: Record<string, { n: number; season: number; year: number }> = {};
    for (const p of Object.values(s.players)) {
      const a = start.get(p.id); if (!a || !p.teamId) continue;
      const r = (by[a.cls] = by[a.cls] || { n: 0, season: 0, year: 0 });
      r.n++; r.year += p.overall - a.ovr; r.season += (midSeason.get(p.id) ?? a.ovr) - a.ovr;
    }
    const rows = Object.entries(by).sort().map(([c, r]) => `${c}: ${r.n} players, season +${(r.season / r.n).toFixed(2)}, whole year +${(r.year / r.n).toFixed(2)}`);
    console.log('GROWTH\n' + rows.join('\n'));
    expect(rows.length).toBeGreaterThan(0);
  }, 300_000);
});
