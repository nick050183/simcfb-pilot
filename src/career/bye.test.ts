// A bye week: no game to prepare for (the game-prep time goes to development, no game plan), for the user and the CPU.
import { describe, expect, it } from 'vitest';
import { createCareer } from './state';
import { byeSplit, gameWeek, runWeek, userPlan } from './weekly';

describe('the bye week', () => {
  it('skips the game prep', () => {
    const save = createCareer('georgia', 3);           // (Georgia's 2026 opener is week 2: week 1 is a bye)
    expect(gameWeek(save, 'georgia')).toBe(false);
    expect(gameWeek(save, 'usc')).toBe(true);
    const plan = userPlan(save);
    expect(byeSplit(plan.split)).toEqual({ game: 0, dev: plan.split.dev + plan.split.game, rec: plan.split.rec });
    const after = runWeek(save);
    expect(after.programs.georgia!.preparation.gamePlan).toBeFalsy();
    expect(after.programs.usc!.preparation.gamePlan).toBeTruthy();
    expect(after.practice.weeklyPlan).toEqual(save.practice.weeklyPlan);   // (the user's plan is kept for next week)
  });
});
