/**
 * What a 105-man roster is supposed to look like, and where a program is short.
 *
 * This is roster CONSTRUCTION, not a decision: it states the target shape of a
 * scholarship roster and reports the gaps against it. Career uses it to fill
 * out a roster at finalization; the CPU reads the same gaps when it decides
 * whom to chase. Neither the ordering nor the targets encode a preference
 * about what to do about a hole — that is `cpu/world/rosterAi`'s business.
 */

import type { SourcePosition } from './shared/contracts/positions';
import type { CareerSave } from './types';
import { retentionAssessment } from './retention';
import { calculateMagnetism } from './magnetism';

export const ROSTER_TARGET:Readonly<Record<SourcePosition,number>>={QB:5,RB:5,FB:1,WR:13,TE:6,OT:8,OG:8,C:4,DT:9,EDGE:9,LB:11,CB:12,S:9,K:2,P:2,LS:1};
export const ROSTER_MINIMUM:Readonly<Record<SourcePosition,number>>={QB:2,RB:4,FB:1,WR:8,TE:3,OT:4,OG:4,C:2,DT:6,EDGE:3,LB:6,CB:5,S:2,K:1,P:1,LS:1};

/** Positions below their target, emptiest first. */
export function positionNeeds(save:CareerSave,teamId:string):SourcePosition[]{const program=save.programs[teamId];if(!program)return[];const counts={} as Record<SourcePosition,number>;for(const id of program.roster){const p=save.players[id];if(p)counts[p.position]=(counts[p.position]??0)+1;}return (Object.keys(ROSTER_TARGET) as SourcePosition[]).filter(pos=>(counts[pos]??0)<ROSTER_TARGET[pos]).sort((a,b)=>((counts[a]??0)/ROSTER_TARGET[a])-((counts[b]??0)/ROSTER_TARGET[b]));}

/**
 * ROOM AT A POSITION (6 Oct, the playtest: CPU programs carried up to 11 quarterbacks - Oklahoma State signed six in one
 * class - and 16 tackles, 21 corners, 5 long snappers; recruiting liked a needed position but never minded a full one).
 * What next year's roster still has room for at each position: its target less the players who will be there (in the
 * season, not this year's seniors) and the recruits committed and not yet signed. The CPU offers, takes commitments and
 * signs only where there is room.
 */
const SEASON_PHASES = new Set(['REGULAR_SEASON', 'CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF', 'SCHEDULE_SELECTION']);
// (in the season a staff counts its returning players by the chance each stays - about a fifth of a roster goes to the
// portal every offseason - so it recruits for the places that will open, as real staffs do; counted as certain, a
// program with few seniors saw no room, signed no class, and was left with holes)
export function positionRoom(save:CareerSave,teamId:string):Map<SourcePosition,number>{
  const room=new Map<SourcePosition,number>(Object.entries(ROSTER_TARGET) as [SourcePosition,number][]);
  const season=SEASON_PHASES.has(save.phase),program=save.programs[teamId];
  const mag=program?.staff.HC?calculateMagnetism(program.clout,program.staff.HC.ratings.recruiter):70;
  for(const id of program?.roster??[]){const p=save.players[id];if(!p||(season&&p.class==='SR'))continue;const stays=season?1-retentionAssessment(p,mag).probability:1;room.set(p.position,(room.get(p.position)??0)-stays);}
  for(const [k,v] of room)room.set(k,Math.round(v));
  for(const r of save.recruits)if(r.committedTeamId===teamId&&r.signingStatus!=='SIGNED')room.set(r.position,(room.get(r.position)??0)-1);
  return room;
}
