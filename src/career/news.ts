// THE NEWS: what changed between two moments of the career, for the screens - who committed (to you, or somewhere you
// were recruiting him), who decommitted, who signed, the national 5-star commitments, who entered the transfer portal
// from your roster and where he went, and who came to you from it. Made by comparing the save before a step with the
// save after it (run.ts finishWeek and offseasonStep), so no step has to remember to report itself.
import type { CareerSave, Recruit } from './types';
import { GUESTS } from './guests';
import { retentionAssessment } from './retention';
import { calculateMagnetism } from './magnetism';

export interface NewsItem {
  readonly id: string; readonly year: number; readonly when: string;
  readonly kind: 'commit' | 'lost' | 'decommit' | 'signed' | 'national' | 'portal-out' | 'portal-in' | 'portal-gone' | 'transfer-landed' | 'outbid' | 'raised' | 'let-go' | 'injury' | 'staff' | 'heisman';
  /** It is about the user's program (a recruit or player of the user's, or one the user was after). */
  readonly mine: boolean;
  readonly text: string; readonly playerId?: string; readonly teamId?: string;
}
/** RECRUITING NEWS THAT WANTS AN ANSWER (8 Oct, round-5 tester: outbid, let go, a recruit lost - nothing outside the
 *  Recruiting tab said so). The kinds a coach acts on - raise, re-offer, look elsewhere - for the user's program. */
export const ACTION_NEWS: ReadonlySet<NewsItem['kind']> = new Set<NewsItem['kind']>(['outbid', 'let-go', 'lost', 'decommit', 'portal-gone']);
/** An item's mark for save.newsSeen (an id can repeat from one portal round to the next: the text with it). */
export const newsKey = (n: NewsItem) => `${n.id}|${n.text}`;
/** The action news the user has not seen: newer than the item on top when he last opened the News (with none on record -
 *  a career from before the mark - the latest week's). */
export function unreadActionNews(save: CareerSave): NewsItem[] {
  const list = save.news ?? [], seen = save.newsSeen, at = seen ? list.findIndex((n) => newsKey(n) === seen) : -1, top = list[0];
  const fresh = at >= 0 ? list.slice(0, at) : seen ? list : top ? list.filter((n) => n.year === top.year && n.when === top.when) : [];
  return fresh.filter((n) => n.mine && ACTION_NEWS.has(n.kind));
}
const school = (save: CareerSave, id: string | null | undefined) => (id ? save.programs[id]?.sourceSchool ?? GUESTS.get(id)?.sourceSchool ?? id : 'nobody');
const stars = (n: number) => (n ? `${n}★ ` : '');
const recruitLabel = (r: Recruit) => `${stars(r.stars)}${r.position} ${r.name}`;
const PHASE_WHEN: Record<string, string> = { SCHEDULE_SELECTION: 'Scheduling', RETENTION: 'Retention', PORTAL: 'Transfer portal', HIGH_SCHOOL_RECRUITING: 'Signing day', ROSTER_FINALIZATION: 'Roster set', SPRING: 'Offseason', SUMMER: 'Offseason', PRESEASON: 'Preseason', CONFERENCE_CHAMPIONSHIPS: 'Championship week', PLAYOFF: 'Playoff' };
const whenOf = (save: CareerSave) => (save.phase === 'REGULAR_SEASON' ? `Week ${save.season.week}` : PHASE_WHEN[save.phase] ?? save.phase);

/** Everything that changed from `prev` to `next` worth reporting. */
export function newsBetween(prev: CareerSave, next: CareerSave): NewsItem[] {
  const user = next.userTeamId, out: NewsItem[] = [], when = whenOf(prev), year = prev.year;
  const add = (n: Omit<NewsItem, 'id' | 'year' | 'when'>) => out.push({ ...n, id: `${year}-${when}-${out.length}-${n.playerId ?? ''}`, year, when });
  // (7 Oct: the user's offers once a save, not a search of all 7,000 offers for each of 1,800 recruits)
  const offeredBy = new Map<CareerSave, Set<string>>();
  const userWanted = (s: CareerSave, r: Recruit) => {
    if ((r.targetedTeamIds ?? []).includes(user)) return true;
    let mine = offeredBy.get(s); if (!mine) offeredBy.set(s, mine = new Set(s.offers.filter((o) => o.kind === 'RECRUIT' && o.teamId === user).map((o) => o.targetId)));
    return mine.has(r.id);
  };
  // recruits: commitments, decommitments, signings
  const before = new Map(prev.recruits.map((r) => [r.id, r]));
  for (const r of next.recruits) {
    const p = before.get(r.id); if (!p) continue;
    const wanted = userWanted(prev, p) || userWanted(next, r);
    if (r.signingStatus === 'SIGNED' && p.signingStatus !== 'SIGNED') {
      const to = r.signedTeamId;
      if (to === user) add({ kind: 'signed', mine: true, playerId: r.id, teamId: to, text: `${recruitLabel(r)} signed with you.` });
      else if (wanted) add({ kind: 'lost', mine: true, playerId: r.id, teamId: to ?? undefined, text: `${recruitLabel(r)} signed with ${school(next, to)}${p.committedTeamId === user ? ' — he had been committed to you' : ' — you were recruiting him'}.` });
      else if (r.stars >= 5) add({ kind: 'national', mine: false, playerId: r.id, teamId: to ?? undefined, text: `${recruitLabel(r)} signed with ${school(next, to)}.` });
      continue;
    }
    if (r.committedTeamId === p.committedTeamId) continue;
    if (r.committedTeamId === user) add({ kind: 'commit', mine: true, playerId: r.id, teamId: user, text: `${recruitLabel(r)} committed to you${p.committedTeamId ? ` (flipped from ${school(next, p.committedTeamId)})` : ''}.` });
    else if (p.committedTeamId === user) add({ kind: 'decommit', mine: true, playerId: r.id, teamId: r.committedTeamId ?? undefined, text: `${recruitLabel(r)} decommitted from you${r.committedTeamId ? ` and committed to ${school(next, r.committedTeamId)}` : ''}.` });
    else if (r.committedTeamId && wanted) add({ kind: 'lost', mine: true, playerId: r.id, teamId: r.committedTeamId, text: `${recruitLabel(r)} committed to ${school(next, r.committedTeamId)} — you were recruiting him.` });
    else if (r.committedTeamId && r.stars >= 5) add({ kind: 'national', mine: false, playerId: r.id, teamId: r.committedTeamId, text: `${recruitLabel(r)} committed to ${school(next, r.committedTeamId)}.` });
  }
  // the transfer portal: who left the user's roster into it, who came from it, and where they all went
  const inPortalBefore = new Set(prev.portal.map((e) => e.playerId));
  for (const e of next.portal) if (!inPortalBefore.has(e.playerId)) {
    const pl = next.players[e.playerId];
    if (pl && e.previousTeamId === user) {
      const was = prev.players[e.playerId], prog = prev.programs[user]!, hc = prog.staff.HC;
      const why = was && hc ? retentionAssessment(was, calculateMagnetism(prog.clout, hc.ratings.recruiter)).reasons.filter((r) => r !== 'reasonably satisfied').join(', ') : '';
      add({ kind: 'portal-out', mine: true, playerId: pl.id, text: `${pl.position} ${pl.name} (${pl.overall}) has decided to leave you for the transfer portal${why ? `: ${why}` : ''}.` });
    }
  }
  for (const e of prev.portal) {
    const pl = next.players[e.playerId], went = pl?.teamId ?? null;
    if (!pl || went === null || prev.players[e.playerId]?.teamId === went) continue;
    const offered = prev.offers.some((o) => o.kind === 'PORTAL' && o.teamId === user && o.targetId === e.playerId);
    if (went === user) add({ kind: 'portal-in', mine: true, playerId: pl.id, teamId: user, text: `${pl.position} ${pl.name} (${pl.overall}) transferred to you from ${school(next, e.previousTeamId)}.` });
    else if (e.previousTeamId === user) add({ kind: 'transfer-landed', mine: true, playerId: pl.id, teamId: went, text: `${pl.position} ${pl.name}, who left you, transferred to ${school(next, went)}.` });
    else if (offered) add({ kind: 'portal-gone', mine: true, playerId: pl.id, teamId: went, text: `${pl.position} ${pl.name} (${pl.overall}) chose ${school(next, went)} over your offer.` });
  }
  // injuries on the user's team
  for (const id of next.programs[user]?.roster ?? []) {
    const a = prev.players[id]?.injury, b = next.players[id]?.injury, pl = next.players[id];
    if (pl && b && b.weeks > 0 && !(a && a.weeks > 0)) add({ kind: 'injury', mine: true, playerId: id, text: `${pl.position} ${pl.name} (${pl.overall}) is ${b.weeks >= 99 ? `out for the season: ${b.kind}` : `out ${b.weeks} week${b.weeks === 1 ? '' : 's'}: ${b.kind}`}.` });
  }
  // the user's staff: a seat that empties (a contract ran out, a coordinator hired away) or is filled
  for (const role of ['HC', 'OC', 'DC'] as const) {
    const a = prev.programs[user]?.staff[role], b = next.programs[user]?.staff[role];
    const title = role === 'HC' ? 'head coach' : role === 'OC' ? 'offensive coordinator' : 'defensive coordinator';
    if (a && (!b || b.id !== a.id)) add({ kind: 'staff', mine: true, text: `Your ${title} ${a.name} left${b ? '' : ' - hire one on the Staff tab, or the staff hires the best it can afford when you continue'}.` });
    if (b && (!a || a.id !== b.id)) add({ kind: 'staff', mine: true, text: `${b.name} is your new ${title}.` });
  }
  // outbid: a school's offer has gone past the user's (a recruit, or a player in the portal)
  const money = (s: CareerSave, kind: 'RECRUIT' | 'PORTAL', id: string) => {
    let mine = 0, best = 0, by = '';
    for (const o of s.offers) if (o.kind === kind && o.targetId === id && o.status === 'ACTIVE') { if (o.teamId === user) mine = o.amount; else if (o.amount > best) { best = o.amount; by = o.teamId; } }
    return { mine, best, by };
  };
  for (const o of next.offers) {
    if (o.teamId !== user || o.status !== 'ACTIVE') continue;
    const now = money(next, o.kind as 'RECRUIT' | 'PORTAL', o.targetId), was = money(prev, o.kind as 'RECRUIT' | 'PORTAL', o.targetId);
    if (!(now.best > now.mine && !(was.best > was.mine && was.mine === now.mine))) continue;
    const who = o.kind === 'PORTAL' ? next.players[o.targetId] : next.recruits.find((r) => r.id === o.targetId);
    if (!who) continue;
    const label = 'stars' in who ? recruitLabel(who as Recruit) : `${who.position} ${who.name} (${(who as { overall: number }).overall})`;
    add({ kind: 'outbid', mine: true, playerId: o.targetId, teamId: now.by, text: `${school(next, now.by)} offered ${label} $${fmt(now.best)} — more than your $${fmt(now.mine)}.` });
  }
  // (8 Oct, round 2: Auto manage answering where the player can see it - "I suspect the PC might just make a bid and forget
  // about it". Its raises, and a player it let go because the bidding passed what the program can afford. Never about
  // an offer the user made himself)
  if (next.staffRecruits) {
    const picks = next.myPicks ?? {}, was = new Map<string, number>();
    for (const o of prev.offers) if (o.teamId === user && o.status === 'ACTIVE' && (o.kind === 'RECRUIT' || o.kind === 'PORTAL')) was.set(`${o.kind}|${o.targetId}`, o.amount);
    const active = new Set<string>();
    for (const o of next.offers) {
      if (o.teamId !== user || (o.kind !== 'RECRUIT' && o.kind !== 'PORTAL') || picks[o.targetId] !== undefined) continue;
      const k = `${o.kind}|${o.targetId}`, before = was.get(k);
      if (before === undefined) continue;
      const who = o.kind === 'PORTAL' ? next.players[o.targetId] : next.recruits.find((r) => r.id === o.targetId);
      if (!who) continue;
      const label = 'stars' in who ? recruitLabel(who as Recruit) : `${who.position} ${who.name} (${(who as { overall: number }).overall})`;
      if (o.status === 'ACTIVE') { active.add(k); if (o.amount > before) add({ kind: 'raised', mine: true, playerId: o.targetId, text: `Your staff raised its offer for ${label} to $${fmt(o.amount)}.` }); }
      else if (o.status === 'WITHDRAWN' && o.note === 'priced-out' && !active.has(k) && !next.offers.some((x) => x.teamId === user && x.kind === o.kind && x.targetId === o.targetId && x.status === 'ACTIVE')) {
        // (8 Oct, round-3 tester: "the bidding passed what you can afford" with $19.3M available. It is the staff's own
        // ceiling for him - about 1.65x his ask, less when the rest of the class still needs paying for: say whose money and his ask)
        const rival = o.kind === 'RECRUIT'
          ? (who as Recruit).interest.filter((x) => x.teamId !== user && x.nilOffer > 0).map((x) => ({ teamId: x.teamId, amount: x.nilOffer })).sort((a, b) => b.amount - a.amount)[0]
          : next.offers.filter((x) => x.kind === 'PORTAL' && x.status === 'ACTIVE' && x.targetId === o.targetId && x.teamId !== user).map((x) => ({ teamId: x.teamId, amount: x.amount })).sort((a, b) => b.amount - a.amount)[0];
        const ask = o.kind === 'RECRUIT' ? (who as Recruit).askingSalary : next.portal.find((e) => e.playerId === o.targetId)?.askingSalary ?? (who as { requestedSalary: number }).requestedSalary;
        active.add(k); add({ kind: 'let-go', mine: true, playerId: o.targetId, text: rival ? `Your staff let ${label} go: ${school(next, rival.teamId)}'s $${fmt(rival.amount)} is ${rival.amount > ask ? 'more than' : 'as much as'} it will pay for him (he asks $${fmt(ask)}).` : `Your staff let ${label} go: the bidding passed what it will pay for him (he asks $${fmt(ask)}).` });
      }
    }
  }
  // what last season's bowl or playoff run paid into this year's budget
  { const was = prev.programs[user]?.postseasonPay, now = next.programs[user]?.postseasonPay; if (prev.phase !== next.phase && next.phase === 'RETENTION' && now && now !== was) add({ kind: 'national', mine: true, teamId: user, text: `Last season's ${now >= 3_000_000 ? 'playoff run' : 'bowl game'} added $${(now / 1e6).toFixed(2)}M to this year's budget.` }); }
  // the boosters' verdict on last season
  { const p = next.programs[user]; if (p && prev.phase !== next.phase && next.phase === 'RETENTION' && p.boosterPay !== undefined) add({ kind: 'national', mine: true, teamId: user, text: `Boosters: ${p.boosterPay >= 0 ? '+' : '-'}$${(Math.abs(p.boosterPay) / 1e6).toFixed(2)}M this year (${(p.boosterWhy ?? []).join(', ')}).` }); }
  // the Heisman
  const hv = next.history.heismans ?? [], hp = prev.history.heismans ?? [];
  if (hv.length > hp.length) { const v = hv[hv.length - 1]!, w = v.winner; add({ kind: 'heisman', mine: w.teamId === user, playerId: w.playerId, teamId: w.teamId, text: `${w.position} ${w.name} of ${school(next, w.teamId)} won the ${v.year} Heisman Trophy (${w.line}). Finalists: ${v.finalists.slice(1).map((c) => `${c.position} ${c.name}, ${school(next, c.teamId)}`).join('; ')}.` }); }
  return out;
}
// (8 Oct: "$1.1M - more than your $1.1M" - two decimals under $10M, as money() shows them)
const fmt = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M` : `${Math.round(v / 1e3)}K`);
/** `next` with what happened since `prev` added to its news (kept to the last 400). */
export function withNews(prev: CareerSave, next: CareerSave): CareerSave {
  const items = newsBetween(prev, next);
  return items.length ? { ...next, news: [...items.reverse(), ...(next.news ?? [])].slice(0, 400) } : next;
}
