# SimCFB

A college football coaching game that runs in the browser: careers, recruiting,
rosters, staff, seasons, play calling, simulation, and a 3D field.

## Run the game

Use **Node.js 24** and npm (Node 22.12 or newer is supported). From this directory:

```sh
npm ci
npm run dev
```

The development server listens on port **5173** on `0.0.0.0`, so a sandbox's port
proxy can reach it. Keep the terminal running while using the game. For a
different port, use `npm run dev -- --port 8080`.

If the sandbox proxy reports a blocked hostname, allow the hostname shown in its
preview address (no scheme or path):

```sh
SIMCFB_PREVIEW_HOST=<preview hostname> npm run dev
```

The same environment variable works with `npm run preview`.

No Python, GPU, database, cloud account, or API key is needed. The 3D field uses
browser WebGL; career screens and simulation do not need it.

## Test a change

1. Launch the preview and use **New career** or **Quick game**.
2. For a repeatable career, run `npm run sample:career`. It writes a generated
   Florida career at the start of 2026 to `fixtures/florida-start.simcfb`
   (ignored by Git). Choose **Load a backup** on the title screen and pick that
   file. Loading a backup replaces the career saved at that preview address.
3. Play the changed feature. Reload the page to check that saved changes survive.
4. Run the checks below.

Browser saves belong to the preview's origin (host and port). The **Back up the
career** button exports the current save.

| Command | What it checks |
| --- | --- |
| `npm test` | Career and UI logic, including a full season and offseason |
| `npm run test:smoke` | A full game, identical seeded replay, and career-week advancement |
| `npm run build` | TypeScript and a complete portable game in `dist/` |
| `npm run verify` | The routine checks together |
| `npm run test:football` | Extended simulation and animation diagnostics (some known baseline failures) |
| `npm run sample:career` | Generate the sample career backup |

Six measurement tests require `MEASURE=1` and are skipped by the routine suite.
They are balance investigations rather than startup checks.

## Test the production build

```sh
npm run build
npm run preview
```

This serves the built game on port **4173**, including the offline service
worker. Development mode intentionally does not install the offline worker.

Analytics are not included, and feedback delivery is disabled (the feedback
tests use a mock request).

## Source map

- `src/`: React screens, career/season logic, browser persistence, and tests.
- `src/career/data/`: the starting programs, players, schedule and play data.
- `football/arcade-3d/`: the simulator, CPU coaches, game engine, renderer,
  player models, textures, and recorded defensive tracks.
- `football/opus/`: two pose/rig modules imported by the renderer.
- `tools/play/`: headless game/career helpers and the repeatable smoke check.
- `vite.config.ts`: serves `football/` at `/astra/` in development and copies the
  runtime's reachable files into production builds.

Runtime files with historical names such as `neural-motion.js` are renderer
helpers, not model training. The defensive tracks and `game/quick-bank.js` are
game data required by playbacks and fast simulations. All player and coach names
are generated.

## License

MIT; see [LICENSE](LICENSE). Bundled third-party files keep their own
licenses: three.js (MIT, `football/arcade-3d/vendor/THREE-LICENSE.txt`) and the
Poly Haven cloth maps (CC0, `football/arcade-3d/assets/materials/SOURCES.md`).
