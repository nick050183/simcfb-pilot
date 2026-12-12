// Potential, checked (MEASURE=1): the first year of each player's projection against what he really gained in a year.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxScore } from '../season/box';
import { createCareer } from './state';
import { finishWeek, isOffseason, offseasonStep, type GameRunner } from './run';
import { potentialOf } from './potential';

const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');
const quick: GameRunner = async (jobs) => jobs.map((j) => { const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue }); g.run(); return boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true); });
const NEXT: Record<string, string> = { FR: 'SO', SO: 'JR', JR: 'SR' };

describe.runIf(process.env.MEASURE)('potential', () => {
  it('a year of the projection against a year of growth', async () => {
    let s = createCareer('georgia', 21);
    const start = new Map(Object.values(s.players).filter((p) => p.class !== 'SR').map((p) => [p.id, { ovr: p.overall, cls: p.class, out: p.developmentOutlook }]));
    let guard = 0;
    while (!isOffseason(s) && guard++ < 30) s = await finishWeek(s, quick);
    while (s.phase !== 'PRESEASON' && guard++ < 80) s = offseasonStep(s);
    const rows: Record<string, number[][]> = {};
    for (const [id, a] of start) {
      const p = s.players[id]; if (!p) continue;
      // the projection's first year: its potential now, less its potential a class later (the rest of the road)
      const firstYear = potentialOf(a.ovr, a.cls, a.out) - potentialOf(a.ovr, NEXT[a.cls] ?? 'SR', a.out) + (a.cls === 'JR' ? 0 : 0);
      (rows[a.cls] = rows[a.cls] || []).push([firstYear, p.overall - a.ovr]);
    }
    for (const [c, r] of Object.entries(rows)) {
      const avg = (k: number) => (r.reduce((x, y) => x + y[k]!, 0) / r.length).toFixed(1);
      console.log(`${c}: ${r.length} players, projected first-year gain ${avg(0)}, real ${avg(1)}`);
    }
    expect(Object.keys(rows).length).toBeGreaterThan(0);
  }, 600_000);
});
