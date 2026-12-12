// The matchup, on the home screen before a game: where each side is stronger - your run game against their run defence,
// your passing against their coverage, and the same the other way - with this week's practice focus in the numbers, and
// the focus itself, set right here (the staff's suggestion one click away). What is drilled shows up in the game: a
// unit's focus is rating points for that game (engine.js FOCUS_UP), and the coach calling it leans on what was drilled.
// (8 Oct, the owner on his phone: "really hard to read ... maybe let them choose the practice stuff AFTER they already
// agree to play the game". On a phone the matchup is four short rows, you first, and the focus is in the game plan popup
// that Play game opens - PracticeFocus, which the popup shows on every screen.)
import { useMemo } from 'react';
import { simTeam } from '../career/simTeams';
import { FOCUS_MAX, FOCUS_TOTAL, SPLIT_PRESETS, UNITS, UNIT_NAME, aiWeeklyPlan, currentPlan, effectivePlanPoints, focusEffect, intensityOf, motivatorMultiplier, setWeekPlan, weekKey, type Unit, type WeeklyPlan } from '../career/weekly';
import type { CareerSave } from '../career/types';
import { lookOf } from './look';
import { HelpLink } from '../ui/Help';
import { usePhoneLayout } from '../ui/common';
import { PrepBar } from './PrepBar';

export interface SeasonLine { games: number; pf: number; pa: number; rushFor: number; passFor: number; rushAgainst: number; passAgainst: number }
/** A team's season a game: points for and against, rushing and passing yards gained and allowed. */
export function seasonLine(save: CareerSave, id: string): SeasonLine {
  let g = 0, pf = 0, pa = 0, rf = 0, pfy = 0, ra = 0, pay = 0;
  for (const x of save.season.schedule) {
    if (!x.result || (x.homeTeamId !== id && x.awayTeamId !== id)) continue;
    const opp = x.homeTeamId === id ? x.awayTeamId : x.homeTeamId, r = x.result, mine = r.teamStats[id], theirs = r.teamStats[opp];
    g++; pf += x.homeTeamId === id ? r.homeScore : r.awayScore; pa += x.homeTeamId === id ? r.awayScore : r.homeScore;
    rf += mine?.rushingYards ?? 0; pfy += mine?.passingYards ?? 0; ra += theirs?.rushingYards ?? 0; pay += theirs?.passingYards ?? 0;
  }
  const d = Math.max(1, g);
  return { games: g, pf: pf / d, pa: pa / d, rushFor: rf / d, passFor: pfy / d, rushAgainst: ra / d, passAgainst: pay / d };
}
type R = Record<string, number>;
// the phases as the game weighs them (quick.js edgeOf): a run is the back and his line against the front, a throw is
// the passer, his receivers and his line against the coverage and the rush
const runO = (r: R) => (r.rb! + 2 * r.ol!) / 3, runD = (r: R) => (2 * r.dl! + r.lb!) / 3;
const passO = (r: R) => (2 * r.qb! + r.wr! + r.ol!) / 4, passD = (r: R) => (2 * r.db! + r.dl! + r.lb!) / 4;
const verdict = (d: number) => (d >= 8 ? ['Big edge', 'good'] : d >= 3 ? ['Edge', 'good'] : d > -3 ? ['Even', 'dim'] : d > -8 ? ['Their edge', 'bad'] : ['Big disadvantage', 'bad']);
// (8 Oct, round-4 tester: "Big edge", "(+1.7 practice)" and "The focus counts at 181%: 95% from game prep, times 1.90..." -
// what they mean, in words, and How to play has the rest)
const VERDICT_WHY = 'Even: within 3 rating points. Edge: 3 or more. Big edge: 8 or more.';
// (a phone's rows: yours named, yours first - "Your run defence 92 vs 84" - the long names are the desktop's)
// (9 Oct, the owner: "this should explain better that this is Your Run vs Their Run Defense" - each row names both sides, yours first)
const SHORT: [string, string][] = [['Your run game', 'their run D'], ['Your passing', 'their pass D'], ['Your run D', 'their run game'], ['Your pass D', 'their passing']];
const unitShort = (u: Unit) => UNIT_NAME[u].replace('Receivers and TEs', 'Receivers').replace('Offensive line', 'O-line').replace('Defensive line', 'D-line').replace('Running backs', 'Backs');

/** This week's practice focus as the game will play it, and the ways to change it (the matchup and the game plan share it). */
function useWeekFocus(save: CareerSave, commit: (s: CareerSave) => CareerSave) {
  const user = save.userTeamId;
  const done = save.practice.resolvedThisWeek, auto = !!save.practice.autoPlan, changed = auto && save.practice.override?.at === weekKey(save);
  const staff = useMemo(() => aiWeeklyPlan(save, user), [save.season.week, save.practice.week, save.programs]);   // eslint-disable-line react-hooks/exhaustive-deps
  // the focus in the numbers: what practice set (done), the staff's (auto), or the user's plan as it stands
  const gp = save.programs[user]!.preparation.gamePlan;
  const plan: WeeklyPlan = currentPlan(save);
  const focus = done && gp ? gp.focus as Record<Unit, number> : plan.focus, intensity = done && gp ? gp.intensity : intensityOf(plan.split);
  // (as the game will play it: a starved unit's cost, and the head coach's motivator - weekly.ts)
  const hcMult = motivatorMultiplier(save.programs[user]!.staff.HC?.ratings.motivator);
  const fx = (u: Unit) => focusEffect(effectivePlanPoints(focus[u] ?? 3), intensity * hcMult);
  const left = FOCUS_TOTAL - UNITS.reduce((a, u) => a + (plan.focus[u] ?? 0), 0);
  // (a change made under Auto manage is the user's for this week only, and the staff plans the next - weekly.ts setWeekPlan)
  const setPlan = (next: WeeklyPlan) => commit(setWeekPlan(save, next));
  const setFocus = (f: Record<Unit, number>) => setPlan({ ...plan, focus: f, focusPreset: undefined, customFocus: f });
  const bump = (u: Unit, d: number) => {
    const f = { ...plan.focus }, v = Math.max(0, Math.min(FOCUS_MAX, f[u] + d));
    if (v === f[u]) return;
    f[u] = v;
    let over = UNITS.reduce((a, k) => a + f[k], 0) - FOCUS_TOTAL;
    while (over > 0) { const from = UNITS.filter((k) => k !== u && f[k] > 0).sort((a, b) => f[b] - f[a])[0]; if (!from) break; f[from]--; over--; }
    setFocus(f);
  };
  return { done, auto, changed, staff, plan, focus, intensity, hcMult, fx, left, setPlan, setFocus, bump };
}

/** The four matchup rows (and, on a phone, the You | them key): what is compared, the two numbers with this week's focus in
 *  them, and who has the edge. On the Home card, and above the focus in the Before kickoff popup (`short`: the phone's rows). */
export function MatchupRows({ save, commit, opp, short }: { save: CareerSave; commit: (s: CareerSave) => CareerSave; opp: string; short: boolean }) {
  const user = save.userTeamId, them = lookOf(save, opp);
  const us = useMemo(() => simTeam(save, user).team.ratings as R, [save.programs[user]?.roster, save.players]);   // eslint-disable-line react-hooks/exhaustive-deps
  const th = useMemo(() => simTeam(save, opp).team.ratings as R, [opp, save.programs[opp]?.roster, save.players]);   // eslint-disable-line react-hooks/exhaustive-deps
  const { fx } = useWeekFocus(save, commit);
  const ours: R = Object.fromEntries(UNITS.map((u) => [u, us[u]! + fx(u)]));
  const rows: [string, number, number, number, number][] = [
    ['Your run game vs their run defence', runO(us), runO(ours), runD(th), 0],
    ['Your passing vs their pass defence', passO(us), passO(ours), passD(th), 0],
    ['Their run game vs your run defence', runO(th), runO(th), runD(us), runD(ours)],
    ['Their passing vs your pass defence', passO(th), passO(th), passD(us), passD(ours)],
  ];
  const lines = rows.map(([name, base, withFx, other, otherFx], i) => {
    const offence = i < 2, a = withFx, b = offence ? other : (otherFx || other);
    const d = offence ? a - b : b - a, [word, cls] = verdict(d), gain = offence ? withFx - base : (otherFx ? otherFx - other : 0);
    return { name, short: SHORT[i]!, offence, a, b, mine: offence ? a : b, theirs: offence ? b : a, word: word!, cls: cls!, gain };
  });
  const pill = (x: { word: string; cls: string }) => <span className={'pill ' + (x.cls === 'good' ? 'green' : x.cls === 'bad' ? 'red' : '')} title={VERDICT_WHY}>{x.word}</span>;
  const gainTag = (gain: number, words: boolean) => Math.abs(gain) >= 0.5 && <span className={'mgain ' + (gain > 0 ? 'good' : 'bad')} style={{ fontSize: 'max(.75rem, var(--fs-min))' }} title="What this week's practice focus adds (or costs) in this game">{words ? ' (' : ' practice '}{gain > 0 ? '+' : ''}{gain.toFixed(1)}{words ? ' from practice)' : ''}</span>;
  // (9 Oct, the final tester: a phone's row read "Big edge -1.2" - the number is what practice adds or costs, not the edge; it says so)
  return short ? (<>
    <div className="mrow mkey"><h3 className="cap">The matchup</h3><span>You</span><span /><span>{them.abbr}</span><span /></div>
    {lines.map((x) => (
      <div key={x.name} className="mrow" title={x.name}>
        <span className="mname">{x.short[0]} <span className="mvsname">vs {x.short[1]}</span></span>
        <b className="mnum">{Math.round(x.mine)}</b><span className="mvs">vs</span><b className="mnum">{Math.round(x.theirs)}</b>
        <span className="mverdict">{pill(x)}{gainTag(x.gain, false)}</span>
      </div>))}
  </>) : (<>
    {lines.map((x) => (
      <div key={x.name} className="mrow">
        <div className="mname">{x.name}</div>
        <div className="mnums">{x.offence ? <><span className="dim">You </span><b>{Math.round(x.a)}</b><span className="dim"> · them </span><b>{Math.round(x.b)}</b></> : <><span className="dim">Them </span><b>{Math.round(x.a)}</b><span className="dim"> · you </span><b>{Math.round(x.b)}</b></>}
          {gainTag(x.gain, true)}</div>
        {pill(x)}
      </div>))}
  </>);
}

export function Matchup({ save, commit, opp, onScout }: { save: CareerSave; commit: (s: CareerSave) => CareerSave; opp: string; onScout: (id: string) => void }) {
  const phone = usePhoneLayout();
  const user = save.userTeamId, them = lookOf(save, opp);
  return (
    <div className={'matchup' + (phone ? ' short' : '')}>
      {/* (on a phone the crests above open the teams - Scout and Your team are the desktop's) */}
      {!phone && <div className="mhead"><h3 className="cap" style={{ margin: 0 }}>The matchup</h3>
        <button className="btn mini wide-btn" onClick={() => onScout(opp)}>Scout {them.abbr}</button>
        <button className="btn mini wide-btn" onClick={() => onScout(user)}>Your team</button></div>}
      <MatchupRows save={save} commit={commit} opp={opp} short={phone} />
      {/* (9 Oct, the final tester: the focus sat under the fold of this scrolling card - Home puts it in the middle column) */}
    </div>
  );
}

const UNIT_ABBR: Record<Unit, string> = { qb: 'QB', rb: 'RB', wr: 'WR', ol: 'OL', dl: 'DL', lb: 'LB', db: 'DB' };
/** The week's practice in a line, for a phone's Home (9 Oct, the owner: the practice focus is seen on Home without scrolling,
 *  on a phone too): the game prep and where the points went. */
export function focusLine(save: CareerSave): string {
  const gp = save.programs[save.userTeamId]!.preparation.gamePlan, plan = currentPlan(save);
  const focus = save.practice.resolvedThisWeek && gp ? gp.focus as Record<Unit, number> : plan.focus;
  const up = UNITS.filter((u) => (focus[u] ?? 3) > 3).sort((a, b) => focus[b] - focus[a]).map((u) => `${UNIT_ABBR[u]} ${focus[u]}`);
  return `Game prep ${plan.split.game}% · ${up.length ? up.slice(0, 3).join(', ') : 'even, 3 a unit'}`;
}

/** This week's practice focus: seven units, three points each is even, and the week's split. On the matchup card (a
 *  desktop) and in the game plan popup before kickoff (`big`: a finger's size, every screen). */
export function PracticeFocus({ save, commit, opp, big = false }: { save: CareerSave; commit: (s: CareerSave) => CareerSave; opp: string; big?: boolean }) {
  const user = save.userTeamId, me = lookOf(save, user), them = lookOf(save, opp);
  const { done, auto, changed, staff, plan, focus, intensity, hcMult, fx, left, setPlan, setFocus, bump } = useWeekFocus(save, commit);
  // (the units sit under the week's game prep, in the popup and on the card)
  // Auto pick: the staff's points for this game (aiWeeklyPlan), set the way any change is (setWeekPlan); the note says where they went
  const same = UNITS.every((u) => (staff.focus[u] ?? 0) === (focus[u] ?? 0));
  const top = UNITS.filter((u) => staff.focus[u] > 3).sort((a, b) => staff.focus[b] - staff.focus[a]).slice(0, 2).map(unitShort);
  const grid = (
    <div className="mfgrid">{UNITS.map((u) => (
        <div key={u} className="mfu">
          <small>{unitShort(u)}</small>
          <div>{!done && <button className="btn mini" aria-label={`${UNIT_NAME[u]}: one point less`} onClick={() => bump(u, -1)}>−</button>}<b>{focus[u]}</b>{!done && <button className="btn mini" aria-label={`${UNIT_NAME[u]}: one point more`} onClick={() => bump(u, 1)}>+</button>}</div>
          <small className={fx(u) > 0 ? 'good' : fx(u) < 0 ? 'bad' : 'dim'}>{fx(u) > 0 ? '+' : ''}{fx(u).toFixed(1)}</small>
        </div>))}</div>);
  return (
    <div className={'mfocus' + (big ? ' big' : '')}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '.5rem', ...(big ? { flexWrap: 'wrap' as const } : {}) }}>
        <b style={{ fontSize: big ? '1rem' : 'max(.85rem, var(--fs-min))' }}>Practice focus</b>
        <span className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', ...(big ? { flex: '1 1 12rem' } : {}) }}>{done ? 'practiced this week' : auto ? (changed ? (same ? "the staff's auto pick, this week only" : 'your changes, this week only') : `the staff's plan${big && plan.why ? ` (${plan.why})` : ''}: change anything and it is yours this week`) : `your plan · ${left} of ${FOCUS_TOTAL} left`}</span>
        {!done && <button className="btn mini wide-btn" style={{ marginLeft: 'auto' }} disabled={same} onClick={() => setFocus({ ...staff.focus })} title={same ? "These are already the staff's points for this game" : `Set the points to the staff's pick for this game: ${staff.why}`}>Auto pick</button>}
      </div>
      {/* (9 Oct, the owner: the game prep % shows where the points are set, with the week's presets - All in among them - one tap away.
          8 Oct, round-2 tester: the presets are the week's split - Practice's "Balanced" is a focus preset) */}
      <PrepBar split={plan.split} mult={done ? intensity : intensityOf(plan.split)} coach={hcMult} preset={plan.splitPreset} locked={done} onPreset={(k) => setPlan({ ...plan, split: { ...SPLIT_PRESETS[k]!.season }, splitPreset: k })} showRest={!done} />
      <div className="dim" style={{ fontSize: 'max(.72rem, var(--fs-min))', marginBottom: '.25rem' }}>Practice runs by itself at kickoff. <HelpLink to="practice" /></div>
      {grid}
      {!done && <div className="dim" style={{ fontSize: 'max(.72rem, var(--fs-min))', marginTop: '.25rem' }}><b>Auto pick</b> sets the staff's points{top.length ? ` (most on ${top.join(' and ')})` : ''}{staff.why ? `: ${staff.why}` : ''}.</div>}
      <div className="dim" style={{ fontSize: 'max(.72rem, var(--fs-min))', marginTop: '.25rem' }}>Points on a unit make it play better this game, and your coach leans on what you drilled; units you take points from play worse. {me.abbr} vs {them.abbr}: put them where the matchup is won.</div>
    </div>
  );
}
