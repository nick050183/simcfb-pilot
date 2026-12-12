// The Oracle playbook: every play drawn as a coach's diagram (formation, the back's path, pulls, leads, routes, blocks),
// by formation and run / pass, flippable to the other side, and each defensive call drawn against the chosen formation
// (the coverage lab's zone drops, the man matchups, the blitz lanes). Plain SVG, no library.
import { mountSample } from './oracle-sample.js';
const NS = 'http://www.w3.org/2000/svg';
const FORMATIONS = ['Singleback 12', 'I Formation', 'Goal Line Heavy', 'Shotgun 3 WR', 'Gun Trips Right', 'Spread 4 WR', '5 Wide Shotgun'];

function el(tag, attrs, kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  for (const c of kids || []) e.append(c);
  return e;
}
function h(tag, attrs, kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
  for (const c of kids || []) if (c) e.append(c);
  return e;
}
// arrowheads and block tees, defined once for every diagram on the page
function ensureMarkers() {
  if (document.getElementById('pb-markers')) return;
  const mk = (id, color, tee) => el('marker', { id, viewBox: '0 0 10 10', refX: tee ? 5 : 8, refY: 5, markerWidth: tee ? 5 : 4.2, markerHeight: tee ? 5 : 4.2, orient: 'auto-start-reverse', markerUnits: 'strokeWidth' },
    [tee ? el('path', { d: 'M5 0 L5 10', stroke: color, 'stroke-width': 2.4 }) : el('path', { d: 'M0 1 L10 5 L0 9 z', fill: color })]);
  const svg = el('svg', { id: 'pb-markers', width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute' }, [el('defs', {}, [
    mk('pb-a-carry', 'var(--pb-carry)'), mk('pb-a-route', 'var(--pb-ink)'), mk('pb-a-pull', 'var(--pb-pull)'), mk('pb-a-def', 'var(--pb-def)'), mk('pb-tee', 'var(--pb-block)', true),
  ])]);
  document.body.append(svg);
}
const pathD = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + (-p[1]).toFixed(2)).join(' ');
const STYLE = {
  carry: { stroke: 'var(--pb-carry)', 'stroke-width': 0.62, 'marker-end': 'url(#pb-a-carry)' },
  route: { stroke: 'var(--pb-ink)', 'stroke-width': 0.42, 'marker-end': 'url(#pb-a-route)' },
  check: { stroke: 'var(--pb-ink)', 'stroke-width': 0.36, 'stroke-dasharray': '0.9 0.6', 'marker-end': 'url(#pb-a-route)' },
  pull: { stroke: 'var(--pb-pull)', 'stroke-width': 0.46, 'stroke-dasharray': '1.1 0.55', 'marker-end': 'url(#pb-a-pull)' },
  lead: { stroke: 'var(--pb-pull)', 'stroke-width': 0.46, 'stroke-dasharray': '1.1 0.55', 'marker-end': 'url(#pb-a-pull)' },
  toss: { stroke: 'var(--pb-carry)', 'stroke-width': 0.3, 'stroke-dasharray': '0.35 0.45' },
  block: { stroke: 'var(--pb-block)', 'stroke-width': 0.34, 'marker-end': 'url(#pb-tee)' },
  pro: { stroke: 'var(--pb-block)', 'stroke-width': 0.34, 'marker-end': 'url(#pb-tee)' },
  drop: { stroke: 'var(--pb-ink)', 'stroke-width': 0.26, 'stroke-dasharray': '0.5 0.5', opacity: 0.6 },
  fake: { stroke: 'var(--pb-ink)', 'stroke-width': 0.26, 'stroke-dasharray': '0.5 0.5', opacity: 0.45 },
};
function field(top) {
  const g = el('g');
  g.append(el('rect', { x: -27, y: -top, width: 54, height: top + 9, fill: 'var(--pb-field)' }));
  for (let y = 5; y < top; y += 5) g.append(el('line', { x1: -27, x2: 27, y1: -y, y2: -y, stroke: 'var(--pb-yard)', 'stroke-width': 0.14 }));
  for (const x of [-3.08, 3.08]) g.append(el('line', { x1: x, x2: x, y1: -top, y2: 9, stroke: 'var(--pb-yard)', 'stroke-width': 0.12, 'stroke-dasharray': '0.4 1.6' }));
  g.append(el('line', { x1: -27, x2: 27, y1: 0, y2: 0, stroke: 'var(--pb-los)', 'stroke-width': 0.22 }));
  return g;
}
export function drawPlay(play, flip, top = 21) {
  ensureMarkers();
  // a run is drawn closer (the action is within a few yards of the ball); the same card shape either way
  const box = play.kind === 'run' ? `-19 -11.5 38 21.1` : `-27 ${-top} 54 ${top + 9}`;
  const svg = el('svg', { viewBox: box, class: 'pb-svg', role: 'img', 'aria-label': `${play.number} ${play.name} diagram` });
  svg.append(field(Math.max(top, 12)));
  const g = el('g', flip ? { transform: 'scale(-1,1)' } : {});
  for (const l of play.lines) g.append(el('path', { d: pathD(l.pts), fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...STYLE[l.k] }));
  for (const p of play.players) {
    const skill = p.pos !== 'OL', carrier = play.kind === 'run' && p.pos === 'RB';
    g.append(el('circle', { cx: p.x, cy: -p.y, r: p.pos === 'OL' ? 0.78 : 0.82, fill: carrier ? 'var(--pb-carry)' : skill ? 'var(--pb-ink)' : 'var(--pb-paper)', stroke: 'var(--pb-ink)', 'stroke-width': 0.26 }));
  }
  svg.append(g);
  return svg;
}
export function drawDefense(look, top = 21) {
  ensureMarkers();
  const svg = el('svg', { viewBox: `-27 ${-top} 54 ${top + 9}`, class: 'pb-svg', role: 'img', 'aria-label': 'defensive alignment diagram' });
  svg.append(field(top));
  // the call's zones: each zone man's area, drawn the way a coach draws Cover 2 / 3 / 4, and his drop to it
  for (const d of look.defense) if (d.zbox) {
    // (drawn in a coach's bands: the deep zones across the top, the underneath zones below them, side by side)
    const b = d.zbox, deep = b.k.startsWith('deep'), mid = b.k === 'middle hole', pad = deep ? 2.2 : 1.1;
    const x0 = Math.max(b.x0, -26.6) + pad, x1 = Math.min(b.x1, 26.6) - pad, y0 = deep ? 13.5 : mid ? 6.5 : 2.5, y1 = deep ? top - 1.5 : mid ? 12 : 10;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    svg.append(el('rect', { x: x0, y: -y1, width: Math.max(x1 - x0, 1), height: Math.max(y1 - y0, 1), rx: 1.6, fill: deep ? 'var(--pb-zone)' : 'var(--pb-zone2)', stroke: 'var(--pb-def)', 'stroke-width': 0.16, 'stroke-dasharray': '0.6 0.5' }));
    svg.append(el('path', { d: pathD([[d.x, d.y], [cx, cy]]), stroke: 'var(--pb-def)', 'stroke-width': 0.24, fill: 'none', opacity: 0.75, 'marker-end': 'url(#pb-a-def)' }));
  }
  for (const d of look.defense) if (d.path) {                // the coverage lab's drop: the path, and the area he ends up guarding
    const e = d.path[d.path.length - 1], deep = e[1] > 12;
    svg.append(el('ellipse', { cx: e[0], cy: -Math.min(e[1], top - 3), rx: deep ? 5.5 : 3.6, ry: deep ? 3.2 : 2.2, fill: 'var(--pb-zone)', stroke: 'var(--pb-def)', 'stroke-width': 0.18, 'stroke-dasharray': '0.6 0.5' }));
    svg.append(el('path', { d: pathD(d.path.map((q) => [q[0], Math.min(q[1], top - 3)])), stroke: 'var(--pb-def)', 'stroke-width': 0.24, fill: 'none', opacity: 0.7, 'marker-end': 'url(#pb-a-def)' }));
  }
  for (const d of look.defense) if (d.zone) {
    const z = d.zone;
    svg.append(el('ellipse', { cx: z.x, cy: -Math.min(z.y, top - 3), rx: Math.min(z.w * (z.deep ? 0.72 : 0.55), 13), ry: z.deep ? 4.2 : 2.4, fill: 'var(--pb-zone)', stroke: 'var(--pb-def)', 'stroke-width': 0.18, 'stroke-dasharray': '0.6 0.5' }));
    svg.append(el('path', { d: pathD([[d.x, d.y], [z.x, Math.min(z.y, top - 3)]]), stroke: 'var(--pb-def)', 'stroke-width': 0.22, fill: 'none', opacity: 0.55, 'marker-end': 'url(#pb-a-def)' }));
  }
  for (const d of look.defense) {
    if (d.man) svg.append(el('path', { d: pathD([[d.x, d.y], [d.man.x, d.man.y + 0.9]]), stroke: 'var(--pb-def)', 'stroke-width': 0.26, 'stroke-dasharray': '0.5 0.45', fill: 'none' }));
    else if (d.job === 'blitz' && d.gap !== null) svg.append(el('path', { d: pathD([[d.x, d.y], [d.gap, 0.4], [d.gap, -1.4]]), stroke: 'var(--pb-carry)', 'stroke-width': 0.36, fill: 'none', 'marker-end': 'url(#pb-a-carry)' }));
    else if (d.job === 'pen') svg.append(el('path', { d: pathD([[d.x, d.y], [d.x, d.y - 1.8]]), stroke: 'var(--pb-def)', 'stroke-width': 0.3, fill: 'none', 'marker-end': 'url(#pb-a-def)' }));
  }
  for (const p of look.offense) svg.append(el('circle', { cx: p.x, cy: -p.y, r: 0.62, fill: 'none', stroke: 'var(--pb-ghost)', 'stroke-width': 0.2 }));
  for (const d of look.defense) {
    const x = d.x, y = -d.y, s = 0.8;
    svg.append(el('path', { d: `M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}`, stroke: 'var(--pb-def)', 'stroke-width': 0.42, 'stroke-linecap': 'round' }));
  }
  return svg;
}

// The Oracle's two tabs, both the size of the window (nothing scrolls):
//   WATCH   the 3D player takes the screen; a slim bar holds the matchup, the seed and the tabs
//   CHOOSE  formations on the left, that formation's plays in the middle, the seven calls, the seed and Run on the right
export function mountOracle({ book, defenses, look, get, set, seed, modes, ratings, sample, how }) {
  ensureMarkers();
  const byId = new Map(book.map((p) => [p.id, p]));
  const base = (id) => id.replace(/-m$/, '');
  const has = (id) => byId.has(base(id));
  const defName = (id) => { const d = defenses.find((q) => q.id === id); return d ? (d.front ? d.front + ' ' : '') + d.name : id; };
  const fronts = [...new Set(defenses.map((d) => d.front))];
  // ---- the bar
  const tabWatch = h('button', { type: 'button', class: 'ob-tab', text: '▶ Watch' });
  const tabChoose = h('button', { type: 'button', class: 'ob-tab', text: '☰ Choose play' });
  const tabRate = h('button', { type: 'button', class: 'ob-tab', text: '★ Ratings' });
  const tabRun = h('button', { type: 'button', class: 'ob-tab', text: '▦ Run 100' });
  const title = h('div', { class: 'ob-title' });
  const seedOut = h('input', { type: 'number', min: '0', max: '4294967295', step: '1', class: 'ob-seed', 'aria-label': 'Seed' });
  const modeSel = h('select', { class: 'ob-mode', 'aria-label': 'Other modes' }, [h('option', { value: '', text: 'Other modes…' }), ...modes.map(([id, name]) => h('option', { value: id, text: name }))]);
  const bar = h('div', { id: 'oracle-bar', class: 'ob' }, [
    h('a', { class: 'ob-brand', href: './index.html' }, [h('span', { class: 'brand-icon', text: 'A' }), h('span', { text: 'ORACLE' })]),
    h('div', { class: 'ob-tabs', role: 'tablist' }, [tabWatch, tabChoose, ratings ? tabRate : null, sample ? tabRun : null]),
    title,
    h('div', { class: 'ob-seedbox' }, [h('span', { class: 'ob-lbl', text: 'SEED' }),
      h('button', { type: 'button', class: 'ob-btn', title: 'Previous seed', text: '‹', onclick: () => seed.set((seed.get() - 1) >>> 0) }), seedOut,
      h('button', { type: 'button', class: 'ob-btn', title: 'Next seed', text: '›', onclick: () => seed.set((seed.get() + 1) >>> 0) }),
      h('button', { type: 'button', class: 'ob-btn', title: 'Shuffle', text: '⤮', onclick: () => seed.set(crypto.getRandomValues(new Uint32Array(1))[0]) })]),
    modeSel,
  ]);
  seedOut.addEventListener('change', () => { const v = Math.floor(+seedOut.value); if (Number.isFinite(v) && v >= 0) seed.set(v >>> 0); });
  modeSel.onchange = () => { const m = modeSel.value; modeSel.value = ''; if (m) modes.find((q) => q[0] === m)[2](); };
  // ---- the choose page
  let pick = null, form = null, kind = 'all', flip = false, dfront = null, token = 0;
  const frontRow = h('div', { class: 'oc-fronts' });
  const howRow = h('div', { class: 'oc-how' });
  const forms = h('div', { class: 'oc-forms' });
  const kindSeg = h('div', { class: 'pb-seg oc-kind' });
  const flipBox = h('input', { type: 'checkbox', id: 'oc-flip' });
  const playsHead = h('div', { class: 'oc-head' });
  const plays = h('div', { class: 'oc-plays' });
  const defs = h('div', { class: 'oc-defs' });
  const info = h('div', { class: 'oc-info' });
  const runBtn = h('button', { type: 'button', class: 'dark oc-run', text: 'Run this play ▸' });
  const page = h('div', { id: 'oracle-choose', class: 'oc' }, [
    h('aside', { class: 'oc-left' }, [h('div', { class: 'label', text: 'FORMATION' }), forms, h('div', { class: 'label oc-lbl2', text: 'SHOW' }), kindSeg,
      h('label', { class: 'pb-flip oc-flip', for: 'oc-flip' }, [flipBox, h('span', { text: 'Flip it to the other side' })])]),
    h('section', { class: 'oc-mid' }, [playsHead, plays]),
    h('aside', { class: 'oc-right' }, [h('div', { class: 'label' }, [h('span', { text: 'DEFENSE', style: 'color:inherit;font-size:9px' }), h('span', { text: 'FRONT, THEN THE CALL · LINED UP ON THIS FORMATION' })]), frontRow, defs, how ? howRow : null, info, runBtn]),
  ]);
  // ---- the ratings page: one card a position group, four tiers each; nothing runs until the button
  let rpick = {};
  const rateGrid = h('div', { class: 'or-grid' });
  const rateSum = h('div', { class: 'or-sum' });
  const rateRun = h('button', { type: 'button', class: 'dark or-run', text: 'Run with these ratings ▸' });
  const presets = [['All mediocre', 'mediocre', 'mediocre'], ['All standard', 'standard', 'standard'], ['All SEC starters', 'starter', 'starter'], ['All elite', 'elite', 'elite'],
    ['Elite offence vs mediocre defence', 'elite', 'mediocre'], ['Mediocre offence vs elite defence', 'mediocre', 'elite']];
  const ratePage = h('div', { id: 'oracle-ratings', class: 'or' }, ratings ? [
    h('div', { class: 'or-top' }, [h('div', { class: 'label' }, [h('span', { text: 'RATINGS', style: 'color:inherit;font-size:9px' }), h('span', { text: 'EACH GROUP HAS ITS OWN · A RATING MOVES ONLY WHAT THAT POSITION IS MADE OF' })]),
      h('div', { class: 'or-presets' }, presets.map(([name, o, d]) => h('button', { type: 'button', text: name, onclick: () => { for (const g of ratings.groups) rpick[g.id] = g.side === 'O' ? o : d; paintRatings(); } })))]),
    rateGrid, h('div', { class: 'or-foot' }, [rateSum, rateRun]),
  ] : []);
  // (a rating can be a number from the game's rosters: it shows as the number and picks the nearest tier in the panel)
  const nearestTier = (v) => ratings.tiers.reduce((a, t) => (Math.abs(t.value - v) < Math.abs(a.value - v) ? t : a)).id;
  const tierOf = (g) => (typeof rpick[g.id] === 'number' ? nearestTier(rpick[g.id]) : rpick[g.id] || 'standard');
  const ratingsLine = (r) => { const parts = ratings.groups.filter((g) => r[g.id] && r[g.id] !== 'standard').map((g) => g.name + ' ' + (typeof r[g.id] === 'number' ? r[g.id] : ratings.tiers.find((t) => t.id === r[g.id]).name.toLowerCase())); return parts.length ? parts.join(' · ') : 'Everyone standard'; };
  function paintRatings() {
    const col = (side, title) => h('section', { class: 'or-col' }, [h('h3', { text: title }), ...ratings.groups.filter((g) => g.side === side).map((g) => {
      const t = ratings.tiers.find((q) => q.id === tierOf(g));
      return h('div', { class: 'or-card or-' + t.id }, [
        h('div', { class: 'or-head' }, [h('b', { text: g.name }), h('span', { class: 'or-num', text: String(t.value) })]),
        h('div', { class: 'pb-seg or-seg' }, ratings.tiers.map((q) => h('button', { type: 'button', class: q.id === t.id ? 'active' : '', text: q.name, onclick: () => { rpick[g.id] = q.id; paintRatings(); } }))),
        h('p', { class: 'or-keys', text: g.keys.join(' · ') })]);
    })]);
    rateGrid.replaceChildren(col('O', 'OFFENCE'), col('D', 'DEFENCE'));
    rateSum.replaceChildren(h('b', { text: ratingsLine(rpick) }), h('span', { text: ' Same play, same seed: only the players change.' }));
  }
  rateRun.onclick = () => { const r = {}; for (const g of ratings.groups) if (tierOf(g) !== 'standard') r[g.id] = tierOf(g); tab('watch'); ratings.set(r); };
  // how the call is played, as a few words after its name (nothing when both are normal)
  const howLine = (g) => { if (!how) return ''; const t = how.techs.find((q) => q.id === g.tech), c = how.commits.find((q) => q.id === g.commit), sp = (how.spies || []).find((q) => q.id === g.spy), sc = (how.scrambles || []).find((q) => q.id === g.scramble), ln = (how.lines || []).find((q) => q.id === g.line);
    return (t && t.id !== 'normal' ? ' · ' + t.name : '') + (ln && ln.id !== 'normal' ? ' · Line: ' + ln.name : '') + (c && c.id !== 'normal' ? ' · ' + c.name : '') + (sp && sp.id !== 'none' ? ' · Spy: ' + sp.name : '') + (sc && sc.id !== 'normal' ? ' · QB runs: ' + sc.name : ''); };
  // ---- the run-it-100-times page (oracle-sample.js)
  const sampler = sample ? mountSample({
    run: sample.run, stats: sample.stats,
    current: () => { const g = get(); return { play: g.play, def: g.def, seed: seed.get(), ratings: sample.ratingsText(), how: (g.tech || '') + '/' + (g.commit || '') + '/' + (g.spy || '') + '/' + (g.scramble || '') + '/' + (g.line || '') }; },
    watch: (v) => { tab('watch'); seed.set(v >>> 0); },
    label: () => { const g = get(), p = byId.get(base(g.play)); return { title: (p ? p.number + ' ' + p.name + (g.play.endsWith('-m') ? ' (flipped)' : '') : g.play) + ' vs ' + defName(g.def) + howLine(g), sub: ratings ? '· ' + ratingsLine(ratings.get()) : '' }; },
  }) : null;
  document.body.append(bar, page, ratePage);
  if (sampler) document.body.append(sampler.page);
  flipBox.onchange = () => { flip = flipBox.checked; pick.play = base(pick.play) + (flip ? '-m' : ''); paint(); };
  runBtn.onclick = () => { const v = { ...pick }; tab('watch'); set(v); };
  const kinds = (f) => book.filter((p) => p.formation === f);
  function paint() {
    forms.replaceChildren(...FORMATIONS.map((f) => {
      const L = kinds(f), r = L.filter((p) => p.kind === 'run').length, pz = L.length - r;
      return h('button', { type: 'button', class: 'oc-form' + (f === form ? ' active' : ''), onclick: () => { form = f; paint(); } },
        [h('b', { text: f }), h('span', { text: (r ? r + ' run' + (r > 1 ? 's' : '') : '') + (r && pz ? ' · ' : '') + (pz ? pz + ' pass' + (pz > 1 ? 'es' : '') : '') })]);
    }));
    kindSeg.replaceChildren(...[['all', 'All'], ['run', 'Runs'], ['pass', 'Passes']].map(([k, t]) =>
      h('button', { type: 'button', class: k === kind ? 'active' : '', text: t, onclick: () => { kind = k; paint(); } })));
    const list = kinds(form).filter((p) => kind === 'all' || p.kind === kind);
    // the column count that makes each diagram largest in the space there is (cards keep the diagrams' 1.8 : 1 shape)
    const n = Math.max(list.length, 1), W = plays.clientWidth || 900, H = plays.clientHeight || 700;
    let cols = 1, best = 0;
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), w = Math.min((W - 10 * (c - 1)) / c - 14, ((H - 10 * (r - 1)) / r - 50) * 1.8); if (w > best) { best = w; cols = c; } }
    const rows = Math.ceil(n / cols);
    playsHead.replaceChildren(h('div', { class: 'label' }, [h('span', { text: form.toUpperCase(), style: 'color:inherit;font-size:9px' }), h('span', { text: 'RED: THE BALL · GOLD: PULLS & LEADS · CLICK TWICE TO RUN' })]));
    plays.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
    plays.style.gridTemplateRows = `repeat(${rows},minmax(0,1fr))`;
    plays.replaceChildren(...list.map((p) => h('button', { type: 'button', class: 'pb-card oc-card' + (p.id === base(pick.play) ? ' selected' : ''), title: p.description,
      onclick: () => { const again = p.id === base(pick.play); pick.play = p.id + (flip ? '-m' : ''); if (again) runBtn.click(); else paint(); } },
    [h('div', { class: 'oc-svg' }, [drawPlay(p, flip)]), h('span', { class: 'pb-meta' }, [h('b', { text: p.number }), document.createTextNode(' ' + p.name)]), h('span', { class: 'pb-sub', text: (p.kind === 'run' ? 'Run · ' : 'Pass · ') + p.scheme })])));
    frontRow.replaceChildren(...fronts.map((f) => h('button', { type: 'button', class: f === dfront ? 'active' : '', text: f, onclick: () => { dfront = f; paint(); } })));
    const dl = defenses.filter((d) => d.front === dfront), my = ++token;
    defs.style.gridTemplateRows = `repeat(${Math.ceil(dl.length / 2)},minmax(0,1fr))`;
    defs.replaceChildren(...dl.map((d) => {
      const holder = h('div', { class: 'oc-svg' });
      Promise.resolve(look(pick.play, d.id, { tech: pick.tech, commit: pick.commit, spy: pick.spy, line: pick.line })).then((L) => { if (my === token) holder.replaceChildren(drawDefense(L)); }).catch(() => {});
      return h('button', { type: 'button', class: 'pb-card oc-dcard' + (d.id === pick.def ? ' selected' : ''), onclick: () => { pick.def = d.id; paint(); } },
        [holder, h('span', { class: 'pb-meta' }, [h('b', { text: d.name })]), h('span', { class: 'pb-sub', text: defBlurb(d.id) || d.front })]);
    }));
    // how the call is played: the coverage technique and the commitment, each on its own
    if (how) {
      const seg = (label, list, key, tips) => h('div', { class: 'oc-howrow' }, [h('span', { class: 'oc-howlbl', text: label }), h('div', { class: 'pb-seg oc-howseg' },
        list.map((q) => h('button', { type: 'button', class: (pick[key] || list[0].id) === q.id ? 'active' : '', title: tips[q.id] || '', text: q.name, onclick: () => { pick[key] = q.id; paint(); } })))]);
      howRow.replaceChildren(
        seg('COVERAGE', how.techs, 'tech', { normal: 'As the call lines up', press: 'Corners jam the receivers at the line: takes the quick throw away, but a corner who loses is behind his man', cushion: 'Corners and safeties play off and stay on top: the deep ball is very hard, the short one is given' }),
        ...(how.lines && how.lines.length ? [seg('D-LINE', how.lines, 'line', { normal: 'As the call lines up', spread: 'The ends and tackles widen: the edge is set, an outside run is strung out, and there is more room up the middle', pinch: 'Everybody tightens down and slants inside: the middle is full of bodies, and the edge is short' })] : []),
        seg('COMMIT', how.commits, 'commit', { normal: 'Read, then react', run: 'Backers shoot their gaps at the snap: hard to run on, late into coverage on a pass', pass: 'Drop at the snap and never bite on play action: nobody comes down until the back has the ball' }),
        ...(how.spies ? [seg('QB SPY', how.spies, 'spy', { none: 'Nobody spies', mike: 'The middle backer watches the QB: one man out of the coverage', will: 'The weak-side backer watches the QB', sam: 'The strong-side backer watches the QB', de_l: 'The left end stands up and watches the QB: one man out of the rush', de_r: 'The right end stands up and watches the QB: one man out of the rush' })] : []),
        ...(how.scrambles ? [seg('QB RUNS', how.scrambles, 'scramble', { low: 'A pocket passer: leaves only when he is made to, and throws it away', normal: 'Leaves under pressure, takes the run when it is plainly there', frequent: 'A runner who can throw: gets through a read and goes if the ground is there (the offence\'s setting)' })] : []));
    }
    const p = byId.get(base(pick.play));
    info.replaceChildren(h('b', { text: p.number + ' ' + p.name + (flip ? ' (flipped)' : '') + ' vs ' + defName(pick.def) + howLine(pick) }), h('p', { text: p.description }));
  }
  function tab(t) {
    document.body.dataset.otab = t;
    tabWatch.classList.toggle('active', t === 'watch'); tabChoose.classList.toggle('active', t === 'choose'); tabRate.classList.toggle('active', t === 'ratings');
    tabRate.setAttribute('aria-selected', String(t === 'ratings'));
    tabRun.classList.toggle('active', t === 'run'); tabRun.setAttribute('aria-selected', String(t === 'run'));
    if (t === 'run' && sampler) sampler.paint();
    if (t === 'ratings' && ratings) { rpick = ratings.get(); paintRatings(); }
    tabWatch.setAttribute('aria-selected', String(t === 'watch')); tabChoose.setAttribute('aria-selected', String(t === 'choose'));
    if (t === 'choose') { const g = get(); pick = { play: g.play, def: g.def, tech: g.tech || 'normal', commit: g.commit || 'normal', spy: g.spy || 'none', scramble: g.scramble || 'normal', line: g.line || 'normal' }; flip = g.play.endsWith('-m'); flipBox.checked = flip; form = (byId.get(base(g.play)) || book[0]).formation; dfront = (defenses.find((d) => d.id === g.def) || defenses[0]).front; paint(); }
  }
  tabWatch.onclick = () => tab('watch');
  tabChoose.onclick = () => tab('choose');
  tabRate.onclick = () => tab('ratings');
  tabRun.onclick = () => tab('run');
  function refresh() {
    const { play, def } = get(), p = byId.get(base(play)), hl = howLine(get());
    const rl = ratings ? ratingsLine(ratings.get()) : '';
    title.replaceChildren(h('b', { text: p ? p.number + ' ' + p.name + (play.endsWith('-m') ? ' (flipped)' : '') : play }), h('span', { text: ' vs ' + defName(def) + hl + (p ? ' · ' + p.formation : '') }),
      ...(rl && rl !== 'Everyone standard' ? [h('span', { class: 'ob-rated', title: rl, text: ' ★ ' + rl })] : []));
    seedOut.value = seed.get();
  }
  tab('watch');
  refresh();
  return { has, refresh, tab, sampler };
}
function defBlurb() { return ''; }
