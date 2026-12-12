import { useMemo, useState } from 'react';
import type { Football, Side, TeamData } from '../football/runtime';
import { PLAY_MODES, type PlayMode } from '../football/situation';
import { Crest, Logo, prefs, useScrollCue } from './common';
import { GamePlanRows } from './GamePlan';
import type { CoachStyle } from '../career/strategy';

export interface GameConfig { mine: TeamData; theirs: TeamData; side: Side; mode: PlayMode; quarter: number; seed: number; prep?: unknown; venue?: object; style?: object }

export const CONFS = ['SEC', 'Big Ten', 'ACC', 'Big 12'];
export const UNITS: [keyof TeamData['ratings'], string][] = [['qb', 'QB'], ['rb', 'RB'], ['wr', 'WR'], ['ol', 'O-line'], ['dl', 'D-line'], ['lb', 'LB'], ['db', 'Secondary']];

export function TeamList({ teams, pick, onPick, conf, setConf, title, other, confs = CONFS }: { teams: TeamData[]; pick: string; onPick: (id: string) => void; conf: string; setConf: (c: string) => void; title: string; other: string; confs?: string[] }) {
  const ordered = (c: string) => teams.filter((t) => t.conference === c).sort((a, b) => b.ovr - a.ovr || a.school.localeCompare(b.school));
  const list = ordered(conf), cue = useScrollCue<HTMLDivElement>();
  // (7 Oct, the phone tester: on the Independent tab, with Notre Dame the only school, the button still said "Coach
  // Colorado" - another conference picks its first school)
  const choose = (c: string) => { setConf(c); if (teams.find((t) => t.id === pick)?.conference !== c) { const first = ordered(c).find((t) => t.id !== other); if (first) onPick(first.id); } };
  return (
    <div className="panel teamlist">
      {/* (8 Oct, round-4 tester: a bare "91" on every school) */}
      <h3 className="cap" style={{ display: 'flex' }}>{title}<span className="dim" style={{ marginLeft: 'auto', textTransform: 'none', letterSpacing: 0, fontWeight: 500, fontSize: 'max(.75rem, var(--fs-min))' }}>Team rating</span></h3>
      <div className="confs" ref={cue}>{confs.map((c) => <button key={c} className={c === conf ? 'on' : ''} onClick={() => choose(c)}>{c}</button>)}</div>
      <div className="list scroll" style={{ flex: 1, minHeight: 0 }}>
        {list.map((t) => (
          <button key={t.id} className={'it' + (t.id === pick ? ' on' : '')} disabled={t.id === other} onClick={() => onPick(t.id)}>
            <Crest team={t} />
            <div><b>{t.school}</b><small>{t.nickname}</small></div>
            <span className="ovr" title="Team rating">{t.ovr}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function QuickSetup({ fb, onStart, onBack }: { fb: Football; onStart: (c: GameConfig) => void; onBack: () => void }) {
  const teams = fb.teams;
  const byId = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const [mine, setMine] = useState(() => { const v = prefs.get('mine', 'georgia'); return byId.has(v) ? v : teams[0].id; });
  const [theirs, setTheirs] = useState(() => { const v = prefs.get('theirs', 'lsu'); return byId.has(v) && v !== mine ? v : teams[1].id; });
  const [confA, setConfA] = useState(() => byId.get(mine)!.conference);
  const [confB, setConfB] = useState(() => byId.get(theirs)!.conference);
  const [side, setSide] = useState<Side>(() => prefs.get('side', 'home'));
  const [mode, setMode] = useState<PlayMode>(() => prefs.get('mode', 'callKey'));
  // the game plan, set before kickoff (and remembered for the next quick game)
  const [style, setStyleState] = useState<CoachStyle>(() => prefs.get('style', {}));
  const [planOpen, setPlanOpen] = useState(false);
  const planCue = useScrollCue<HTMLDivElement>();
  const A = byId.get(mine)!, Bt = byId.get(theirs)!;
  const home = side === 'home' ? A : Bt, away = side === 'home' ? Bt : A;
  const start = () => {
    prefs.set('mine', mine); prefs.set('theirs', theirs); prefs.set('side', side); prefs.set('mode', mode);
    prefs.set('style', style);
    onStart({ mine: A, theirs: Bt, side, mode, quarter: 900, seed: (Math.random() * 4e9) >>> 0, style });
  };
  return (
    <div className="screen">
      <div className="topbar">
        <Logo />
        <div className="tabs"><button className="on">Quick game</button></div>
        <button className="btn" style={{ marginLeft: 'auto', minHeight: '2.2rem' }} onClick={onBack}>Back</button>
      </div>
      <div className="setup">
        <TeamList teams={teams} pick={mine} onPick={setMine} conf={confA} setConf={setConfA} title="Your team" other={theirs} />
        <div className="panel matchcard">
          <h3 className="cap">Matchup</h3>
          <div className="vs">
            <div className="t"><Crest team={away} size="lg" /><b>{away.school}</b><small>{away.nickname} · {away.ovr}</small></div>
            <div className="mid"><b>at</b>{side === 'home' ? 'You are home' : 'You are away'}</div>
            <div className="t"><Crest team={home} size="lg" /><b>{home.school}</b><small>{home.nickname} · {home.ovr}</small></div>
          </div>
          {/* (7 Oct, the phone tester: the crests read away on the left, home on the right, but the numbers were always yours
              on the left - at home they sat under the other school's crest. Each column is the crest above it) */}
          {UNITS.map(([k, n]) => (
            <div className="cmp" key={k}>
              <span className="num">{away.ratings[k]}</span>
              <div className="bar l"><div style={{ width: `${Math.max(4, (away.ratings[k] - 50) / 49 * 100)}%`, background: away.colors.primary, marginLeft: 'auto' }} /></div>
              <span className="lbl">{n}</span>
              <div className="bar"><div style={{ width: `${Math.max(4, (home.ratings[k] - 50) / 49 * 100)}%`, background: home.colors.primary }} /></div>
              <span className="num r">{home.ratings[k]}</span>
            </div>
          ))}
          <div className="opts" style={{ marginTop: 'auto', paddingTop: '.6rem' }}>
            {/* (7 Oct, the phone tester: "Home | Away", unlabelled on a phone - the buttons say what they are) */}
            <div><div className="lbl">Venue</div><div className="seg"><button className={side === 'home' ? 'on' : ''} onClick={() => setSide('home')}>Home game</button><button className={side === 'away' ? 'on' : ''} onClick={() => setSide('away')}>Away game</button></div></div>
            <div><div className="lbl">How you play it</div><div className="seg">{PLAY_MODES.map((m) => <button key={m.id} className={mode === m.id ? 'on' : ''} title={m.why} onClick={() => setMode(m.id)}>{m.short}</button>)}</div></div>
            <div className="modewhy">{PLAY_MODES.find((m) => m.id === mode)!.why}</div>
            <div className="modetip">{PLAY_MODES.find((m) => m.id === mode)!.tip}</div>
            <button className="btn primary wide" onClick={() => setPlanOpen(true)}>Kick off</button>
          </div>
        </div>
        <TeamList teams={teams} pick={theirs} onPick={setTheirs} conf={confB} setConf={setConfB} title="Opponent" other={mine} />
      </div>
      {planOpen && (
        <div className="overlay" onClick={() => setPlanOpen(false)}>
          <div className="panel pregame" ref={planCue} onClick={(e) => e.stopPropagation()}>
            <h3 className="cap" style={{ margin: 0 }}>Game plan · {A.school} vs {Bt.school}</h3>
            <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', margin: '.3rem 0 .4rem' }}>How your coach calls this game: every play you do not call yourself, and the whole game if you sim it.</div>
            <GamePlanRows value={style} onChange={(k, v) => setStyleState((x) => ({ ...x, [k]: v }))} />
            <div className="stickyacts">
              <button className="btn" onClick={() => setPlanOpen(false)}>Back</button>
              <button className="btn primary" style={{ flex: 1 }} onClick={() => { setPlanOpen(false); start(); }}>Kick off</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
