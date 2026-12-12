// Runs background games in the worker (worker.ts) and hands back each box score as it finishes.
import type { TeamData } from '../football/runtime';
import type { BoxScore } from './box';

export interface GameJob { id: string; home: TeamData; away: TeamData; seed: number; quarter: number; prep?: unknown; venue?: unknown }
let worker: Worker | null = null;
let busy: Promise<void> = Promise.resolve();
export function runGames(jobs: GameJob[], onBox: (b: BoxScore) => void): Promise<void> {
  const go = () => new Promise<void>((res, rej) => {
    if (!jobs.length) { res(); return; }
    worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<{ type: string; box?: BoxScore; message?: string }>) => {
      if (ev.data.type === 'box' && ev.data.box) onBox(ev.data.box);
      else if (ev.data.type === 'done') res();
      else if (ev.data.type === 'error') rej(new Error(ev.data.message));
    };
    worker.onerror = (e) => rej(new Error(e.message || 'the background games stopped'));
    worker.postMessage({ jobs, base: new URL(import.meta.env.BASE_URL + 'astra/arcade-3d/', location.href).href });
  });
  busy = busy.then(go, go);
  return busy;
}
