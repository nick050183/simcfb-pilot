// A career as a file: the whole save, compressed (.simcfb), to keep a backup, move to another device, or hand to a
// friend. Box scores of past games stay on the device they were played on.
import { migrateCareer } from '../career/persistence';
import type { CareerSave } from '../career/types';

const MAGIC = 'SimCFB career';
async function gzip(text: string): Promise<Blob> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}
async function gunzip(file: Blob): Promise<string> {
  const stream = file.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}
export async function exportCareer(save: CareerSave) {
  const blob = await gzip(JSON.stringify({ app: MAGIC, saved: new Date().toISOString(), save }));
  const school = save.programs[save.userTeamId]?.sourceSchool.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'career';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
  a.download = `simcfb-${school}-${save.year}.simcfb`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  try { localStorage.setItem(BACKED_UP, JSON.stringify({ careerId: save.careerId, at: Date.now() })); } catch { /* private mode */ }
}
// (7 Oct, getting ready to publish: a career lives only in this browser - when was it last saved to a file?)
const BACKED_UP = 'simcfb-backed-up';
/** When this career was last backed up to a file on this device, or null. */
export function lastBackup(careerId: string): number | null {
  try { const v = JSON.parse(localStorage.getItem(BACKED_UP) || 'null'); return v && v.careerId === careerId ? +v.at : null; } catch { return null; }
}
/** Reads a .simcfb file; null when it is not a SimCFB career. */
export async function importCareer(file: File): Promise<CareerSave | null> {
  try {
    const parsed = JSON.parse(await gunzip(file));
    if (parsed?.app !== MAGIC) return null;
    return migrateCareer(parsed.save);
  } catch { return null; }
}
/** Asks the browser to keep this site's storage (installed apps keep it anyway). */
let asked = false;
export function keepStorage() { if (asked) return; asked = true; try { void navigator.storage?.persist?.(); } catch { /* not offered */ } }
