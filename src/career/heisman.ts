// THE HEISMAN (7 Oct, the owner: "we must have a Heisman, with the same crappy voting the real one has - way overrate guys
// from high performing teams, prefer QB and RB; a WR or anyone else needs an utter monster season; it usually goes to a
// conference champion or at least a top-10 team"). Voted when the playoff field is set, after championship week, on the
// season's numbers: production, weighted by position, multiplied by how good the team was.
import type { CareerPlayerSeasonStats, CareerSave, TeamId } from './types';
import { conferenceChampions, rankedTeamIds } from './season';

export interface HeismanCandidate {
  readonly playerId: string; readonly name: string; readonly position: string; readonly teamId: TeamId;
  readonly score: number; readonly points: number; readonly line: string; readonly record: string; readonly rank: number | null;
}
export interface HeismanVote { readonly year: number; readonly winner: HeismanCandidate; readonly finalists: readonly HeismanCandidate[] }

/** What the voters see in the numbers, before the position and the team. */
function production(pos: string, s: CareerPlayerSeasonStats): number {
  const pass = s.passingYards * .04 + s.passingTouchdowns * 4 - s.interceptionsThrown * 3;
  // (round-2 testers 6, 7: 87 of 87 winners were quarterbacks - a 2,500-yard back finished third, a 2,100-yard receiver
  // missed the top ten; a back's and a receiver's yards and touchdowns count more now)
  const rush = s.rushingYards * .085 + s.rushingTouchdowns * 6.5;
  const rec = s.receivingYards * .075 + s.receivingTouchdowns * 6;
  const ret = (s.kickReturnYards + s.puntReturnYards) * .02;
  const def = s.tackles * .35 + s.sacks * 6 + s.interceptions * 10 + s.forcedFumbles * 5;
  if (pos === 'QB') return pass + rush + (s.passAttempts > 150 && s.completions / s.passAttempts > .68 ? 15 : 0);
  if (pos === 'RB' || pos === 'FB') return rush + rec + ret;
  if (pos === 'WR' || pos === 'TE') return rec + rush + ret;
  return def + ret;
}
/** Voters love quarterbacks, like running backs, and need a monster year from anyone else. */
const POSITION: Record<string, number> = { QB: 1, RB: .9, FB: .5, WR: .7, TE: .5, CB: .4, S: .35, LB: .35, EDGE: .35, DT: .3 };
const statLine = (pos: string, s: CareerPlayerSeasonStats): string => {
  if (pos === 'QB') return `${s.completions}/${s.passAttempts}, ${s.passingYards} yd, ${s.passingTouchdowns} TD, ${s.interceptionsThrown} INT; ${s.rushingYards} rush yd, ${s.rushingTouchdowns} TD`;
  if (pos === 'RB' || pos === 'FB') return `${s.rushingAttempts} car, ${s.rushingYards} yd, ${s.rushingTouchdowns} TD; ${s.receptions} rec, ${s.receivingYards} yd`;
  if (pos === 'WR' || pos === 'TE') return `${s.receptions} rec, ${s.receivingYards} yd, ${s.receivingTouchdowns} TD`;
  return `${s.tackles} tackles, ${s.sacks} sacks, ${s.interceptions} INT, ${s.forcedFumbles} FF`;
};

/** The ballot: every player, scored (most first). The top four or five are the finalists. */
export function heismanBallot(save: CareerSave, week = save.season.week): HeismanCandidate[] {
  // (the poll as published - the Top 25 on the same screen; it recomputed a fresh one and disagreed with it)
  const published = save.season.rankings.filter((r) => r.week <= week).at(-1)?.rows ?? [];
  const rankOf = new Map<string, number>(published.length ? published.map((r) => [r.teamId, r.rank]) : rankedTeamIds(save, save.season, week).map((id, i) => [id, i + 1]));
  const champs = new Set(conferenceChampions(save));
  const out: HeismanCandidate[] = [];
  for (const s of Object.values(save.season.stats?.players ?? {})) {
    const p = save.players[s.playerId]; if (!p?.teamId || !save.programs[p.teamId]) continue;
    const prod = production(p.position, s); if (prod <= 0) continue;
    const t = save.season.stats.teams[p.teamId], wins = t?.wins ?? 0, losses = t?.losses ?? 0, games = Math.max(1, wins + losses);
    const rank = rankOf.get(p.teamId) ?? 99;
    // (the team: a winning record counts a lot, a conference title more, a top-4 or top-10 finish more again; an
    // unranked team's star is all but invisible)
    const team = (.45 + .55 * wins / games) * (champs.has(p.teamId) ? 1.25 : 1) * (rank <= 4 ? 1.3 : rank <= 10 ? 1.15 : rank <= 25 ? 1 : .6);
    const score = prod * (POSITION[p.position] ?? .3) * team;
    out.push({ playerId: p.id, name: p.name, position: p.position, teamId: p.teamId, score, points: 0, line: statLine(p.position, s), record: `${wins}-${losses}`, rank: rank <= 25 ? rank : null });
  }
  out.sort((a, b) => b.score - a.score);
  // (the points the way the real ballot reads: 3-2-1 from about 900 voters, the leader far ahead when the gap is big)
  const top = out.slice(0, 10), best = top[0]?.score ?? 1;
  return top.map((c) => ({ ...c, points: Math.round(2700 * Math.pow(c.score / best, 1.8)) }));
}

/** The vote: the winner and the finalists (the top four, or five when the fifth is close). */
export function voteHeisman(save: CareerSave, week = save.season.week): HeismanVote | null {
  const ballot = heismanBallot(save, week); if (!ballot.length) return null;
  const n = ballot.length > 4 && ballot[4]!.score >= ballot[3]!.score * .93 ? 5 : 4;
  return { year: save.year, winner: ballot[0]!, finalists: ballot.slice(0, n) };
}
