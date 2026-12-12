// The browser's game runner for the career: the week's other games on the quick sim, in the season's web worker.
import type { TeamData } from '../football/runtime';
import { runGames } from '../season/runner';
import type { BoxScore } from '../season/box';
import type { GameRunner } from '../career/run';

export const workerRunner: GameRunner = async (jobs, onBox) => {
  const out: BoxScore[] = [];
  await runGames(jobs.map((j) => ({ id: j.game.id, home: j.home as unknown as TeamData, away: j.away as unknown as TeamData, seed: j.game.seed, quarter: 900, prep: j.prep, venue: j.venue })), (b) => { out.push(b); onBox?.(b); });
  return out;
};
