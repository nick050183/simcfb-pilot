// THE USER'S YEARS (8 Oct, round-4 tester: from retention on, last season's record, schedule and box scores could not be
// reached, nor the past recruiting classes). The games themselves are kept (archivedGames; the box scores on the device
// that played them), and every signed recruit keeps his class year in his id - but the final Top 25 is kept for last
// season only (season.previousFinalPoll) and a class's rank for none. These few numbers a year are written when they are
// known, for the Season tab's History: the final ranking when the season closes, the class when the late signing day is done.
import { recruitingClassFor } from './recruitingRankings';
import type { CareerSave, YearLine } from './types';

const withYear = (save: CareerSave, year: number, line: YearLine): CareerSave =>
  ({ ...save, yearLog: { ...(save.yearLog ?? {}), [year]: { ...(save.yearLog?.[year] ?? {}), ...line } } });

/** The season just played: the user's place in the final Top 25 (null when he was not ranked at all). */
export function logSeasonEnd(save: CareerSave): CareerSave {
  const row = save.season.rankings.at(-1)?.rows.find((r) => r.teamId === save.userTeamId);
  return withYear(save, save.season.year, { finalRank: row ? row.rank : null });
}

/** The class that just signed (it plays from this year): its rank among the 68, its size and its stars. */
export function logClass(save: CareerSave): CareerSave {
  try {
    const c = recruitingClassFor(save, save.userTeamId);
    return withYear(save, save.year, { classRank: c.commits ? c.rank : null, classCommits: c.commits, classStars: c.averageStars });
  } catch { return save; }
}
