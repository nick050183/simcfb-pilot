// The play caller: three columns over the darkened field. The situation on the left, the playbook in the middle (the
// viewer's own diagrams, playbook.js), the chosen call and its settings on the right. The coach's pick is selected
// when the caller opens, so SNAP alone is always a sensible call. Kicks, returns and the try are a short choice.
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { BookPlay, Football, Game, Need, Side } from '../football/runtime';
import { clockText, downText, isKeySituation, other, quarterText, spotText, type PlayMode } from '../football/situation';
import { Crest, useScrollCue, usingKeyboard } from '../ui/common';
import { HelpLink } from '../ui/Help';

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Decision { input?: any; timeout?: boolean; runOut?: boolean; toMode?: PlayMode; playId?: string }

const FORMS = ['Shotgun 3 WR', 'Gun Trips Right', 'Spread 4 WR', '5 Wide Shotgun', 'Singleback 12', 'I Formation', 'Goal Line Heavy'];
const FRONT_ORDER = ['Dime', 'Nickel', 'Nickel Bear', '4-3', '3-4', '4-4 Stack', 'Bear 46', 'Goal Line 6-2'];
const COVERAGES: [string, string][] = [['man', 'Man'], ['cover_2', 'Cover 2'], ['cover_3', 'Cover 3'], ['cover_4', 'Cover 4'], ['blitz', 'Blitz']];
const COV_NAME: Record<string, string> = { man: 'Man', cover_2: 'Cover 2', cover_3: 'Cover 3', cover_4: 'Cover 4', blitz: 'the blitz' };
// (7 Oct, the second phone tester: cards read "Cover 2 / Cover 2", "Blitz / Blitz" - the line under a card says what the
// call is when its name only repeats the card's)
const COV_TIP: Record<string, string> = { man: 'Each defender takes a man', cover_2: 'Two deep halves, zones under', cover_3: 'Three deep thirds, zones under', cover_4: 'Four deep quarters', blitz: 'Extra rushers, man behind them' };
// (and the three settings had no word on what they do: a line each, for the one picked - oracle-sim.js HOW THE CALL IS PLAYED)
const TECH_WHY: Record<string, string> = { normal: 'The corners line up as the call is drawn.', press: 'Jam the receivers at the line: no quick throws, but a corner who loses is beaten deep.', cushion: 'Deeper, on top of everything: no deep ball, but the short throws are there.' };
const COMMIT_WHY: Record<string, string> = { normal: 'Read the play, then react.', run: 'Everyone crashes the run at the snap: soft against the pass and play action.', pass: 'Everyone drops at the snap: soft against the run.' };
const LINE_WHY: Record<string, string> = { normal: 'The line as the call has it.', spread: 'The ends set the edge wide: outside runs are strung out, the middle opens.', pinch: 'The line tightens and slants inside: the middle is full, the edge is short.' };
// (8 Oct, round-4 tester: the offence's toggles were three unlabelled rows - "As drawn/Flip", "Normal/Hurry/Milk",
// "Pocket/QB: normal/Take off" - and the defence said nothing about its front or coverage: a label each, and a line for the
// one picked - engine.js's tempo run-off, oracle-sim.js SCR_STYLE)
const FLIP_WHY: Record<string, string> = { drawn: 'The play as the diagram shows it.', flip: 'The same play, run to the other side.' };
const TEMPO_WHY: Record<string, string> = { normal: 'The usual time between snaps.', hurry: 'Snap it quickly: only 8-16 seconds come off a running clock.', milk: 'Use the play clock: 36-40 seconds come off a running clock.' };
const QB_WHY: Record<string, string> = { low: 'He stays in the pocket: throws it away or dumps it off rather than run.', normal: 'He runs when the pocket breaks down.', frequent: 'He takes off as soon as he sees room.' };
const FRONT_WHY: Record<string, string> = { Dime: 'Six defensive backs: against the pass, light against the run.', Nickel: 'Five defensive backs: the usual answer to three receivers.', 'Nickel Bear': 'A nickel with the line pinched over the middle: short yardage against three receivers.', '4-3': 'Four linemen, three linebackers: the balanced base.', '3-4': 'Three linemen, four linebackers: more ways to bring pressure.', '4-4 Stack': 'Four linemen, four linebackers: eight near the line against the run.', 'Bear 46': 'A heavy front with a safety down: smothers inside runs, open deep.', 'Goal Line 6-2': 'Six linemen, two linebackers: the goal line and 4th and inches.' };
const COV_WHY: Record<string, string> = { man: 'Man: each defender takes one receiver.', cover_2: 'Cover 2: two safeties split the deep field, zones under.', cover_3: 'Cover 3: three deep thirds, zones under.', cover_4: 'Cover 4: four deep quarters, hard to beat deep.', blitz: 'Blitz: extra rushers, man coverage behind them.' };
const LBL = { fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.25rem' } as const;
const cap1 = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
let lastForm = 'Shotgun 3 WR';

function Art({ fb, play, flip }: { fb: Football; play: BookPlay; flip: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => { el.current?.replaceChildren(fb.playbook.drawPlay(play, flip)); }, [fb, play, flip]);
  return <div className="art" ref={el} />;
}
function DefArt({ fb, vs, def, how }: { fb: Football; vs: string; def: string; how: any }) {
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(how);
  useEffect(() => {
    let live = true;
    fb.film.oracleDefenseLook(vs, def, how).then((L) => { if (live) el.current?.replaceChildren(fb.playbook.drawDefense(L)); }).catch(() => {});
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fb, vs, def, key]);
  return <div className="art" ref={el} />;
}

/** The open tab in view (7 Oct, the second phone tester: on a phone the strip showed four formations and stopped, and the
 *  coach's pick could be in a tab off its end - no tab looked picked). */
function useShowOn(ref: RefObject<HTMLElement>, key: string) {
  useEffect(() => {
    const el = ref.current, b = el?.querySelector<HTMLElement>('button.on'); if (!el || !b) return;
    const r = b.getBoundingClientRect(), o = el.getBoundingClientRect(), pad = 40;   // (past the edge's fade, useScrollCue)
    if (r.right > o.right - pad) el.scrollLeft += r.right - (o.right - pad); else if (r.left < o.left + pad) el.scrollLeft -= o.left + pad - r.left;
  }, [ref, key]);
}
/** And the picked card in view when a tab opens (the two-point try's pick was the fourth card down, under the fold). */
function useCardInView(ref: RefObject<HTMLElement>, key: string) {
  useEffect(() => {
    const el = ref.current, c = el?.querySelector<HTMLElement>('.pc.on'); if (!el || !c) return;
    const r = c.getBoundingClientRect(), o = el.getBoundingClientRect();
    if (r.bottom > o.bottom) el.scrollTop += Math.min(r.bottom - o.bottom + 6, r.top - o.top - 2); else if (r.top < o.top) el.scrollTop -= o.top - r.top + 2;
  }, [ref, key]);
}

function Situation({ g, user, children }: { g: Game; user: Side; children?: React.ReactNode }) {
  const s = g.state, off = s.possession, key = isKeySituation(s);
  // (7 Oct, the second phone tester: the two-point try said "LSU 23", the spot of the play before - the try is from the 3)
  const pat = s.phase === 'pat', ballOn = pat ? 97 : s.ballOn;
  const pct = (b: number) => `${10 + Math.max(0, Math.min(100, b)) * 0.8}%`;
  const offT = s.teams[off], defT = s.teams[other(off)];
  const drive = s.log.filter((e) => e.playKind && e.team === off).slice(-4).reverse();
  return (
    <div className="panel sit scroll">
      <h3 className="cap">{off === user ? 'Your ball' : `${offT.abbr} ball`}</h3>
      <div className="dd">{pat ? 'The try' : downText(s.down, s.togo, s.ballOn)}</div>
      <div className="dim" style={{ fontSize: '.9rem' }}>{spotText(s, off, ballOn)} · {quarterText(s.quarter)} {s.quarter <= 4 ? clockText(s.clock) : ''}</div>
      <div className="mini">
        <i style={{ left: 0, width: '10%', background: offT.colors.primary }} />
        <i style={{ right: 0, width: '10%', background: defT.colors.primary }} />
        <i style={{ left: pct(ballOn), width: 2, background: 'var(--blue)' }} />
        {!pat && s.ballOn + s.togo < 100 && <i style={{ left: pct(s.ballOn + s.togo), width: 2, background: '#ffd23a' }} />}
      </div>
      <div style={{ display: 'flex', gap: '.35rem', flexWrap: 'wrap', marginBottom: '.7rem' }}>
        {key && <span className="pill red">Key play</span>}
        <span className="pill">{s.timeouts[user]} timeout{s.timeouts[user] === 1 ? '' : 's'}</span>
        <span className="pill">{s.score[user] === s.score[other(user)] ? 'Tied' : s.score[user] > s.score[other(user)] ? `Leading by ${s.score[user] - s.score[other(user)]}` : `Trailing by ${s.score[other(user)] - s.score[user]}`}</span>
      </div>
      {children}
      {drive.length > 0 && (<>
        <h3 className="cap" style={{ marginTop: '.4rem' }}>This drive</h3>
        {drive.map((e) => <div key={e.n} style={{ fontSize: 'max(.82rem, var(--fs-min))', color: '#cfd5df', marginBottom: '.35rem', lineHeight: 1.3 }}>{e.text}</div>)}
      </>)}
    </div>
  );
}

/** Why Timeout is greyed (7 Oct, the desk tester: greyed on a 3rd & 10 with three left, and no word why - a timeout stops a
 *  running clock, so with the clock stopped there is nothing to save). */
function TimeoutButton({ s, user, onDecide }: { s: Game['state']; user: Side; onDecide: (d: Decision) => void }) {
  const can = s.clockRunning && !s.ot && s.timeouts[user] > 0;
  const why = s.ot ? 'no timeouts in overtime' : s.timeouts[user] <= 0 ? 'none left' : !s.clockRunning ? 'clock stopped' : '';
  return <button className="btn tobtn" style={{ flex: 1, padding: 0 }} disabled={!can} title={can ? 'Stop the clock' : `No timeout: ${why === 'clock stopped' ? 'the clock is already stopped' : why}`} onClick={() => onDecide({ timeout: true })}>Timeout{why && <small>{why}</small>}</button>;
}

export function Caller(p: { fb: Football; g: Game; need: Need; user: Side; playStats: Map<string, { n: number; yds: number }>; onDecide: (d: Decision) => void }) {
  const { need } = p;
  if (need.type === 'offense') return <OffenseCaller {...p} two={false} forced={false} />;
  if (need.type === 'defense') return <DefenseCaller {...p} need={need} />;
  return <Choices {...p} />;
}

function OffenseCaller({ fb, g, user, playStats, onDecide, two, forced }: { fb: Football; g: Game; user: Side; playStats: Map<string, { n: number; yds: number }>; onDecide: (d: Decision) => void; two: boolean; forced: boolean }) {
  const s = g.state, C = fb.Coach, B = fb.B;
  const book = useMemo(() => fb.film.oracleBook(), [fb]);
  const byForm = useMemo(() => { const m: Record<string, BookPlay[]> = {}; for (const b of book) (m[b.formation] = m[b.formation] || []).push(b); return m; }, [book]);
  const byId = useMemo(() => new Map(book.map((b) => [b.id, b])), [book]);
  const { sug, adv: adv0 } = useMemo(() => {
    const rng = fb.Engine.makeRng((s.seed ^ (s.log.length * 2654435761)) >>> 0);
    return { sug: C.offenseCall(s, rng) as { play: string }, adv: two ? null : (C.snapDecision(s) as { action: string; why: string }) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.log.length]);
  // (9 Oct, the owner: "the coach suggested kneel on 4th down at the end of the game. But that gives the enemy the ball" - and
  // kneeling at the end of a half could not simply let the clock run. A kneel on 4th down is the turnover unless it ends the
  // period; Run out the clock plays the kneels itself when the downs left can burn the time)
  const ro = C.runOutPlan(s) as { ok: boolean; why: string };
  // (9 Oct, the final tester: 4th and 6, 0:03 left, up 4, they had no timeouts - Run out the clock ended the game and the coach
  // said punt it. Ahead in the fourth quarter, when running it out ends the game, that is the coach's call)
  const adv = !two && ro.ok && s.quarter === 4 && s.score[user] > s.score[other(user)] ? { action: 'runout', why: 'it ends the game: they never get the ball back' } : adv0;
  const sugBase = sug.play.replace(/-m$/, ''), sugFlip = sug.play.endsWith('-m');
  const coachKicks = adv && adv.action !== 'play';
  // (7 Oct, the second phone tester: the two-point try opened on Goal Line Heavy while the coach's pick, selected, was in
  // another formation - Snap ran a play nobody saw. It opens on the tab of the play that is selected)
  const [form, setForm] = useState(() => (coachKicks ? 'st' : byId.get(sugBase)?.formation || (two ? 'Goal Line Heavy' : lastForm)));
  const [sel, setSel] = useState<string>(() => (coachKicks ? adv!.action : sugBase));
  const [flip, setFlip] = useState(sugFlip);
  const [tempo, setTempo] = useState('normal');
  const [qb, setQb] = useState('normal');
  const formCue = useScrollCue<HTMLDivElement>(), cardsRef = useRef<HTMLDivElement>(null), detailCue = useScrollCue<HTMLDivElement>();
  useShowOn(formCue, form); useCardInView(cardsRef, form);
  const dist = C.fgDistance(s), ch = C.fgChance(s.teams[user], dist);
  const kneelOk = s.down < 4 || s.clock <= 2;
  const ST: [string, string, string, boolean][] = [
    ['punt', 'Punt', s.down === 4 ? 'Kick it away' : 'Before 4th down: gives the ball away', true],
    ['fg', 'Field goal', dist > 68 ? 'Out of range' : `${dist} yards · ${Math.round(ch * 100)}% for your kicker`, dist <= 68],
    ['fake_punt:run', 'Fake punt, run', 'Direct snap to the up-back', true],
    ['fake_punt:pass', 'Fake punt, pass', 'The punter throws to a wing', true],
    ['fake_fg:run', 'Fake field goal, run', 'The holder takes it and runs', true],
    ['fake_fg:pass', 'Fake field goal, pass', 'The holder rolls out and throws', true],
    ['kneel', 'Kneel', kneelOk ? 'Take a knee, run the clock' : '4th down: a kneel gives them the ball', kneelOk],
    ['runout', 'Run out the clock', ro.ok ? `Burns the last ${clockText(s.clock)} and ends the ${s.quarter === 2 ? 'half' : s.score[user] === s.score[other(user)] ? 'regulation' : 'game'}: they never snap` : ro.why, ro.ok],
    ['spike', 'Spike', s.clockRunning ? 'Stop the clock, costs a down' : 'The clock is already stopped', s.clockRunning],
  ];
  // (the two-minute warning on: Run out the clock goes first, where it is seen - the strip scrolls and it was in the third row)
  if ((s.quarter === 2 || s.quarter === 4) && s.clock <= 180) ST.unshift(ST.splice(ST.findIndex(([k]) => k === 'runout'), 1)[0]!);
  const play = byId.get(sel);
  const stSel = ST.find(([k]) => k === sel);
  const go = () => {
    if (play) {
      const id = play.id + (flip ? '-m' : '');
      if (two) onDecide({ input: { conversion: 'two', play: id, scramble: qb }, playId: play.id });
      else onDecide({ input: { offense: { action: 'play', play: id }, tempo: tempo === 'normal' ? undefined : tempo, scramble: qb }, playId: play.id });
      lastForm = play.formation;
    } else if (sel === 'runout') onDecide({ runOut: true });
    else if (stSel) { const [action, fake] = sel.split(':'); onDecide({ input: { offense: { action, fake }, tempo: tempo === 'normal' ? undefined : tempo } }); }
  };
  const beats = play && play.kind === 'pass' ? (C.CONCEPT[play.id.slice(2)]?.beats as string[] | undefined) : undefined;
  const st = play ? playStats.get(play.id) : undefined;
  return (
    <div className="caller">
      <Situation g={g} user={user}>
        {two && <div className="dim" style={{ fontSize: '.9rem', marginBottom: '.6rem' }}>A two-point try from the 3.{forced ? ' Overtime: it has to be two.' : ''}</div>}
        {/* (7 Oct, the second phone tester: "Coach: punt it. punt it away" - the reason only when it adds something) */}
        {!two && adv && (coachKicks || s.down === 4) && (() => {
          const say = coachKicks ? { punt: 'punt it', fg: `kick the ${dist}-yard field goal`, kneel: 'kneel', spike: 'spike it', runout: 'run out the clock' }[adv.action as 'punt'] : 'go for it';
          const why = adv.why && !adv.why.includes(say) && !say.includes(adv.why) ? adv.why : '';
          // (9 Oct, the final tester: "kick the 45-yard field goal. in range" - a lowercase fragment; the reason finishes the sentence)
          return <div style={{ fontSize: '.9rem', marginBottom: '.7rem' }}><span className="gold">Coach:</span> {say}{why ? <>, <span className="dim">{why}</span></> : null}.</div>;
        })()}
      </Situation>
      <div className="panel grid">
        {/* (7 Oct, the second phone tester: Special teams - punt, field goal, kneel, spike - was off the end of the strip, and
            on 4th down a player who would not go for it had no way he could see to punt: it stays on screen, at the end) */}
        <div className="ftabrow">
          <div className="ftabs" ref={formCue}>
            {FORMS.filter((f) => byForm[f]).map((f) => <button key={f} className={form === f ? 'on' : ''} onClick={() => setForm(f)}>{f}</button>)}
          </div>
          {/* (9 Oct, the final tester, keyboard only: the focus stayed on Special teams - it goes to Snap) */}
          {!two && <button className={'st' + (form === 'st' ? ' on' : '')} onClick={(e) => { setForm('st'); if (usingKeyboard()) { const root = e.currentTarget.closest('.caller'); requestAnimationFrame(() => root?.querySelector<HTMLButtonElement>('[data-autofocus]:not(:disabled)')?.focus()); } }}>Special teams</button>}
        </div>
        <div className="cards" ref={cardsRef}>
          {form === 'st'
            ? ST.map(([k, n, d, ok]) => (
              <button key={k} className={'pc text' + (sel === k ? ' on' : '') + (coachKicks && adv!.action === k ? ' sug' : '')} disabled={!ok} onClick={() => setSel(k)} onDoubleClick={() => { setSel(k); go(); }}>
                {coachKicks && adv!.action === k && <span className="flag">COACH</span>}
                <b>{n}</b><small>{d}</small>
              </button>))
            : (byForm[form] || []).map((b) => (
              <button key={b.id} className={'pc' + (sel === b.id ? ' on' : '') + (b.id === sugBase ? ' sug' : '')} onClick={() => setSel(b.id)} onDoubleClick={() => { setSel(b.id); setTimeout(go); }}>
                {b.id === sugBase && <span className="flag">COACH</span>}
                <Art fb={fb} play={b} flip={flip} />
                <div className="nm"><b>{b.name}</b><small>{b.kind === 'run' ? 'Run' : 'Pass'} · {b.scheme}</small></div>
              </button>))}
        </div>
      </div>
      <div className="panel detail" ref={detailCue}>
        {play ? (<>
          <h3 className="cap">{play.formation}</h3>
          <div className="name">{play.name}</div>
          <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{play.kind === 'run' ? 'Run' : 'Pass'} · {play.scheme}{play.id === sugBase ? ' · the coach\'s pick' : ''}</div>
          <div className="desc">{play.description}</div>
          {beats && (<><h3 className="cap" style={{ margin: 0 }}>Beats</h3><ul>{beats.map((b) => <li key={b}>{COV_NAME[b]}</li>)}</ul></>)}
          {st && <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', marginBottom: '.5rem' }}>Today: called {st.n}×, {st.yds} yds</div>}
        </>) : stSel ? (<>
          <h3 className="cap">Special teams</h3>
          <div className="name">{stSel[1]}</div>
          <div className="desc">{stSel[2]}</div>
        </>) : <div className="dim">Pick a play.</div>}
        <div className="grow" />
        {play && (<>
          <div className="dim" style={LBL}>Direction</div>
          <div className="seg"><button className={!flip ? 'on' : ''} onClick={() => setFlip(false)}>As drawn</button><button className={flip ? 'on' : ''} onClick={() => setFlip(true)}>Flip</button></div>
          <div className="segwhy">{FLIP_WHY[flip ? 'flip' : 'drawn']}</div>
          {!two && <><div className="dim" style={LBL}>Tempo</div>
            <div className="seg">{[['normal', 'Normal'], ['hurry', 'Hurry'], ['milk', 'Milk']].map(([k, n]) => <button key={k} className={tempo === k ? 'on' : ''} onClick={() => setTempo(k)}>{n}</button>)}</div>
            <div className="segwhy">{TEMPO_WHY[tempo]}</div></>}
          <div className="dim" style={LBL}>Quarterback</div>
          <div className="seg">{[['low', 'Pocket'], ['normal', 'Normal'], ['frequent', 'Take off']].map(([k, n]) => <button key={k} className={qb === k ? 'on' : ''} onClick={() => setQb(k)}>{n}</button>)}</div>
          <div className="segwhy">{QB_WHY[qb]}</div>
        </>)}
        <div className="callhelp"><HelpLink to="glossary">What the words mean</HelpLink></div>
        <div className="callacts">
          <div className="row2">
            {!two && <TimeoutButton s={s} user={user} onDecide={onDecide} />}
            {/* (8 Oct, round-5 tester: at 667 x 375 "Coach's call" broke onto two lines - "Coach" there) */}
            <button className="btn ccbtn" style={{ flex: 1 }} title="Let the coach pick this play" aria-label="Coach's call" onClick={() => onDecide({ input: two ? { conversion: 'two' } : {} })}><span className="cc-long">Coach's call</span><span className="cc-short">Coach</span></button>
          </div>
          <button className="btn team wide" data-autofocus style={{ marginTop: '.45rem', background: g.state.teams[user].colors.primary }} disabled={!play && !stSel} onClick={go}>Snap</button>
        </div>
      </div>
    </div>
  );
}

function DefenseCaller({ fb, g, user, onDecide, need }: { fb: Football; g: Game; user: Side; onDecide: (d: Decision) => void; need: Extract<Need, { type: 'defense' }> }) {
  const s = g.state, C = fb.Coach, B = fb.B;
  const DEF = useMemo(() => { const m: Record<string, Record<string, string>> = {}; for (const id of B.gameDefenseIds() as string[]) { const d = B.DEFENSES[id]; (m[d.front] = m[d.front] || {})[d.coverage] = id; } return m; }, [B]);
  const sug = useMemo(() => C.defenseCall(s, need.play, fb.Engine.makeRng((s.seed ^ (s.log.length * 2654435761)) >>> 0)) as { defense: string; tech: string; commit: string; line?: string },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.log.length]);
  const [front, setFront] = useState<string>(B.DEFENSES[sug.defense].front);
  const [sel, setSel] = useState(sug.defense);
  const [tech, setTech] = useState(sug.tech || 'normal');
  const [commit, setCommit] = useState(sug.commit || 'normal');
  const [line, setLine] = useState(sug.line || 'normal');
  const frontCue = useScrollCue<HTMLDivElement>(), cardsRef = useRef<HTMLDivElement>(null), detailCue = useScrollCue<HTMLDivElement>();
  useShowOn(frontCue, front); useCardInView(cardsRef, front);
  const how = { tech, commit, line };
  const d = B.DEFENSES[sel];
  const go = () => onDecide({ input: { defense: { defense: sel, tech, commit, line, spy: 'none' } } });
  return (
    <div className="caller">
      <Situation g={g} user={user}>
        <div style={{ fontSize: '.9rem', marginBottom: '.7rem' }}><span className="dim">They line up in</span> {need.formName || 'their set'}.</div>
      </Situation>
      <div className="panel grid">
        <div className="ftabs" ref={frontCue}>{FRONT_ORDER.filter((f) => DEF[f]).map((f) => <button key={f} className={front === f ? 'on' : ''} onClick={() => setFront(f)}>{f}</button>)}</div>
        <div className="cards" ref={cardsRef}>
          {COVERAGES.map(([k, n]) => { const id = DEF[front]?.[k]; if (!id) return null; return (
            <button key={id} className={'pc' + (sel === id ? ' on' : '') + (id === sug.defense ? ' sug' : '')} onClick={() => setSel(id)} onDoubleClick={() => { setSel(id); setTimeout(go); }}>
              {id === sug.defense && <span className="flag">COACH</span>}
              <DefArt fb={fb} vs={need.play} def={id} how={id === sel ? how : {}} />
              <div className="nm"><b>{n}</b><small>{(() => { const nm = String(B.DEFENSES[id].name), l = nm.toLowerCase(); return l === n.toLowerCase() || l === 'cover ' + n.toLowerCase() ? COV_TIP[k] : nm; })()}</small></div>
            </button>); })}
        </div>
      </div>
      <div className="panel detail" ref={detailCue}>
        <h3 className="cap">{d.front}</h3>
        <div className="name">{d.name}</div>
        <div className="segwhy" style={{ marginTop: '.15rem' }}>{FRONT_WHY[d.front] ?? ''} {COV_WHY[d.coverage] ?? ''}{sel === sug.defense ? <b style={{ color: 'var(--gold)' }}> The coach's pick.</b> : null}</div>
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.25rem' }}>Coverage technique</div>
        <div className="seg">{(B.TECHS as [string, string][]).map(([k, n]) => <button key={k} className={tech === k ? 'on' : ''} onClick={() => setTech(k)}>{n}</button>)}</div>
        <div className="segwhy">{TECH_WHY[tech]}</div>
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.25rem' }}>Sell out</div>
        <div className="seg">{(B.COMMITS as [string, string][]).map(([k, n]) => <button key={k} className={commit === k ? 'on' : ''} onClick={() => setCommit(k)}>{cap1(n.replace('Sell out: ', ''))}</button>)}</div>
        <div className="segwhy">{COMMIT_WHY[commit]}</div>
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.25rem' }}>D-line</div>
        <div className="seg">{(B.LINES as [string, string][]).map(([k, n]) => <button key={k} className={line === k ? 'on' : ''} onClick={() => setLine(k)}>{n}</button>)}</div>
        <div className="segwhy">{LINE_WHY[line]}</div>
        <div className="callhelp"><HelpLink to="glossary">What the words mean</HelpLink></div>
        <div className="grow" />
        <div className="callacts">
          <div className="row2">
            <TimeoutButton s={s} user={user} onDecide={onDecide} />
            <button className="btn ccbtn" style={{ flex: 1 }} title="Let the coach pick the defence" aria-label="Coach's call" onClick={() => onDecide({ input: {} })}><span className="cc-long">Coach's call</span><span className="cc-short">Coach</span></button>
          </div>
          <button className="btn team wide" data-autofocus style={{ marginTop: '.45rem', background: g.state.teams[user].colors.primary }} onClick={go}>Set the defence</button>
        </div>
      </div>
    </div>
  );
}

function Choices({ fb, g, need, user, playStats, onDecide }: { fb: Football; g: Game; need: Need; user: Side; playStats: Map<string, { n: number; yds: number }>; onDecide: (d: Decision) => void }) {
  const s = g.state, C = fb.Coach, them = s.teams[other(user)];
  const [two, setTwo] = useState(false);
  if (need.type === 'pat' && (two || need.forced)) return <OffenseCaller fb={fb} g={g} user={user} playStats={playStats} onDecide={onDecide} two forced={need.forced} />;
  let title = '', sub = '', opts: { k: string; n: string; d: string; input: any; sug?: boolean }[] = [];
  if (need.type === 'kickoff') {
    const coach = C.onside(s, user) ? 'onside' : 'deep', k = s.teams[user].kicker;
    title = 'Your kickoff'; sub = `Your kicker: leg ${k.power}, accuracy ${k.accuracy}.`;
    opts = [['deep', 'Kick it deep', 'About half are touchbacks'], ['squib', 'Squib kick', 'Low and bouncing: no long return, a shorter field'], ['onside', 'Onside kick', 'About 1 in 6 against a hands team. A surprise works more often, but only the first time']]
      .map(([kk, n, d]) => ({ k: kk, n, d, input: { kick: kk }, sug: kk === coach }));
  } else if (need.type === 'kickreturn') {
    const coach = C.kickReturnCall(s, user);
    title = `${them.abbr} kicks off`; sub = 'Set up the return, or bring the hands team if you expect an onside kick.';
    opts = [['return', 'Return team', 'Set up a return'], ['hands', 'Hands team', 'Expecting an onside kick']].map(([kk, n, d]) => ({ k: kk, n, d, input: { kickReturn: kk }, sug: kk === coach }));
  } else if (need.type === 'stdef') {
    title = need.kind === 'punt' ? `${them.abbr} lines up to punt` : `${them.abbr} lines up for a ${C.fgDistance(s)}-yard field goal`; sub = `${downText(s.down, s.togo, s.ballOn)} · ${spotText(s, s.possession, s.ballOn)}`;
    const list = need.kind === 'punt'
      ? [['return', 'Punt return', 'Six rush, then peel back and block. A fake can catch you.'], ['block', 'Punt block', 'Eight go after the punter. No return, and a fake is wide open.'], ['safe', 'Punt safe', 'A regular defence and a returner. Almost no fake works.']]
      : [['block', 'Field goal block', 'Ten at the line going for the kick. A fake can get outside.'], ['safe', 'Field goal safe', 'Rush seven, cover the rest. A fake rarely works.']];
    opts = list.map(([kk, n, d], i) => ({ k: kk, n, d, input: { st: kk }, sug: i === 0 }));
  } else if (need.type === 'pat') {
    const ch = C.fgChance(s.teams[user], 20), goTwo = C.goForTwo(s, user);
    const m = s.score[user] - s.score[other(user)], say = (d: number) => (d === 0 ? 'tied' : d > 0 ? `up ${d}` : `down ${-d}`);
    title = 'Touchdown. The try'; sub = `You are ${say(m)}. A kick makes it ${say(m + 1)}, two points ${say(m + 2)}. The chart says ${goTwo ? 'go for two' : 'kick it'}.`;
    opts = [{ k: 'kick', n: 'Extra point', d: `${Math.round(ch * 100)}% for 1`, input: { conversion: 'kick' }, sug: !goTwo }, { k: 'two', n: 'Go for two', d: 'Pick a play from the 3', input: null, sug: goTwo }];
  }
  return (
    <div className="choices">
      <div className="panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: '.8rem' }}>
          <Crest team={s.teams[user]} />
          <div><div style={{ font: '600 1.3rem Inter' }}>{title}</div><div className="dim" style={{ fontSize: '.9rem' }}>{sub}</div></div>
        </div>
        <div className="opts3">
          {opts.map((o) => (
            <button key={o.k} className={'opt' + (o.sug ? ' sug' : '')} data-autofocus={o.sug ? '' : undefined} onClick={() => (o.input ? onDecide({ input: o.input }) : setTwo(true))}>
              <b>{o.n}{o.sug && <span className="pill gold" style={{ marginLeft: '.5rem', verticalAlign: 'middle' }}>Coach</span>}</b><small>{o.d}</small>
            </button>))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '.7rem' }}><button className="btn" title="Let the coach pick" onClick={() => onDecide({ input: {} })}>Coach's call</button></div>
      </div>
    </div>
  );
}
