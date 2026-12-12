import type { SourcePosition } from './data/programTypes';

const OFFENSE=new Set<SourcePosition>(['QB','RB','FB','WR','TE','OT','OG','C','K','P','LS']);
const CLOSE=new Set(['C|OG','OG|OT','CB|S','EDGE|LB','DT|EDGE','TE|WR','FB|RB']);
const FAMILY:Readonly<Record<SourcePosition,string>>={QB:'backfield',RB:'skill',FB:'skill',WR:'skill',TE:'skill',OT:'line',OG:'line',C:'line',DT:'front',EDGE:'front',LB:'front',CB:'secondary',S:'secondary',K:'special',P:'special',LS:'special'};
const pair=(a:SourcePosition,b:SourcePosition):string=>a<b?`${a}|${b}`:`${b}|${a}`;

/** Contextual job knowledge only. The player's stored AWR is never mutated. */
export function outOfPositionAwarenessPenalty(native:SourcePosition,assignment:SourcePosition):number{
  if(native===assignment)return 0;if(native==='WR'&&assignment==='RB')return 20;if(native==='WR'&&assignment==='CB')return 40;
  if(CLOSE.has(pair(native,assignment)))return 8;
  const sameSide=OFFENSE.has(native)===OFFENSE.has(assignment);if(!sameSide)return 40;
  if(FAMILY[native]===FAMILY[assignment])return 14;
  if(FAMILY[native]==='special'||FAMILY[assignment]==='special')return 32;
  return 24;
}
export function effectiveAwareness(base:number,native:SourcePosition,assignment:SourcePosition,playFamiliarity=0):number{return Math.max(0,Math.min(99,base-outOfPositionAwarenessPenalty(native,assignment)+playFamiliarity));}
