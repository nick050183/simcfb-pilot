// Fatigue and the depth chart, measured (MEASURE=1 npx vitest run fatigue): who plays how many snaps, what it costs
// a thin team late in games, and how long a game takes with and without it.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createCareer } from './state';
import { simTeam } from './simTeams';

for (const [n, v] of Object.entries(process.env)) if (/^[A-Z][A-Z0-9_]+$/.test(n) && v !== '' && !isNaN(+v!)) (globalThis as Record<string, unknown>)[n] = +v!;
const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');

describe.runIf(process.env.MEASURE)('fatigue', () => {
  it('measures', () => {
    const save = createCareer('georgia', 11);
    const ids = Object.keys(save.programs);
    const strip = (t: object) => { const { depth: _d, ...rest } = t as { depth?: unknown }; return rest; };
    const run = (useDepth: boolean, n: number) => {
      const t0 = Date.now(); let pts = 0, q4 = 0; const share: Record<string, number[]> = {}; const seen: Record<string, [number, number]> = {};
      for (let i = 0; i < n; i++) {
        const h = simTeam(save, ids[i % ids.length]!).team, a = simTeam(save, ids[(i * 7 + 3) % ids.length]!).team;
        const g = G.FootballGame.createGame(useDepth ? h : strip(h), useDepth ? a : strip(a), 1000 + i, { quick: G.FootballQuick });
        g.run();
        const s = g.state;
        for (const [k, [sum, n]] of Object.entries(s.fatigueSeen as Record<string, [number, number]>)) { const m = (seen[k] = seen[k] || [0, 0]); m[0] += sum; m[1] += n; }
        pts += s.score.home + s.score.away; q4 += s.quarterScores.home[3] + s.quarterScores.away[3];
        if (useDepth) for (const side of ['home', 'away']) {
          const legs = s.fatigue[side], team = s.teams[side];
          const plays = Math.max(1, (legs[team.depth.QB[0][0]]?.snaps ?? 1));
          for (const [pos, list] of Object.entries(team.depth as Record<string, [string, number][]>)) list.slice(0, 4).forEach(([nm], k) => { (share[`${pos}${k + 1}`] = share[`${pos}${k + 1}`] || []).push((legs[nm]?.snaps ?? 0) / plays); });
        }
      }
      return { ms: (Date.now() - t0) / n, pts: pts / n / 2, q4: q4 / n / 2, share, seen };
    };
    const off = run(false, 200), on = run(true, 200);
    console.log(`a game: ${off.ms.toFixed(1)} ms without fatigue, ${on.ms.toFixed(1)} ms with`);
    // how many men get the ball and make tackles (a team in a game)
    { let car = 0, rec = 0, tkl = 0, top = 0, n = 0;
      for (let i = 0; i < 200; i++) {
        const g = G.FootballGame.createGame(simTeam(save, ids[i % ids.length]!).team, simTeam(save, ids[(i * 7 + 3) % ids.length]!).team, 3000 + i, { quick: G.FootballQuick }); g.run();
        for (const side of ['home', 'away']) { const ps = Object.values(g.state.players[side]) as { car: number; rec: number; tkl: number }[]; n++;
          car += ps.filter((p) => p.car > 0).length; rec += ps.filter((p) => p.rec > 0).length; tkl += ps.filter((p) => p.tkl > 0).length;
          top += Math.max(...ps.map((p) => p.tkl)) / Math.max(1, ps.reduce((a, p) => a + p.tkl, 0)); }
      }
      console.log(`a team in a game: ${(car / n).toFixed(1)} men with a carry, ${(rec / n).toFixed(1)} with a catch, ${(tkl / n).toFixed(1)} with a tackle; the top tackler makes ${(top / n * 100).toFixed(0)}% of them`); }
    console.log(`points a team ${off.pts.toFixed(1)} -> ${on.pts.toFixed(1)}; 4th quarter ${off.q4.toFixed(1)} -> ${on.q4.toFixed(1)}`);
    console.log('average rotation cost a snap, by unit:', Object.entries(on.seen).map(([k, [a, n]]) => `${k} ${(a / n).toFixed(2)}`).join(', '));
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const rows = ['QB', 'RB', 'WR', 'TE', 'OT', 'OG', 'C', 'DT', 'EDGE', 'LB', 'CB', 'S'].map((p) => `${p.padEnd(4)} ${[1, 2, 3, 4].map((k) => on.share[`${p}${k}`] ? `${Math.round(avg(on.share[`${p}${k}`]!) * 100)}%`.padStart(5) : '    -').join(' ')}`);
    console.log('snap share of the QB\'s snaps, by depth (1st 2nd 3rd 4th):\n' + rows.join('\n'));
    // the same team against itself with a bench ten points worse: what depth is worth
    const SLOT: Record<string, number> = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, DT: 2, EDGE: 2, LB: 3, CB: 3, S: 2 };
    let deepWins = 0, margin = 0, firstHalf = 0, secondHalf = 0; const N = 1000;
    for (let i = 0; i < N; i++) {
      const base = simTeam(save, ids[i % ids.length]!).team;
      const thin = { ...base, id: base.id + '-thin', depth: Object.fromEntries(Object.entries(base.depth).map(([p, l]) => [p, l.map(([nm, o], k) => [nm, k < (SLOT[p] ?? 1) ? o : o - (+(process.env.BENCH ?? 10))])])) };
      const deepHome = i % 2 === 0;
      const g = G.FootballGame.createGame(deepHome ? base : thin, deepHome ? thin : base, 5000 + i, { quick: G.FootballQuick });
      g.run();
      const d = deepHome ? g.state.score.home - g.state.score.away : g.state.score.away - g.state.score.home;
      margin += d; if (d > 0) deepWins++; else if (d === 0) deepWins += 0.5;
      const q = g.state.quarterScores, sgn = deepHome ? 1 : -1;
      firstHalf += sgn * (q.home[0] + q.home[1] - q.away[0] - q.away[1]); secondHalf += sgn * (q.home[2] + q.home[3] - q.away[2] - q.away[3]);
    }
    console.log(`the same team with a bench 10 points worse: the deep one wins ${Math.round(deepWins / N * 100)}%, by ${(margin / N).toFixed(1)} a game (first half ${(firstHalf / N).toFixed(1)}, second half ${(secondHalf / N).toFixed(1)})`);
    expect(on.pts).toBeGreaterThan(0);
  }, 600_000);
});
