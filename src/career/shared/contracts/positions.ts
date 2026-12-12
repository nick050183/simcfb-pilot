/**
 * The roster position taxonomy, shared by every domain.
 *
 * A `SourcePosition` is what a real player IS — the position a recruit is
 * scouted at, developed at, and carried on the roster as. It is deliberately
 * separate from the simulation's `PositionId`, which is a SLOT on the field
 * (LT, WR3, CB_DIME). Career owns the player; simulation owns the slot; the
 * mapping between them lives in `simulation/game/rosterSlots.ts`.
 *
 * This file is a contract: a closed union with no logic. Nothing else belongs
 * in it.
 */

export type SourcePosition =
  | 'QB' | 'RB' | 'FB' | 'WR' | 'TE' | 'OT' | 'OG' | 'C'
  | 'DT' | 'EDGE' | 'LB' | 'CB' | 'S' | 'K' | 'P' | 'LS';
