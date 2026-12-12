// What the staffs choose for the stakes (MEASURE=1): nine weeks in, every program's plan for week ten, by why.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxScore } from '../season/box';
import { createCareer } from './state';
import { finishWeek, type GameRunner } from './run';
import { aiWeeklyPlan, gameStakes } from './weekly';

const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');
const quick: GameRunner = async (jobs) => jobs.map((j) => { const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue }); g.run(); return boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true); });

describe.runIf(process.env.MEASURE)('the stakes', () => {
  it('plans by what the game is worth', async () => {
    let s = createCareer('georgia', 9);
    for (let w = 0; w < 9; w++) s = await finishWeek(s, quick);
    const rows: Record<string, Record<string, number>> = {};
    for (const id of Object.keys(s.programs)) {
      const st = gameStakes(s, id), p = aiWeeklyPlan(s, id);
      const k = st.why === 'no game this week' ? 'bye' : st.lost ? 'season lost' : st.stakes >= 0.95 ? 'big game' : st.stakes < 0.45 ? 'should win' : 'normal';
      (rows[k] = rows[k] || {})[p.splitPreset!] = (rows[k]![p.splitPreset!] || 0) + 1;
    }
    console.log(`week ${s.season.week}:`, JSON.stringify(rows));
    console.log('georgia:', aiWeeklyPlan(s, 'georgia').why);
    expect(Object.keys(rows).length).toBeGreaterThan(1);
  }, 300_000);
});
