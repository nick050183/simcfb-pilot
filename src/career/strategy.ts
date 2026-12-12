// The head coach's settings: how the user's team calls its games (game/coach.js THE HEAD COACH'S SETTINGS). They hold
// every game until changed; the computer's staffs play the normal settings.
import type { CareerSave } from './types';

export interface CoachStyle { offense?: string; deep?: string; coverage?: string; blitz?: string; fourth?: string }
export const STYLE_OPTIONS: { key: keyof CoachStyle; name: string; options: [string, string][]; def: string }[] = [
  { key: 'offense', name: 'Offense', def: 'balanced', options: [['heavyRun', 'Run first'], ['run', 'Lean run'], ['balanced', 'Balanced'], ['pass', 'Lean pass'], ['heavyPass', 'Air raid']] },
  { key: 'deep', name: 'Deep shots', def: 'normal', options: [['safe', 'Few'], ['normal', 'Normal'], ['aggressive', 'Many']] },
  { key: 'coverage', name: 'Coverage', def: 'balanced', options: [['balanced', 'Balanced'], ['man', 'Man'], ['zone', 'Zone'], ['twoHigh', 'Two deep'], ['singleHigh', 'One deep']] },
  { key: 'blitz', name: 'Blitz', def: 'normal', options: [['never', 'Never'], ['rarely', 'Rarely'], ['normal', 'Normal'], ['often', 'Often'], ['allOut', 'All out']] },
  { key: 'fourth', name: '4th down', def: 'normal', options: [['safe', 'Kick it'], ['normal', 'Normal'], ['aggressive', 'Aggressive'], ['always', 'Go for it']] },
];
export const STYLE_HELP: Record<keyof CoachStyle, string> = {
  offense: 'How often you run or throw on ordinary downs. The clock still rules late in halves.',
  deep: 'How often a throw goes down the field.',
  coverage: 'The coverage you lean on: man, zone, two safeties deep or one.',
  blitz: 'How often you send more than four.',
  fourth: 'How often you go for it instead of punting or kicking.',
};
export const styleOf = (save: CareerSave, teamId: string): CoachStyle => save.programs[teamId]?.strategy ?? {};
export function setStyle(save: CareerSave, key: keyof CoachStyle, value: string): CareerSave {
  const p = save.programs[save.userTeamId]!;
  return { ...save, programs: { ...save.programs, [p.id]: { ...p, strategy: { ...(p.strategy ?? {}), [key]: value } } } };
}
