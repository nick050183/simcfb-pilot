// Any game's box score: the score by quarter, the team stats side by side, the scoring summary with the times, and
// each team's players (passing, rushing, receiving, defence, kicking). The same view for the user's games and for the
// background games of the season.
import { useState } from 'react';
import type { Side, TeamData } from '../football/runtime';
import { clockText } from '../football/situation';
import type { BoxScore, PlayerLine } from '../season/box';
import { Crest, usePhoneLayout, useScrollCue } from './common';

type P = [string, Partial<PlayerLine>];
// a scoring line without the score (it has its own column) or the coach's reason for a kick
const scoringText = (t: string) => t.replace(/\s*[A-Z&]{2,5} \d+, [A-Z&]{2,5} \d+\.?\s*$/, '').replace(/ is GOOD \([^)]*\)/, ' is GOOD').replace(/\s+$/, '');
const n = (v?: number) => v || 0;
/** replays: for each scoring play (box.scoring order), what watches it again on the field (null: no film).
 *  nameLink: wraps a team's name at the top in a link to its team (the career's box scores). */
export function BoxView({ box, home, away, user, head, actions, replays, verdict, nameLink }: { box: BoxScore; home: TeamData; away: TeamData; user?: Side | null; head?: string; actions?: React.ReactNode; replays?: ((() => void) | null)[]; verdict?: React.ReactNode; nameLink?: (x: Side, name: React.ReactNode) => React.ReactNode }) {
  const [side, setSide] = useState<Side>(user || 'home');
  // (8 Oct, the owner: on a phone the scoring was a column four words wide - there the scoring and the players share one
  // column, picked from its row)
  const phone = usePhoneLayout();
  const [pane, setPane] = useState<'scoring' | 'players'>('players');
  const team = (x: Side) => (x === 'home' ? home : away);
  const sides: Side[] = ['away', 'home'];
  const quarters = Math.max(4, box.quarters.home.length, box.quarters.away.length);
  const st = (x: Side) => box.stats[x];
  const rows: [string, (x: Side) => string][] = [
    ['First downs', (x) => `${n(st(x).firstDowns)}`],
    ['Total yards', (x) => `${n(st(x).totalYds)}`],
    ['Rushing', (x) => `${n(st(x).rushAtt)} for ${n(st(x).rushYds)}`],
    ['Passing', (x) => `${n(st(x).passCmp)}/${n(st(x).passAtt)}, ${n(st(x).passYds)}`],
    ['Third down', (x) => `${n(st(x).thirdConv)}/${n(st(x).thirdAtt)}`],
    ['Red zone TDs', (x) => `${n(st(x).redZoneTD)}/${n(st(x).redZone)}`],
    ['Turnovers', (x) => `${n(st(x).turnovers)}`],
    ['Sacked', (x) => `${n(st(x).sacked)}`],
    ['Possession', (x) => clockText(n(st(x).top))],
  ];
  const players = Object.entries(box.players[side] || {}) as P[];
  const by = (f: (p: Partial<PlayerLine>) => number) => players.filter(([, p]) => f(p) > 0).sort((a, b) => f(b[1]) - f(a[1]));
  const won = (x: Side) => box.score[x] > box.score[x === 'home' ? 'away' : 'home'];
  const resultCue = useScrollCue<HTMLDivElement>();
  return (
    <div className={'boxview' + (phone ? ' two' : '')}>
      <div className="panel result" ref={resultCue}>
        <h3 className="cap">{head || 'Final'}{box.ot ? ' · OT' : ''}</h3>
        {verdict}
        {sides.map((x) => (
          <div key={x} className={'scoreline' + (won(x) ? ' win' : '')}>
            <Crest team={team(x)} /><span className="nm">{nameLink ? nameLink(x, team(x).school) : team(x).school}{x === user ? <span className="dim"> · you</span> : ''}</span><span className="p">{box.score[x]}</span>
          </div>
        ))}
        <table className="qtable" style={{ marginTop: '.6rem' }}>
          <thead><tr><th />{Array.from({ length: quarters }, (_, i) => <th key={i}>{i < 4 ? i + 1 : 'OT'}</th>)}<th>T</th></tr></thead>
          <tbody>{sides.map((x) => <tr key={x}><td>{team(x).abbr}</td>{Array.from({ length: quarters }, (_, i) => <td key={i}>{box.quarters[x][i] ?? 0}</td>)}<td><b>{box.score[x]}</b></td></tr>)}</tbody>
        </table>
        <table className="stable" style={{ marginTop: '.6rem' }}>
          <thead><tr><th /><th>{away.abbr}</th><th>{home.abbr}</th></tr></thead>
          <tbody>{rows.map(([label, f]) => <tr key={label}><td>{label}</td><td>{f('away')}</td><td>{f('home')}</td></tr>)}</tbody>
        </table>
        <div style={{ flex: 1, minHeight: '.6rem' }} />
        {/* (on a phone's short screen the column scrolls: its buttons stay at the bottom, on screen) */}
        {actions && <div className="stickyacts col">{actions}</div>}
      </div>
      {(!phone || pane === 'scoring') && <div className="panel scroll">
        {phone ? <div className="seg boxsides" style={{ marginBottom: '.6rem' }}><button className="on">Scoring</button>{sides.map((x) => <button key={x} title={team(x).school} onClick={() => { setSide(x); setPane('players'); }}>{team(x).school}</button>)}</div> : <h3 className="cap">Scoring</h3>}
        <table className="stable">
          <tbody>{box.scoring.length ? box.scoring.map((e, i) => (
            // (8 Oct, round-2 tester: on a phone "▶ Repla" was cut off and each play ran 4-6 lines - the time and the score
            // share a column, and the button is ▶ alone where it is narrow)
            <tr key={i}><td className="swhen">{e.q > 4 ? 'OT' : `Q${e.q} ${clockText(e.clock)}`}<b>{e.score.away}–{e.score.home}</b></td>
              <td style={{ textAlign: 'left' }}><Crest team={team(e.team)} size="sm" style={{ verticalAlign: 'middle', marginRight: '.4rem' }} />{scoringText(e.text)}</td>
              {replays && <td>{replays[i] ? <button className="btn mini wide-btn replay" onClick={replays[i]!} title="Watch this play again" aria-label="Replay">▶<span className="rpword"> Replay</span></button> : null}</td>}</tr>)) : <tr><td className="dim">No scoring.</td></tr>}</tbody>
        </table>
      </div>}
      {(!phone || pane === 'players') && <div className="panel scroll">
        {/* (10 Oct, the night phone tester: at 844 "Southeast Missouri State" was drawn over "Iowa State" - styles.css .boxsides) */}
        <div className="seg boxsides" style={{ marginBottom: '.6rem' }}>{phone && <button onClick={() => setPane('scoring')}>Scoring</button>}{sides.map((x) => <button key={x} className={side === x ? 'on' : ''} title={team(x).school} onClick={() => setSide(x)}>{team(x).school}</button>)}</div>
        <Section title="Passing" cols={['C/A', 'Yds', 'TD', 'Int']} rows={by((p) => n(p.att)).map(([nm, p]) => [nm, `${n(p.cmp)}/${n(p.att)}`, n(p.pyds), n(p.ptd), n(p.int)])} />
        <Section title="Rushing" cols={['Car', 'Yds', 'TD', 'Lng']} rows={by((p) => n(p.car)).slice(0, 5).map(([nm, p]) => [nm, n(p.car), n(p.ryds), n(p.rtd), n(p.rlong)])} />
        <Section title="Receiving" cols={['Rec', 'Yds', 'TD', 'Lng']} rows={by((p) => n(p.rec) * 100 + n(p.recyds)).slice(0, 6).map(([nm, p]) => [nm, n(p.rec), n(p.recyds), n(p.rectd), n(p.reclong)])} />
        <Section title="Defence" cols={['Tkl', 'Sck', 'Int']} rows={by((p) => n(p.tkl) + n(p.sacks) * 2 + n(p.ints) * 3).slice(0, 6).map(([nm, p]) => [nm, n(p.tkl), n(p.sacks), n(p.ints)])} />
        <Section title="Kicking" cols={['FG', 'XP']} rows={by((p) => n(p.fga) + n(p.xpa)).map(([nm, p]) => [nm, `${n(p.fgm)}/${n(p.fga)}`, `${n(p.xpm)}/${n(p.xpa)}`])} />
      </div>}
    </div>
  );
}
function Section({ title, cols, rows }: { title: string; cols: string[]; rows: (string | number)[][] }) {
  if (!rows.length) return null;
  return (
    <table className="stable" style={{ marginBottom: '.7rem' }}>
      <thead><tr><th>{title}</th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={j === 0 ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '9rem' } : undefined}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}
