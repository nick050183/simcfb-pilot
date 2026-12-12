// The week: how the staff splits its time (game prep, development, recruiting) and this week's game plan (21 focus
// points over the seven units; three each is even, more is better this week, fewer is worse). Players grow every
// week regardless; the development share speeds it up. Every other program plans its week too.
// (7 Oct, the owner: practice is not a button. It runs by itself when the week moves on - the game, a sim, the next
// offseason week - with the staff's plan under Auto manage, the user's changes to it standing for that week, or the
// user's own standing plan. This screen is the plan and what the team got out of it.)
import { useEffect, useMemo, useRef, useState } from 'react';
import { nextOpponent } from '../career/practice';
import { simTeam } from '../career/simTeams';
import { PrepBar } from './PrepBar';
import { FOCUS_MAX, FOCUS_PRESETS, aiWeeklyPlan, FOCUS_TOTAL, SPLIT_PRESETS, UNITS, UNIT_NAME, byeSplit, currentPlan, focusEffect, gameWeek, inSeason, intensityOf, motivatorMultiplier, effectivePlanPoints, setWeekPlan, weekKey, type Unit, type WeeklyPlan } from '../career/weekly';
import type { CareerSave, PlayerPracticeChange } from '../career/types';
import { TeamName, weekLabel } from './look';
import { HelpLink } from '../ui/Help';
import { ratingName } from './widgets';
import { PaneTabs, paneClass } from '../ui/common';
import { Tip } from '../ui/Tip';

const AGAINST: Record<Unit, { unit: 'qb' | 'rb' | 'wr' | 'ol' | 'dl' | 'lb' | 'db'; label: string }> = {
  qb: { unit: 'db', label: 'their secondary' }, rb: { unit: 'lb', label: 'their linebackers' }, wr: { unit: 'db', label: 'their secondary' }, ol: { unit: 'dl', label: 'their D-line' },
  dl: { unit: 'ol', label: 'their O-line' }, lb: { unit: 'rb', label: 'their backs' }, db: { unit: 'wr', label: 'their receivers' },
};
export function Practice({ save, commit }: { save: CareerSave; commit: (s: CareerSave) => CareerSave; step?: (label: string, fn: () => CareerSave) => Promise<unknown> }) {
  const user = save.userTeamId, program = save.programs[user]!;
  const phase = save.practice.phase, inSeasonNow = inSeason(phase);
  // (a bye week is played like an offseason week: development and recruiting, no game to prepare for)
  // (9 Oct, the final tester: once this week's game was played, before Finish the week, Practice read "Bye week... No game
  // this week" and the presets were gone - a played game is still this week's game)
  const playedGame = inSeasonNow && !gameWeek(save, user) ? save.season.schedule.find((g) => g.week === save.season.week && !!g.result && (g.homeTeamId === user || g.awayTeamId === user)) : undefined;
  const bye = inSeasonNow && !gameWeek(save, user) && !playedGame, season = inSeasonNow && !bye && !playedGame;
  const playedPlan = playedGame ? program.preparation.gamePlan : null, upNext = playedGame ? nextOpponent(save, user) : null;
  const practicing = ['SPRING', 'SUMMER', 'PRESEASON', 'REGULAR_SEASON', 'CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF'].includes(save.phase);
  const done = save.practice.resolvedThisWeek || !!playedGame, locked = done;
  // AUTO MANAGE: the staff plans the week the way every other program does; a change made under it is the user's for
  // this week only. The plan being edited lives here and reaches the save a moment after the last change.
  const auto = !!save.practice.autoPlan, changed = auto && save.practice.override?.at === weekKey(save);
  const live = useMemo(() => currentPlan(save), [save.practice, save.season.week, save.programs]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [edit, setEdit] = useState<WeeklyPlan | null>(null);
  useEffect(() => setEdit(null), [live]);
  const plan = edit ?? live;
  const [err, setErr] = useState('');
  // (8 Oct, the owner on his phone: on a phone the three columns one at a time - the focus first in a game week)
  const [pane, setPane] = useState(season ? 1 : 0);
  const latest = useRef({ save, commit }); latest.current = { save, commit };
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const set = (next: WeeklyPlan) => {
    try { setWeekPlan(save, next); } catch (e) { setErr(String((e as Error).message || e)); return; }
    setErr(''); setEdit(next); clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { const { save: s, commit: c } = latest.current; c(setWeekPlan(s, next)); }, 250);
  };
  const opp = playedGame ? (playedGame.homeTeamId === user ? playedGame.awayTeamId : playedGame.homeTeamId) : season ? nextOpponent(save, user) : null, nextOpp = bye ? nextOpponent(save, user) : null;
  // (the team ratings only change with the rosters, not with every change to the plan)
  const us = useMemo(() => simTeam(save, user).team.ratings, [save.programs[user]?.roster, save.players, user]);   // eslint-disable-line react-hooks/exhaustive-deps
  const them = useMemo(() => (opp ? simTeam(save, opp).team.ratings : null), [opp ? save.programs[opp]?.roster : null, save.players, opp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const left = FOCUS_TOTAL - UNITS.reduce((a, u) => a + plan.focus[u], 0);
  // Auto pick: the staff's points for this game (the same plan the Before kickoff popup's button sets)
  const staff = useMemo(() => (season ? aiWeeklyPlan(save, user) : null), [season, save.season.week, save.practice.week, save.programs]);   // eslint-disable-line react-hooks/exhaustive-deps
  // (the head coach's motivator multiplies what the game plan is worth - weekly.ts motivatorMultiplier)
  const hcMult = motivatorMultiplier(save.programs[save.userTeamId]?.staff.HC?.ratings.motivator);
  const intensity = Math.round(intensityOf(plan.split) * hcMult * 100) / 100;
  const board = useMemo(() => {
    const offered = new Set(save.offers.filter((o) => o.kind === 'RECRUIT' && o.teamId === user && o.status === 'ACTIVE').map((o) => o.targetId));
    return save.recruits.filter((r) => r.signingStatus !== 'SIGNED' && ((r.targetedTeamIds ?? []).includes(user) || offered.has(r.id))).length;
  }, [save.recruits, save.offers, user]);
  const attention = Math.min(1, 12 / Math.max(1, board));
  const last = save.practice.lastResults[0];
  // (what the weeks on record added up to: the team's growth, not one week's. 8 Oct, round-5 tester: "Last 1 week 1 players
  // improved" over "Last week: players who improved 26" - one counted overall rises, the other any rating that moved. Both
  // count a player who got better as one with a rating that rose; the overall points are their own line)
  const better = (c: PlayerPracticeChange) => Object.values(c.changedRatings).some((v) => !!v && v[1] > v[0]);
  const recent = save.practice.lastResults, grown = recent.reduce((a, r) => a + r.playerChanges.reduce((b, c) => b + (c.overallAfter - c.overallBefore), 0), 0);
  const improved = new Set(recent.flatMap((r) => r.playerChanges.filter(better).map((c) => c.playerId))).size;
  const overallUp = new Set(recent.flatMap((r) => r.playerChanges.filter((c) => c.overallAfter > c.overallBefore).map((c) => c.playerId))).size;
  const lastBetter = last ? last.playerChanges.filter(better).length : 0, lastMoved = last ? last.playerChanges.filter((c) => Object.keys(c.changedRatings).length).length : 0;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // (8 Oct, round-5 tester: in a bye week Development showed 75% - game prep folded in - and the line under it grew the
  // team at the plan's own 30%: one number, the one the week runs on - weekly.ts resolveWeek's byeSplit)
  const shownSplit = bye ? byeSplit(plan.split) : plan.split;
  if (!practicing) return <div className="panel" style={{ flex: 1 }}><h3 className="cap">The week</h3><div className="dim">No practice in this part of the year. Spring practice starts after the roster is finalized.</div></div>;

  // the split: one slider moves, the other two share the rest in their current proportion
  const moveSplit = (k: 'game' | 'dev' | 'rec', v: number) => {
    const keys = (season ? ['game', 'dev', 'rec'] : ['dev', 'rec']) as ('game' | 'dev' | 'rec')[];
    const others = keys.filter((x) => x !== k), rest = 100 - v, cur = others.reduce((a, x) => a + plan.split[x], 0);
    const split = { ...plan.split, [k]: v };
    others.forEach((x, i) => { split[x] = i === others.length - 1 ? rest - others.slice(0, -1).reduce((a, y) => a + split[y], 0) : Math.round(cur ? plan.split[x] / cur * rest : rest / others.length); });
    if (!season) split.game = 0;
    set({ ...plan, split, splitPreset: undefined, customSplit: split });
  };
  // set a unit's points (a click on a dot, or the - and + buttons). With none left to spend, the points come off the
  // units that have the most (the 21 start spent, three each: + has to take them from somewhere)
  const setUnit = (u: Unit, v: number) => {
    v = Math.max(0, Math.min(FOCUS_MAX, v));
    if (v === plan.focus[u]) return;
    const focus = { ...plan.focus, [u]: v };
    let over = UNITS.reduce((a, k) => a + focus[k], 0) - FOCUS_TOTAL;
    while (over > 0) {
      const from = UNITS.filter((k) => k !== u && focus[k] > 0).sort((a, b) => focus[b] - focus[a])[0];
      if (!from) { focus[u] -= over; break; }
      focus[from]--; over--;
    }
    set({ ...plan, focus, focusPreset: undefined, customFocus: focus });
  };
  const bump = (u: Unit, d: number) => setUnit(u, plan.focus[u] + d);
  const toStaff = () => { clearTimeout(timer.current); setEdit(null); commit({ ...save, practice: { ...save.practice, autoPlan: true, override: undefined } }); };
  return (<>
    <Tip id="practice" title="Practice" help="practice">
      <li>Each week the staff's time splits three ways: <b>game prep</b> multiplies how much this week's focus points count (for a big game, go all in), <b>development</b> grows your players, <b>recruiting</b> is effort on your board.</li>
      <li><b>Focus points:</b> 7 units, 3 each is even. Take from one unit to give another; the boost is for this game only.</li>
      <li><b>Auto manage</b> plans the week for you. Your changes count for this week.</li>
      <li>No button: practice runs by itself when the week moves on.</li>
    </Tip>
    <PaneTabs names={['The week', season ? 'Practice focus' : playedGame ? 'This week' : bye ? 'Bye week' : 'The offseason', 'Who grew']} on={pane} set={setPane} />
    <div className="hubgrid panes" style={{ gridTemplateColumns: 'minmax(0, .95fr) minmax(0, 1.35fr) minmax(0, .9fr)' }}>
      <div className={'panel scroll' + paneClass(0, pane)} style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '.3rem' }}>
          <h3 className="cap" style={{ margin: 0, whiteSpace: 'nowrap' }}>{season || playedGame ? `${save.season.week > 14 ? weekLabel(save.season.week, save) : `Game week ${save.practice.week}`}${playedGame ? ' · played' : ''}` : bye ? (save.season.week > 14 ? `${weekLabel(save.season.week, save)} · no game` : `Bye week ${save.practice.week}`) : `${phase.toLowerCase()} · week ${save.practice.week}`}</h3>
          <span className={'pill ' + (done ? 'green' : '')} style={{ marginLeft: 'auto' }}>{done ? 'Done this week' : 'Runs when the week does'}</span>
        </div>
        <label className="autobox" data-on={auto ? '1' : '0'}>
          <input type="checkbox" checked={auto} onChange={(e) => (e.target.checked ? toStaff() : (clearTimeout(timer.current), setEdit(null), commit({ ...save, practice: { ...save.practice, autoPlan: false, override: undefined, weeklyPlan: plan } })))} />
          <span><b>Auto manage</b> <span className="dim">{auto ? 'on: the staff plans each week' : 'off: your plan, every week'}</span></span>
        </label>
        <div className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))', margin: '.3rem 0 .5rem', lineHeight: 1.45 }}>
          {bye ? <>A bye week: nothing to set. The time goes to development and recruiting; the plan is back next week.</>
            : playedGame ? <>This week's game is played. Finish the week on Home to move on; next week's plan opens then.</>
            : auto ? <>{plan.why && !changed ? <>This week: <b style={{ color: 'var(--txt)' }}>{plan.why}</b>. </> : null}Change anything and it is your plan for this week; the staff plans the next.</>
            : <>Your plan, every week, until you change it.</>}
          {' '}Practice runs by itself when the week moves on. <HelpLink to="practice" />
        </div>
        {/* (9 Oct, the final tester: after Auto pick it said "your changes" - it was the staff's pick) */}
        {changed && <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', marginBottom: '.4rem' }}><span className="pill gold">{staff && UNITS.every((u) => staff.focus[u] === plan.focus[u]) ? "The staff's auto pick this week" : 'Your changes this week'}</span><button className="btn mini wide-btn" onClick={toStaff} title="Back to the staff's plan">Staff's plan</button></div>}
        {!playedGame && <>
        <div className="ftabs" style={{ flexWrap: 'wrap' }}>{Object.entries(SPLIT_PRESETS).filter(([k]) => season || k !== 'ALL_IN').map(([k, p]) => <button key={k} disabled={locked || bye} className={plan.splitPreset === k ? 'on' : ''} onClick={() => set({ ...plan, split: { ...(season ? p.season : p.offseason) }, splitPreset: k })}>{p.name}</button>)}
          <button disabled={locked || bye} className={!plan.splitPreset ? 'on' : ''} onClick={() => { const c = plan.customSplit; set({ ...plan, split: c && (season || c.game === 0) ? { ...c } : plan.split, splitPreset: undefined }); }}>Custom</button></div>
        {(season ? (['game', 'dev', 'rec'] as const) : (['dev', 'rec'] as const)).map((k) => (
          <div key={k} className="slider">
            <div style={{ display: 'flex' }}><b>{k === 'game' ? 'Game prep' : k === 'dev' ? 'Development' : 'Recruiting'}</b><span style={{ marginLeft: 'auto' }}>{shownSplit[k]}%</span></div>
            <input type="range" min={0} max={100} step={5} value={shownSplit[k]} disabled={locked || bye} onChange={(e) => moveSplit(k, +e.target.value)} />
            <small className="dim">{k === 'game' ? `Multiplies the gains from the focus points: ${intensity.toFixed(1)}x this week (more prep never makes a unit worse). For a big game, go all in. A head coach who motivates (yours is ${hcMult >= 1.5 ? 'a great one' : hcMult >= 1.15 ? 'a good one' : hcMult >= .9 ? 'about average' : 'a weak one'}) counts for more` : k === 'dev' ? `Everyone grows ${Math.round((0.45 + 1.1 * shownSplit.dev / 100) * 100)}% of the normal rate` : `Effort ${Math.round(shownSplit.rec / 100 * 16 * 10) / 10} a week over ${board} recruit${board === 1 ? '' : 's'} (${Math.round(attention * 100)}% attention each)`}</small>
          </div>))}
        </>}
        {bye && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.3rem' }}>Bye week: no game to prepare for, so the game-prep time goes to development.</div>}
        {done && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.3rem' }}>This week's practice is done. Changes count from next week.</div>}
        {err && <div className="bad" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{err}</div>}
      </div>
      <div className={'panel scroll' + paneClass(1, pane)}>
        {playedGame ? (<>
          <h3 className="cap">This week's game is played</h3>
          <div className="dim" style={{ fontSize: '.9rem', lineHeight: 1.5 }}>
            {playedPlan ? <>It was played with game prep at {Math.max(0, Math.round((playedPlan.intensity - 0.6) * 100))}% and this focus: {UNITS.map((u) => `${UNIT_NAME[u]} ${playedPlan.focus[u] ?? 3}`).join(', ')}. </> : null}
            Next week's practice focus opens when you finish the week on Home.{upNext ? <> Next up: <TeamName save={save} id={upNext} />.</> : null}
          </div>
        </>) : season ? (<>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '.5rem' }}><h3 className="cap" style={{ margin: 0 }}>Practice focus</h3>{opp && <span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>vs <TeamName save={save} id={opp} /></span>}<span className={'pill ' + (left ? 'gold' : 'green')} style={{ marginLeft: 'auto' }}>{left} of {FOCUS_TOTAL} left</span></div>
          {/* (9 Oct, the owner: show the game prep where the points are set, so they know whether it is low or high) */}
          <PrepBar split={plan.split} mult={intensityOf(plan.split)} coach={hcMult} preset={plan.splitPreset} locked={locked} showRest={false} onPreset={(k) => set({ ...plan, split: { ...SPLIT_PRESETS[k]!.season }, splitPreset: k })} />
          {staff && <div style={{ display: 'flex', alignItems: 'baseline', gap: '.5rem', margin: '.5rem 0 0' }}>
            <button className="btn mini wide-btn" disabled={locked || UNITS.every((u) => staff.focus[u] === plan.focus[u])} onClick={() => set({ ...plan, focus: { ...staff.focus }, focusPreset: undefined, customFocus: { ...staff.focus } })} title={`Set the points to the staff's pick for this game: ${staff.why}`}>Auto pick</button>
            <span className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))' }}>the staff's points for this game: {staff.why}</span></div>}
          <div className="ftabs" style={{ flexWrap: 'wrap', margin: '.5rem 0' }}>{Object.entries(FOCUS_PRESETS).map(([k, p]) => <button key={k} disabled={locked} className={plan.focusPreset === k ? 'on' : ''} onClick={() => set({ ...plan, focus: { ...p.focus }, focusPreset: k })}>{p.name}</button>)}
            <button disabled={locked} className={!plan.focusPreset ? 'on' : ''} onClick={() => set({ ...plan, focus: { ...(plan.customFocus ?? plan.focus) }, focusPreset: undefined })}>Custom</button></div>
          <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginBottom: '.2rem' }}>Custom: put the points anywhere with − and +, or tap a dot (adding takes points from the units with the most). Up to {FOCUS_MAX} on one unit.</div>
          {UNITS.map((u) => {
            const eff = focusEffect(effectivePlanPoints(plan.focus[u]), intensity), a = AGAINST[u];
            return (
              <div key={u} className="focusrow">
                <div><b>{UNIT_NAME[u]}</b><small className="dim">{us[u]}{them ? ` vs ${a.label} ${them[a.unit]}` : ''}</small></div>
                <button className="btn" disabled={locked || plan.focus[u] <= 0} onClick={() => bump(u, -1)}>−</button>
                <span className="dots">{Array.from({ length: FOCUS_MAX }, (_, i) => <i key={i} className={i < plan.focus[u] ? 'on' : ''} onClick={() => !locked && setUnit(u, i + 1 === plan.focus[u] ? i : i + 1)} />)}</span>
                <button className="btn" disabled={locked || plan.focus[u] >= FOCUS_MAX} onClick={() => bump(u, 1)}>+</button>
                <span className={'eff ' + (eff > 0 ? 'good' : eff < 0 ? 'bad' : 'dim')}>{eff > 0 ? '+' : ''}{eff.toFixed(1)}</span>
              </div>);
          })}
          <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.4rem' }}>Rating points for this game only. Three each is even. Every program plans its week, so watch for a team that went all in somewhere.</div>
        </>) : bye ? (<>
          <h3 className="cap">Bye week</h3>
          <div className="dim" style={{ fontSize: '.9rem', lineHeight: 1.5 }}>No game this week, so there is no practice focus to set: the whole week goes to development and recruiting.{nextOpp ? <> Next up: <TeamName save={save} id={nextOpp} />. The practice focus comes back next week.</> : null}</div>
        </>) : (<>
          <h3 className="cap">The offseason</h3>
          <div className="dim" style={{ fontSize: '.9rem', lineHeight: 1.5 }}>No game to prepare for: the week is development and recruiting. Players grow faster now than in the season; freshmen and sophomores most of all.</div>
        </>)}
      </div>
      <div className={'panel scroll' + paneClass(2, pane)}>
        <h3 className="cap">How the team is growing</h3>
        {recent.length > 0 && (<>
          <div className="kv"><span>{recent.length === 1 ? 'Last week' : `Last ${recent.length} weeks`}</span><b className={improved > 0 ? 'good' : ''}>{plural(improved, 'player')} got better</b></div>
          <div className="kv"><span>Overall ratings</span><b className={grown > 0 ? 'good' : ''}>{grown > 0 ? '+' : ''}{grown} · {overallUp} up</b></div>
          <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', lineHeight: 1.4 }}>Got better: a rating went up. A player's overall moves less often; it takes several ratings.</div>
        </>)}
        {last ? (<>
          <h3 className="cap" style={{ marginTop: '.7rem' }}>Last week</h3>
          <div className="kv"><span>Players who got better</span><b>{lastBetter}</b></div>
          <div className="kv"><span>Recruiting effort</span><b>{last.recruitingEffort.toFixed(1)}</b></div>
          {lastMoved > 14 && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', margin: '.2rem 0' }}>14 of the {lastMoved} whose ratings moved:</div>}
          {last.playerChanges.filter((c) => Object.keys(c.changedRatings).length).sort((a, b) => (b.overallAfter - b.overallBefore) - (a.overallAfter - a.overallBefore)).slice(0, 14).map((c) => {
            const p = save.players[c.playerId];
            return p ? (
              <div key={c.playerId} className="lead" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
                <div><b>{p.name} <span className="dim" style={{ fontWeight: 400 }}>{p.position}</span></b>
                  <small>{Object.entries(c.changedRatings).map(([k, v]) => `${ratingName(k)} ${v![0]}→${v![1]}`).join(', ')}{c.event === 'BREAKTHROUGH' ? ' · breakthrough' : c.event === 'SETBACK' ? ' · setback' : ''}</small></div>
                <span className="v">{c.overallBefore !== c.overallAfter ? `${c.overallBefore}→${c.overallAfter}` : c.overallAfter}</span>
              </div>) : null;
          })}
        </>) : <div className="dim">Who grew shows here once a week has been played.</div>}
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.6rem' }}>{program.staff.OC?.name ?? 'The OC'} develops the offence, {program.staff.DC?.name ?? 'the DC'} the defence.</div>
      </div>
    </div>
  </>);
}
