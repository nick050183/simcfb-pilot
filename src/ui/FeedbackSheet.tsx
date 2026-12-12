// THE "SEND FEEDBACK" POPUP (20 Oct, the owner: a way for players to reach him from the game). Opened from the title and
// from How to play by openFeedback(from); the App holds it (FeedbackHost), over every screen and over How to play. The
// sending is feedback.ts's.
import { useEffect, useRef, useState } from 'react';
import { Sheet } from './common';
import { CONTACT_MAX, FEEDBACK_MAX, FEEDBACK_URL, feedbackPage, feedbackTeam, sendFeedback } from './feedback';
import { claimInviteChance, endInviteChance, noteFeedbackSent, noteInvite } from './feedbackInvite';
import { track } from './stats';

const EVENT = 'simcfb:feedback';
/** Opens Send feedback; `from` names what opened it ("help"), for the message's page. */
export function openFeedback(from = '') { window.dispatchEvent(new CustomEvent(EVENT, { detail: from })); }
/** A small link that opens it. */
export function FeedbackLink({ from = '' }: { from?: string }) {
  return <button className="linkbtn" onClick={(e) => { e.stopPropagation(); openFeedback(from); }}>Send feedback</button>;
}

// (what he typed outlives the popup: a tap outside, Esc or Back closes it, and a failed send - nothing is lost until it is sent)
const draft = { message: '', contact: '' };
/** (the count shows from here on) */
const COUNT_FROM = FEEDBACK_MAX - 500;
/** (how long "Thanks! Got it." shows before it closes) */
const THANKS_MS = 1600;
/** (a visible height under this - the keyboard up on a phone on its side - lays the popup out in two columns) */
const SHORT_PX = 300;

function FeedbackSheet({ from, onClose }: { from: string; onClose: () => void }) {
  const [message, setMessage] = useState(draft.message);
  const [contact, setContact] = useState(draft.contact);
  const [state, setState] = useState<'' | 'sending' | 'sent' | 'failed'>('');
  const honey = useRef<HTMLInputElement>(null), body = useRef<HTMLDivElement>(null);
  const empty = !message.trim(), sending = state === 'sending';
  // (on a phone the keyboard covers the bottom of the screen: the popup is fitted to what is left, so Send stays in sight;
  // a phone on its side keeps only a strip above the keyboard - there the message takes the left and Send the right, .fbshort)
  useEffect(() => {
    const vv = window.visualViewport, ov = body.current?.closest<HTMLElement>('.overlay');
    if (!vv || !ov) return;
    const fit = () => {
      const whole = vv.height >= innerHeight - 1 && vv.offsetTop < 1;
      ov.classList.toggle('fbshort', vv.height < SHORT_PX); ov.style.setProperty('--fbh', `${Math.round(vv.height)}px`);
      ov.style.top = whole ? '' : `${vv.offsetTop}px`; ov.style.height = whole ? '' : `${vv.height}px`; ov.style.bottom = whole ? '' : 'auto';
    };
    fit(); vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); };
  }, []);
  useEffect(() => {
    if (state !== 'sent') return;
    const t = setTimeout(onClose, THANKS_MS);
    return () => clearTimeout(t);
  }, [state, onClose]);
  const send = async () => {
    if (empty || sending || state === 'sent') return;
    setState('sending');
    const ok = await sendFeedback({ message, contact, page: feedbackPage(from), team: feedbackTeam(), website: honey.current?.value ?? '' });
    if (!ok) { setState('failed'); return; }
    draft.message = '';
    track('feedback_sent');
    noteFeedbackSent();   // (no invitation for a while after - feedbackInvite.ts)
    setState('sent');
  };
  return (
    <Sheet title="Send feedback" onClose={onClose} cls="feedbackov">
      <div className="feedback" ref={body}>
        <div className="dim">{FEEDBACK_URL ? "Bugs, ideas, anything. It goes straight to the developer." : "Feedback delivery is disabled in this sandbox copy."}</div>
        <textarea data-autofocus aria-label="Your message" value={message} maxLength={FEEDBACK_MAX} disabled={state === 'sent'}
          onChange={(e) => { setMessage(e.target.value); draft.message = e.target.value; if (state === 'failed') setState(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); } }} />
        {message.length >= COUNT_FROM && <div className={'fbcount' + (message.length >= FEEDBACK_MAX ? ' bad' : '')}>{message.length.toLocaleString('en-US')} / {FEEDBACK_MAX.toLocaleString('en-US')}</div>}
        <input type="text" aria-label="Contact (optional, if you'd like a reply)" placeholder="Contact (optional, if you'd like a reply)"
          value={contact} maxLength={CONTACT_MAX} autoComplete="off" disabled={state === 'sent'}
          onChange={(e) => { setContact(e.target.value); draft.contact = e.target.value; }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void send(); } }} />
        {/* (the honeypot: off screen, out of Tab's reach and hidden from screen readers - a person never fills it in) */}
        <input ref={honey} className="fbhoney" type="text" name="website" tabIndex={-1} aria-hidden="true" autoComplete="off" defaultValue="" />
        <div className="fbstatus" role="status" aria-live="polite">
          {state === 'sent' && <span className="good">Thanks! Got it.</span>}
          {state === 'failed' && <span className="bad">Couldn't send. Check your connection and try again.</span>}
        </div>
        <div className="stickyacts">
          <button className="btn primary" disabled={!FEEDBACK_URL || empty || sending || state === 'sent'} onClick={() => void send()}>{sending ? 'Sending…' : 'Send'}</button>
          <button className="btn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Sheet>
  );
}

/** (how long the screen stays as it is - no popup, no new version's bar - before the invitation shows; it is looked at this often) */
const INVITE_WAIT_MS = 1500, INVITE_TICK_MS = 250;
const somethingUp = () => [...document.querySelectorAll('.overlay, .final, .updatebar')].some((el) => el.getClientRects().length > 0);
/** THE FEEDBACK INVITATION (20 Oct, the owner: offer it to every player as he comes in, never force it - the rules are
 *  feedbackInvite.ts's). On the title and the career's Home, `ready` when the screen is up; once per page load. */
export function FeedbackInvite({ at, ready }: { at: string; ready: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!FEEDBACK_URL || !ready || !claimInviteChance(at)) return;
    // (a tip, the Safari notice, the new version's bar or any popup at any moment of the wait: not this visit - never stacked)
    let waited = 0;
    const look = () => {
      if (somethingUp()) { endInviteChance(); clearInterval(iv); return; }
      if ((waited += INVITE_TICK_MS) <= INVITE_WAIT_MS) return;
      clearInterval(iv); endInviteChance();
      if (!noteInvite({ shown: Date.now() })) return;   // (storage that cannot keep "Not now" would ask every time)
      setOpen(true); track('feedback_prompt_shown');
    };
    const iv = setInterval(look, INVITE_TICK_MS);
    return () => clearInterval(iv);
  }, [ready, at]);
  if (!open) return null;
  const later = () => { noteInvite({ later: Date.now() }); setOpen(false); track('feedback_prompt_later'); };
  return (
    <div className="overlay tipov" onClick={later}>
      <div className="panel tippanel fbinvite" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Got a minute?">
        <h4>Got a minute?</h4>
        <p>SimCFB is made by one person. What do you like, what bugs you, what should be added? Every message is read.</p>
        <div className="tipacts">
          {/* (opened from here and closed unsent, it waits as Not now does; a message sent, 30 days - noteFeedbackSent) */}
          <button className="btn primary" data-autofocus onClick={() => { noteInvite({ later: Date.now() }); setOpen(false); track('feedback_prompt_accept'); openFeedback(); }}>Send feedback</button>
          <button className="btn" onClick={later}>Not now</button>
          <button className="linkbtn" onClick={() => { noteInvite({ never: true }); setOpen(false); track('feedback_prompt_never'); }}>Don't ask again</button>
        </div>
      </div>
    </div>);
}

/** The App's: Send feedback over any screen, when something calls openFeedback. */
export function FeedbackHost() {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const f = (e: Event) => setOpen((e as CustomEvent<string>).detail ?? ''); window.addEventListener(EVENT, f); return () => window.removeEventListener(EVENT, f); }, []);
  const close = useRef(() => setOpen(null)).current;
  return open === null ? null : <FeedbackSheet from={open} onClose={close} />;
}
