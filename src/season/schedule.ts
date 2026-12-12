// The regular season's schedule, ported from the August career (src/career/season.ts): twelve games in fourteen
// weeks, nine conference games (one ACC team plays eight, in turn), the protected rivalries, six home and six away,
// all from one seed. The same algorithm, on SimCFB's own small types.
export const REGULAR_SEASON_WEEKS = 14;
export const CONFERENCES = ['SEC', 'Big Ten', 'ACC', 'Big 12'] as const;
type Pair = readonly [string, string];
const CROSS: readonly Pair[] = [['florida', 'florida-state'], ['georgia', 'georgia-tech'], ['clemson', 'south-carolina'], ['kentucky', 'louisville'], ['iowa', 'iowa-state'], ['kansas', 'missouri'], ['pittsburgh', 'west-virginia'], ['oklahoma', 'oklahoma-state'], ['tcu', 'smu'], ['nebraska', 'colorado'], ['usc', 'notre-dame']];
const CONFERENCE: readonly Pair[] = [['alabama', 'auburn'], ['georgia', 'florida'], ['mississippi', 'mississippi-state'], ['texas', 'texas-am'], ['oklahoma', 'texas'], ['tennessee', 'vanderbilt'], ['michigan', 'ohio-state'], ['michigan', 'michigan-state'], ['minnesota', 'wisconsin'], ['indiana', 'purdue'], ['illinois', 'northwestern'], ['washington', 'oregon'], ['usc', 'ucla'], ['florida-state', 'miami'], ['virginia', 'virginia-tech'], ['north-carolina', 'nc-state'], ['duke', 'north-carolina'], ['clemson', 'florida-state'], ['byu', 'utah'], ['arizona', 'arizona-state'], ['kansas', 'kansas-state'], ['baylor', 'tcu']];
export const RIVALRIES = [...CROSS, ...CONFERENCE];

export function deriveSeed(...parts: readonly (string | number)[]): number {
  let hash = 0x811c9dc5;
  for (const ch of parts.join('|')) { hash ^= ch.charCodeAt(0); hash = Math.imul(hash, 0x01000193); }
  return hash >>> 0;
}
const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
// (memoised: the schedule asks for the same few thousand hashes over and over)
const HASHES = new Map<string, number>();
const pairHash = (seed: number, a: string, b: string, salt: number) => {
  const k = `${seed}|${key(a, b)}|${salt}`;
  let h = HASHES.get(k);
  if (h === undefined) { if (HASHES.size > 200000) HASHES.clear(); h = deriveSeed(seed, key(a, b), salt); HASHES.set(k, h); }
  return h;
};

export interface ScheduleTeam { id: string; conference: string }
export interface ScheduledGame { id: string; week: number; home: string; away: string; conference: boolean; rivalry: boolean; seed: number }
interface Edge { a: string; b: string; conference: boolean; rivalry: boolean }

function realizeDegrees(ids: readonly string[], targets: Record<string, number>, required: readonly Pair[], seed: number, allowed: (a: string, b: string) => boolean): Edge[] {
  for (let attempt = 0; attempt < 300; attempt++) {
    const edges: Edge[] = [], used = new Set<string>(), remaining = { ...targets };
    let valid = true;
    for (const [a, b] of required) {
      if (!(a in remaining) || !(b in remaining) || !allowed(a, b) || remaining[a] <= 0 || remaining[b] <= 0) { valid = false; break; }
      used.add(key(a, b)); remaining[a]--; remaining[b]--; edges.push({ a, b, conference: false, rivalry: true });
    }
    if (!valid) continue;
    while (Object.values(remaining).some((v) => v > 0)) {
      const a = [...ids].filter((id) => remaining[id] > 0).sort((x, y) => remaining[y] - remaining[x] || pairHash(seed, x, x, attempt) - pairHash(seed, y, y, attempt))[0];
      if (!a) { valid = false; break; }
      const b = ids.filter((c) => c !== a && remaining[c] > 0 && !used.has(key(a, c)) && allowed(a, c)).sort((x, y) => remaining[y] - remaining[x] || pairHash(seed, a, x, attempt) - pairHash(seed, a, y, attempt))[0];
      if (!b) { valid = false; break; }
      used.add(key(a, b)); remaining[a]--; remaining[b]--; edges.push({ a, b, conference: false, rivalry: false });
    }
    if (valid) return edges;
  }
  throw new Error('Unable to build the schedule');
}
function colorWeeks(edges: readonly Edge[], seed: number): number[] {
  for (let attempt = 0; attempt < 80; attempt++) {
    const colors = Array<number>(edges.length).fill(0), occupied = new Map<string, Set<number>>(), remaining = new Set(edges.map((_, i) => i));
    // each game's weeks in its own seeded order, worked out once for this attempt
    const order = edges.map((e) => Array.from({ length: REGULAR_SEASON_WEEKS }, (_, i) => i + 1).sort((x, y) => pairHash(seed, e.a, e.b, x + attempt * 17) - pairHash(seed, e.a, e.b, y + attempt * 17)));
    const visit = (): boolean => {
      if (remaining.size === 0) return true;
      let selected = -1, options: number[] = [];
      for (const index of remaining) {
        const e = edges[index], used = new Set([...(occupied.get(e.a) ?? []), ...(occupied.get(e.b) ?? [])]);
        const available = order[index].filter((w) => !used.has(w));
        if (selected < 0 || available.length < options.length) { selected = index; options = available; if (!options.length) break; }
      }
      if (!options.length) return false;
      const edge = edges[selected]; remaining.delete(selected);
      for (const week of options) {
        colors[selected] = week;
        const aa = occupied.get(edge.a) ?? new Set<number>(), bb = occupied.get(edge.b) ?? new Set<number>();
        aa.add(week); bb.add(week); occupied.set(edge.a, aa); occupied.set(edge.b, bb);
        if (visit()) return true;
        aa.delete(week); bb.delete(week);
      }
      remaining.add(selected);
      return false;
    };
    if (visit()) return colors;
  }
  throw new Error(`Unable to place the games in ${REGULAR_SEASON_WEEKS} weeks`);
}
/** An Euler orientation: every team plays six at home and six away. */
function orient(edges: readonly Edge[]): Map<number, readonly [string, string]> {
  const adj = new Map<string, { edge: number; other: string }[]>();
  edges.forEach((e, i) => { adj.set(e.a, [...(adj.get(e.a) ?? []), { edge: i, other: e.b }]); adj.set(e.b, [...(adj.get(e.b) ?? []), { edge: i, other: e.a }]); });
  const unused = new Set(edges.map((_, i) => i)), result = new Map<number, readonly [string, string]>();
  while (unused.size) {
    const first = unused.values().next().value as number;
    const stack: { vertex: string; incoming: number | null }[] = [{ vertex: edges[first].a, incoming: null }], tour: typeof stack = [];
    while (stack.length) {
      const item = stack[stack.length - 1], next = (adj.get(item.vertex) ?? []).find((v) => unused.has(v.edge));
      if (next) { unused.delete(next.edge); stack.push({ vertex: next.other, incoming: next.edge }); } else tour.push(stack.pop()!);
    }
    for (let i = tour.length - 1; i > 0; i--) { const edge = tour[i - 1].incoming; if (edge !== null) result.set(edge, [tour[i].vertex, tour[i - 1].vertex]); }
  }
  return result;
}

export function buildSchedule(teams: readonly ScheduleTeam[], seed: number, year: number): ScheduledGame[] {
  const byId = new Map(teams.map((t) => [t.id, t]));
  const acc = teams.filter((t) => t.conference === 'ACC').map((t) => t.id).sort();
  const accEight = acc[((year - 2026) % acc.length + acc.length) % acc.length];
  const conf: Edge[] = [];
  for (const c of CONFERENCES) {
    const ids = teams.filter((t) => t.conference === c).map((t) => t.id).sort();
    const targets = Object.fromEntries(ids.map((id) => [id, c === 'ACC' && id === accEight ? 8 : 9]));
    conf.push(...realizeDegrees(ids, targets, CONFERENCE.filter(([a, b]) => ids.includes(a) && ids.includes(b)), deriveSeed(seed, year, c, 'conference'), () => true).map((e) => ({ ...e, conference: true })));
  }
  const confCount = Object.fromEntries(teams.map((t) => [t.id, conf.filter((e) => e.a === t.id || e.b === t.id).length]));
  const ooc = realizeDegrees(teams.map((t) => t.id), Object.fromEntries(teams.map((t) => [t.id, 12 - confCount[t.id]])), CROSS.filter(([a, b]) => byId.has(a) && byId.has(b)),
    deriveSeed(seed, year, 'ooc'), (a, b) => byId.get(a)!.conference !== byId.get(b)!.conference).map((e) => ({ ...e, conference: false }));
  const edges = [...conf, ...ooc], weeks = colorWeeks(edges, deriveSeed(seed, year, 'weeks')), dir = orient(edges);
  return edges.map((e, i): ScheduledGame => {
    const [home, away] = dir.get(i)!, week = weeks[i];
    return { id: `${year}-${week}-${home}-${away}`, week, home, away, conference: e.conference, rivalry: e.rivalry, seed: deriveSeed(seed, year, week, home, away, 'game') };
  }).sort((a, b) => a.week - b.week || a.id.localeCompare(b.id));
}
