// Getting SimCFB onto a device: the offline service worker (the built game only), an Install button where the
// browser offers one (Android, desktop Chrome and Edge), the Add to Home Screen steps on an iPhone or iPad (Safari has
// no button), and full screen in a phone's browser. Installed, the game opens full screen, plays offline, and its
// saves are kept (an iPhone can clear a website's storage after a week unused; an installed app's it keeps).
import { useEffect, useState } from 'react';
import { watchForUpdates } from './Update';

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallPrompt; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}
/** (8 Oct, round-4 tester: a first visit fetched all 27 MB of the offline copy at once, alongside the game's own first load
 *  and the first career, on a slow phone. A device with the offline copy registers it at once - a new release is found and
 *  offered as before (ui/Update.tsx); a first visit waits 20 s after the page has loaded, and then for a quiet moment.) */
let offlineNow = false;
export function registerServiceWorker() {
  if (import.meta.env.DEV || !('serviceWorker' in navigator)) return;
  const go = () => { navigator.serviceWorker.register('./sw.js').then(watchForUpdates).catch((e) => console.warn('offline mode unavailable', e)); };
  window.addEventListener('load', () => {
    if (navigator.serviceWorker.controller) { go(); return; }
    // (the first copy takes over when its files are on the device: say so on the title)
    navigator.serviceWorker.addEventListener('controllerchange', () => { offlineNow = true; listeners.forEach((f) => f()); }, { once: true });
    setTimeout(() => { const idle = (window as unknown as { requestIdleCallback?: (f: () => void, o: { timeout: number }) => void }).requestIdleCallback; if (idle) idle(go, { timeout: 10000 }); else go(); }, 20000);
  });
}
export const isStandalone = () => { try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true; } catch { return false; } };
/** Opened from the Home Screen (installed). Not isStandalone: its "fullscreen" also matches a browser tab put in full screen
 *  by the first tap - an iPad's Safari among them, whose storage is still erased after a week away (9 Oct). */
export const fromHomeScreen = () => { try { return (navigator as unknown as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches; } catch { return false; } };
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isTouchPhone = () => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } };

// FULL SCREEN IN A PHONE'S BROWSER (8 Oct, the owner: "only the main screen lets the phone browser go full screen - we should
// make it easier"). A browser goes full screen only from a tap, and drops it on a reload or a swipe. So the player's first
// tap anywhere asks for it (once a visit: a player who leaves full screen is not pulled back), and while it is off a small
// button for it sits in the career's top bar and among the game's buttons. An iPhone's Safari has no full screen for a
// page at all: there Add to Home Screen is the way (the title says so).
const canFullscreen = () => isTouchPhone() && !isStandalone() && !!document.documentElement.requestFullscreen;
export async function goFullscreen() {
  try { await document.documentElement.requestFullscreen(); await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape'); } catch { /* not allowed here */ }
}
const fsListeners = new Set<() => void>();
let firstTapTried = false;
/** Called once at start (main.tsx): the first tap of the visit puts a phone's browser in full screen. */
export function fullscreenOnFirstTap() {
  if (typeof window === 'undefined') return;
  document.addEventListener('fullscreenchange', () => fsListeners.forEach((f) => f()));
  window.addEventListener('pointerup', () => {
    if (firstTapTried || !canFullscreen() || document.fullscreenElement) return;
    firstTapTried = true; void goFullscreen();
  }, { capture: true });
}
/** The full-screen button, shown only on a phone's browser that is not in full screen. */
export function FullscreenButton({ className }: { className?: string }) {
  const [, setV] = useState(0);
  useEffect(() => { const f = () => setV((v) => v + 1); fsListeners.add(f); return () => { fsListeners.delete(f); }; }, []);
  if (!canFullscreen() || document.fullscreenElement) return null;
  return <button className={className} onClick={() => void goFullscreen()} title="Full screen" aria-label="Full screen">⛶</button>;
}

export function InstallBar() {
  const [, setV] = useState(0);
  useEffect(() => { const f = () => setV((v) => v + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  if (isStandalone()) return null;
  const full = isTouchPhone() && !!document.documentElement.requestFullscreen && !document.fullscreenElement;
  return (
    <div className="installbar">
      {deferred && <button className="btn" onClick={async () => { const d = deferred!; await d.prompt(); await d.userChoice; deferred = null; setV((v) => v + 1); }}>Install SimCFB</button>}
      {full && <button className="btn" onClick={async () => { await goFullscreen(); setV((v) => v + 1); }}>Full screen</button>}
      {/* (7 Oct: said up front, not behind a button - Safari can erase a website's storage after about a week unused, and the career with it) */}
      {offlineNow && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>Saved for offline play: SimCFB now starts and plays on this device with no connection.</div>}
      {!deferred && isIos() && <div className="iosnote"><b>Playing on an {/ipad/i.test(navigator.userAgent) ? 'iPad' : 'iPhone'}? Add SimCFB to your Home Screen.</b> Safari can erase a website's saves after about a week away; from the Home Screen it keeps your career, opens full screen and plays offline. In Safari tap <b>Share</b> (the square with the arrow), then <b>Add to Home Screen</b>.</div>}
    </div>
  );
}
