// The positions running short on the user's roster (shown on Home's offseason card and the Roster).
import { useMemo } from 'react';
import type { CareerSave } from '../career/types';
import { ROSTER_MINIMUM } from '../career/rosterNeeds';
import { fillStaff } from '../career/run';
import { budgetSummary } from '../career/economy';
import { unreadActionNews } from '../career/news';
import { askConfirm } from '../ui/common';
import { staffStopped } from '../career/cpu/rosterAi';
import { recruitById } from '../career/recruiting';
import { money } from './look';

const SEAT = { HC: 'head coach', OC: 'offensive coordinator', DC: 'defensive coordinator' } as const;
const M = (n: number) => `$${(n / 1e6).toFixed(2)}M`;
/** Who the staff would put in each empty seat when the offseason moves on (run.ts fillStaff), and the money left after. */
export function staffFills(save: CareerSave): { seats: { title: string; name: string; salary: number; through: number }[]; before: number; after: number } | null {
  const me = save.programs[save.userTeamId]!;
  if ((['HC', 'OC', 'DC'] as const).every((r) => me.staff[r])) return null;
  let next: CareerSave; try { next = fillStaff(save); } catch { return null; }
  const p = next.programs[save.userTeamId]!;
  const seats = (['HC', 'OC', 'DC'] as const).filter((r) => !me.staff[r] && p.staff[r]).map((r) => ({ title: SEAT[r], name: p.staff[r]!.name, salary: p.staff[r]!.salary, through: p.staff[r]!.contractEndYear }));
  return seats.length ? { seats, before: budgetSummary(save, me).available, after: budgetSummary(next, p).available } : null;
}
/** (8 Oct, round-3 tester: Resolve retention hired a $7.85M head coach - the money from $24.2M to $17.3M - with no word
 *  before; and a coach whose contract ends leaves when the schedule is locked.) Asks before the step does either. */
export async function confirmOffseasonStep(save: CareerSave): Promise<boolean> {
  const f = staffFills(save);
  if (f && !await askConfirm(`${f.seats.map((s) => `No ${s.title}: the staff hires ${s.name}, ${M(s.salary)} a year through ${s.through}.`).join('\n')}\nYour available money goes from ${M(f.before)} to ${M(f.after)}.\n\nGo on? (Cancel to hire someone yourself on the Staff tab.)`)) return false;
  const me = save.programs[save.userTeamId]!;
  const ending = save.phase === 'SCHEDULE_SELECTION' && !save.staffRecruits ? (['HC', 'OC', 'DC'] as const).map((r) => me.staff[r]).filter((x) => x && x.contractEndYear <= save.year) : [];
  if (ending.length && !await askConfirm(`${ending.map((x) => `${x!.name}'s contract (${SEAT[x!.role as 'HC']}) ends`).join('; ')}: lock the schedule and ${ending.length > 1 ? 'they leave' : 'he leaves'}.\n\nLock it anyway? (Cancel to extend on the Staff tab.)`)) return false;
  return true;
}
/** RECRUITING NEWS TO ANSWER, on Home (8 Oct, round-5 tester: outbid and lost recruits were only on Recruiting's News,
 *  and nothing elsewhere said to look): one line, by player - "2 outbid you · 1 went elsewhere" - and a way there. Opening
 *  the News clears it (Recruiting.tsx). */
export function unreadRecruitingSummary(save: CareerSave): { n: number; text: string } | null {
  const items = unreadActionNews(save);
  if (!items.length) return null;
  const who = (kinds: string[]) => new Set(items.filter((x) => kinds.includes(x.kind)).map((x) => x.playerId ?? x.id)).size;
  const parts: [number, string][] = [[who(['outbid']), 'outbid you'], [who(['lost', 'portal-gone']), 'went elsewhere'], [who(['decommit']), 'decommitted'], [who(['let-go']), 'let go by your staff']];
  const shown = parts.filter(([k]) => k > 0);
  return { n: new Set(items.map((x) => x.playerId ?? x.id)).size, text: shown.map(([k, w], i) => `${k}${i === 0 ? (k === 1 ? ' player' : ' players') : ''} ${w}`).join(' · ') };
}
export function RecruitingNudge({ save, goTab }: { save: CareerSave; goTab: (t: 'recruiting') => void }) {
  const sum = useMemo(() => unreadRecruitingSummary(save), [save.news, save.newsSeen, save.year]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!sum) return null;
  return <button className="lastgame recnudge" onClick={() => goTab('recruiting')} title="Recruiting news to look at: raise an offer, or look elsewhere"><span className="pill red">Recruiting</span><span>{sum.text}</span><span className="dim" style={{ marginLeft: 'auto' }}>News</span></button>;
}
/** THE STAFF HAS STOPPED RECRUITING (9 Oct, the owner's Florida in week 7: Auto manage on, nobody offered, and he "didn't
 *  know the staff had stopped, or that his own offer was part of the reason"). With the real numbers, on Home and at the
 *  top of Recruiting: next year's room, what it keeps for raises, and half of the open offers (cpu/rosterAi.ts staffRecruitingMoney). */
export function StaffStopped({ save, goTab, short }: { save: CareerSave; goTab?: (t: 'recruiting') => void; short?: boolean }) {
  const m = useMemo(() => staffStopped(save), [save]);
  if (!m) return null;
  const top = m.open.slice().sort((a, b) => b.amount - a.amount).slice(0, 2).map((o) => `${recruitById(save, o.targetId)?.name ?? 'a recruit'} ${money(o.amount)}`);
  const parts = [`next year's room is ${money(m.room)}`, m.keep > 0 && `it is holding ${money(m.keep)} of it for your players' raises at retention`,
    m.pending > 0 && `your open offers count about ${money(m.pending * .5)} against it (${top.join(', ')}${m.open.length > 2 ? ` and ${m.open.length - 2} more` : ''})`].filter((x): x is string => !!x);
  const freeable = m.pending > 0 && m.available + m.pending * .5 >= 50_000;
  // (on a phone's Recruiting list, two lines: the list is the screen there)
  if (short) return (<div className="shortrooms staffstop" style={{ borderColor: 'rgba(230,180,60,.5)', background: 'rgba(230,180,60,.08)', margin: '0 0 .4rem', padding: '.35rem .55rem', fontSize: 'max(.8rem, var(--fs-min))' }} role="status">
    <b className="gold">Your staff has stopped recruiting until the offseason: </b>room {money(m.room)}{m.keep > 0 ? `, ${money(m.keep)} held for raises` : ''}{m.pending > 0 ? `, your open offers count ${money(m.pending * .5)}` : ''}.{freeable ? ' Lower or withdraw an offer to let it recruit.' : ''}</div>);
  return (<div className="shortrooms staffstop" style={{ borderColor: 'rgba(230,180,60,.5)', background: 'rgba(230,180,60,.08)' }} role="status">
    <b className="gold">Your staff has stopped recruiting until the offseason: </b>{parts.length > 2 ? `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}` : parts.join(' and ')}.
    {freeable ? ' Lower or withdraw an offer to let it recruit now; if not, it fills the class on signing days.' : ' It fills the class on signing days, and you can still make offers yourself.'}
    {goTab && <div><button className="btn mini wide-btn" style={{ marginTop: '.3rem' }} onClick={() => goTab('recruiting')}>Recruiting</button></div>}
  </div>);
}
/** THE ROOMS RUNNING SHORT (6 Oct, the user: "if you're down to ONE running back there should be a 'you're critically low'
 *  warning that nags at you"): every position below its minimum, and what happens if nobody comes. */
export function ShortRooms({ save, goTab }: { save: CareerSave; goTab?: (t: 'recruiting' | 'staff') => void }) {
  const me = save.programs[save.userTeamId]!;
  // (an empty seat on the staff: the head coach's contract ran out, or a coordinator was hired away)
  const open = (['HC', 'OC', 'DC'] as const).filter((r) => !me.staff[r]).map((r) => SEAT[r]);
  const fills = useMemo(() => (open.length ? staffFills(save) : null), [save]);   // eslint-disable-line react-hooks/exhaustive-deps
  const gap = open.length > 0 && (<div className="shortrooms">
    <b className="bad">No {open.join(', no ')}. </b>Hire on the Staff tab; if you don't, when you continue the staff hires {fills ? fills.seats.map((s) => `${s.name} as ${s.title} (${M(s.salary)} a year through ${s.through})`).join(' and ') : 'the best coach you can afford'}{fills ? `, and your available money goes to ${M(fills.after)}` : ''}.
    {goTab && <div><button className="btn mini wide-btn" style={{ marginTop: '.3rem' }} onClick={() => goTab('staff')}>Staff</button></div>}
  </div>);
  const ending = (['HC', 'OC', 'DC'] as const).map((r) => me.staff[r]).filter((x) => x && x.contractEndYear <= save.year);
  const late = save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS' || save.phase === 'PLAYOFF' || save.phase === 'SCHEDULE_SELECTION';
  const end = late && ending.length > 0 && (<div className="shortrooms" style={{ borderColor: 'rgba(230,180,60,.5)', background: 'rgba(230,180,60,.08)' }}>
    <b className="gold">Contract ending: </b>{ending.map((x) => `${x!.role} ${x!.name} (asks ${M(x!.askingSalary)})`).join(' · ')}. Extend on the Staff tab, or {ending.length > 1 ? 'they leave' : 'he leaves'} {save.phase === 'SCHEDULE_SELECTION' ? 'when the schedule is locked' : 'when the offseason starts'}{save.staffRecruits ? ' (Auto manage re-signs at the ask if the money is there)' : ''}.
    {goTab && <div><button className="btn mini wide-btn" style={{ marginTop: '.3rem' }} onClick={() => goTab('staff')}>Staff</button></div>}
  </div>);
  const c: Record<string, number> = {};
  for (const id of me.roster) { const p = save.players[id]; if (p && !(p.injury && p.injury.weeks > 0)) c[p.position] = (c[p.position] ?? 0) + 1; }
  // (in the season nobody can be signed, so the rooms running short are an offseason warning - 7 Oct, the owner: "what is he
  // supposed to do about that during the season?"; the staff's warnings still show)
  const seasonNow = ['REGULAR_SEASON', 'CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF'].includes(save.phase);
  const short = seasonNow ? [] : (Object.entries(ROSTER_MINIMUM) as [string, number][]).filter(([pos, min]) => (c[pos] ?? 0) < min).map(([pos, min]) => ({ pos, n: c[pos] ?? 0, min }));
  const nudge = goTab && <><StaffStopped save={save} goTab={goTab} /><RecruitingNudge save={save} goTab={goTab} /></>;
  if (!short.length) return gap || end || nudge ? <>{gap}{end}{nudge}</> : null;
  const crit = short.filter((x) => x.n <= 1);
  return (<>{gap}{end}{nudge}<div className="shortrooms">
    <b className="bad">{crit.length ? 'Critically low: ' : 'Running short: '}</b>{short.map((x) => `${x.pos} ${x.n} (needs ${x.min})`).join(' · ')}
    <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.2rem' }}>{save.phase === 'REGULAR_SEASON' ? 'With nobody healthy at a position, a player from another one fills in, out of position and worse at it.' : 'Sign transfers or recruits there. Whatever is still open when the rosters are set is filled with walk-ons.'}</div>
    {/* (7 Oct, the desk tester: "Find / players", squashed - .btn.mini is the 2rem arrow button; a worded one is .wide-btn) */}
    {goTab && <div><button className="btn mini wide-btn" style={{ marginTop: '.3rem' }} onClick={() => goTab('recruiting')}>Find players</button></div>}
  </div></>);
}
