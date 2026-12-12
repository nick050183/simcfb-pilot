// How career teams look on screen: the crest and name helpers the career screens share.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { TeamData } from '../football/runtime';
import { careerArchiveIds } from '../career/persistence';
import { PROGRAM_ABBR } from '../career/data/programCatalog';
import type { CareerSave, RankingSnapshot, SeasonGame } from '../career/types';
import { Crest } from '../ui/common';
import { teamLook } from '../career/guests';

/** A program as the crest and the name labels need it (colours and the short name). */
export function lookOf(save: CareerSave, id: string): TeamData {
  const p = save.programs[id];
  if (!p) { const g = teamLook(save, id); return { id, school: g.school, name: g.school, nickname: '', abbr: g.abbr, conference: g.conference, tier: '', colors: g.colors, ovr: 0 } as unknown as TeamData; }
  return { id, school: p.sourceSchool, name: p.displayName, nickname: p.nickname, abbr: PROGRAM_ABBR[id] ?? p.sourceSchool.slice(0, 4).toUpperCase(), conference: p.conference, tier: '', colors: p.colors, ovr: 0 } as unknown as TeamData;
}
/** Whether a played game's box score can be opened here (persistence.ts careerArchiveIds): a game whose box is not on this
 *  device gets no button that fails (7 Oct, the desk tester, after Load a backup). Until the list is read, yes. */
export function useBoxHere(): (g: SeasonGame) => boolean {
  const [ids, setIds] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => { let live = true; void careerArchiveIds().then((s) => { if (live) setIds(s); }); return () => { live = false; }; }, []);
  return (g) => !!g.result && (ids === null || ids.has(g.result.archiveId));
}
/** UNSPENT MONEY (9 Oct, the final tester: it just vanished at the end of the season): late in the year, a line where
 *  Available shows. (Each year's budget is set fresh at retention - career/progression.ts.) */
export const lateMoneyHint = (save: CareerSave, available: number): string | null =>
  available >= 100_000 && ((save.phase === 'REGULAR_SEASON' && save.season.week >= 10) || ['CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF', 'SCHEDULE_SELECTION'].includes(save.phase))
    ? 'Spend it or lose it: what is left when the season ends does not carry over.' : null;
export const NO_BOX_NOTE = 'Some box scores are not on this device: they stay on the device that played the games, and a backup does not carry them.';
export const latestRanking = (save: CareerSave): RankingSnapshot | undefined => save.season.rankings[save.season.rankings.length - 1];
export function rankOf(save: CareerSave, id: string): number | null {
  const r = latestRanking(save)?.rows.find((x) => x.teamId === id);
  return r && r.rank <= 25 ? r.rank : null;
}
export function recordOf(save: CareerSave, id: string) {
  let w = 0, l = 0, cw = 0, cl = 0;
  for (const g of save.season.schedule) {
    if (!g.result || (g.homeTeamId !== id && g.awayTeamId !== id)) continue;
    const won = g.result.winnerId === id;
    if (won) w++; else l++;
    if (g.conferenceGame && (!g.gameType || g.gameType === 'REGULAR')) { if (won) cw++; else cl++; }
  }
  return { w, l, cw, cl };
}
export function TeamName({ save, id, rank = true }: { save: CareerSave; id: string; rank?: boolean }) {
  const r = rank ? rankOf(save, id) : null;
  // (the name in a span of its own: a name too long for its column ends in "..." - 8 Oct, round-3 tester: "Kansas Sta")
  return <span className="tname"><Crest team={lookOf(save, id)} size="sm" />{r && <span className="rk">{r}</span>}<span className="tn">{save.programs[id]?.sourceSchool ?? teamLook(save, id).school}</span></span>;
}
/** Opens a team's page (CareerApp provides it). */
export const OpenTeam = createContext<((id: string) => void) | null>(null);
/** A team's name that opens the team (8 Oct, round-3 tester: names opened their team on the Top 25, Standings, Leaders and
 *  Schedule only - not on Home, the scores, the playoff or the class rankings). In a row that opens a box score the name is
 *  the link and the rest of the row the box score. children: what the link shows instead of the crest and name (a box
 *  score's own name, next to its own crest). */
export function TeamLink({ save, id, rank = true, children }: { save: CareerSave; id: string; rank?: boolean; children?: ReactNode }) {
  const open = useContext(OpenTeam);
  const shown = children ?? <TeamName save={save} id={id} rank={rank} />;
  if (!open) return <>{shown}</>;
  return <button className="teamlink" title="Their team: roster, schedule and stats" onClick={(e) => { e.stopPropagation(); open(id); }}>{shown}</button>;
}
export const KIND_LABEL: Record<string, string> = { CONFERENCE_CHAMPIONSHIP: 'Conference championship', PLAYOFF_FIRST_ROUND: 'Playoff first round', PLAYOFF_QUARTERFINAL: 'Playoff quarterfinal', PLAYOFF_SEMIFINAL: 'Playoff semifinal', NATIONAL_CHAMPIONSHIP: 'National championship', BOWL: 'Bowl game' };
/** A postseason game's kind, with its bowl's name (round-2 testers 6, 10: the names were on the box score only). */
export const kindLabel = (g: SeasonGame): string => (g.bowl ? (g.gameType === 'BOWL' ? g.bowl : `${g.bowl} · ${KIND_LABEL[g.gameType!]}`) : KIND_LABEL[g.gameType ?? ''] ?? '');
export const gameLabel = (g: SeasonGame) => (g.bowl ? (g.gameType === 'BOWL' ? g.bowl : `${g.bowl} (${KIND_LABEL[g.gameType!]})`) : g.gameType && g.gameType !== 'REGULAR' ? KIND_LABEL[g.gameType] : `Week ${g.week}`);
/** The name of a season week. The twelve-team playoff runs weeks 16-19 (first round, quarterfinals, semifinals, title);
 *  pass the save so an old save still finishing an eight-team playoff (quarterfinals in week 16) reads right. */
export const weekLabel = (w: number, save?: CareerSave) => {
  if (w <= 14) return `Week ${w}`;
  if (w === 15) return 'Championship week';
  const eight = !!save && !save.season.playoffField && save.season.schedule.some((g) => g.gameType === 'PLAYOFF_QUARTERFINAL' && g.week === 16);
  const round = eight ? w + 1 : w;
  return round === 16 ? (eight ? 'Playoff first round' : 'Bowls and the playoff first round') : round === 17 ? 'Playoff quarterfinals' : round === 18 ? 'Playoff semifinals' : 'National championship';
};
export function scoreFor(g: SeasonGame, team?: string) {
  if (!g.result) return '';
  const r = g.result;
  if (!team) return `${r.awayScore}–${r.homeScore}`;
  const mine = g.homeTeamId === team ? r.homeScore : r.awayScore, theirs = g.homeTeamId === team ? r.awayScore : r.homeScore;
  return `${r.winnerId === team ? 'W' : 'L'} ${mine}–${theirs}`;
}
// (the sign in front: it printed "$-2.27M")
export const money = (n: number): string => (n < 0 ? `-${money(-n)}` : n === 0 ? '$0' : n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)}M` : `$${Math.round(n / 1000)}K`);
export const PHASE_LABEL: Record<string, string> = {
  REGULAR_SEASON: 'Regular season', CONFERENCE_CHAMPIONSHIPS: 'Championship week', PLAYOFF: 'Playoff', SCHEDULE_SELECTION: 'Scheduling', RETENTION: 'Retention',
  PORTAL: 'Transfer portal', HIGH_SCHOOL_RECRUITING: 'Signing day', ROSTER_FINALIZATION: 'Roster finalization', SPRING: 'Spring practice', SUMMER: 'Summer workouts', PRESEASON: 'Preseason camp',
};
