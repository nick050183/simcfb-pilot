/**
 * Recruiting class rankings, for all sixty-eight programs.
 *
 * Career owns this because a recruiting class is a fact about the persistent
 * world — who signed where, and how good that is — rather than a decision or a
 * rendering concern. The UI reads the rows; the CPU is free to read them too if
 * it ever wants to know how it is doing.
 *
 * THE SCORING SYSTEM, AND WHY IT IS SHAPED LIKE THIS.
 *
 * Every published recruiting ranking has to answer the same argument: is a
 * class of four five-stars better than a class of twenty-five threes? Both
 * answers alone are wrong. A rating that is purely the sum of its prospects
 * rewards a program that signs ninety walk-ons; a rating that is purely the
 * average rewards a program that signs one player and stops.
 *
 * So a class score is the sum of a per-prospect value that rises much faster
 * than star rating does — a five-star is worth roughly six ordinary threes, not
 * 5/3 of one — with each successive signee counted for slightly less than the
 * one above him. That decay is what stops depth from being free while still
 * making it worth something: the twentieth signee in a class still adds, and
 * still adds less than the second.
 */

import type { CareerSave, TeamId } from './types';

export interface RecruitingClassRow {
  readonly teamId: TeamId;
  /** 1 is the best class in the country. */
  readonly rank: number;
  readonly score: number;
  /** Signed, plus anyone currently committed but not yet signed. */
  readonly commits: number;
  readonly signed: number;
  /** How many of each star rating, indexed 0-5. */
  readonly starBreakdown: readonly number[];
  readonly fiveStars: number;
  readonly fourStars: number;
  /** Mean overall rating of the class, 0 for an empty one. */
  readonly averageQuality: number;
  /** Mean star rating, the number usually quoted next to a class. */
  readonly averageStars: number;
  /** The best prospect in the class, for a headline. */
  readonly headlinerId: string | null;
}

const CLASS = {
  /**
   * What one prospect is worth, by star rating.
   *
   * Deliberately convex. The gap between a four and a five is bigger than the
   * gap between a two and a three, because that is what the gap in outcomes
   * looks like, and a linear table makes an elite class indistinguishable from
   * a large one.
   */
  starValue: [12, 12, 24, 46, 92, 190] as const,
  /**
   * How much a prospect's own overall rating moves his value either side of his
   * star rating. A 79-overall three-star is a real prospect and a 58 is not.
   */
  qualityWeight: 1.6,
  qualityCentre: 62,
  /**
   * Each successive signee, ranked best first, counts for this share of the
   * previous one's weight — down to a floor, so depth never becomes worthless.
   */
  depthDecay: 0.965,
  depthFloor: 0.45,
  /** A committed-but-unsigned prospect counts, but not as much as a signature. */
  commitShare: 0.8,
} as const;

function prospectValue(stars: number, overall: number): number {
  const base = CLASS.starValue[Math.max(0, Math.min(5, Math.round(stars)))] ?? CLASS.starValue[0];
  return Math.max(4, base + (overall - CLASS.qualityCentre) * CLASS.qualityWeight);
}

interface ClassMember {
  readonly id: string;
  readonly stars: number;
  readonly overall: number;
  readonly signedHere: boolean;
}

function membersByTeam(save: CareerSave): Map<TeamId, ClassMember[]> {
  const byTeam = new Map<TeamId, ClassMember[]>();
  for (const teamId of Object.keys(save.programs)) byTeam.set(teamId, []);
  for (const recruit of save.recruits) {
    const teamId = recruit.signedTeamId ?? recruit.committedTeamId;
    if (teamId === null || !byTeam.has(teamId)) continue;
    byTeam.get(teamId)!.push({
      id: recruit.id,
      stars: recruit.stars,
      overall: recruit.overall,
      signedHere: recruit.signingStatus === 'SIGNED' && recruit.signedTeamId === teamId,
    });
  }
  return byTeam;
}

function scoreClass(members: readonly ClassMember[]): {
  readonly score: number;
  readonly headlinerId: string | null;
} {
  const ranked = [...members].sort(
    (a, b) => b.stars - a.stars || b.overall - a.overall || a.id.localeCompare(b.id),
  );
  let score = 0;
  for (const [index, member] of ranked.entries()) {
    const depth = Math.max(CLASS.depthFloor, CLASS.depthDecay ** index);
    score += prospectValue(member.stars, member.overall) *
      depth *
      (member.signedHere ? 1 : CLASS.commitShare);
  }
  return { score, headlinerId: ranked[0]?.id ?? null };
}

/**
 * Every program's class, ranked. Sorted best first; ties break on the number of
 * signatures and then on team id, so the order is stable across a save.
 */
export function recruitingClassRankings(save: CareerSave): readonly RecruitingClassRow[] {
  const byTeam = membersByTeam(save);
  const scored = [...byTeam.entries()].map(([teamId, members]) => {
    const { score, headlinerId } = scoreClass(members);
    const starBreakdown = [0, 0, 0, 0, 0, 0];
    for (const member of members) {
      const bucket = Math.max(0, Math.min(5, Math.round(member.stars)));
      starBreakdown[bucket] = (starBreakdown[bucket] ?? 0) + 1;
    }
    const signed = members.filter((member) => member.signedHere).length;
    return {
      teamId,
      score: Math.round(score * 10) / 10,
      commits: members.length,
      signed,
      starBreakdown,
      fiveStars: starBreakdown[5]!,
      fourStars: starBreakdown[4]!,
      averageQuality: members.length === 0
        ? 0
        : Math.round(members.reduce((sum, m) => sum + m.overall, 0) / members.length * 10) / 10,
      averageStars: members.length === 0
        ? 0
        : Math.round(members.reduce((sum, m) => sum + m.stars, 0) / members.length * 100) / 100,
      headlinerId,
    };
  });
  return scored
    .sort((a, b) => b.score - a.score || b.signed - a.signed || a.teamId.localeCompare(b.teamId))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

/** One program's row, for a screen that only needs the user's own class. */
export function recruitingClassFor(save: CareerSave, teamId: TeamId): RecruitingClassRow {
  const row = recruitingClassRankings(save).find((item) => item.teamId === teamId);
  if (row === undefined) throw new Error(`Unknown program ${teamId}`);
  return row;
}
