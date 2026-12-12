// SimCFB: the React app is bundled by Vite. The football itself (the simulation, the game engine, the CPU coaches and
// the 3D field) is the shipped plain-JS code in "football/", loaded at run time as native ES modules from astra/.
// In dev that path is served straight from the folder; a build copies exactly the files the runtime reaches (its
// imports followed from the entry files, the models, textures and recorded defences it loads) into dist/astra, and
// writes the offline service worker (sw.js) with every file of the build to keep on the device.
// The build is relative (base './'): dist/ works from any address or sub-folder, as it is.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ASTRA = path.resolve(__dirname, 'football');
const MIME: Record<string, string> = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ktx2': 'image/ktx2', '.bin': 'application/octet-stream',
};
// where the app loads the runtime from (src/football/runtime.ts, src/season/worker.ts)
const ENTRIES = ['oracle-dials.js', 'oracle-runplays.js', 'oracle-passplays.js', 'oracle-covtracks.js', 'oracle-sim.js', 'oracle-film.js', 'playbook.js', 'live-field.js', 'kit.js',
  'game/teams-data.js', 'game/coach.js', 'game/engine.js', 'game/quick-bank.js', 'game/quick-lineups.js', 'game/quick.js'].map((f) => 'arcade-3d/' + f);
// folders the runtime reaches by a computed name (the defences' recorded tracks, the kit's textures)
const WHOLE_DIRS = ['arcade-3d/oracle-tracks', 'arcade-3d/assets/materials'];

/** Every runtime file, by following imports and asset URLs from the entry files. Paths relative to ASTRA. */
function runtimeFiles(): string[] {
  const seen = new Set<string>(), todo = [...ENTRIES];
  const add = (rel: string) => { const n = rel.replace(/\\/g, '/'); if (!seen.has(n) && fs.existsSync(path.join(ASTRA, n)) && fs.statSync(path.join(ASTRA, n)).isFile()) { seen.add(n); if (/\.m?js$/.test(n)) todo.push(n); } };
  for (const d of WHOLE_DIRS) for (const f of fs.readdirSync(path.join(ASTRA, d))) add(d + '/' + f);
  while (todo.length) {
    const rel = todo.pop()!;
    seen.add(rel);
    const src = fs.readFileSync(path.join(ASTRA, rel), 'utf8'), dir = path.posix.dirname(rel);
    const refs = [
      ...src.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g),
      ...src.matchAll(/new URL\(\s*['"](\.{1,2}\/[^'"]+)['"]/g),
    ].map((m) => m[1]);
    for (const r of refs) add(path.posix.normalize(path.posix.join(dir, r)));
  }
  return [...seen].sort();
}

function astra(): Plugin {
  let outDir = 'dist';
  return {
    name: 'simcfb-astra',
    configResolved(c) { outDir = path.resolve(c.root, c.build.outDir); },
    configureServer(server) {
      // (7 Oct: a service worker a build once left on this address keeps serving its old copy of the game, and a hard
      // reload does not always get past it. Asked for its update here it gets this one: it clears its caches, removes
      // itself and reloads the page)
      server.middlewares.use('/sw.js', (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript'); res.setHeader('Cache-Control', 'no-store');
        res.end("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',(e)=>e.waitUntil((async()=>{for(const k of await caches.keys())await caches.delete(k);await self.registration.unregister();for(const c of await self.clients.matchAll({type:'window'}))c.navigate(c.url);})()));");
      });
      server.middlewares.use('/astra/', (req, res, next) => {
        const url = decodeURIComponent((req.url || '').split('?')[0]);
        const file = path.join(ASTRA, url);
        if (!file.startsWith(ASTRA) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return next();
        res.setHeader('Content-Type', MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-store');
        fs.createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (process.env.VITEST) return;
      const files = runtimeFiles();
      let bytes = 0;
      for (const r of files) {
        const from = path.join(ASTRA, r), to = path.join(outDir, 'astra', r);
        fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); bytes += fs.statSync(from).size;
      }
      console.log(`simcfb: ${files.length} runtime files -> dist/astra (${(bytes / 1e6).toFixed(1)} MB)`);
      // the offline service worker: every file of the build, under a version made from their contents
      const all: string[] = [];
      const walk = (d: string, rel = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else if (r !== 'sw.js' && r !== '_headers' && r !== 'devstory.html') all.push(r); } };   // (_headers is the host's, never served; devstory.html is a page of its own, not the game)
      walk(outDir);
      const hash = crypto.createHash('sha1');
      for (const r of all.sort()) hash.update(r).update(fs.readFileSync(path.join(outDir, r)));
      const tpl = fs.readFileSync(path.resolve(__dirname, 'src/sw-template.js'), 'utf8');
      hash.update(tpl);
      const version = hash.digest('hex').slice(0, 12);
      fs.writeFileSync(path.join(outDir, 'sw.js'), tpl.split('__VERSION__').join(version).split('__FILES__').join(JSON.stringify(['./', ...all.filter((f) => f !== 'index.html')])));
      const total = all.reduce((a, r) => a + fs.statSync(path.join(outDir, r)).size, 0);
      console.log(`simcfb: sw.js keeps ${all.length} files (${(total / 1e6).toFixed(1)} MB) offline, version ${version}`);
    },
  };
}
// (which copy of the game this is, on the title screen: the commit and when the server or the build started)
const BUILT = (() => { let c = ''; try { c = execSync('git rev-parse --short HEAD', { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { /* not a checkout */ } return `${c ? c + ' · ' : ''}${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`; })();
const previewHost = process.env.SIMCFB_PREVIEW_HOST;
export default defineConfig({
  base: './',
  define: { __BUILT__: JSON.stringify(BUILT) },
  plugins: [react(), astra()],
  // (7 Oct: a playtester's browser profile under tools/play/testers locked files the dev server was watching, and the
  // server died with EBUSY - twice, under the owner's open game. The testers' folders and outputs are not the app's)
  server: { host: '0.0.0.0', port: 5173, strictPort: true, allowedHosts: previewHost ? [previewHost] : [], watch: { ignored: ['**/tools/play/out/**', '**/dist/**'] } },
  preview: { host: '0.0.0.0', port: 4173, strictPort: true },
});
