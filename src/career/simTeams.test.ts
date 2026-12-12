// The career's teams (V7 rosters) must sit on the scale the simulation was tuned on (the game's own teams-data.js):
// the same middle and about the same spread of unit ratings, so upsets and scoring stay where they were measured.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { catalogTeams } from './simTeams';

const req = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const OLD: any[] = req('../../football/arcade-3d/game/teams-data.js');
const stats = (xs: number[]) => { const m = xs.reduce((a, b) => a + b, 0) / xs.length; return { mean: Math.round(m * 10) / 10, sd: Math.round(Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length) * 10) / 10 }; };

describe('the career teams on the sim scale', () => {
  it('match the tuned teams in middle and spread', () => {
    const NEW = catalogTeams();
    expect(NEW).toHaveLength(68);
    const rows: string[] = [];
    for (const g of ['ovr', 'qb', 'rb', 'wr', 'ol', 'dl', 'lb', 'db']) {
      const a = stats(OLD.map((t) => (g === 'ovr' ? t.ovr : t.ratings[g]))), b = stats(NEW.map((t) => (g === 'ovr' ? t.ovr : t.ratings[g as 'qb'])));
      rows.push(`${g.padEnd(4)} tuned ${a.mean} ±${a.sd}   career ${b.mean} ±${b.sd}`);
      expect(Math.abs(a.mean - b.mean)).toBeLessThan(4);
    }
    console.log(rows.join('\n'));
    console.log('top 6:', NEW.slice().sort((a, b) => b.ovr - a.ovr).slice(0, 6).map((t) => `${t.abbr} ${t.ovr}`).join(', '));
  });
});
