// A NEW RELEASE (7 Oct, getting ready to publish): the offline copy (sw.js) fetches a new release in the background, and
// the new release waits there until the player presses Reload - never over a live game, and with the career saved first.
// Before, it took over silently while the page went on running the old release, and a hard reload did not always get
// past it.
import { useEffect, useState } from 'react';

let waiting: ServiceWorker | null = null, reloading = false, games = 0, chips = 0;
const listeners = new Set<() => void>(), flushers = new Set<() => Promise<unknown> | void>();
const tell = () => listeners.forEach((f) => f());
/** A save to finish before the page reloads (the career's pending save). Returns the undo. */
export function onFlush(f: () => Promise<unknown> | void) { flushers.add(f); return () => { flushers.delete(f); }; }
/** A live game is on screen: no reload is offered over it. Returns the undo. */
export function inGame() { games++; tell(); return () => { games--; tell(); }; }

/** Called once the offline copy is registered: listens for a new release, and looks for one now and then. */
export function watchForUpdates(reg: ServiceWorkerRegistration) {
  // (the very first copy on a device has nothing to replace: only a release that arrives under a running one is offered)
  const offer = (w: ServiceWorker | null) => { if (w && navigator.serviceWorker.controller) { waiting = w; tell(); } };
  // (a release still coming down when the page registers - it can register late on a first visit, ui/Install.tsx - is
  // offered when it is in, as one found later is)
  const track = (w: ServiceWorker | null) => { w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); }); };
  offer(reg.waiting); track(reg.installing);
  reg.addEventListener('updatefound', () => track(reg.installing));
  // (a game left open for days still hears about a release: every half hour, and whenever it comes back to the front)
  const look = () => { reg.update().catch(() => { /* offline */ }); };
  setInterval(look, 30 * 60e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });
}

async function reload() {
  if (!waiting || reloading) return;
  reloading = true;
  try { await Promise.all([...flushers].map((f) => f())); } catch { /* it saved what it could */ }
  waiting.postMessage('skip-waiting');
  setTimeout(() => location.reload(), 4000);   // (if the new release never takes over, reload anyway)
}

export function UpdateBar() {
  const [, setV] = useState(0);
  useEffect(() => { const f = () => setV((v) => v + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  if (!waiting || games > 0 || chips > 0) return null;
  return (
    <div className="updatebar">
      <span>A new version of SimCFB is ready.</span>
      <button className="btn primary" onClick={() => void reload()}>Reload</button>
    </div>
  );
}

/** (8 Oct, round-3 tester: the floating bar covered the right half of "Finish the week" on a 667 x 375 phone) A screen with
 *  a top bar puts the new version's button there, beside Menu, and the floating bar stays away while it is on screen. */
export function UpdateChip() {
  const [, setV] = useState(0);
  useEffect(() => { chips++; const f = () => setV((v) => v + 1); listeners.add(f); tell(); return () => { chips--; listeners.delete(f); tell(); }; }, []);
  if (!waiting) return null;
  return <button className="iconbtn updatechip" title="A new version of SimCFB is ready: Reload saves your career and loads it" onClick={() => void reload()}>Update<span className="wide-only"> to the new version</span></button>;
}
