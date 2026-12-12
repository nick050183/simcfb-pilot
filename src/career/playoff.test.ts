// The twelve-team playoff's selection: every conference champion is in (even one ranked far down), the rest at large
// by the poll, seeded straight by the poll, the top four on a bye and the first round on the higher seed's campus.
import { describe, expect, it } from 'vitest';
import { createCareer } from './state';
import { PLAYOFF_TEAMS, playoffFirstRoundGames, playoffLine, rankedTeamIds, selectPlayoffField } from './season';
import { isNeutralSite } from './run';
import type { SeasonGame } from './types';

describe('the twelve-team playoff', () => {
  it('takes every conference champion, the best others at large, and seeds them by the poll', () => {
    const s = createCareer('georgia', 20261006);
    const order = rankedTeamIds(s, s.season, 15);
    // a champion from far down the poll, and one already in the top twelve
    const longShot = order[40]!, favourite = order[0]!;
    const title = (winner: string, loser: string): SeasonGame => ({ id: `${s.year}-15-conference_championship-${winner}-${loser}`, week: 15, homeTeamId: winner, awayTeamId: loser, conferenceGame: true, protectedRivalry: false, seed: 1, gameType: 'CONFERENCE_CHAMPIONSHIP', result: { homeScore: 21, awayScore: 20, winnerId: winner } as SeasonGame['result'] });
    const season = { ...s.season, schedule: [...s.season.schedule, title(longShot, order[41]!), title(favourite, order[42]!)] };
    const field = selectPlayoffField(s, season);
    expect(field).toHaveLength(PLAYOFF_TEAMS);
    expect(field).toContain(longShot);
    expect(field).toContain(favourite);
    // straight seeding by the poll (with the title games counted): the long shot, still ranked outside the twelve, is
    // the 12 seed, and the eleven best others are in ahead of it
    const poll = rankedTeamIds(s, season, 15);
    expect(poll.indexOf(longShot)).toBeGreaterThanOrEqual(PLAYOFF_TEAMS);
    expect(field[11]).toBe(longShot);
    expect(field.slice(0, 11)).toEqual(poll.slice(0, 11));

    const first = playoffFirstRoundGames({ ...s, season }, field);
    expect(first.map((g) => [g.homeSeed, g.awaySeed])).toEqual([[8, 9], [5, 12], [7, 10], [6, 11]]);
    for (const g of first) {
      expect(g.homeTeamId).toBe(field[g.homeSeed! - 1]);
      expect(isNeutralSite(g)).toBe(false);
      expect(g.gameType).toBe('PLAYOFF_FIRST_ROUND');
    }
    // the bracket lines: 1 v 8/9, 2 v 7/10, 3 v 6/11, 4 v 5/12
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(playoffLine)).toEqual([1, 2, 3, 4, 4, 3, 2, 1, 1, 2, 3, 4]);
  });
});
