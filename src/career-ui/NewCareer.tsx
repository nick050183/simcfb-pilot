// A new career: pick your school (the 68 Power Four programs, Notre Dame included), with its team on the sim's
// scale, its prestige, budget and staff. Then, in a popup, how you start (7 Oct, the owner: there are no difficulty
// settings - the game is always the game - so the only help on offer is a head start, and it has to be said plainly).
import { useMemo, useState } from 'react';
import type { Football, TeamData } from '../football/runtime';
import { PROGRAMS } from '../career/data/programCatalog';
import { PROGRAM_ECONOMICS } from '../career/data/programEconomics';
import { catalogTeams } from '../career/simTeams';
import { Crest, Logo, Stadium, prefs, useScrollCue } from '../ui/common';
import { TeamList, UNITS } from '../ui/QuickSetup';
import { money } from './look';
import type { CareerStart } from '../career/state';

const STARTS: { k: CareerStart; name: string; tag: string; body: string }[] = [
  { k: 'donor', name: 'The donor', tag: 'Help now', body: 'A donor puts an extra $10M a year into your budget for five seasons. That is money today: bigger NIL offers to recruits and transfers from your first week. After five seasons it stops.' },
  { k: 'builder', name: 'The builder', tag: 'Help that grows', body: 'A proven program-builder becomes your head coach: an elite developer and a good motivator, his salary paid by a donor for five seasons. It is slower to show, but every year your players grow faster and reach a higher ceiling.' },
  { k: 'as-is', name: 'As it is', tag: 'Hardcore', body: 'No help. The program, its staff and its money exactly as they are.' },
];
/** The builder is offered only where he would help (7 Oct, the owner: "don't offer the builder to Georgia, or any team
 *  that doesn't need it"): a head coach whose offense and defense developer ratings average below this. The builder is
 *  91-97 at both (career/state.ts startWith). */
const BUILDER_IF_BELOW = 80;
export function NewCareer({ onStart, onBack }: { fb: Football; onStart: (team: string, start: CareerStart) => void; onBack: () => void }) {
  // (7 Oct, the owner: nothing chosen until the player picks - it opened on "As it is (hardcore)")
  const [start, setStart] = useState<CareerStart | null>(null);
  const [asking, setAsking] = useState(false);
  const askCue = useScrollCue<HTMLDivElement>();   // (8 Oct, round-2 tester: at 667 only "The donor" showed, nothing said there were more)
  const teams = useMemo(() => catalogTeams() as unknown as TeamData[], []);
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const [pick, setPick] = useState(() => { const v = prefs.get('mine', 'georgia'); return byId.has(v) ? v : teams[0].id; });
  const [conf, setConf] = useState(() => byId.get(pick)!.conference);
  const t = byId.get(pick)!, prog = PROGRAMS.find((p) => p.id === pick)!, eco = PROGRAM_ECONOMICS[pick];
  const hc = prog.coaches.HC, builder = (hc.ratings.offenseDeveloper + hc.ratings.defenseDeveloper) / 2 < BUILDER_IF_BELOW;
  const starts = STARTS.filter((s) => s.k !== 'builder' || builder);
  return (
    <div className="screen">
      <Stadium />
      <div className="topbar" style={{ position: 'relative' }}>
        <Logo /><div className="tabs"><button className="on" tabIndex={-1}>New career</button></div>
        <button className="btn" style={{ marginLeft: 'auto', minHeight: '2.2rem' }} onClick={onBack}>Back</button>
      </div>
      <div className="setup" style={{ position: 'relative' }}>
        <TeamList teams={teams} pick={pick} onPick={setPick} conf={conf} setConf={setConf} title="Your school" other="" confs={['SEC', 'Big Ten', 'ACC', 'Big 12', 'Independent']} />
        <div className="panel matchcard">
          <h3 className="cap">{t.conference}</h3>
          <div className="vs" style={{ justifyContent: 'flex-start', gap: '1rem' }}>
            <Crest team={t} size="lg" />
            {/* (10 Oct, the night phone tester: at 667 x 375 "Brimstone · Winston-Sal" and the Prestige pill were cut off - the
                name's column gives way, its words and the pills wrap) */}
            <div style={{ minWidth: 0 }}><b style={{ fontSize: '1.4rem', display: 'block' }}>{t.school}</b><span className="dim">{t.nickname} · {prog.city}, {prog.state}</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.35rem', marginTop: '.4rem' }}><span className="pill" title="The average of its seven unit ratings">Team rating {t.ovr}</span><span className="pill gold" title="The program's pull with recruits and players, and its budget">Prestige {eco?.clout ?? '—'}</span></div></div>
          </div>
          {UNITS.map(([k, n]) => (
            <div className="cmp" key={k} style={{ gridTemplateColumns: '5.5rem 1fr 2rem' }}>
              <span className="dim">{n}</span><div className="bar"><div style={{ width: `${Math.max(4, (t.ratings[k] - 50) / 49 * 100)}%`, background: t.colors.primary }} /></div><span className="num r">{t.ratings[k]}</span>
            </div>))}
          <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', marginTop: '.5rem' }}>QB {t.players.QB[0]?.[0]} · RB {t.players.RB[0]?.[0]} · WR {t.players.WR[0]?.[0]}</div>
        </div>
        <div className="panel matchcard">
          <h3 className="cap">The program</h3>
          {/* (8 Oct, round-4 tester: "Prestige" and "Personnel budget" with no word on what they are) */}
          <div className="kv"><span>Prestige <small className="dim" style={{ display: 'block', fontSize: 'max(.72rem, var(--fs-min))' }}>its pull with recruits and players; winning raises it</small></span><b>{eco?.clout ?? '—'}</b></div>
          <div className="kv"><span>Personnel budget <small className="dim" style={{ display: 'block', fontSize: 'max(.72rem, var(--fs-min))' }}>a year for coaches and players; games, bowls and boosters add to it</small></span><b>{eco ? money(eco.basePersonnelBudget) : '—'}</b></div>
          <div className="kv"><span>Head coach</span><b>{prog.coaches.HC.name}</b></div>
          <div className="kv"><span>Offensive coordinator</span><b>{prog.coaches.OC.name}</b></div>
          <div className="kv"><span>Defensive coordinator</span><b>{prog.coaches.DC.name}</b></div>
          <div className="dim" style={{ fontSize: '.88rem', lineHeight: 1.5, marginTop: '.6rem' }}>You run the program: practice, recruiting and NIL, the portal, the staff and the schedule. Every school in the country does the same. Your job is safe; the results are up to you.</div>
          {/* (10 Oct, the night phone tester: on a phone the Coach button sat at the foot of this panel, which scrolls, under the
              fold at 844, 667 and 932 with nothing to say so - a new player saw no way on. It stays on screen at the panel's foot,
              the panel's rows fading under it) */}
          <div className="stickyacts" style={{ marginTop: 'auto' }}><button className="btn primary wide coachbtn" onClick={() => { setStart(null); setAsking(true); }}>Coach {t.school}</button></div>
        </div>
      </div>
      {asking && (
        <div className="overlay" onClick={() => setAsking(false)}>
          <div className="panel" ref={askCue} style={{ maxWidth: '40rem', width: 'calc(100% - 2rem)', maxHeight: 'calc(100% - 2rem)', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.7rem' }}><Crest team={t} /><div style={{ font: '700 1.3rem Inter' }}>How do you want to start at {t.school}?</div></div>
            {/* (9 Oct, the final tester: at 844 x 390 the choices were under the fold, below the note - the choices first) */}
            <div style={{ display: 'grid', gap: '.5rem', marginTop: '.7rem' }}>
              {starts.map((s) => (
                <button key={s.k} onClick={() => setStart(s.k)} style={{ textAlign: 'left', padding: '.7rem .85rem', borderRadius: 'var(--radius)', border: `1px solid ${start === s.k ? 'var(--good)' : 'var(--line2)'}`, background: start === s.k ? 'rgba(61,220,132,.1)' : 'transparent', color: 'var(--txt)' }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '.5rem' }}><b style={{ fontSize: '1.02rem' }}>{s.name}</b><span className={'pill ' + (s.k === 'as-is' ? 'red' : 'green')}>{s.tag}</span>{start === s.k && <span className="good" style={{ marginLeft: 'auto', fontSize: 'max(.85rem, var(--fs-min))' }}>Selected</span>}</div>
                  <div className="dim" style={{ fontSize: '.88rem', lineHeight: 1.45, marginTop: '.25rem' }}>{s.body}</div>
                </button>))}
            </div>
            <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.5rem' }}>{builder ? 'The donor is the quicker boost; the builder is worth more the longer you stay.' : `No builder here: ${hc.name}, your head coach, already develops players well (${hc.ratings.offenseDeveloper} offense, ${hc.ratings.defenseDeveloper} defense). The donor is money today.`} Either way, after that it is you against everyone, on the same terms.</div>
            <div style={{ margin: '.7rem 0 .2rem', padding: '.6rem .85rem', borderLeft: '3px solid var(--gold)', background: 'var(--panel2)', borderRadius: 'var(--radius)', lineHeight: 1.5, fontSize: 'max(.88rem, var(--fs-min))' }}>
              <div style={{ font: '700 1rem Inter', marginBottom: '.2rem' }}>The game is always the game.</div>
              There are no difficulty settings. There is no easy mode, and there is no hard mode where the computer cheats. Every program plays by the same rules as you.
              {builder ? <div style={{ marginTop: '.35rem' }}>If you want an easier road, take a head start: <b>the donor</b> or <b>the builder</b>. If you want it hardcore, take neither.</div>
                : <div style={{ marginTop: '.35rem' }}>If you want an easier road, take a head start: <b>the donor</b>. If you want it hardcore, take the program as it is.</div>}
            </div>
            <div className="stickyacts">
              <button className="btn" onClick={() => setAsking(false)}>Back</button>
              <button className="btn primary" style={{ flex: 1 }} disabled={!start} onClick={() => { if (!start) return; prefs.set('mine', pick); onStart(pick, start); }}>{!start ? 'Pick how you start' : `Start the career${start === 'as-is' ? ' (hardcore)' : start === 'donor' ? ' with the donor' : ' with the builder'}`}</button>
            </div>
          </div>
        </div>)}
    </div>
  );
}
