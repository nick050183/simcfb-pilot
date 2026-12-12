type Attributes = Readonly<Record<string, number>>;

/**
 * Program identity and the roster position taxonomy are cross-domain
 * contracts, declared in `shared/contracts` so that simulation and UI can name
 * a program without importing career. They are re-exported here because career
 * is where they are principally used, and every existing importer reads them
 * from this module.
 */
export type {
  CoachRatings,
  CoachRole,
  ProgramCoach,
  ProgramColors,
  ProgramConference,
} from '../shared/contracts/program';
export type { SourcePosition } from '../shared/contracts/positions';

import type {
  CoachRole,
  ProgramCoach,
  ProgramColors,
  ProgramConference,
} from '../shared/contracts/program';
import type { SourcePosition } from '../shared/contracts/positions';

export interface SourcePlayerRatings {
  readonly SPD: number;
  readonly AGI: number;
  readonly STR: number;
  readonly AWR: number;
  readonly ELU: number;
  readonly BSC: number;
  readonly CTH: number;
  readonly RTE: number;
  readonly THP: number;
  readonly THA: number;
  readonly RBK: number;
  readonly PBK: number;
  readonly TAK: number;
  readonly COV: number;
  readonly PRS: number;
  readonly BSH: number;
  readonly PAC: number;
  readonly PST: number;
  readonly KST: number;
  readonly KAC: number;
  readonly RTL: number;
  readonly DUR: number;
}

export interface ProgramPlayer {
  readonly id: string;
  readonly teamId: string;
  readonly name: string;
  readonly position: SourcePosition;
  readonly class: string;
  readonly recruitingStars: number;
  /** Playing weight in pounds. Converted only for the simulator's documented weight curve. */
  readonly weight: number;
  readonly archetype: string;
  readonly overall: number;
  readonly isResearchAnchor: boolean;
  readonly depthIndex: number;
  readonly ratings: SourcePlayerRatings;
  readonly scoutingNote: string;
}

export interface ProgramLocation {
  readonly latitude: number;
  readonly longitude: number;
}

export interface CollegeProgram {
  readonly id: string;
  readonly sourceSchool: string;
  readonly displayName: string;
  readonly nickname: string;
  readonly conference: ProgramConference;
  readonly city: string;
  readonly state: string;
  readonly colors: ProgramColors;
  readonly location: ProgramLocation;
  /** The immutable 105-player source roster. */
  readonly roster: readonly ProgramPlayer[];
  readonly coaches: Readonly<Record<CoachRole, ProgramCoach>>;
}

/** Useful to tests and roster UI without making the game engine understand source schemas. */
export interface AdaptedSourcePlayer {
  readonly sourcePlayerId: string;
  readonly attrs: Attributes;
}
