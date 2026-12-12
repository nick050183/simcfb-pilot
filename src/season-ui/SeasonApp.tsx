// A season, from the hub: your next game (play it in any of the five modes), the week around the country (every
// other game run in the background by the quick sim, the scores coming in), the schedule, every game's box score,
// the Top 25, the conference standings and the national leaders. Saved on the device after every game.
import { useEffect, useMemo, useState } from 'react';
import type { Football, Side, TeamData } from '../football/runtime';
import { PLAY_MODES, type PlayMode } from '../football/situation';
import { GameScreen } from '../game/GameScreen';
import { boxScore, type BoxScore } from '../season/box';
import { runGames } from '../season/runner';
import { advanceWeek, rankOf, record, recordResult, standings, top25, userGame, weekGames } from '../season/season';
import { CONFERENCES } from '../season/schedule';
import { loadBox, saveBoxes, saveSeason } from '../season/store';
import { WEEK_LABEL, type Season, type SeasonGame } from '../season/types';
import { BoxView } from '../ui/BoxView';
import { Crest, Logo, Stadium } from '../ui/common';

type Tab = 'home' | 'schedule' | 'scores' | 'rankings' | 'standings' | 'leaders';
const TABS: [Tab, string][] = [['home', 'Home'], ['schedule', 'Schedule'], ['scores', 'Scores'], ['rankings', 'Top 25'], ['standings', 'Standings'], ['leaders', 'Leaders']];
const SHORT_WEEK = (w: number) => (w <= 14 ? String(w) : ['Conf', 'QF', 'SF', 'Final'][w - 15]);
const KIND_LABEL: Record<string, string> = { CONF_CHAMP: 'Conference championship', QUARTERFINAL: 'Playoff quarterfinal', SEMIFINAL: 'Playoff semifinal', FINAL: 'National championship' };

export function SeasonApp({ fb, initial, onMenu }: { fb: Football; initial: Season; onMenu: () => void }) {
  const [season] = useState(initial);
  const [, setV] = useState(0);
  const bump = () => setV((v) => v + 1);
  const [tab, setTab] = useState<Tab>('home');
  const [view, setView] = useState<'hub' | 'game' | 'week'>('hub');
  const [box, setBox] = useState<{ box: BoxScore; head: string } | null>(null);
  const [mode, setMode] = useState<PlayMode>(season.settings.mode);
  const teams = fb.teams;
  const T = useMemo(() => new Map(teams.map((t) => [t.id, t])), [teams]);
  const team = (id: string) => T.get(id)!;
  const me = team(season.user);
  const game = userGame(season);
  const save = () => saveSeason(season);
  const openBox = async (g: SeasonGame) => {
    const b = await loadBox(season.slot, g.id);
    if (b) setBox({ box: b, head: `${WEEK_LABEL(g.week)}${g.kind !== 'REGULAR' ? ' · ' + KIND_LABEL[g.kind] : ''}` });
  };
  useEffect(() => { document.documentElement.style.setProperty('--team', me.colors.primary); }, [me]);

  if (view === 'game' && game) {
    const side: Side = game.home === season.user ? 'home' : 'away';
    return (
      <GameScreen kind="season" fb={fb} cfg={{ mine: me, theirs: team(side === 'home' ? game.away : game.home), side, mode, quarter: 900, seed: game.seed }}
        onFinal={(s) => { const b = boxScore(game.id, game.home, game.away, s, false); recordResult(season, game, b, true); saveBoxes(season.slot, [b]); save(); }}
        actions={[{ label: 'Continue', primary: true, onClick: () => setView('week') }]}
        onQuit={() => setView('hub')} quitLabel="Back to the season (this game starts over)" />
    );
  }
  if (view === 'week') return <AroundTheCountry fb={fb} season={season} team={team} onDone={() => { advanceWeek(season, teams); save(); bump(); setView('hub'); setTab('home'); }} onBox={openBox} box={box} closeBox={() => setBox(null)} />;

  const rec = record(season, season.user), rank = rankOf(season, season.user);
  return (
    <div className="screen">
      <Stadium />
      <div className="topbar" style={{ position: 'relative' }}>
        <Logo />
        <div className="tabs">{TABS.map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}</button>)}</div>
        <div className="statpill">
          <span className="k">{season.year}</span><span className="sep" />
          {rank && <><span className="k">#</span>{rank}<span className="sep" /></>}
          {rec.w}–{rec.l}<span className="sep" />
          <span className="k">{season.phase === 'DONE' ? 'Season over' : WEEK_LABEL(season.week)}</span>
          <Crest team={me} />
        </div>
        <button className="iconbtn" onClick={async () => { await save(); onMenu(); }}>Menu</button>
      </div>
      <div className="hub" style={{ position: 'relative' }}>
        {tab === 'home' && <Home season={season} team={team} mode={mode} setMode={(m) => { setMode(m); season.settings.mode = m; save(); }}
          onPlay={() => setView('game')} onSim={() => setView('week')} onBox={openBox} />}
        {tab === 'schedule' && <Schedule season={season} team={team} onBox={openBox} />}
        {tab === 'scores' && <Scores season={season} team={team} onBox={openBox} />}
        {tab === 'rankings' && <Rankings season={season} team={team} />}
        {tab === 'standings' && <Standings season={season} teams={teams} team={team} />}
        {tab === 'leaders' && <Leaders season={season} team={team} />}
      </div>
      {box && <BoxModal box={box} team={team} user={season.user} onClose={() => setBox(null)} />}
    </div>
  );
}

// ------------------------------------------------------------------ pieces
const TeamName = ({ s, id, team, rankShow = true }: { s: Season; id: string; team: (id: string) => TeamData; rankShow?: boolean }) => {
  const r = rankShow ? rankOf(s, id) : null;
  return <span className="tname"><Crest team={team(id)} size="sm" />{r && <span className="rk">{r}</span>}{team(id).school}</span>;
};
function BoxModal({ box, team, user, onClose }: { box: { box: BoxScore; head: string }; team: (id: string) => TeamData; user: string; onClose: () => void }) {
  const u: Side | null = box.box.home === user ? 'home' : box.box.away === user ? 'away' : null;
  return (
    <div className="final" onClick={onClose}>
      <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()}>
        <BoxView box={box.box} home={team(box.box.home)} away={team(box.box.away)} user={u} head={box.head}
          actions={<button className="btn primary wide" onClick={onClose}>Close</button>} />
      </div>
    </div>
  );
}
function scoreText(g: SeasonGame, forTeam?: string) {
  if (!g.result) return '';
  const r = g.result;
  if (!forTeam) return `${r.away}–${r.home}${r.ot ? ' OT' : ''}`;
  const mine = g.home === forTeam ? r.home : r.away, theirs = g.home === forTeam ? r.away : r.home;
  return `${r.winner === forTeam ? 'W' : 'L'} ${mine}–${theirs}${r.ot ? ' OT' : ''}`;
}

function Home({ season, team, mode, setMode, onPlay, onSim, onBox }: { season: Season; team: (id: string) => TeamData; mode: PlayMode; setMode: (m: PlayMode) => void; onPlay: () => void; onSim: () => void; onBox: (g: SeasonGame) => void }) {
  const me = team(season.user), g = userGame(season);
  const week = weekGames(season);
  const featured = week.filter((x) => !(x.home === season.user || x.away === season.user))
    .map((x) => ({ x, r: (rankOf(season, x.home) ?? 40) + (rankOf(season, x.away) ?? 40) })).sort((a, b) => a.r - b.r).slice(0, 6).map((a) => a.x);
  const last = [...season.games].filter((x) => x.result && (x.home === season.user || x.away === season.user)).sort((a, b) => b.week - a.week)[0];
  const confRows = standings(season, Array.from(new Set(season.games.flatMap((x) => [x.home, x.away]))).map(team)).filter((r) => team(r.team).conference === me.conference).slice(0, 7);
  let main: React.ReactNode;
  if (season.phase === 'DONE') {
    const champ = team(season.champion!);
    main = (<>
      <h3 className="cap">National champion</h3>
      <div className="vs" style={{ justifyContent: 'center', flexDirection: 'column' }}><Crest team={champ} size="lg" /><b style={{ fontSize: '1.3rem', marginTop: '.4rem' }}>{champ.school}</b><span className="dim">{champ.nickname}</span></div>
      <div className="dim" style={{ fontSize: '.95rem', textAlign: 'center' }}>{season.champion === season.user ? 'Your team won it all.' : `Your season: ${record(season, season.user).w}–${record(season, season.user).l}.`} The offseason (recruiting, the portal, a new year) comes with the career.</div>
    </>);
  } else if (g && g.result) {
    // (your game is played; the rest of the week is not finished yet, e.g. the game was closed in between)
    const won = g.result.winner === season.user;
    main = (<>
      <h3 className="cap">{WEEK_LABEL(season.week)}</h3>
      <div className="big" style={{ font: '600 1.6rem Inter', margin: '.5rem 0', color: won ? 'var(--good)' : 'var(--bad)' }}>{won ? 'Won' : 'Lost'} {scoreText(g, season.user).slice(2)}</div>
      <div className="dim" style={{ fontSize: '.95rem' }}>{team(g.away).school} at {team(g.home).school}. The rest of the country still has games to finish this week.</div>
      <button className="btn" style={{ marginTop: '.8rem' }} onClick={() => onBox(g)}>Box score</button>
      <div style={{ flex: 1 }} />
      <button className="btn primary wide" onClick={onSim}>Finish the week</button>
    </>);
  } else if (g) {
    const opp = team(g.home === season.user ? g.away : g.home), home = g.home === season.user;
    const U: [keyof TeamData['ratings'], string][] = [['qb', 'QB'], ['ol', 'O-line'], ['wr', 'WR'], ['dl', 'D-line'], ['db', 'Secondary']];
    main = (<>
      <div style={{ display: 'flex', alignItems: 'center' }}><h3 className="cap" style={{ margin: 0 }}>{g.kind !== 'REGULAR' ? KIND_LABEL[g.kind] : 'Next game'}</h3>
        {g.rivalry && <span className="pill red" style={{ marginLeft: 'auto' }}>Rivalry</span>}{g.conference && g.kind === 'REGULAR' && <span className="pill" style={{ marginLeft: g.rivalry ? '.4rem' : 'auto' }}>Conference</span>}</div>
      <div className="vs">
        <div className="t"><Crest team={me} size="lg" /><b>{rankOf(season, me.id) ? `#${rankOf(season, me.id)} ` : ''}{me.school}</b><small>{record(season, me.id).w}–{record(season, me.id).l} · {me.ovr}</small></div>
        <div className="mid"><b>{home ? 'vs' : 'at'}</b>{WEEK_LABEL(season.week)}<br />{home ? 'Home' : 'Away'}</div>
        <div className="t"><Crest team={opp} size="lg" /><b>{rankOf(season, opp.id) ? `#${rankOf(season, opp.id)} ` : ''}{opp.school}</b><small>{record(season, opp.id).w}–{record(season, opp.id).l} · {opp.ovr}</small></div>
      </div>
      {U.map(([k, n]) => (
        <div className="cmp" key={k}><span className="num">{me.ratings[k]}</span>
          <div className="bar l"><div style={{ width: `${Math.max(4, (me.ratings[k] - 50) / 49 * 100)}%`, background: me.colors.primary, marginLeft: 'auto' }} /></div>
          <span className="lbl">{n}</span><div className="bar"><div style={{ width: `${Math.max(4, (opp.ratings[k] - 50) / 49 * 100)}%`, background: opp.colors.primary }} /></div><span className="num r">{opp.ratings[k]}</span></div>))}
      <div className="opts" style={{ marginTop: 'auto', paddingTop: '.5rem' }}>
        <div><div className="lbl">How you play it</div><div className="seg">{PLAY_MODES.map((m) => <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>{m.short}</button>)}</div></div>
        <button className="btn primary wide" onClick={onPlay}>{mode === 'sim' ? 'Sim the game' : 'Play game'}</button>
      </div>
    </>);
  } else {
    main = (<>
      <h3 className="cap">{WEEK_LABEL(season.week)}</h3>
      <div className="big" style={{ font: '600 1.6rem Inter', margin: '.5rem 0' }}>{season.week <= 14 ? 'Bye week' : 'Your season is over'}</div>
      <div className="dim" style={{ fontSize: '.95rem' }}>{season.week <= 14 ? 'No game this week. The rest of the country plays.' : `${record(season, season.user).w}–${record(season, season.user).l}. Watch how the rest of it plays out.`}</div>
      <div style={{ flex: 1 }} />
      <button className="btn primary wide" onClick={onSim}>Sim the week</button>
    </>);
  }
  return (
    <div className="hubgrid homegrid">
      <div className="panel matchcard">{main}</div>
      <div className="panel scroll list">
        <h3 className="cap">{season.phase === 'DONE' ? 'Final Top 25' : 'Around the country'}</h3>
        {season.phase === 'DONE'
          ? top25(season.rankings[season.rankings.length - 1]).slice(0, 10).map((r) => <div className="it" key={r.team}><span className="rkn">{r.rank}</span><TeamName s={season} id={r.team} team={team} rankShow={false} /><span className="dim" style={{ marginLeft: 'auto' }}>{r.w}–{r.l}</span></div>)
          : featured.map((x) => (
            <button className="it" key={x.id} onClick={() => x.result && onBox(x)}>
              <div style={{ flex: 1, display: 'grid', gap: '.25rem' }}><TeamName s={season} id={x.away} team={team} /><TeamName s={season} id={x.home} team={team} /></div>
              <span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{x.result ? scoreText(x) : x.kind !== 'REGULAR' ? KIND_LABEL[x.kind] : ''}</span>
            </button>))}
      </div>
      <div className="panel scroll">
        <h3 className="cap">{me.conference} standings</h3>
        <table className="stable">
          <thead><tr><th /><th>Conf</th><th>All</th></tr></thead>
          <tbody>{confRows.map((r) => <tr key={r.team} className={r.team === season.user ? 'me' : ''}><td><TeamName s={season} id={r.team} team={team} /></td><td>{r.cw}–{r.cl}</td><td>{r.w}–{r.l}</td></tr>)}</tbody>
        </table>
        {last && (<>
          <h3 className="cap" style={{ marginTop: '1rem' }}>Last game</h3>
          <button className="it lastgame" onClick={() => onBox(last)}>
            <span className={'pill ' + (last.result!.winner === season.user ? 'green' : 'red')}>{last.result!.winner === season.user ? 'W' : 'L'}</span>
            <span>{team(last.away).abbr} {last.result!.away}, {team(last.home).abbr} {last.result!.home}</span><span className="dim" style={{ marginLeft: 'auto' }}>Box score</span>
          </button>
        </>)}
      </div>
    </div>
  );
}

function Schedule({ season, team, onBox }: { season: Season; team: (id: string) => TeamData; onBox: (g: SeasonGame) => void }) {
  const games = season.games.filter((g) => g.home === season.user || g.away === season.user).sort((a, b) => a.week - b.week);
  return (
    <div className="panel scroll" style={{ flex: 1 }}>
      <table className="stable sched">
        <thead><tr><th>Week</th><th style={{ textAlign: 'left' }}>Opponent</th><th /><th>Result</th></tr></thead>
        <tbody>{games.map((g) => {
          const opp = g.home === season.user ? g.away : g.home;
          return (<tr key={g.id} className={g.result ? 'click' : ''} onClick={() => g.result && onBox(g)}>
            <td>{g.week <= 14 ? g.week : KIND_LABEL[g.kind]}</td>
            <td style={{ textAlign: 'left' }}><span className="dim">{g.home === season.user ? 'vs ' : 'at '}</span><TeamName s={season} id={opp} team={team} /></td>
            <td>{g.rivalry ? <span className="pill red">Rivalry</span> : g.conference ? <span className="pill">Conf</span> : null}</td>
            <td className={g.result ? (g.result.winner === season.user ? 'good' : 'bad') : 'dim'}>{g.result ? scoreText(g, season.user) : g.week === season.week ? 'This week' : ''}</td>
          </tr>);
        })}</tbody>
      </table>
    </div>
  );
}

function Scores({ season, team, onBox }: { season: Season; team: (id: string) => TeamData; onBox: (g: SeasonGame) => void }) {
  const played = [...new Set(season.games.filter((g) => g.result).map((g) => g.week))].sort((a, b) => a - b);
  const [week, setWeek] = useState(played[played.length - 1] ?? 1);
  const games = weekGames(season, week).filter((g) => g.result).sort((a, b) => ((rankOf(season, a.home) ?? 50) + (rankOf(season, a.away) ?? 50)) - ((rankOf(season, b.home) ?? 50) + (rankOf(season, b.away) ?? 50)));
  if (!played.length) return <div className="panel" style={{ flex: 1 }}><div className="dim">No games played yet. Scores show here after week 1.</div></div>;
  return (
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <div className="ftabs"><span className="dim" style={{ alignSelf: 'center', fontSize: 'max(.85rem, var(--fs-min))', marginRight: '.2rem' }}>Week</span>
        {played.map((w) => <button key={w} ref={week === w ? (el) => el?.scrollIntoView({ inline: 'nearest', block: 'nearest' }) : undefined} className={week === w ? 'on' : ''} onClick={() => setWeek(w)}>{SHORT_WEEK(w)}</button>)}</div>
      <div className="scoregrid scroll">
        {games.map((g) => (
          <button key={g.id} className="scorecard" onClick={() => onBox(g)}>
            {[g.away, g.home].map((id) => (
              <div key={id} className={'row' + (g.result!.winner === id ? ' win' : '')}>
                <TeamName s={season} id={id} team={team} /><span className="pts">{id === g.home ? g.result!.home : g.result!.away}</span>
              </div>))}
            <small className="dim">{g.kind !== 'REGULAR' ? KIND_LABEL[g.kind] : 'Final'}{g.result!.ot ? ' · OT' : ''}{g.userPlayed ? ' · your game' : ''}</small>
          </button>))}
      </div>
    </div>
  );
}

function Rankings({ season, team }: { season: Season; team: (id: string) => TeamData }) {
  const r = season.rankings[season.rankings.length - 1];
  const rows = top25(r);
  const col = (list: typeof rows) => (
    <table className="stable">
      <tbody>{list.map((x) => {
        const mv = x.prev == null || x.prev > 25 ? null : x.prev - x.rank;
        return (<tr key={x.team} className={x.team === season.user ? 'me' : ''}>
          <td style={{ width: '2rem' }}><b>{x.rank}</b></td><td style={{ textAlign: 'left' }}><TeamName s={season} id={x.team} team={team} rankShow={false} /></td>
          <td>{x.w}–{x.l}</td><td style={{ width: '3rem' }} className={mv == null ? 'dim' : mv > 0 ? 'good' : mv < 0 ? 'bad' : 'dim'}>{mv == null ? (x.prev == null ? '' : 'new') : mv > 0 ? `▲${mv}` : mv < 0 ? `▼${-mv}` : '–'}</td>
        </tr>);
      })}</tbody>
    </table>
  );
  return (
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <h3 className="cap">{r.week === 0 ? 'Preseason Top 25' : `Top 25 after ${WEEK_LABEL(r.week).toLowerCase()}`}</h3>
      <div className="twocol scroll">{col(rows.slice(0, 13))}{col(rows.slice(13))}</div>
    </div>
  );
}

function Standings({ season, teams, team }: { season: Season; teams: TeamData[]; team: (id: string) => TeamData }) {
  const [conf, setConf] = useState(team(season.user).conference);
  const rows = standings(season, teams).filter((r) => team(r.team).conference === conf);
  return (
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="ftabs">{CONFERENCES.map((c) => <button key={c} className={conf === c ? 'on' : ''} onClick={() => setConf(c)}>{c}</button>)}</div>
      <div className="scroll">
        <table className="stable">
          <thead><tr><th style={{ width: '2rem' }} /><th style={{ textAlign: 'left' }}>Team</th><th>Conf</th><th>Overall</th><th>Points</th><th>Allowed</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r.team} className={r.team === season.user ? 'me' : ''}><td>{i + 1}</td><td style={{ textAlign: 'left' }}><TeamName s={season} id={r.team} team={team} /></td><td>{r.cw}–{r.cl}</td><td>{r.w}–{r.l}</td><td>{r.pf}</td><td>{r.pa}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

function Leaders({ season, team }: { season: Season; team: (id: string) => TeamData }) {
  const all = Object.entries(season.totals).flatMap(([tid, T]) => Object.entries(T.players).map(([name, p]) => ({ tid, name, pos: p.pos, p: p.s })));
  const cats: [string, (p: Record<string, number>) => number, (p: Record<string, number>) => string][] = [
    ['Passing yards', (p) => p.pyds || 0, (p) => `${p.cmp || 0}/${p.att || 0}, ${p.ptd || 0} TD, ${p.int || 0} INT`],
    ['Rushing yards', (p) => p.ryds || 0, (p) => `${p.car || 0} car, ${((p.ryds || 0) / Math.max(1, p.car || 0)).toFixed(1)} avg, ${p.rtd || 0} TD`],
    ['Receiving yards', (p) => p.recyds || 0, (p) => `${p.rec || 0} rec, ${p.rectd || 0} TD`],
    ['Touchdowns', (p) => (p.rtd || 0) + (p.rectd || 0), (p) => `${p.rtd || 0} rush, ${p.rectd || 0} rec`],
    ['Tackles', (p) => p.tkl || 0, (p) => `${p.sacks || 0} sacks`],
    ['Sacks', (p) => p.sacks || 0, (p) => `${p.tkl || 0} tackles`],
    ['Interceptions', (p) => p.ints || 0, (p) => `${p.tkl || 0} tackles`],
    ['Field goals', (p) => p.fgm || 0, (p) => `${p.fgm || 0}/${p.fga || 0}`],
  ];
  if (!all.length) return <div className="panel" style={{ flex: 1 }}><div className="dim">The national leaders show here once games are played.</div></div>;
  return (
    <div className="leadgrid scroll">
      {cats.map(([title, val, sub]) => {
        const top = all.filter((x) => val(x.p) > 0).sort((a, b) => val(b.p) - val(a.p)).slice(0, 6);
        return (
          <div className="panel" key={title}>
            <h3 className="cap">{title}</h3>
            {top.map((x, i) => (
              <div className={'lead' + (x.tid === season.user ? ' me' : '')} key={x.tid + x.name}>
                <span className="dim">{i + 1}</span><Crest team={team(x.tid)} size="sm" />
                <div><b>{x.name}</b><small>{x.pos} · {team(x.tid).abbr} · {sub(x.p)}</small></div>
                <span className="v">{val(x.p)}</span>
              </div>))}
          </div>);
      })}
    </div>
  );
}

// ------------------------------------------------------------------ the week around the country
function AroundTheCountry({ fb, season, team, onDone, onBox, box, closeBox }: { fb: Football; season: Season; team: (id: string) => TeamData; onDone: () => void; onBox: (g: SeasonGame) => void; box: { box: BoxScore; head: string } | null; closeBox: () => void }) {
  const todo = weekGames(season).filter((g) => !g.result);
  const total = weekGames(season).length;
  const [done, setDone] = useState(total - todo.length);
  const [err, setErr] = useState('');
  const [finished, setFinished] = useState(!todo.length);
  const [, setV] = useState(0);
  useEffect(() => {
    if (!todo.length) return;
    const boxes: BoxScore[] = [];
    runGames(todo.map((g) => ({ id: g.id, home: team(g.home), away: team(g.away), seed: g.seed, quarter: 900 })), (b) => {
      const g = season.games.find((x) => x.id === b.id);
      if (g && !g.result) { recordResult(season, g, b, false); boxes.push(b); setDone((d) => d + 1); setV((v) => v + 1); }
    }).then(async () => { await saveBoxes(season.slot, boxes); await saveSeason(season); setFinished(true); })
      .catch((e) => { console.error(e); setErr(String(e.message || e)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  void fb;
  const games = weekGames(season).slice().sort((a, b) => ((rankOf(season, a.home) ?? 50) + (rankOf(season, a.away) ?? 50)) - ((rankOf(season, b.home) ?? 50) + (rankOf(season, b.away) ?? 50)));
  return (
    <div className="screen">
      <Stadium />
      <div className="topbar" style={{ position: 'relative' }}>
        <Logo /><div className="tabs"><button className="on">{WEEK_LABEL(season.week)} · around the country</button></div>
        <div className="statpill"><span className="k">Final</span>{done}/{total}</div>
      </div>
      <div className="panel" style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, marginTop: '.7rem' }}>
        <div className="bar" style={{ marginBottom: '.7rem' }}><div style={{ width: `${Math.round(done / Math.max(1, total) * 100)}%`, background: 'var(--good)', transition: 'width .2s' }} /></div>
        {err && <div className="bad">The games stopped: {err}</div>}
        <div className="scoregrid scroll">
          {games.map((g) => (
            <button key={g.id} className={'scorecard' + (g.result ? '' : ' pending')} onClick={() => g.result && onBox(g)}>
              {[g.away, g.home].map((id) => (
                <div key={id} className={'row' + (g.result?.winner === id ? ' win' : '')}>
                  <TeamName s={season} id={id} team={team} /><span className="pts">{g.result ? (id === g.home ? g.result.home : g.result.away) : ''}</span>
                </div>))}
              <small className="dim">{g.result ? `Final${g.result.ot ? ' · OT' : ''}${g.userPlayed ? ' · your game' : ''}` : 'Playing…'}</small>
            </button>))}
        </div>
        <button className="btn primary" style={{ marginTop: '.7rem', alignSelf: 'flex-end', minWidth: '14rem' }} disabled={!finished} onClick={onDone}>{finished ? (season.week >= 18 ? 'Finish the season' : 'Next week') : 'Playing the games…'}</button>
      </div>
      {box && <BoxModal box={box} team={team} user={season.user} onClose={closeBox} />}
    </div>
  );
}
