// An all-in week (9 Oct): the whole week on the game. The CPU staffs (and the user's, on Auto manage) go all in for the biggest games.
import { describe, expect, it } from 'vitest';
import { createCareer } from './state';
import { createRequire } from 'node:module';
import { SPLIT_PRESETS, aiWeeklyPlan, focusEffect, gameStakes, gameWeek, intensityOf, runWeek, setUserPlan, validatePlan } from './weekly';
import { nextOpponent } from './practice';
import type { CareerSave } from './types';

// (9 Oct, the owner: "more prep never makes a unit worse" - the intensity grows the gains above three, never the cost below)
describe('more prep never makes a unit worse', () => {
  const req = createRequire(import.meta.url);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const G: any = req('../../football/arcade-3d/game/node-load.js').load();
  it('costs a starved unit the same at any intensity, on the screen and in the engine', () => {
    for (const pts of [0, 1, 2]) {
      expect(focusEffect(pts, 2.88)).toBe(focusEffect(pts, 1));
      expect(focusEffect(pts, 0.6)).toBe(focusEffect(pts, 1));
    }
    expect(focusEffect(1, 3.2)).toBe(-1.1);
    expect(focusEffect(6, 1.6)).toBeGreaterThan(focusEffect(6, 1));
    const T = G.FOOTBALL_TEAMS, focus = { qb: 1, rb: 6, wr: 3, ol: 3, dl: 3, lb: 3, db: 3 };
    const fx = (intensity: number) => G.FootballGame.createGame(T[0], T[1], 1, { prep: { home: { focus, intensity }, away: {} } }).state.prepFx.home;
    expect(fx(2.88).qb).toBeCloseTo(fx(1).qb, 9);
    expect(fx(2.88).qb).toBeCloseTo(focusEffect(1, 1), 1);
    expect(fx(2.88).rb).toBeCloseTo(focusEffect(6, 2.88), 1);
  });
});

describe('all in', () => {
  const save = createCareer('georgia', 3);
  it('is a valid week with nothing for development or recruiting', () => {
    const p = SPLIT_PRESETS.ALL_IN!;
    expect(p.season).toEqual({ game: 100, dev: 0, rec: 0 });
    expect(validatePlan({ split: p.season, focus: { qb: 3, rb: 3, wr: 3, ol: 3, dl: 3, lb: 3, db: 3 } })).toBeNull();
    expect(intensityOf(p.season)).toBe(1.6);
    const s = setUserPlan(save, { split: { ...p.season }, focus: { qb: 3, rb: 3, wr: 3, ol: 3, dl: 3, lb: 3, db: 3 }, splitPreset: 'ALL_IN' });
    const after = runWeek({ ...s, practice: { ...s.practice, autoPlan: false } });
    expect(after.programs.usc).toBeTruthy();
  });
  it('is what the staffs choose for a top-ten matchup', () => {
    const team = Object.keys(save.programs).find((id) => gameWeek(save, id) && save.programs[nextOpponent(save, id) ?? ''])!;
    const opp = nextOpponent(save, team)!;
    const ranked = { ...save, season: { ...save.season, rankings: [{ week: 1, rows: [{ teamId: team, rank: 1 }, { teamId: opp, rank: 2 }] }] } } as unknown as CareerSave;
    const st = gameStakes(ranked, team);
    expect(st.biggest).toBe(true);
    for (let w = 0; w < 5; w++) {
      const p = aiWeeklyPlan({ ...ranked, practice: { ...ranked.practice, week: ranked.practice.week + w } }, team);
      expect(p.splitPreset).toBe('ALL_IN');
      expect(p.split).toEqual({ game: 100, dev: 0, rec: 0 });
      expect(p.why).toMatch(/all in on game prep/);
    }
  });
});
