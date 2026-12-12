import type { SourcePosition } from './programTypes';

// THE NIL MARKET'S PRICE LEVEL (6 Oct, the user: "schools usually run out of NIL money, not have a ton left over"):
// what a player of this overall is worth at an EDGE/WR's price (POSITION_MULTIPLIER scales it by position). Set so
// a program's roster at market fills about its player budget, as real rosters do (the average Power Four roster
// costs about $23M a year; a starting QB $1.5-2M, an elite one $3-6M, a top tackle or edge $1M+). It was about a
// third of that: the median program sat on half its budget.
export const OVR_BASE_VALUE: readonly (readonly [number, number])[] = [
  [50,10_000],[60,35_000],[65,85_000],[70,180_000],[75,360_000],[80,670_000],[82,840_000],
  [85,1_150_000],[88,1_500_000],[90,1_850_000],[92,2_200_000],[95,2_850_000],[97,3_300_000],[99,3_800_000],
];
export const POSITION_MULTIPLIER: Readonly<Record<SourcePosition, number>> = {
  QB:2.00, WR:1.00, EDGE:1.00, OT:.90, DT:.85, CB:.80, S:.65, RB:.60, LB:.60, OG:.55, TE:.50, C:.50,
  FB:.15, K:.12, P:.10, LS:.05,
};
export const POSITION_CAP: Readonly<Record<SourcePosition, number>> = {
  QB:6_500_000,WR:3_500_000,EDGE:3_500_000,DT:3_000_000,OT:3_000_000,RB:2_000_000,
  CB:2_500_000,S:2_000_000,TE:1_500_000,OG:1_500_000,C:1_500_000,LB:1_800_000,
  FB:400_000,K:350_000,P:300_000,LS:150_000,
};
export const STAR_PREMIUM: Readonly<Record<number, number>> = { 0:.92, 1:.92, 2:.95, 3:1, 4:1.08, 5:1.18 };
// A high-school recruit is priced on what he is expected to become (his projected senior overall), at a share of a
// veteran's price that grows with his stars: a 5-star is paid like the player he will be, a 3-star like a prospect.
export const RECRUIT_SHARE: Readonly<Record<number, number>> = { 0:.05, 1:.05, 2:.09, 3:.17, 4:.45, 5:.70 };
