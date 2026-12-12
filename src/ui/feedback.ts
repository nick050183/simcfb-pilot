// SEND FEEDBACK: the in-game form's message format and sender. Delivery is disabled in this copy (no service address);
// tests pass a mock fetcher. The popup: FeedbackSheet.tsx.

/** Which copy of the game this is (vite.config.ts): the commit, and when the server or the build started. */
declare const __BUILT__: string;

/** Where the messages go. */
export const FEEDBACK_URL = ''; // Production feedback service omitted from the sandbox.
export const FEEDBACK_MAX = 4000;
export const CONTACT_MAX = 200;
/** (a request that hangs - a phone between towers - gives up and says so; the text stays) */
const TIMEOUT_MS = 15_000;

export type Feedback = {
  message: string;
  contact: string;
  /** A short label for where the player was: "title", "career:home", "help (career:roster)". */
  page: string;
  /** His school, in a career (or the team he is playing as). */
  team: string;
  build: string;
  /** The honeypot: a field no person sees. Bots fill it in; the backend drops what comes with it. */
  website: string;
};

/** Sends one message. True when the backend kept it (200); false for anything else - offline, a timeout, a refusal. */
export async function sendFeedback(f: Omit<Feedback, 'build'> & { build?: string }, fetcher: typeof fetch = fetch): Promise<boolean> {
  // Mock fetchers remain usable in tests; the sandbox never submits real feedback.
  if (!FEEDBACK_URL && fetcher === fetch) return false;
  const body: Feedback = {
    message: f.message.slice(0, FEEDBACK_MAX),
    contact: f.contact.trim().slice(0, CONTACT_MAX),
    page: f.page.slice(0, 80),
    team: f.team.slice(0, 80),
    build: f.build ?? (typeof __BUILT__ === 'string' ? __BUILT__ : ''),
    website: f.website,
  };
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), TIMEOUT_MS) : undefined;
  try {
    const res = await fetcher(FEEDBACK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl?.signal, cache: 'no-store' });
    return res.status === 200;
  } catch { return false; } finally { clearTimeout(timer); }
}

/** WHERE THE PLAYER IS, for the message's page and team: the App sets the screen (and his school), the career its tab. */
const place = { screen: 'title', sub: '', team: '' };
export function setFeedbackPlace(p: Partial<typeof place>) { Object.assign(place, p); }
/** The page label: where he is, or what he opened it from and where that was ("help (career:home)"). */
export function feedbackPage(from = ''): string {
  const where = place.sub ? `${place.screen}:${place.sub}` : place.screen;
  return !from || from === where ? where : where === 'title' ? from : `${from} (${where})`;
}
export const feedbackTeam = () => place.team;
