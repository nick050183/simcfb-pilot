// The background games of a week, off the page's thread: the game engine and the CPU coaches with the quick sim
// (quick.js), each game finished into a box score and sent back as soon as it is done (so the page can show the
// scores coming in). Loads only what a quick game needs: the plays, the sim's tables, the coaches, the engine, the
// outcome bank and the line-ups; no 3D, no recorded defensive tracks.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { boxScore } from './box';

const G = globalThis as any;
const nativeImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
let ready: Promise<void> | null = null;
// base: where the runtime is (the page tells the worker: a relative build can live at any address)
function load(base: string) {
  if (!ready) ready = (async () => {
    for (const f of ['oracle-dials.js', 'oracle-runplays.js', 'oracle-passplays.js', 'oracle-sim.js', 'game/coach.js', 'game/engine.js', 'game/quick-bank.js', 'game/quick-lineups.js', 'game/quick.js'])
      await nativeImport(new URL(f, base).href);
    G.FootballQuick.index();
  })();
  return ready;
}
export interface Job { id: string; home: any; away: any; seed: number; quarter: number; prep?: any; venue?: any }
self.onmessage = async (ev: MessageEvent<{ jobs: Job[]; base: string }>) => {
  try {
    await load(ev.data.base);
    for (const j of ev.data.jobs) {
      const g = G.FootballGame.createGame(j.home, j.away, j.seed, { quick: G.FootballQuick, quarter: j.quarter, ...(j.prep ? { prep: j.prep } : {}), ...(j.venue || {}) });
      g.run();
      (self as any).postMessage({ type: 'box', box: boxScore(j.id, j.home.id, j.away.id, g.state, true) });
    }
    (self as any).postMessage({ type: 'done' });
  } catch (e) { (self as any).postMessage({ type: 'error', message: String((e as Error)?.stack || e) }); }
};
