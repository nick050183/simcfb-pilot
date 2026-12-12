// The schedule: 2026 is the real one; the years after keep each program's real pattern.
import { describe, expect, it } from 'vitest';
import { createCareer } from './state';
import { validateSeason } from './season';
import { ANNUAL_RIVALS, CONFERENCE_RIVALS, patternSchedule, schedulePattern } from './schedule';
import { GUESTS } from './guests';
import type { CareerSave, SeasonGame } from './types';

const shape = (save: CareerSave, games: SeasonGame[]) => {
  const out: Record<string, { conf: number; p4: number; fbs: number; fcs: number; home: number }> = {};
  for (const id of Object.keys(save.programs)) out[id] = { conf: 0, p4: 0, fbs: 0, fcs: 0, home: 0 };
  for (const g of games) for (const [me, them] of [[g.homeTeamId, g.awayTeamId], [g.awayTeamId, g.homeTeamId]]) {
    const p = out[me!]; if (!p) continue;
    if (g.homeTeamId === me && !g.neutral) p.home++;
    if (g.conferenceGame) p.conf++; else if (save.programs[them!]) p.p4++; else if (GUESTS.get(them!)?.subdivision === 'FCS') p.fcs++; else p.fbs++;
  }
  return out;
};

describe('the schedule', () => {
  const save = createCareer('georgia', 7);
  it('2026 is the real schedule', () => {
    validateSeason(save);
    const g = save.season.schedule;
    const find = (a: string, b: string) => g.find((x) => (x.homeTeamId === a && x.awayTeamId === b) || (x.homeTeamId === b && x.awayTeamId === a));
    expect(find('florida', 'florida-state')?.week).toBe(14);
    expect(find('georgia', 'georgia-tech')?.week).toBe(14);
    expect(find('texas', 'oklahoma')?.neutral).toBe(true);
    expect(find('tennessee', 'vanderbilt')?.conferenceGame).toBe(true);
    expect(g.filter((x) => !save.programs[x.homeTeamId] || !save.programs[x.awayTeamId]).length).toBe(140);
  });
  it('the years after follow each program\'s pattern', () => {
    const pattern = schedulePattern(save);
    let s: CareerSave = save;
    for (const year of [2027, 2028]) {
      const t0 = Date.now();
      const games = patternSchedule(s, year).sort((a, b) => a.week - b.week);
      const ms = Date.now() - t0;
      validateSeason(s, { ...s.season, schedule: games });
      const got = shape(s, games);
      let off = 0;
      for (const [id, p] of Object.entries(pattern)) {
        expect(got[id]!.conf).toBe(p.conf);
        off += Math.abs(got[id]!.p4 - p.p4) + Math.abs(got[id]!.fbs - p.fbs) + Math.abs(got[id]!.fcs - p.fcs);
      }
      for (const [a, b] of ANNUAL_RIVALS) {
        const g = games.find((x) => [x.homeTeamId, x.awayTeamId].sort().join() === [a, b].sort().join());
        expect(g, `${a}-${b}`).toBeTruthy();
      }
      const homes = Object.values(got).map((x) => x.home).sort((a, b) => a - b);
      const pairWeek = (gs: SeasonGame[], a: string, b: string) => gs.find((x) => [x.homeTeamId, x.awayTeamId].sort().join() === [a, b].sort().join())?.week;
      const rivals = [...ANNUAL_RIVALS, ...CONFERENCE_RIVALS].filter(([a, b]) => pairWeek(save.season.schedule, a, b) && pairWeek(games, a, b));
      const rivalryWeekend = `${rivals.filter(([a, b]) => pairWeek(games, a, b) === pairWeek(save.season.schedule, a, b)).length}/${rivals.length} rivalries in their real week`;
      console.log(`${year}: ${games.length} games in ${ms} ms; off-pattern non-conference games ${off}; home games ${homes[0]}-${homes[homes.length - 1]}; ${rivalryWeekend}; first week non-conference ${games.filter((x) => x.week <= 3 && !x.conferenceGame).length}/${games.filter((x) => x.week <= 3).length}`);
      expect(off).toBeLessThanOrEqual(6);
      s = { ...s, year, season: { ...s.season, year, schedule: games } };
    }
  }, 60_000);
});
