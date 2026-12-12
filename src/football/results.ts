// What a play-by-play line means in big letters: the banner after a snap.
import type { LogEntry } from './runtime';

export interface Headline { big: string; badge?: string; kind: '' | 'score' | 'turnover' | 'bad' | 'good' | 'first' }
export function headline(e: LogEntry): Headline {
  const t = e.text || '', y = Math.round(e.yards || 0), first = /First down/.test(t);
  if (/TOUCHDOWN/.test(t)) return { big: 'Touchdown', kind: 'score' };
  if (/SAFETY/.test(t)) return { big: 'Safety', kind: 'score' };
  if (/INTERCEPTED/.test(t)) return { big: 'Intercepted', kind: 'turnover' };
  if (/FUMBLE/.test(t) && e.kind === 'turnover') return { big: 'Fumble', kind: 'turnover' };
  if (/Turnover on downs/.test(t)) return { big: 'Turnover on downs', kind: 'turnover' };
  if (e.kind === 'final' || /^FINAL/.test(t)) return { big: 'Final', kind: 'score' };
  if (e.playKind === 'kick') {
    if (/BLOCKED/.test(t)) return { big: 'Blocked', kind: 'turnover' };
    if (/is good|GOOD/.test(t) && !/no good|NO GOOD/i.test(t)) return { big: "It's good", kind: 'score' };
    if (/no good|NO GOOD|wide|short/i.test(t)) return { big: 'No good', kind: 'bad' };
    if (/[Tt]ouchback/.test(t)) return { big: 'Touchback', kind: '' };
    if (/[Ff]air catch/.test(t)) return { big: 'Fair catch', kind: '' };
    if (/punts/.test(t)) return { big: 'Punt', kind: '' };
    return { big: 'Kickoff', kind: '' };
  }
  if (e.playKind === 'inc') return { big: 'Incomplete', kind: 'bad' };
  if (e.playKind === 'sack') return { big: y < 0 ? `Sacked, ${y}` : 'Sacked', kind: 'bad' };
  return { big: y > 0 ? `+${y} yard${y === 1 ? '' : 's'}` : y < 0 ? `Loss of ${-y}` : 'No gain', badge: first ? 'First down' : '', kind: first ? 'first' : y >= 10 ? 'good' : y <= 0 ? 'bad' : '' };
}
/** The entry of a batch that the banner is about: a score or turnover first, then the snap itself. */
export function mainEntry(entries: LogEntry[]): LogEntry | undefined {
  return entries.find((e) => e.kind === 'score' || e.kind === 'turnover') || entries.find((e) => e.film) || entries.find((e) => e.playKind) || entries[entries.length - 1];
}
