import { OVR_BASE_VALUE, POSITION_CAP, POSITION_MULTIPLIER, RECRUIT_SHARE, STAR_PREMIUM } from './data/marketConstants';
import { potentialOf } from './potential';
import type { SourcePosition } from './data/programTypes';
import type { CareerClass } from './types';

function interpolate(points: readonly (readonly [number, number])[], value: number): number {
  if (value <= points[0]![0]) {
    const [x1,y1] = points[0]!; const [x2,y2] = points[1]!;
    return y1 + (value - x1) / (x2 - x1) * (y2 - y1);
  }
  for (let index = 1; index < points.length; index += 1) {
    const [x2,y2] = points[index]!; const [x1,y1] = points[index - 1]!;
    if (value <= x2) return y1 + (value - x1) / (x2 - x1) * (y2 - y1);
  }
  return points[points.length - 1]![1];
}

export function baseValueForOverall(overall: number): number {
  return Math.max(5_000, interpolate(OVR_BASE_VALUE, overall));
}

export function playerMarketValue(position: SourcePosition, overall: number, stars = 3, playerClass: CareerClass = 'JR'): number {
  let premium = STAR_PREMIUM[stars] ?? STAR_PREMIUM[0]!;
  if (stars === 4 && playerClass === 'FR') premium *= 1.10;
  if (stars === 4 && playerClass === 'SO') premium *= 1.05;
  if (stars === 5 && playerClass === 'FR') premium *= 1.20;
  if (stars === 5 && playerClass === 'SO') premium *= 1.10;
  const raw = baseValueForOverall(overall) * POSITION_MULTIPLIER[position] * premium;
  return Math.min(POSITION_CAP[position], Math.max(5_000, Math.round(raw / 5_000) * 5_000));
}


/** THE PRICE LEVEL (6 Oct): prices are what the market can bear. A fixed price list could not be: players grow, so a
 *  roster cost more every year until the money ran out (by the third year nobody could sign a class). Each offseason
 *  the level moves (halfway) to where the returning players and the class about to sign cost MARKET_FILL of what the
 *  programs have for players: a league flush with money pays more for everybody, a tight one less. */
export const MARKET_FILL = 0.92;
export const marketIndexOf = (save: { marketIndex?: number; positionIndex?: Record<string, number> }, position?: string) => (save.marketIndex ?? 1) * (position ? save.positionIndex?.[position] ?? 1 : 1);
/**
 * WHAT THE PORTAL PAID (6 Oct, the user: "market prices updated every year based on what was spent on the portal...
 * if every star RB is getting $500k to $1mil, even if your star RB likes your school he will try the portal if you're
 * only paying him $200,000"). After each portal every position's price moves halfway (in ratio) toward what its
 * transfers were really paid against their market value; the positions are then rebalanced so that, players weighted,
 * they average 1 (the price level, marketIndex, sets how high the whole market is). A position bid up in the portal is
 * worth more to everybody who plays it next year - and a starter paid the old price asks for the new one at retention,
 * or leaves.
 */
export function updatePositionPrices(current: Record<string, number> | undefined, log: readonly { position: string; paid: number; value: number }[], counts: Record<string, number>): Record<string, number> {
  const next: Record<string, number> = { ...(current ?? {}) };
  const by = new Map<string, number[]>();
  for (const x of log) if (x.value > 0 && x.paid > 0) { if (!by.has(x.position)) by.set(x.position, []); by.get(x.position)!.push(x.paid / x.value); }
  for (const [pos, r] of by) {
    // (enough signings to mean something; kickers, punters, snappers and fullbacks are too few and too cheap to set a price)
    if (r.length < 8 || ['K', 'P', 'LS', 'FB'].includes(pos)) continue;
    const med = r.slice().sort((a, b) => a - b)[r.length >> 1]!;
    // (halfway toward what it was paid, at most 12% a year, and leaning back toward an even market: winning bids beat the
    // ask by a quarter, so measured alone a position bid for every year rose every year - running backs 1.15, 1.30, 1.50)
    const old = next[pos] ?? 1;
    next[pos] = Math.max(0.5, Math.min(2.5, Math.pow(old, 0.85) * Math.max(0.88, Math.min(1.12, Math.sqrt(med)))));
  }
  let w = 0, t = 0;
  for (const [pos, n] of Object.entries(counts)) { w += n; t += n * (next[pos] ?? 1); }
  const k = w > 0 && t > 0 ? w / t : 1;
  for (const pos of Object.keys(next)) next[pos] = Math.round(next[pos]! * k * 1000) / 1000;
  return next;
}
export function nextMarketIndex(current: number, supply: number, demandAtOne: number): number {
  const target = Math.max(0.5, Math.min(2, (MARKET_FILL * supply) / Math.max(1, demandAtOne)));
  return Math.round(Math.max(0.5, Math.min(2, current * 0.5 + target * 0.5)) * 1000) / 1000;
}
/** A high-school recruit's asking price: what he is projected to become (his senior overall at his development
 *  outlook), at the share of a veteran's price his stars earn (RECRUIT_SHARE). */
export function recruitAsk(position: SourcePosition, overall: number, stars: number, outlook: number): number {
  const projected = potentialOf(overall, 'FR', outlook);
  const share = RECRUIT_SHARE[stars] ?? RECRUIT_SHARE[0]!;
  return Math.max(5_000, Math.round(playerMarketValue(position, projected, stars, 'FR') * share / 5_000) * 5_000);
}
