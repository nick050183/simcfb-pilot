// POTENTIAL: what a player can develop into. The career has no ceiling number: a player grows every week by his
// development outlook (1-99, development.ts), his class (the young grow fastest), the coaching and the practice time,
// and the higher a rating already is the harder the next point (ratingDiminishingReturn). His potential is that growth
// carried to the end of his eligibility with a normal staff and a balanced week: his overall as a senior, if the
// outlook holds. (Breakthroughs and setbacks move the outlook, so the potential moves too.)
import { ceilingOf, ratingDiminishingReturn } from './development';

// a year's growth at an average outlook and an average rating (fitted 6 Oct by potential.test.ts to a real career year:
// the first year of the projection against what players really gained, FR 6.6 / SO 5.2 / JR 3.9; a senior about +3)
// (6 Oct, refitted after growth toward each player's ceiling: FR 6.2 / SO 4.8 / JR 3.6 a year)
const YEAR: Record<string, number> = { FR: 11.4, SO: 6.5, JR: 4.3, SR: 3.0 };
const ORDER = ['FR', 'SO', 'JR', 'SR'];
const AVG_OUTLOOK = 70, AVG_OVR = 68;

/** The overall a player is on course to reach by the end of his senior year. */
export function potentialOf(overall: number, cls: string, outlook: number): number {
  let ovr = overall;
  const pace = (0.45 + outlook / 99) / (0.45 + AVG_OUTLOOK / 99);
  for (let i = Math.max(0, ORDER.indexOf(cls)); i < ORDER.length; i++) {
    const harder = ratingDiminishingReturn(ovr, ceilingOf(outlook)) / ratingDiminishingReturn(AVG_OVR, ceilingOf(AVG_OUTLOOK));
    ovr += YEAR[ORDER[i]!]! * pace * Math.max(0.12, Math.min(1.6, harder));
  }
  return Math.max(overall, Math.min(99, Math.round(ovr)));
}
/** A word for the gap between what he is and what he can be. */
export const potentialWord = (overall: number, pot: number) => (pot - overall >= 18 ? 'very high' : pot - overall >= 11 ? 'high' : pot - overall >= 5 ? 'some' : 'little');
