/**
 * Program and coach identity, shared by every domain.
 *
 * Career owns programs and staff. Simulation only needs to know enough about
 * a program to label and colour a team sheet and to carry the three
 * coordinators through a game; UI needs the same to render them. Those few
 * pure-data shapes live here so simulation never has to import career.
 *
 * This file is a contract: data shapes only, no logic.
 */

export type ProgramConference = 'SEC' | 'Big Ten' | 'ACC' | 'Big 12' | 'Independent';

export type CoachRole = 'HC' | 'OC' | 'DC';

export interface ProgramColors {
  readonly primary: string;
  readonly secondary: string;
  readonly accent?: string;
}

export interface CoachRatings {
  readonly offenseDeveloper: number;
  readonly defenseDeveloper: number;
  readonly recruiter: number;
  readonly motivator: number;
}

export interface ProgramCoach {
  readonly id: string;
  readonly teamId: string;
  readonly name: string;
  readonly role: CoachRole;
  readonly ratings: CoachRatings;
}
