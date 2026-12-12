// Play statistics are not part of this copy of the game. These functions keep the screens' calls working and do nothing.
import { prefs } from './common';

/** The Help screen's switch; remembered, but nothing is ever collected. */
export const statsOn = () => prefs.get('stats', true);

/** Does nothing. */
export function track(_event: string, _props: Record<string, unknown> = {}) { /* not collected */ }

/** Help's checkbox: remembered only. */
export function setStatsOn(on: boolean) { prefs.set('stats', on); }

/** Does nothing; errors still show on screen through ScreenGuard. */
export function reportError(_err: unknown, _source: string) { /* not collected */ }

/** Does nothing. */
export function startStats() { /* not collected */ }
