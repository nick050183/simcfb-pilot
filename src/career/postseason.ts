// POSTSEASON MONEY (7 Oct, the owner: "bowl games and major prize money for a playoff appearance - it gives a major incentive
// to make a late round in the playoff, or a big bowl"). Paid into next year's budget, for one year: it has to be earned again.
// The playoff by the furthest round reached (the real one pays about $4M an appearance and $4M a round to the conference);
// a bowl by its tier, a little more for winning it.
import type { SeasonGame, TeamId } from './types';

export const PLAYOFF_PAY = { FIRST_ROUND: 3_000_000, QUARTERFINAL: 5_000_000, SEMIFINAL: 7_500_000, FINAL: 10_000_000, CHAMPION: 12_000_000 } as const;
export const BOWL_WIN_BONUS = 250_000;
/** A bowl's purse by its place in the order of bowls (the best matchups first). */
export const bowlPurse = (index: number): number => (index < 4 ? 2_000_000 : index < 8 ? 1_250_000 : 600_000);

/** What a program earned from its postseason (bowl or playoff) in a finished season's schedule. */
export function postseasonPay(schedule: readonly SeasonGame[], teamId: TeamId): number {
  let pay = 0, reach = 0;
  for (const g of schedule) {
    if (!g.result || (g.homeTeamId !== teamId && g.awayTeamId !== teamId)) continue;
    if (g.gameType === 'BOWL') pay += (g.purse ?? 0) + (g.result.winnerId === teamId ? BOWL_WIN_BONUS : 0);
    if (g.gameType === 'PLAYOFF_FIRST_ROUND') reach = Math.max(reach, 1);
    if (g.gameType === 'PLAYOFF_QUARTERFINAL') reach = Math.max(reach, 2);
    if (g.gameType === 'PLAYOFF_SEMIFINAL') reach = Math.max(reach, 3);
    if (g.gameType === 'NATIONAL_CHAMPIONSHIP') reach = g.result.winnerId === teamId ? 5 : 4;
  }
  return pay + [0, PLAYOFF_PAY.FIRST_ROUND, PLAYOFF_PAY.QUARTERFINAL, PLAYOFF_PAY.SEMIFINAL, PLAYOFF_PAY.FINAL, PLAYOFF_PAY.CHAMPION][reach]!;
}
