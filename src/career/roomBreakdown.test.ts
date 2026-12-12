// Next year's room line by line (9 Oct, the owner: "Not quite sure how it is even calculated"): the lines the Recruiting
// tab shows must add up to the figure it shows, in the season (a guess at next year) and in the offseason (this year).
import { describe, expect, it } from 'vitest';
import { createCareer, DONOR_PAY } from './state';
import { budgetSummary, roomBreakdown, type RoomBreakdown } from './economy';
import type { CareerOffer, CareerSave } from './types';

const sum = (r: RoomBreakdown) => r.budget + r.donor + r.extra - r.coaches - r.players - r.committed - r.coachOffers;

describe("next year's room, line by line", () => {
  const s0 = createCareer('florida', 20261009), id = s0.userTeamId;
  // (every part non-zero: a buyout, bowl and booster money, a committed recruit, a coach offer over the man in the seat)
  const p = { ...s0.programs[id]!, deadMoney: 400_000, boosterPay: 1_000_000, postseasonPay: 2_000_000, scheduleRevenueBonus: 6_000_000 };
  const recruit = s0.recruits.find((r) => r.signingStatus !== 'SIGNED')!;
  const offers: CareerOffer[] = [...s0.offers,
    { id: 'recruit-x', teamId: id, targetId: recruit.id, kind: 'RECRUIT', amount: 900_000, status: 'ACTIVE' },
    { id: 'coach-x', teamId: id, targetId: 'nobody', kind: 'COACH', coachRole: 'OC', amount: (p.staff.OC?.salary ?? 0) + 300_000, status: 'ACTIVE' }];
  const base: CareerSave = { ...s0, programs: { ...s0.programs, [id]: p }, offers,
    recruits: s0.recruits.map((r) => (r.id === recruit.id ? { ...r, committedTeamId: id } : r)) };

  for (const phase of ['REGULAR_SEASON', 'SCHEDULE_SELECTION', 'PORTAL', 'SPRING'] as const) it(`adds up in ${phase}`, () => {
    const s: CareerSave = { ...base, phase }, prog = s.programs[id]!;
    const r = roomBreakdown(s, prog), b = budgetSummary(s, prog);
    const season = phase === 'REGULAR_SEASON' || phase === 'SCHEDULE_SELECTION';
    expect(r.season).toBe(season);
    expect(r.nextYear).toBe(b.nextYear);
    expect(sum(r)).toBeCloseTo(b.nextYear, 0);
    expect(r.committed).toBe(900_000);
    expect(r.coachOffers).toBe(300_000);
    expect(r.coaches).toBe(b.coachPayroll - 400_000);
    if (season) {
      expect(r.budget).toBe(prog.basePersonnelBudget);
      expect(r.extra).toBe(1_500_000);
      expect(r.seniors).toBeGreaterThan(0);
      expect(r.players).toBe(b.playerPayroll - r.seniors);
    } else {
      expect(r.budget).toBe(prog.annualBudget);
      expect(r.extra).toBe(0);
      expect(r.players).toBe(b.playerPayroll);
    }
    expect(r.donor).toBe(0);
  });
});

// (10 Oct, overnight testers: a donor-start Kansas State showed $13.1M of room in week 7 against $29.2M real. The donor's
// money is certain while he pays: in full, never in the half of this year's extra money.)
describe("next year's room counts the donor", () => {
  const seed = 7, team = 'kansas-state';
  const plain = createCareer(team, seed, 'as-is'), donor = createCareer(team, seed, 'donor'), builder = createCareer(team, seed, 'builder');
  const room = (s: CareerSave) => budgetSummary(s, s.programs[team]!).nextYear;

  it('in the first season, all of it (it is in the budget, not the bonus)', () => {
    expect(room(donor) - room(plain)).toBe(DONOR_PAY);
    const r = roomBreakdown(donor, donor.programs[team]!);
    expect(r.donor).toBe(DONOR_PAY);
    expect(r.donorThrough).toBe(donor.year + 4);
    expect(r.extra).toBe(0);
    expect(sum(r)).toBeCloseTo(r.nextYear, 0);
  });
  it('for the builder, his salary', () => {
    const p = builder.programs[team]!, r = roomBreakdown(builder, p);
    expect(r.donor).toBe(p.staff.HC!.salary);
    expect(sum(r)).toBeCloseTo(r.nextYear, 0);
  });
  it('in a later season, all of it while he pays next year, and none of it in the half', () => {
    const p0 = donor.programs[team]!, year = 2028;
    // (as the new year sets it: the bonus holds the donor, the boosters, the bowl and the games)
    const p = { ...p0, scheduleRevenueBonus: DONOR_PAY + 1_000_000 + 2_000_000 + 4_000_000, boosterPay: 1_000_000, postseasonPay: 2_000_000, donorPay: DONOR_PAY };
    const at = (through: number) => { const q = { ...p, donor: { pay: DONOR_PAY, through } }; const s: CareerSave = { ...donor, year, programs: { ...donor.programs, [team]: q } }; return roomBreakdown(s, q); };
    const paying = at(2030), last = at(2028);
    expect(paying.extra).toBe(2_000_000);
    expect(paying.donor).toBe(DONOR_PAY);
    expect(last.extra).toBe(2_000_000);
    expect(last.donor).toBe(0);
    expect(paying.nextYear - last.nextYear).toBe(DONOR_PAY);
    expect(sum(paying)).toBeCloseTo(paying.nextYear, 0);
  });
  it('a program without a donor is unchanged', () => {
    const p = plain.programs[team]!, r = roomBreakdown(plain, p);
    expect(r.donor).toBe(0);
    expect(r.nextYear).toBe(p.basePersonnelBudget + r.extra - r.coaches - r.players - r.committed - r.coachOffers);
  });
});
