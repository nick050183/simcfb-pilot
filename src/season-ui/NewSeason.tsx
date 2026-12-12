// A new season: pick your school (any of the Power Four), how long your games' quarters are and how you play them.
import { useMemo, useState } from 'react';
import type { Football } from '../football/runtime';
import { PLAY_MODES, type PlayMode } from '../football/situation';
import { CLOUT } from '../season/clout';
import { Crest, Logo, Stadium, prefs } from '../ui/common';
import { TeamList, UNITS } from '../ui/QuickSetup';

export function NewSeason({ fb, onStart, onBack }: { fb: Football; onStart: (team: string, quarter: number, mode: PlayMode) => void; onBack: () => void }) {
  const byId = useMemo(() => new Map(fb.teams.map((t) => [t.id, t])), [fb]);
  const [pick, setPick] = useState(() => { const v = prefs.get('mine', 'georgia'); return byId.has(v) ? v : fb.teams[0].id; });
  const [conf, setConf] = useState(() => byId.get(pick)!.conference);
  const [mode, setMode] = useState<PlayMode>(() => prefs.get('mode', 'callKey'));
  const t = byId.get(pick)!;
  const prestige = CLOUT[t.id] ?? 70;
  return (
    <div className="screen">
      <Stadium />
      <div className="topbar" style={{ position: 'relative' }}>
        <Logo /><div className="tabs"><button className="on">New season</button></div>
        <button className="btn" style={{ marginLeft: 'auto', minHeight: '2.2rem' }} onClick={onBack}>Back</button>
      </div>
      <div className="setup" style={{ position: 'relative' }}>
        <TeamList teams={fb.teams} pick={pick} onPick={setPick} conf={conf} setConf={setConf} title="Your school" other="" />
        <div className="panel matchcard">
          <h3 className="cap">{t.conference}</h3>
          <div className="vs" style={{ justifyContent: 'flex-start', gap: '1rem' }}>
            <Crest team={t} size="lg" />
            <div><b style={{ fontSize: '1.4rem', display: 'block' }}>{t.school}</b><span className="dim">{t.nickname}</span>
              <div style={{ display: 'flex', gap: '.35rem', marginTop: '.4rem' }}><span className="pill" title="The average of its seven unit ratings">Team rating {t.ovr}</span><span className="pill gold" title="The program's pull with recruits and players">Prestige {prestige}</span></div></div>
          </div>
          {UNITS.map(([k, n]) => (
            <div className="cmp" key={k} style={{ gridTemplateColumns: '5.5rem 1fr 2rem' }}>
              <span className="dim">{n}</span><div className="bar"><div style={{ width: `${Math.max(4, (t.ratings[k] - 50) / 49 * 100)}%`, background: t.colors.primary }} /></div><span className="num r">{t.ratings[k]}</span>
            </div>))}
          <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', marginTop: '.5rem' }}>QB {t.players.QB[0][0]} · RB {t.players.RB[0][0]} · WR {t.players.WR[0][0]}</div>
        </div>
        <div className="panel matchcard">
          <h3 className="cap">Your season</h3>
          <div className="dim" style={{ fontSize: '.92rem', lineHeight: 1.5 }}>Twelve games, then the conference championships and an eight-team playoff. Every other game in the country is played too, with full box scores, a weekly Top 25 and national leaders.</div>
          <div className="opts" style={{ marginTop: 'auto' }}>
            <div><div className="lbl">How you play your games</div><div className="seg">{PLAY_MODES.map((m) => <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>{m.short}</button>)}</div></div>
            <div className="modewhy">{PLAY_MODES.find((m) => m.id === mode)!.why}</div>
            <button className="btn primary wide" onClick={() => { prefs.set('mine', pick); prefs.set('mode', mode); onStart(pick, 900, mode); }}>Start the season</button>
          </div>
        </div>
      </div>
    </div>
  );
}
