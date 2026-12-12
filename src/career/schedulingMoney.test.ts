// What Scheduling promises from next season's games is what lands in next year's budget (10 Oct, overnight testers: the
// screen showed +$4.05M and $3.85M landed, 5-8% high in every run - it priced today's standing, every rival at home).
import { describe, expect, it } from 'vitest';
import { createCareer } from './state';
import { acceptOocOffer, landedGamePayouts, oocOffers, oocSelectionLimit, scheduledGamesMoney } from './schedulingMarket';
import { beginNextOffseason } from './progression';
import type { CareerSave } from './types';

describe('the scheduling money', () => {
  it('promises what the new year pays, rival included', () => {
    let s: CareerSave = { ...createCareer('florida', 20261010), phase: 'SCHEDULE_SELECTION' };
    // (one of each venue where the list allows it)
    for (const venue of ['AWAY', 'NEUTRAL', 'HOME'] as const) {
      if (s.season.nextSeasonOocSelections.length >= oocSelectionLimit(s)) break;
      const o = oocOffers(s).find((x) => x.venues.includes(venue)); if (o) s = acceptOocOffer(s, o.opponentId, venue);
    }
    expect(s.season.nextSeasonOocSelections.length).toBe(oocSelectionLimit(s));
    expect(Object.keys(landedGamePayouts(s))).toContain('florida-state');
    const promised = scheduledGamesMoney(s);
    const p = beginNextOffseason(s).programs.florida!;
    const landed = p.scheduleRevenueBonus - (p.boosterPay ?? 0) - (p.postseasonPay ?? 0) - (p.donorPay ?? 0);
    expect(promised).toBe(landed);
  });
});
