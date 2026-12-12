// The Oracle's "Run 100" page: one play against one call, run on many seeds in a row. The numbers (mean, median, the
// spread), a chart of how the yards fall, what happened on each snap, and every seed as a square you can click to watch
// that exact play. No scrolling: everything fits the window. Plain DOM and SVG, no library.
const NS = 'http://www.w3.org/2000/svg';
function h(tag, attrs, kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); }
  for (const c of kids || []) if (c) e.append(c);
  return e;
}
function s(tag, attrs, kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (k === 'text') e.textContent = v; else e.setAttribute(k, v); }
  for (const c of kids || []) if (c) e.append(c);
  return e;
}
const pct = (x) => Math.round(x * 100) + '%';
const yd = (x) => (Math.abs(x) < 0.05 ? '0.0' : x.toFixed(1));
// yards as a colour: the defence's blue through to the offence's red (the same scale as the sweep's map)
const tone = (y) => { const t = Math.max(-1, Math.min(1, (y - 4.5) / 8)); return t < 0 ? `hsl(214 60% ${Math.round(96 - 40 * -t)}%)` : `hsl(8 70% ${Math.round(96 - 44 * t)}%)`; };
const KIND = { run: 'Tackled', td: 'Touchdown', catch: 'Caught', inc: 'Incomplete', int: 'Intercepted', sack: 'Sacked', away: 'Thrown away', qbrun: 'QB run' };
const KIND_ORDER = ['td', 'catch', 'run', 'qbrun', 'inc', 'away', 'sack', 'int'];
const KIND_COLOR = { td: '#c9473b', catch: '#d98a4a', run: '#b9c2b6', qbrun: '#8fa58b', inc: '#9aa9bd', away: '#b8c4d4', sack: '#3f76b5', int: '#1f4f8f' };
const MARK = { td: 'TD', int: 'INT', sack: 'SK', inc: '–', away: '–' };
export function describe(r) {
  if (!r.pass) return (r.td ? 'Touchdown, ' : '') + yd(r.yards) + ' yd' + (r.tackler && !r.td ? ', tackled by ' + r.tackler : '');
  if (r.kind === 'sack') return 'Sacked for ' + yd(r.yards) + (r.tackler ? ' by ' + r.tackler : '');
  if (r.kind === 'int') return 'Intercepted' + (r.by ? ' by ' + r.by : '') + ' (thrown to ' + r.target + ')' + (r.returnYards !== null && r.returnYards !== undefined ? ', returned ' + yd(r.returnYards) + (r.returnEnd === 'touchdown' ? ' for a touchdown' : '') : '');
  if (r.kind === 'away') return 'Thrown away';
  if (r.kind === 'inc') return 'Incomplete to ' + r.target + ({ drop: ': dropped', breakup: ': broken up' + (r.by ? ' by ' + r.by : ''), layout: ': just out of his reach', overthrow: ': off target', batted: ': batted' + (r.by ? ' by ' + r.by : ''), hit: (r.caughtFirst ? ': caught, then beaten out by ' : ': knocked loose by ') + (r.by || 'the hit'), dump: ': thrown at his feet with the rusher on him' }[r.miss] || '') + (r.jump ? ' (jump ball)' : '');
  if (r.kind === 'qbrun') return 'QB ran for ' + yd(r.yards);
  return (r.td ? 'Touchdown: ' : '') + r.target + ' for ' + yd(r.yards) + ' (' + yd(r.air) + ' in the air' + (r.jump ? ', jump ball' : r.hot ? ', hot' : r.outlet ? ', outlet' : '') + ')' + (r.hit ? (r.leveled ? ', levelled by ' + r.hit : r.stuck ? ', hit by ' + r.hit + ' as he caught it and down there' : ', ' + r.hit + ' went for the hit and missed') : '');
}

// the chart: how the yards fall, in 2-yard steps; a bar is a set of seeds, and clicking it picks them out below
function histogram(rows, stats, sel, onPick, size) {
  const LO = -10, HI = 40, STEP = 2, n = (HI - LO) / STEP, bins = Array.from({ length: n + 2 }, () => []);
  for (const r of rows) { const i = r.yards < LO ? 0 : r.yards >= HI ? n + 1 : 1 + Math.floor((r.yards - LO) / STEP); bins[i].push(r); }
  // (drawn at the size of the box it sits in, so it fills the middle of the page)
  const W = Math.max(420, size[0]), H = Math.max(240, size[1]), L = 34, R = 10, T = 30, B = 34, pw = W - L - R, ph = H - T - B, bw = pw / (n + 2);
  const top = Math.max(4, ...bins.map((b) => b.length)), step = top <= 10 ? 2 : top <= 25 ? 5 : top <= 60 ? 10 : top <= 150 ? 25 : 50;
  const X = (y) => L + bw * (1 + (Math.max(LO, Math.min(HI, y)) - LO) / STEP), Y = (c) => T + ph * (1 - c / (Math.ceil(top / step) * step));
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'os-chart', role: 'img', 'aria-label': 'How the yards fall' });
  for (let c = 0; c <= Math.ceil(top / step) * step; c += step) g.append(s('line', { x1: L, x2: W - R, y1: Y(c), y2: Y(c), class: 'os-grid' }), s('text', { x: L - 6, y: Y(c) + 3, class: 'os-tick', 'text-anchor': 'end', text: String(c) }));
  bins.forEach((b, i) => {
    const lo = i === 0 ? -Infinity : LO + (i - 1) * STEP, mid = i === 0 ? LO - 1 : i === n + 1 ? HI + 1 : lo + STEP / 2;
    const x = L + bw * i + 1, label = i === 0 ? 'under ' + LO : i === n + 1 ? HI + ' or more' : lo + ' to ' + (lo + STEP);
    const bar = s('rect', { x, y: Y(b.length), width: bw - 2, height: Math.max(0, T + ph - Y(b.length)), fill: mid <= 0 ? '#3f76b5' : mid >= 10 ? '#c9473b' : '#9fae9b', class: 'os-bar' + (sel === i ? ' sel' : sel != null ? ' dim' : '') });
    bar.append(s('title', { text: `${label} yd: ${b.length} of ${rows.length} (${pct(b.length / rows.length)})` }));
    const hit = s('rect', { x: L + bw * i, y: T, width: bw, height: ph, fill: 'transparent', class: 'os-hit' });
    hit.append(s('title', { text: `${label} yd: ${b.length} of ${rows.length} (${pct(b.length / rows.length)})` }));
    if (b.length || sel === i) hit.addEventListener('click', () => onPick(sel === i ? null : i, new Set(b.map((r) => r.seed)))); else hit.setAttribute('class', '');
    g.append(bar, hit);
    if (b.length) g.append(s('text', { x: x + (bw - 2) / 2, y: Y(b.length) - 3, class: 'os-count', 'text-anchor': 'middle', text: String(b.length) }));
  });
  for (let y = LO; y <= HI; y += 10) g.append(s('text', { x: X(y), y: H - B + 14, class: 'os-tick', 'text-anchor': 'middle', text: (y > 0 ? '+' : '') + y }));
  g.append(s('line', { x1: X(0), x2: X(0), y1: T, y2: T + ph, class: 'os-zero' }), s('text', { x: L + pw / 2, y: H - 4, class: 'os-axis', 'text-anchor': 'middle', text: 'yards gained (2-yard steps) · click a bar to pick out its seeds' }));
  // the median and the mean
  const mark = (v, cls, label, dy) => { g.append(s('line', { x1: X(v), x2: X(v), y1: T - 4, y2: T + ph, class: cls }), s('text', { x: X(v), y: T - 8 - dy, class: 'os-mark ' + cls, 'text-anchor': v > 30 ? 'end' : 'start', text: label })); };
  mark(stats.median, 'os-med', 'median ' + yd(stats.median), 0); mark(stats.mean, 'os-mean', 'mean ' + yd(stats.mean), Math.abs(X(stats.mean) - X(stats.median)) < 70 ? 11 : 0);
  return g;
}

export function mountSample({ run, stats, current, watch, label }) {
  // (the run starts from its own seed, set once from the play on screen: watching one of its plays must not move it)
  let rows = null, st = null, key = '', busy = false, token = 0, sort = 'seed', pickBin = null, pickSeeds = null, count = 100, from = null;
  const head = h('div', { class: 'os-head' });
  const cards = h('div', { class: 'os-cards' });
  const chart = h('div', { class: 'os-chartbox' });
  const side = h('div', { class: 'os-side' });
  const grid = h('div', { class: 'os-grid2' });
  const gridHead = h('div', { class: 'os-gridhead' });
  const page = h('div', { id: 'oracle-sample', class: 'os' }, [head, h('div', { class: 'os-left' }, [cards, side]), h('div', { class: 'os-mid' }, [chart]), h('div', { class: 'os-right' }, [gridHead, grid])]);
  const sig = () => { const c = current(); return [c.play, c.def, c.ratings, c.how || '', from, count].join('|'); };
  function paintHead() {
    if (from === null) from = current().seed;
    const stale = rows && key !== sig();
    const fromBox = h('input', { type: 'number', min: '0', max: '4294967295', step: '1', class: 'ob-seed os-from', value: String(from), 'aria-label': 'First seed' });
    fromBox.addEventListener('change', () => { const v = Math.floor(+fromBox.value); if (Number.isFinite(v) && v >= 0 && !busy) { from = v >>> 0; paintHead(); } });
    const counts = h('div', { class: 'pb-seg os-counts' }, [50, 100, 200, 500].map((n) => h('button', { type: 'button', class: n === count ? 'active' : '', text: String(n), onclick: () => { if (busy) return; count = n; paintHead(); } })));
    const go = h('button', { type: 'button', class: 'dark os-run', text: busy ? 'Running…' : rows && !stale ? 'Run them again ▸' : 'Run ' + count + ' plays ▸', onclick: start });
    if (busy) go.disabled = true;
    head.replaceChildren(
      h('div', { class: 'os-what' }, [h('b', { text: label().title }), h('span', { text: ' ' + label().sub }), h('p', { text: rows ? (stale ? 'These results are for an earlier choice. Run again for the play, call, ratings or seed now selected.' : rows.length + ' plays, seeds ' + rows[0].seed + ' to ' + rows[rows.length - 1].seed + '. Click any square to watch that play.') : 'Runs this play against this call on ' + count + ' seeds in a row, starting from seed ' + from + ', with the ratings chosen.' })]),
      h('div', { class: 'os-ctl' }, [h('span', { class: 'ob-lbl', text: 'FROM SEED' }), fromBox, h('span', { class: 'ob-lbl', text: 'PLAYS' }), counts, go]),
    );
  }
  function card(name, value, sub, cls) { return h('div', { class: 'os-card' + (cls ? ' ' + cls : '') }, [h('span', { text: name }), h('b', { text: value }), h('i', { text: sub || '' })]); }
  function bars(title, items) {
    return h('div', { class: 'os-bars' }, [h('h4', { text: title }), ...items.map((it) => h('div', { class: 'os-brow', title: it.tip || '' }, [h('span', { class: 'os-bl', text: it.label }), h('span', { class: 'os-bt' }, [h('i', { style: `width:${Math.max(1, it.share * 100)}%;background:${it.color || '#9fae9b'}` })]), h('span', { class: 'os-bv', text: pct(it.share) })]))]);
  }
  function paint() {
    paintHead();
    if (!rows) {
      cards.replaceChildren(); side.replaceChildren(); grid.replaceChildren(); gridHead.replaceChildren();
      chart.replaceChildren(h('div', { class: 'os-empty' }, [h('b', { text: busy ? 'Running…' : 'Nothing run yet' }), h('p', { text: busy ? '' : 'Press Run to play this snap ' + count + ' times. You get the mean and the median, how the yards fall, what happened on each snap, and a square for every seed that opens that exact play.' }), h('div', { class: 'os-prog' }, [h('i', { id: 'os-prog-bar' })])]));
      return;
    }
    const p = st.pass;
    cards.replaceChildren(
      card('Mean', yd(st.mean) + ' yd', 'a play', st.mean >= 7 ? 'hot' : st.mean <= 2.2 ? 'cold' : ''), card('Median', yd(st.median) + ' yd', 'half the plays gain more'),
      card('Middle half', yd(st.p25) + ' to ' + yd(st.p75), '25th to 75th'), card('Best / worst', yd(st.max) + ' / ' + yd(st.min), '90% gain under ' + yd(st.p90)),
      ...(p ? [card('Completions', pct(st.comp), st.attempts + ' throws, ' + yd(st.ypa) + ' yd each'), card('Sacks', pct(st.sack), 'flushed ' + pct(st.scramble)),
        card('Picked', pct(st.int), 'of throws'), card('Ball out', st.ballOut.toFixed(2) + ' s', yd(st.air) + ' yd in the air')]
        : [card('Stuffed', pct(st.stuffed), 'no gain or a loss'), card('4 or more', pct(st.four), 'a good run'), card('10 or more', pct(st.ten), '20+: ' + pct(st.twenty)), card('Touchdowns', pct(st.td), 'from the 50')]),
    );
    const kinds = KIND_ORDER.filter((k) => st.kinds[k]).map((k) => ({ label: KIND[k], share: st.kinds[k] / st.n, color: KIND_COLOR[k] }));
    side.replaceChildren(bars('HOW IT ENDED', kinds),
      p ? bars('WHO GOT THE BALL', st.targets.slice(0, 6).map((t) => ({ label: t.label, share: t.share, color: '#d98a4a', tip: 'caught ' + pct(t.caught) + ' of the throws to him' })))
        : bars('WHO MADE THE TACKLE', st.tacklers.slice(0, 6).map((t) => ({ label: t.label, share: t.share }))));
    chart.replaceChildren();
    chart.replaceChildren(histogram(rows, st, pickBin, (i, seeds) => { pickBin = i; pickSeeds = i == null ? null : seeds; paint(); }, [chart.clientWidth - 16, chart.clientHeight - 16]));
    const list = rows.slice().sort(sort === 'yards' ? (a, b) => b.yards - a.yards || a.seed - b.seed : (a, b) => a.seed - b.seed);
    const n = list.length, cols = n <= 50 ? 10 : n <= 100 ? 10 : n <= 200 ? 20 : 25;
    gridHead.replaceChildren(h('div', { class: 'label' }, [h('span', { text: 'EVERY SEED', style: 'color:inherit;font-size:9px' }), h('span', { text: 'CLICK ONE TO WATCH IT' })]),
      h('div', { class: 'pb-seg os-sort' }, [['seed', 'In order'], ['yards', 'By yards']].map(([k, t]) => h('button', { type: 'button', class: k === sort ? 'active' : '', text: t, onclick: () => { sort = k; paint(); } }))));
    grid.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`;
    grid.style.gridTemplateRows = `repeat(${Math.ceil(n / cols)},minmax(0,1fr))`;
    grid.className = 'os-grid2' + (n > 200 ? ' tiny' : n > 100 ? ' small' : '');
    grid.replaceChildren(...list.map((r) => h('button', { type: 'button', class: 'os-cell k-' + r.kind + (pickSeeds && !pickSeeds.has(r.seed) ? ' dim' : ''), style: `background:${tone(r.yards)}`,
      title: 'Seed ' + r.seed + ': ' + describe(r), 'aria-label': 'Seed ' + r.seed + ', ' + describe(r), onclick: () => watch(r.seed) },
    [h('b', { text: MARK[r.kind] || (r.yards >= 0 ? '+' : '') + Math.round(r.yards) }), n <= 100 ? h('i', { text: String(r.seed) }) : null])));
  }
  async function start() {
    if (busy) return;
    const my = ++token; busy = true; rows = null; st = null; pickBin = null; pickSeeds = null; key = sig(); paint();
    try {
      const out = await run(from, count, (i, n) => { const b = document.getElementById('os-prog-bar'); if (b) b.style.width = (i / n * 100) + '%'; }, () => my !== token);
      if (my !== token || !out) return;
      rows = out; st = stats(out);
    } catch (e) { console.error(e); rows = null; chart.replaceChildren(h('div', { class: 'os-empty' }, [h('b', { text: 'That did not run' }), h('p', { text: String(e && e.message || e) })])); busy = false; paintHead(); return; }
    busy = false; paint();
  }
  window.addEventListener('resize', () => { if (rows && !busy && document.body.dataset.otab === 'run') paint(); });
  return { page, paint, start, get busy() { return busy; }, get rows() { return rows; }, get stats() { return st; } };
}
