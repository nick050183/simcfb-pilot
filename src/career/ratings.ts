import type { SourcePlayerRatings, SourcePosition } from './data/programTypes';
import type { Rng } from './shared/rng';

export const POSITION_CORE: Readonly<Record<SourcePosition, readonly (keyof SourcePlayerRatings)[]>> = {
  QB:['AWR','THP','THA','BSC'],RB:['SPD','AGI','ELU','BSC','AWR'],FB:['STR','RBK','BSC','AWR'],WR:['SPD','AGI','CTH','RTE','AWR'],TE:['CTH','RTE','RBK','PBK','STR'],
  OT:['STR','AWR','RBK','PBK'],OG:['STR','AWR','RBK','PBK'],C:['STR','AWR','RBK','PBK'],DT:['STR','AWR','TAK','PRS','BSH'],EDGE:['SPD','STR','AWR','TAK','PRS','BSH'],
  LB:['SPD','AWR','TAK','COV','BSH'],CB:['SPD','AGI','AWR','TAK','COV'],S:['SPD','AGI','AWR','TAK','COV'],K:['AWR','KST','KAC'],P:['AWR','PAC','PST'],LS:['AWR','STR','RBK','PBK'],
};
/** Permanent execution skills trained by POSITION_SKILL. Awareness and raw physical traits are deliberately excluded. */
export const POSITION_SKILLS: Readonly<Record<SourcePosition, readonly (keyof SourcePlayerRatings)[]>> = {
  QB:['THP','THA','BSC'],RB:['ELU','BSC','CTH'],FB:['RBK','PBK','BSC'],WR:['CTH','RTE','BSC','ELU'],TE:['CTH','RTE','RBK','PBK','BSC'],
  OT:['RBK','PBK'],OG:['RBK','PBK'],C:['RBK','PBK'],DT:['TAK','PRS','BSH'],EDGE:['TAK','PRS','BSH'],LB:['TAK','COV','BSH','PRS'],CB:['COV','TAK'],S:['COV','TAK'],
  K:['KST','KAC'],P:['PST','PAC'],LS:['RBK','PBK'],
};
/** Raw traits trained slowly by PHYSICAL. */
export const POSITION_PHYSICAL: Readonly<Record<SourcePosition, readonly (keyof SourcePlayerRatings)[]>> = {
  QB:['AGI','DUR'],RB:['SPD','AGI','STR','DUR'],FB:['STR','DUR'],WR:['SPD','AGI','DUR'],TE:['STR','AGI','DUR'],OT:['STR','AGI','DUR'],OG:['STR','AGI','DUR'],C:['STR','AGI','DUR'],
  DT:['STR','AGI','DUR'],EDGE:['SPD','AGI','STR','DUR'],LB:['SPD','AGI','STR','DUR'],CB:['SPD','AGI','DUR'],S:['SPD','AGI','STR','DUR'],K:['STR','DUR'],P:['STR','DUR'],LS:['STR','DUR'],
};
const KEYS: readonly (keyof SourcePlayerRatings)[]=['SPD','AGI','STR','AWR','ELU','BSC','CTH','RTE','THP','THA','RBK','PBK','TAK','COV','PRS','BSH','PAC','PST','KST','KAC','RTL','DUR'];
const SPEED: Readonly<Record<SourcePosition,number>>={QB:70,RB:85,FB:68,WR:88,TE:73,OT:55,OG:52,C:50,DT:62,EDGE:77,LB:78,CB:90,S:84,K:65,P:62,LS:58};
const WEIGHT: Readonly<Record<SourcePosition,number>>={QB:215,RB:205,FB:240,WR:190,TE:245,OT:305,OG:310,C:300,DT:295,EDGE:260,LB:230,CB:190,S:205,K:185,P:195,LS:230};

export function calculateOverall(position: SourcePosition, ratings: SourcePlayerRatings): number {
  const core=POSITION_CORE[position]; return Math.round(core.reduce((sum,key)=>sum+ratings[key],0)/core.length);
}
export function generatedWeight(position: SourcePosition, rng: Rng): number { return Math.round(WEIGHT[position]+rng.range(-8,9)); }
export function generateRatings(position: SourcePosition, target: number, rng: Rng): SourcePlayerRatings {
  const core=new Set(POSITION_CORE[position]); const result={} as Record<keyof SourcePlayerRatings,number>;
  for(const key of KEYS){
    let mean=core.has(key)?target:Math.min(target-20,42);
    if(key==='SPD') mean=core.has(key)?(SPEED[position]+target)/2:SPEED[position];
    if(key==='DUR') mean=Math.max(50,target-4); if(key==='RTL') mean=Math.max(20,100-target);
    result[key]=Math.max(0,Math.min(99,Math.round(mean+rng.gaussian()*3)));
  }
  // Bring the core average back to the authored target after lumpy generation.
  const delta=target-calculateOverall(position,result); for(const key of POSITION_CORE[position]) result[key]=Math.max(0,Math.min(99,result[key]+delta));
  return result;
}
