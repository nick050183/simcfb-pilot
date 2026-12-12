// A look at recruiting at signing day for the programs that sign the fewest (a measurement, printed).
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { boxScore } from '../season/box';
import { createCareer } from './state';
import { finishWeek, isOffseason, offseasonStep, type GameRunner } from './run';
import { budgetSummary } from './economy';

const req = createRequire(import.meta.url);
const GAME = '../../football/arcade-3d/game/';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const G: any = req(GAME + 'node-load.js').load();
req(GAME + 'quick-bank.js'); req(GAME + 'quick-lineups.js'); req(GAME + 'quick.js');
const quick: GameRunner = async (jobs) => jobs.map((j) => { const g = G.FootballGame.createGame(j.home, j.away, j.game.seed, { quick: G.FootballQuick, prep: j.prep, ...j.venue }); g.run(); return boxScore(j.game.id, j.game.homeTeamId, j.game.awayTeamId, g.state, true); });

// (a measurement: MEASURE=1 npx vitest run recruitDebug)
describe.runIf(process.env.MEASURE)('recruiting at signing day', () => {
  it('shows who is short and why', async () => {
    let s = createCareer('georgia', 20261005);
    let guard = 0;
    while (!isOffseason(s) && guard++ < 30) s = await finishWeek(s, quick);
    while (s.phase !== 'HIGH_SCHOOL_RECRUITING' && guard++ < 60) s = offseasonStep(s);
    const row = (id: string) => {
      const p = s.programs[id]!, b = budgetSummary(s, p);
      const offers = s.offers.filter((o) => o.kind === 'RECRUIT' && o.teamId === id && o.status === 'ACTIVE');
      const commits = s.recruits.filter((r) => r.committedTeamId === id).length, waiting = s.recruits.filter((r) => r.waitingOn === id).length;
      return `${id.padEnd(16)} budget ${(p.annualBudget / 1e6).toFixed(1)}M payroll ${(b.playerPayroll / 1e6).toFixed(1)}M coaches ${(b.coachPayroll / 1e6).toFixed(1)}M left ${(b.available / 1e6).toFixed(2)}M | offers ${offers.length} (${(offers.reduce((a, o) => a + o.amount, 0) / 1e6).toFixed(1)}M) commits ${commits} waiting ${waiting} roster ${p.roster.length}`;
    };
    const { createAiRecruitOffers } = await import('./cpu/rosterAi');
    const offeredTo = new Set(s.offers.filter((o) => o.kind === 'RECRUIT' && o.status === 'ACTIVE').map((o) => o.targetId));
    console.log('open prospects (unsigned, uncommitted, unoffered):', s.recruits.filter((r) => r.signingStatus !== 'SIGNED' && !r.committedTeamId && !offeredTo.has(r.id)).length, 'unsigned total', s.recruits.filter((r) => r.signingStatus !== 'SIGNED').length, 'phase', s.phase);
    const t = createAiRecruitOffers(s);
    console.log('duke offers before/after the AI pass:', s.offers.filter((o) => o.teamId === 'duke' && o.kind === 'RECRUIT' && o.status === 'ACTIVE').length, t.offers.filter((o) => o.teamId === 'duke' && o.kind === 'RECRUIT' && o.status === 'ACTIVE').length);
    console.log('duke targets', s.recruits.filter((r) => (r.targetedTeamIds ?? []).includes('duke')).length, 'claimed', s.recruits.filter((r) => (r.signedTeamId ?? r.committedTeamId) === 'duke').length, 'signed already', s.recruits.filter((r) => r.signedTeamId === 'duke').length);
    console.log(['duke', 'baylor', 'kentucky', 'michigan-state', 'georgia', 'ohio-state', 'vanderbilt'].map(row).join('\n'));
    expect(true).toBe(true);
  }, 300_000);
});
