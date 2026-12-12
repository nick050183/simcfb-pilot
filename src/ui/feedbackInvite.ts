// THE FEEDBACK INVITATION (20 Oct, the owner: "every player to get a popup when they enter game. Offering them to make
// feedback into our feedback. But don't force them. They can opt out and just keep playing."). A small card, once per
// entry - the title, or the career's Home if he was quicker than it - that offers Send feedback (FeedbackSheet.tsx
// FeedbackInvite draws it). Not a nag:
//   - not on a brand-new visitor's first page load (no saved career or season, no game played: nothing to comment on yet);
//   - "Not now" (and Esc, a tap outside, Back) hides it for 3 days; "Send feedback" too, until he sends;
//   - "Don't ask again" for good; a message sent, from here or the Send feedback link, for 30 days;
//   - only when nothing else is up (a first-time tip, the Safari notice, the new version's bar, any popup), 1.5 s after
//     the screen settles; if something is, not this visit. Never over a game or the offseason.
// Kept in localStorage (simcfb.feedbackInvite); a browser where it cannot be read and written never sees the card.

export type InviteMemo = {
  /** A game was played on this device, or a saved career or season was found. */
  played?: boolean;
  /** When he said "Not now" (or opened Send feedback from the card). */
  later?: number;
  /** "Don't ask again". */
  never?: boolean;
  /** When a message last went through. */
  sent?: number;
  /** When the card last showed. */
  shown?: number;
};

const DAY = 864e5;
export const LATER_DAYS = 3, SENT_DAYS = 30;
const KEY = 'simcfb.feedbackInvite';

/** Whether the card is due: `memo` null is storage that does not work; `playedBefore`, whether he had played anything
 *  before this page load. */
export function inviteDue(memo: InviteMemo | null, now: number, playedBefore: boolean): boolean {
  if (!memo || !playedBefore || memo.never) return false;
  if (memo.later !== undefined && now - memo.later < LATER_DAYS * DAY) return false;
  if (memo.sent !== undefined && now - memo.sent < SENT_DAYS * DAY) return false;
  return true;
}

/** What is stored; null when localStorage cannot be read. */
export function readInvite(): InviteMemo | null {
  try {
    const v = localStorage.getItem(KEY), m = v ? JSON.parse(v) as unknown : {};
    return m && typeof m === 'object' ? m as InviteMemo : {};
  } catch { return null; }
}
/** Adds to what is stored; false when it could not be written. */
export function noteInvite(patch: InviteMemo): boolean {
  try { localStorage.setItem(KEY, JSON.stringify({ ...(readInvite() ?? {}), ...patch })); return true; } catch { return false; }
}

// (what this page load started with: a first visit stays a first visit, even after a career is started in it)
const playedAtLoad = readInvite()?.played === true;
let savesAtLoad: boolean | null = null;
/** The title's first look for a saved career or season, at page load (later looks do not count). */
export function noteSavesAtLoad(found: boolean) {
  if (savesAtLoad === null) savesAtLoad = found;
  if (found) notePlayed();
}
/** A game started on this device. */
export function notePlayed() { if (readInvite()?.played !== true) noteInvite({ played: true }); }
/** A message went through (FeedbackSheet). */
export function noteFeedbackSent() { noteInvite({ sent: Date.now() }); }

/** One chance per page load: the first title, else the first career Home - and only if nothing else was up. */
let chance = true;
const tried = new Set<string>();
/** Called when a screen that may show the card is ready. False: not this time (and, but for the screen having been left
 *  before the wait was over, not this page load). */
export function claimInviteChance(at: string): boolean {
  if (!chance || tried.has(at)) return false;
  tried.add(at);
  if (!inviteDue(readInvite(), Date.now(), playedAtLoad || savesAtLoad === true)) { chance = false; return false; }
  return true;
}
/** The chance was taken (the card shown) or lost (something else was up). */
export function endInviteChance() { chance = false; }
