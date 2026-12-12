import type { CoachRatings, SourcePosition } from './data/programTypes';

export function clamp(value: number, min: number, max: number): number { return Math.max(min, Math.min(max, value)); }

export function calculateMagnetism(clout: number, hcRecruiter: number): number {
  return clamp(Math.round(clout * .65 + hcRecruiter * .35 + Math.max(0, hcRecruiter - 90) * .20), 1, 99);
}

const OFFENSE = new Set<SourcePosition>(['QB','RB','FB','WR','TE','OT','OG','C']);
export function coordinatorRecruitingBonus(position: SourcePosition, oc: CoachRatings, dc: CoachRatings): number {
  const recruiter = OFFENSE.has(position) ? oc.recruiter : dc.recruiter;
  return (recruiter - 50) * .08;
}

