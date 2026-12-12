# Run SimCFB in the sandbox

Mount the ZIP under /workspace. It contains a single simcfb/ folder.
Use Node.js 24 (minimum 22.12) and npm:

```sh
cd /workspace/simcfb
npm ci
npm run dev
```

The first install needs the npm registry unless dependencies are cached.
Forward port 5173 in the preview panel and keep the server running. The 3D field
needs WebGL in the preview browser. See README.md for the testing workflow.

```sh
npm run verify
```

runs the routine tests, a seeded full game and career-week smoke test, and a
production build. Six opt-in measurement tests are skipped.

There is deliberately no .git directory. Do not run git init or git clone inside
/workspace. Keep .gitignore so dependencies, builds, caches and logs stay out of
change capture.
