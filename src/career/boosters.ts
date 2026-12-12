// THE BOOSTERS (7 Oct, the owner: "boosters give you money every season, and it can swing a lot based on previous results -
// they look at rivalry wins, conference wins"). Each offseason the boosters judge last season against what they expected of
// a program its size: wins against expectation, rivalry games, wins over ranked teams, a conference title, the playoff, a
// bowl win. Their mood sets this year's gift (or cut): -20% to +25% of the program's base budget, a third of last year's
// mood carried over. This is what lets a program rise on a great season or two, and a proud one slide after a bad run.
import { conferenceChampions } from './season';
import type { CareerProgramState, CareerSave, TeamId } from './types';

export interface BoosterVerdict { readonly score: number; readonly factor: number; readonly why: readonly string[] }
/** What the boosters expect: about 8.6 wins at a clout-99 program, 6.9 at 76, 5.2 at 52 (bowls and playoff games count). */
export const expectedWins = (clout: number): number => 1.5 + clout / 14;

export function boosterVerdict(save: CareerSave, teamId: TeamId): BoosterVerdict {
  const program = save.programs[teamId]!; const games = save.season.schedule.filter((g) => g.result && (g.homeTeamId === teamId || g.awayTeamId === teamId));
  const won = (g: (typeof games)[number]) => g.result!.winnerId === teamId;
  const wins = games.filter(won).length, expect = expectedWins(program.clout);
  const top25 = new Set((save.season.rankings.at(-1)?.rows ?? []).filter((r) => r.rank <= 25).map((r) => r.teamId));
  const opp = (g: (typeof games)[number]) => (g.homeTeamId === teamId ? g.awayTeamId : g.homeTeamId);
  const rivalW = games.filter((g) => g.protectedRivalry && won(g)).length, rivalL = games.filter((g) => g.protectedRivalry && !won(g)).length;
  const rankedW = games.filter((g) => won(g) && top25.has(opp(g))).length;
  const champ = conferenceChampions(save).includes(teamId);
  const playoff = games.filter((g) => g.gameType?.startsWith('PLAYOFF') || g.gameType === 'NATIONAL_CHAMPIONSHIP');
  const playoffW = playoff.filter(won).length, title = games.some((g) => g.gameType === 'NATIONAL_CHAMPIONSHIP' && won(g));
  const bowlW = games.some((g) => g.gameType === 'BOWL' && won(g));
  const score = (wins - expect) + (rivalW - rivalL) * .75 + rankedW * .4 + (champ ? 1.5 : 0) + (playoff.length || (save.season.playoffField ?? []).includes(teamId) ? 1 : 0) + playoffW * .5 + (title ? 1 : 0) + (bowlW ? .3 : 0);
  const why: string[] = [`${wins} win${wins === 1 ? '' : 's'} against ${expect.toFixed(1)} expected`];   // (8 Oct, round-4 tester: "1 wins")
  if (rivalW || rivalL) why.push(`rivalry games ${rivalW}-${rivalL}`);
  if (rankedW) why.push(`${rankedW} win${rankedW > 1 ? 's' : ''} over ranked teams`);
  if (champ) why.push('a conference title');
  if (title) why.push('the national title'); else if (playoff.length || (save.season.playoffField ?? []).includes(teamId)) why.push(`the playoff${playoffW ? ` (${playoffW} win${playoffW > 1 ? 's' : ''})` : ''}`); else if (bowlW) why.push('a bowl win');
  return { score, factor: Math.max(-.2, Math.min(.25, score * .035)), why };
}
/** This year's booster money: the mood (this verdict, a third of last year's carried) times the base budget. */
export function boosterMoney(program: CareerProgramState, verdict: BoosterVerdict): { mood: number; pay: number } {
  const mood = Math.max(-.2, Math.min(.25, verdict.factor * .65 + (program.boosterMood ?? 0) * .35));
  return { mood, pay: Math.round(program.basePersonnelBudget * mood / 50_000) * 50_000 };
}
