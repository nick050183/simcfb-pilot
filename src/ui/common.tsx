import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { TeamData } from '../football/runtime';

/** A ROW THAT SCROLLS SIDEWAYS SAYS SO (7 Oct, the phone tester: the Season tab sat under the stats pill, a clipped "S",
 *  and Recruiting's tabs ran past their panel, with no sign there was more): data-more="l", "r" or "lr" on the element
 *  while there is more that way, and styles.css fades that edge. A column that scrolls down gets data-below while there
 *  is more under it (7 Oct, the second phone tester: the game plan's 4th-down row sat half under Kick off, no hint). */
export function useScrollCue<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const set = () => {
      const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2, v = (l ? 'l' : '') + (r ? 'r' : ''); if ((el.dataset.more ?? '') !== v) el.dataset.more = v;
      const b = el.scrollTop + el.clientHeight < el.scrollHeight - 4; if (b !== ('below' in el.dataset)) { if (b) el.dataset.below = ''; else delete el.dataset.below; }
    };
    set();
    el.addEventListener('scroll', set, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set); ro?.observe(el);
    return () => { el.removeEventListener('scroll', set); ro?.disconnect(); };
  });
  return ref;
}

/** The popups open, bottom to top. */
const openPopups = () => [...document.querySelectorAll<HTMLElement>('.overlay, .final')].filter((el) => el.getClientRects().length);
/** The popup on top, if one is open. */
const topPopup = () => { const open = openPopups(); return open[open.length - 1] ?? null; };
/** What Tab can reach. */
const FOCUSABLE = 'button:not(:disabled), a[href], input:not(:disabled):not([type=hidden]):not([tabindex="-1"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const focusables = (root: Element) => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(shown);
const typing = (el: Element | null) => !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
let keyboard = false;
/** Whether the player is on the keyboard just now (his last key came after his last tap or click). */
export const usingKeyboard = () => keyboard;
/** THE APP'S OWN QUESTION (9 Oct, the final tester: the browser's confirm() boxes, in the browser's look and on a phone its
 *  own sheet): askConfirm(text) asks it in the app's popup and answers true for the yes button, false for Cancel, Esc or a
 *  tap outside. ConfirmHost, once in the App, draws it; without it (a test page) the browser's box asks. */
interface Ask { text: string; yes: string; done: (ok: boolean) => void }
let showAsk: ((a: Ask | null) => void) | null = null;
export function askConfirm(text: string, yes = 'Yes'): Promise<boolean> {
  return new Promise((done) => { if (!showAsk) done(window.confirm(text)); else showAsk({ text, yes, done }); });
}
export function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => { showAsk = setAsk; return () => { showAsk = null; }; }, []);
  if (!ask) return null;
  const answer = (ok: boolean) => { setAsk(null); ask.done(ok); };
  const [head, ...rest] = ask.text.split('\n').filter((x) => x.trim());
  return (
    <div className="overlay confirmpop" style={{ position: 'fixed', zIndex: 50 }} onClick={() => answer(false)}>
      <div className="panel" role="alertdialog" aria-modal="true" style={{ maxWidth: '30rem', maxHeight: 'calc(100% - 1rem)', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontWeight: 600, lineHeight: 1.45 }}>{head}</div>
        {rest.map((x, i) => <div key={i} className="dim" style={{ fontSize: 'max(.88rem, var(--fs-min))', lineHeight: 1.45, marginTop: '.35rem' }}>{x}</div>)}
        <div style={{ display: 'flex', gap: '.5rem', justifyContent: 'flex-end', marginTop: '.9rem' }}>
          <button className="btn" onClick={() => answer(false)}>Cancel</button>
          <button className="btn primary" data-autofocus onClick={() => answer(true)}>{ask.yes}</button>
        </div>
      </div>
    </div>);
}

/** A row that acts as a button (role="button"): Enter and Space press it, as they do a real button. */
export const keyPress = (fn: () => void) => (e: { key: string; preventDefault(): void }) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

/** POPUPS TAKE THE KEYBOARD (8 Oct, round-4 tester, keyboard only: Tab went on behind every popup - reaching Kick off took
 *  52-55 Tabs - and after every action the focus dropped to the page, back to the top of it). For every popup (.overlay,
 *  .final), wherever it is: when it opens the focus goes into it - its [data-autofocus], its main button, else its first
 *  button - Tab and Shift+Tab go round inside it, and when it closes (Esc, Close, a click outside) the focus goes back to
 *  what opened it. And on the keyboard, when the focused button goes away with the screen it was on, the focus goes to the
 *  new screen's main action ([data-autofocus], else its primary button), not the top of the page. The App's, for every
 *  screen. */
export function usePopupFocus() {
  useEffect(() => {
    const known = new Map<HTMLElement, HTMLElement | null>();   // (each open popup, and what had the focus when it opened)
    const autoSeen = new WeakSet<Element>();
    let last: HTMLElement | null = null, queued = 0;
    // (on the keyboard the focused button is brought into view; a tap's popup keeps its scroll, its title on top)
    const put = (el: HTMLElement | null | undefined) => { if (!el) return false; el.focus({ preventScroll: true }); if (document.activeElement !== el) return false; const r = el.getBoundingClientRect(); if (keyboard && (r.bottom > innerHeight || r.top < 0)) el.scrollIntoView({ block: 'nearest' }); return true; };
    const pick = (root: Element) => {
      const auto = [...root.querySelectorAll<HTMLElement>('[data-autofocus]')].filter((el) => shown(el) && !(el as HTMLButtonElement).disabled);
      return auto[auto.length - 1] ?? [...root.querySelectorAll<HTMLElement>('.btn.primary')].find((el) => shown(el) && !(el as HTMLButtonElement).disabled)
        ?? focusables(root).find((el) => el.tagName === 'BUTTON') ?? null;
    };
    const into = (pop: HTMLElement) => {
      if (pop.contains(document.activeElement)) return;
      if (put(pick(pop))) return;
      // (nothing to press - the busy popup: the popup itself holds the focus, so Tab cannot wander behind it)
      const panel = (pop.firstElementChild as HTMLElement | null) ?? pop;
      if (!panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
      put(panel);
    };
    const check = () => {
      queued = 0;
      const open = openPopups(), active = document.activeElement as HTMLElement | null;
      for (const [pop, opener] of [...known]) {
        if (open.includes(pop) && pop.isConnected) continue;
        known.delete(pop);
        const lost = !active || active === document.body || !active.isConnected || pop.contains(active);
        if (!lost) continue;
        const top = open[open.length - 1];
        // (9 Oct, the final tester, keyboard only: after Stats or Pause the focus stayed on that button - a game's own buttons
        // (data-refocus="main") hand it back to the screen's main action, Snap, when there is one)
        const main = !top && opener?.dataset.refocus === 'main' ? [...document.querySelectorAll<HTMLElement>('[data-autofocus]')].filter((el) => shown(el) && !(el as HTMLButtonElement).disabled).pop() : undefined;
        if (main) put(main);
        else if (opener?.isConnected && shown(opener) && (!top || top.contains(opener))) put(opener); else if (top && known.has(top)) into(top);
      }
      for (const pop of open) if (!known.has(pop)) { known.set(pop, active && active !== document.body ? active : last); into(pop); }
      if (open.length) return;
      // (on the keyboard: a screen's main action that just arrived - the play caller's Snap - takes the focus. 8 Oct, round-5
      // tester, keyboard only: 1 call in 73 opened with the focus on the page - Snap was counted as seen while it could not
      // take it (the last input a click, or the button hidden or greyed), and was never offered again. A main action is
      // only seen once it has been offered ready; with the focus on nothing it takes it whatever the last input was; and a
      // button greyed then lit (an attribute, not a new node) is watched too)
      const now = document.activeElement as HTMLElement | null, nowhere = !now || now === document.body || !now.isConnected;
      const fresh = [...document.querySelectorAll<HTMLElement>('[data-autofocus]')].filter((el) => !autoSeen.has(el) && shown(el) && !(el as HTMLButtonElement).disabled);
      fresh.forEach((el) => autoSeen.add(el));
      const take = fresh.pop();
      if (take && !typing(now) && (keyboard || nowhere)) { put(take); return; }
      if (keyboard && nowhere) {
        const screen = document.querySelector('.game, .screen') ?? document.body;
        put(pick(screen) ?? screen.querySelector<HTMLElement>('.tabs button.on, .ftabs button.on') ?? focusables(screen)[0]);
      }
    };
    const mo = new MutationObserver(() => { if (!queued) queued = requestAnimationFrame(check); });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
    const focusin = (e: FocusEvent) => { const t = e.target as HTMLElement; if (t && t !== document.body) last = t; };
    const down = (e: KeyboardEvent) => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) keyboard = true;
      if (e.key !== 'Tab') return;
      const top = topPopup(); if (!top) return;
      const list = focusables(top), a = document.activeElement as HTMLElement | null;
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0]!, end = list[list.length - 1]!, inside = !!a && top.contains(a) && a !== top;
      if (e.shiftKey && (!inside || a === first)) { e.preventDefault(); put(end); }
      else if (!e.shiftKey && (!inside || a === end)) { e.preventDefault(); put(first); }
    };
    const pointer = () => { keyboard = false; };
    document.addEventListener('focusin', focusin);
    window.addEventListener('keydown', down, true);
    window.addEventListener('pointerdown', pointer, true);
    return () => { mo.disconnect(); cancelAnimationFrame(queued); document.removeEventListener('focusin', focusin); window.removeEventListener('keydown', down, true); window.removeEventListener('pointerdown', pointer, true); };
  }, []);
}
/** ESC CLOSES A POPUP (7 Oct, the desk tester: Close and a click outside did, Esc did nothing): the popup on top is clicked
 *  outside, as the mouse would. (8 Oct, round-2 tester: only in the career's hub - not the Quick game's game plan, the
 *  game's Pause menu or the new career's start popup. It is the App's now, everywhere; a key a screen used itself - the
 *  replay's Esc - is left alone.) */
export function useEscapeCloses(on = true) {
  useEffect(() => {
    if (!on) return;
    const down = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const top = topPopup();
      if (top) { e.preventDefault(); top.click(); }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [on]);
}

/** A NEW POPUP IGNORES THE TAP THAT OPENED IT (8 Oct, round-2 tester: a double tap on Play game opened the game plan, and
 *  the second tap landed on its backdrop and closed it). A tap on a popup in its first 400 ms is dropped. (A key's click -
 *  Enter on the button the popup put the focus on, Esc - is no stray tap: detail 0)
 *  AND WHAT WAS UNDER A CLOSED ONE (10 Oct, the night phone tester: a double tap on the week's Continue - the second tap
 *  70-160 ms later, 4 times in 4 - landed on Home under it and opened a team). A tap in the 350 ms after a popup, a final or
 *  a screen goes away is dropped: a double tap's second tap comes within about 300 ms, and a real tap on what was just
 *  uncovered takes longer than that. */
export function useNewPopupTapGuard() {
  useEffect(() => {
    const born = new WeakMap<Element, number>();
    let closed = -Infinity;
    const SEL = '.overlay, .final, .screen';
    const mark = (n: Node) => {
      if (!(n instanceof HTMLElement)) return;
      const t = performance.now();
      if (n.matches('.overlay, .final')) born.set(n, t);
      n.querySelectorAll('.overlay, .final').forEach((el) => born.set(el, t));
    };
    const gone = (n: Node) => { if (n instanceof HTMLElement && (n.matches(SEL) || n.querySelector(SEL))) closed = performance.now(); };
    const mo = new MutationObserver((list) => { for (const m of list) { m.addedNodes.forEach(mark); m.removedNodes.forEach(gone); } });
    mo.observe(document.body, { childList: true, subtree: true });
    const tap = (e: Event) => {
      if ((e as MouseEvent).detail === 0) return;
      const pop = (e.target as Element | null)?.closest?.('.overlay, .final'), t = pop ? born.get(pop) : undefined, now = performance.now();
      if ((t !== undefined && now - t < 400) || now - closed < 350) { e.stopPropagation(); e.preventDefault(); }
    };
    window.addEventListener('click', tap, true);
    return () => { mo.disconnect(); window.removeEventListener('click', tap, true); };
  }, []);
}

/** BACK STAYS IN THE GAME (8 Oct, round-2 tester: the browser's or Android's Back left SimCFB for about:blank from
 *  anywhere - a game, a popup, the career). One extra entry in the history: Back closes the popup on top; otherwise the
 *  screen in hand hears a cancelable 'simcfb:back' (a game pauses, the career goes back to Home, then saves and goes to
 *  the title), then `onBack`; and the entry is put back. Only when `onBack` returns false (the title) does Back leave. */
export function useBackButton(onBack: () => boolean) {
  const cb = useRef(onBack); cb.current = onBack;
  useEffect(() => {
    try { if ((history.state as { simcfb?: string } | null)?.simcfb !== 'guard') history.pushState({ simcfb: 'guard' }, ''); } catch { return; }
    const pop = () => {
      let stay = true;
      const top = topPopup();
      if (top) top.click();
      else { const ev = new Event('simcfb:back', { cancelable: true }); window.dispatchEvent(ev); if (!ev.defaultPrevented) stay = cb.current(); }
      if (stay) history.pushState({ simcfb: 'guard' }, ''); else history.back();
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
}
/** A screen's answer to Back (see useBackButton): return true when it did something. */
export function useOnBack(handle: () => boolean, on = true) {
  const cb = useRef(handle); cb.current = handle;
  useEffect(() => {
    if (!on) return;
    const back = (e: Event) => { if (!e.defaultPrevented && cb.current()) e.preventDefault(); };
    window.addEventListener('simcfb:back', back);
    return () => window.removeEventListener('simcfb:back', back);
  }, [on]);
}

/** A team's shield, in its colours. */
export function Crest({ team, size = '', style }: { team: TeamData; size?: '' | 'sm' | 'lg' | 'xl'; style?: CSSProperties }) {
  const c = team.colors.primary;
  return (
    <span className={'crest ' + size} style={{ background: `linear-gradient(160deg, color-mix(in srgb, ${c} 70%, #fff), ${c} 58%, color-mix(in srgb, ${c} 55%, #000))`, ...style }}>
      {team.abbr.length > 4 ? team.abbr.slice(0, 4) : team.abbr}
    </span>
  );
}

/** The night stadium behind the menus. */
export function Stadium() {
  return (
    <div className="stadium" aria-hidden="true">
      <div className="lights"><i /><i /><i /><i /><i /><i /></div>
      <svg viewBox="0 0 1000 200" preserveAspectRatio="none">
        <g stroke="rgba(255,255,255,.55)" strokeWidth="2" fill="none">
          <path d="M0 40 L1000 40" /><path d="M-200 200 L330 40" /><path d="M60 200 L410 40" /><path d="M320 200 L470 40" />
          <path d="M500 200 L500 40" /><path d="M680 200 L530 40" /><path d="M940 200 L590 40" /><path d="M1200 200 L670 40" />
        </g>
      </svg>
    </div>
  );
}

export function Logo({ style }: { style?: CSSProperties }) {
  return <div className="logo" style={style}>Sim<b>CFB</b></div>;
}

/** A saved preference (localStorage can be off or throw; the game works without it). */
export const prefs = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('simcfb.' + k); return v === null ? d : (JSON.parse(v) as T); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('simcfb.' + k, JSON.stringify(v)); } catch { /* storage off */ } },
};

/** FIRST-TIME TIPS (ui/Tip.tsx): the ones shown or dismissed this session (so a device without storage still sees each once), and
 *  the reset behind Help's "Show the tips again". */
export const tipsSeen = new Set<string>();
export const TIP_IDS = ['home', 'recruiting', 'practice', 'staff'];
export function resetTips() { tipsSeen.clear(); for (const id of TIP_IDS) prefs.set('tip.' + id, false); }

export const isPhone = () => {
  try { return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600; } catch { return false; }
};

/** A PHONE'S LAYOUT (8 Oct, the owner on his phone, sideways: "the stuff on the left there feels a bit small ... really hard
 *  to read" - three columns at 844 x 390 left what he came for in tiny print). The condition of styles.css's phone block:
 *  a short screen or a narrow one. There a screen's main thing takes the width; the rest folds into a popup or a pane. */
export const PHONE_MEDIA = '(max-height: 500px), (max-width: 940px)';
export function usePhoneLayout(): boolean {
  const [on, setOn] = useState(() => { try { return matchMedia(PHONE_MEDIA).matches; } catch { return false; } });
  useEffect(() => {
    let mq: MediaQueryList; try { mq = matchMedia(PHONE_MEDIA); } catch { return; }
    const set = () => setOn(mq.matches); set();
    mq.addEventListener?.('change', set);
    return () => mq.removeEventListener?.('change', set);
  }, []);
  return on;
}
/** On a phone, a screen's columns one at a time, picked from this row; a desktop shows them side by side and hides the row
 *  (styles.css .panetabs, .hubgrid.panes). */
export function PaneTabs({ names, on, set }: { names: readonly string[]; on: number; set: (i: number) => void }) {
  return <div className="seg panetabs" role="tablist">{names.map((n, i) => <button key={n} role="tab" aria-selected={on === i} className={on === i ? 'on' : ''} onClick={() => set(i)}>{n}</button>)}</div>;
}
/** A column's class: the pane it is on a phone. */
export const paneClass = (i: number, on: number) => ' pane' + (i === on ? ' on' : '');
/** A popup sheet on a phone: a player's or a prospect's page, opened from his row (it took a column for good). Back, Esc
 *  and a tap outside close it, as every popup. */
export function Sheet({ title, onClose, children, cls = '' }: { title: ReactNode; onClose: () => void; children: ReactNode; cls?: string }) {
  return (
    <div className={'overlay sheetov' + (cls ? ' ' + cls : '')} onClick={onClose}>
      <div className="panel sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheethead"><div className="sheettitle">{title}</div><button className="btn" onClick={onClose}>Close</button></div>
        {children}
      </div>
    </div>);
}
