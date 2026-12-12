// A team, opened from the matchup (scouting the opponent), the season's tabs (Top 25, standings, leaders) or for the
// user's own: its units as the game plays them, its record, its schedule and results (a played game opens its box
// score), its season stats against its opponents', its best players' seasons, and every player by position.
import { useMemo, useState } from 'react';
import type { Side } from '../football/runtime';
import { careerLeaders, type LeaderCategory } from '../career/gameResults';
import { GUESTS } from '../career/guests';
import { loadCareerGameArchive } from '../career/persistence';
import { potentialOf } from '../career/potential';
import { isNeutralSite } from '../career/run';
import { simTeam } from '../career/simTeams';
import type { CareerPlayer, CareerPlayerSeasonStats, CareerSave, SeasonGame } from '../career/types';
import type { BoxScore } from '../season/box';
import { BoxView } from '../ui/BoxView';
import { Hurt } from './widgets';
import { injuryOf } from '../career/injuries';
import { Crest } from '../ui/common';
import { KIND_LABEL, kindLabel, NO_BOX_NOTE, TeamName, gameLabel, lookOf, rankOf, recordOf, scoreFor, useBoxHere } from './look';
import { seasonLine } from './Matchup';

const GROUPS: [string, string[]][] = [['Quarterbacks', ['QB']], ['Running backs', ['RB', 'FB']], ['Receivers', ['WR', 'TE']], ['Offensive line', ['OT', 'OG', 'C']],
  ['Defensive line', ['DT', 'EDGE']], ['Linebackers', ['LB']], ['Secondary', ['CB', 'S']], ['Specialists', ['K', 'P']]];
const UNIT: [string, string][] = [['qb', 'QB'], ['rb', 'RB'], ['wr', 'WR'], ['ol', 'OL'], ['dl', 'DL'], ['lb', 'LB'], ['db', 'DB']];

/** The leader boards: the stat, its title, and the line under a player's name (the Leaders tab and a team's best players). */
export const LEADER_CATEGORIES: [LeaderCategory, string, (s: Record<string, number>) => string][] = [
  ['passingYards', 'Passing yards', (s) => `${s.completions}/${s.passAttempts}, ${s.passingTouchdowns} TD, ${s.interceptionsThrown} INT`],
  ['rushingYards', 'Rushing yards', (s) => `${s.rushingAttempts} car, ${(s.rushingYards / Math.max(1, s.rushingAttempts)).toFixed(1)} avg, ${s.rushingTouchdowns} TD`],
  ['receivingYards', 'Receiving yards', (s) => `${s.receptions} rec, ${s.receivingTouchdowns} TD`],
  ['passingTouchdowns', 'Passing TDs', (s) => `${s.passingYards} yds`],
  ['tackles', 'Tackles', (s) => `${s.sacks} sacks`],
  ['sacks', 'Sacks', (s) => `${s.tackles} tackles`],
  ['interceptions', 'Interceptions', (s) => `${s.tackles} tackles`],
  ['fieldGoalsMade', 'Field goals', (s) => `${s.fieldGoalsMade}/${s.fieldGoalsAttempted}`],
];
// (a team's best players: passing TDs repeats the passer already shown under passing yards)
const TEAM_LEAD = LEADER_CATEGORIES.filter(([c]) => c !== 'passingTouchdowns');

interface Row { id: string; name: string; pos: string; cls: string; ovr: number; pot: number | null }
/** What a player did this season, in a line for his position. */
function statLine(pos: string, s?: CareerPlayerSeasonStats): string {
  if (!s || !s.games) return '';
  const parts: string[] = [];
  if (s.passAttempts) parts.push(`${s.completions}/${s.passAttempts}, ${s.passingYards} yd, ${s.passingTouchdowns} TD, ${s.interceptionsThrown} INT`);
  if (s.rushingAttempts) parts.push(`${s.rushingAttempts} car, ${s.rushingYards} yd, ${s.rushingTouchdowns} TD`);
  if (s.receptions || (s.targets && ['WR', 'TE', 'RB'].includes(pos))) parts.push(`${s.receptions} rec, ${s.receivingYards} yd, ${s.receivingTouchdowns} TD`);
  if (s.tackles || s.sacks || s.interceptions) parts.push(`${s.tackles} tkl${s.sacks ? `, ${s.sacks} sk` : ''}${s.interceptions ? `, ${s.interceptions} INT` : ''}`);
  if (s.fieldGoalsAttempted) parts.push(`FG ${s.fieldGoalsMade}/${s.fieldGoalsAttempted}`);
  return parts.join(' · ');
}

/** A team's games this season, and what it and its opponents did in them, a game (from each game's result). */
function perGame(save: CareerSave, id: string) {
  const k = ['points', 'totalYards', 'rushingYards', 'passingYards', 'firstDowns', 'plays', 'turnovers', 'sacks'] as const;
  const us = Object.fromEntries(k.map((x) => [x, 0])) as Record<(typeof k)[number], number>, them = { ...us };
  let games = 0;
  for (const g of save.season.schedule) {
    if (!g.result || (g.homeTeamId !== id && g.awayTeamId !== id)) continue;
    const home = g.homeTeamId === id, opp = home ? g.awayTeamId : g.homeTeamId, r = g.result, a = r.teamStats[id], b = r.teamStats[opp];
    games++;
    us.points += home ? r.homeScore : r.awayScore; them.points += home ? r.awayScore : r.homeScore;
    for (const x of k) if (x !== 'points') { us[x] += a?.[x] ?? 0; them[x] += b?.[x] ?? 0; }
  }
  return { games, us, them };
}

type Pane = 'schedule' | 'stats' | 'players' | 'roster';
const PANES: [Pane, string][] = [['schedule', 'Schedule'], ['stats', 'Team stats'], ['players', 'Top players'], ['roster', 'Roster']];

export function TeamView({ save, teamId, onClose, start = 'roster' }: { save: CareerSave; teamId: string; onClose: () => void; start?: Pane }) {
  // (8 Oct, the owner: a filler FCS team "just has a roster and no schedule or anything like that")
  const guestOnly = !save.programs[teamId];
  const [pane, setPane] = useState<Pane>(guestOnly ? 'roster' : start);
  const [group, setGroup] = useState(0);
  const [box, setBox] = useState<{ box: BoxScore; head: string } | null>(null);
  const [err, setErr] = useState('');
  const here = useBoxHere();
  const look = lookOf(save, teamId), rec = recordOf(save, teamId), line = seasonLine(save, teamId), rank = rankOf(save, teamId);
  const ratings = useMemo(() => simTeam(save, teamId).team.ratings as Record<string, number>, [save, teamId]);
  // (the units play without the hurt: say who, so a starter's injury does not read as a bad rating)
  const outs = useMemo(() => {
    const o: Record<string, string[]> = {}; const prog = save.programs[teamId]; if (!prog) return o;
    const unit: Record<string, string> = { QB: 'qb', RB: 'rb', WR: 'wr', TE: 'wr', OT: 'ol', OG: 'ol', C: 'ol', DT: 'dl', EDGE: 'dl', LB: 'lb', CB: 'db', S: 'db' };
    const START: Record<string, number> = { QB: 1, RB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, DT: 2, EDGE: 2, LB: 3, CB: 3, S: 2 };
    const byPos: Record<string, CareerPlayer[]> = {};
    for (const id of prog.roster) { const p = save.players[id]; if (p) (byPos[p.position] ??= []).push(p); }
    for (const [pos, list] of Object.entries(byPos)) { const u = unit[pos]; if (!u) continue;
      for (const p of list.sort((a, b) => b.overall - a.overall).slice(0, START[pos] ?? 1)) if (injuryOf(p)) (o[u] ??= []).push(`${pos} ${p.name} (${p.overall})`); }
    return o;
  }, [save, teamId]);
  const program = save.programs[teamId], guest = GUESTS.get(teamId);
  const conference = program ? program.conference : guest ? (guest.subdivision === 'FCS' ? 'FCS' : guest.conference) : '';
  const rows: Row[] = useMemo(() => {
    if (program) return program.roster.map((id) => save.players[id]!).filter(Boolean).map((p) => ({ id: p.id, name: p.name, pos: p.position, cls: p.class, ovr: p.overall, pot: potentialOf(p.overall, p.class, p.developmentOutlook) }));
    return (guest?.roster ?? []).map((p) => ({ id: p.id, name: p.name, pos: p.position, cls: '', ovr: p.overall, pot: null }));
  }, [program, guest, save.players]);
  const stats = save.season.stats?.players ?? {};
  const games = useMemo(() => save.season.schedule.filter((g) => g.homeTeamId === teamId || g.awayTeamId === teamId).sort((a, b) => a.week - b.week), [save.season.schedule, teamId]);
  const table = useMemo(() => perGame(save, teamId), [save, teamId]);
  const leaders = useMemo(() => pane !== 'players' ? [] : TEAM_LEAD.map(([cat, title, sub]) => ({ cat, title, sub,
    rows: careerLeaders(save, cat, program?.conference, 100000).filter((x) => x.teamId === teamId && x.value > 0).slice(0, 3) })), [pane, save, teamId, program]);
  const [title, poss] = GROUPS[group]!;
  const shown = rows.filter((r) => poss.includes(r.pos)).sort((a, b) => (stats[b.id]?.snaps ?? 0) - (stats[a.id]?.snaps ?? 0) || b.ovr - a.ovr);

  const openBox = async (g: SeasonGame) => {
    if (!g.result) return;
    setErr('');
    const a = await loadCareerGameArchive(g.result.archiveId);
    if (a) setBox({ box: a.box, head: gameLabel(g) });
    else setErr('That box score is not on this device.');
  };
  const confText = conference && conference !== 'Independent' && conference !== 'FCS' ? `${rec.cw}–${rec.cl} in the ${conference}` : '';

  let body: React.ReactNode;
  if (pane === 'schedule') {
    body = (<>
      {err && <div className="bad" style={{ fontSize: 'max(.85rem, var(--fs-min))', padding: '.2rem 0' }}>{err}</div>}
      <table className="stable sched tvsched">
        <thead><tr><th>Week</th><th style={{ textAlign: 'left' }}>Opponent</th><th>Where</th><th>Result</th></tr></thead>
        <tbody>{games.map((g) => {
          const home = g.homeTeamId === teamId, opp = home ? g.awayTeamId : g.homeTeamId, r = g.result;
          const open = !!r && here(g);
          return (<tr key={g.id} className={open ? 'click' : ''} onClick={() => open && void openBox(g)}>
            <td>{g.week <= 14 ? g.week : kindLabel(g)}</td>
            <td style={{ textAlign: 'left' }}><span className="tvopp"><span className="dim">{home || isNeutralSite(g) ? 'vs ' : 'at '}</span><TeamName save={save} id={opp} />
              {g.protectedRivalry ? <span className="pill red">Rivalry</span> : g.conferenceGame && (!g.gameType || g.gameType === 'REGULAR') ? <span className="pill">Conf</span> : null}</span></td>
            <td className="dim">{isNeutralSite(g) ? 'Neutral' : home ? 'Home' : 'Away'}</td>
            <td className={r ? (r.winnerId === teamId ? 'good' : 'bad') : 'dim'}>{r ? <>{scoreFor(g, teamId)}{open && <span className="dim tvbox"> box</span>}</> : g.week === save.season.week ? 'This week' : 'Upcoming'}</td>
          </tr>);
        })}</tbody>
      </table>
      {!games.length && <div className="dim" style={{ padding: '.6rem' }}>No games on the schedule.</div>}
      {games.some((g) => g.result) && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', padding: '.4rem 0' }}>{games.some((g) => g.result && !here(g)) ? NO_BOX_NOTE : 'Tap a played game for its box score.'}</div>}
    </>);
  } else if (pane === 'stats') {
    const t = save.season.stats?.teams?.[teamId], d = Math.max(1, table.games), pg = (v: number) => (v / d).toFixed(1);
    const cmp: [string, number, number, (v: number, n: number) => string][] = [
      ['Points', table.us.points, table.them.points, (v) => pg(v)],
      ['Total yards', table.us.totalYards, table.them.totalYards, (v) => pg(v)],
      ['Rushing yards', table.us.rushingYards, table.them.rushingYards, (v) => pg(v)],
      ['Passing yards', table.us.passingYards, table.them.passingYards, (v) => pg(v)],
      ['First downs', table.us.firstDowns, table.them.firstDowns, (v) => pg(v)],
      ['Yards a play', table.us.totalYards, table.them.totalYards, (v, n) => (n ? (v / n).toFixed(1) : '—')],
      ['Turnovers', table.us.turnovers, table.them.turnovers, (v) => pg(v)],
      ['Sacks', table.us.sacks, table.them.sacks, (v) => pg(v)],
    ];
    body = !table.games ? <div className="dim" style={{ padding: '.6rem' }}>No games played yet this season.</div> : (<div className="tvstats">
      <div>
        <h3 className="cap" style={{ margin: '.3rem 0' }}>A game · {table.games} played</h3>
        <table className="stable">
          <thead><tr><th /><th>{look.abbr}</th><th>Opponents</th></tr></thead>
          <tbody>{cmp.map(([n, a, b, f]) => <tr key={n}><td>{n}</td><td><b>{f(a, table.us.plays)}</b></td><td>{f(b, table.them.plays)}</td></tr>)}</tbody>
        </table>
        <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', marginTop: '.3rem' }}>Each column is what that side did: the opponents' turnovers are the ones {look.abbr} forced, their sacks the ones {look.abbr} gave up.</div>
      </div>
      {t && t.games > 0 && <div>
        <h3 className="cap" style={{ margin: '.3rem 0' }}>Season totals</h3>
        <div className="kv"><span>Points scored / allowed</span><b>{t.pointsFor} / {t.pointsAgainst}</b></div>
        <div className="kv"><span>Completions</span><b>{t.completions}/{t.passAttempts}{t.passAttempts ? ` (${Math.round(t.completions / t.passAttempts * 100)}%)` : ''}</b></div>
        <div className="kv"><span>Passing touchdowns / interceptions</span><b>{t.passingTouchdowns} / {t.interceptionsThrown}</b></div>
        <div className="kv"><span>Rushing</span><b>{t.rushingAttempts} carries, {(t.rushingYards / Math.max(1, t.rushingAttempts)).toFixed(1)} a carry</b></div>
        <div className="kv"><span>Rushing touchdowns</span><b>{t.rushingTouchdowns}</b></div>
        <div className="kv"><span>Takeaways / turnovers</span><b>{t.takeaways} / {t.turnovers}</b></div>
        <div className="kv"><span>Sacks made / allowed</span><b>{t.defensiveSacks} / {t.sacksAllowed}</b></div>
        <div className="kv"><span>Field goals</span><b>{t.fieldGoalsMade}/{t.fieldGoalsAttempted}</b></div>
        <div className="kv"><span>Punts</span><b>{t.punts}{t.punts ? `, ${(t.puntYards / t.punts).toFixed(1)} yd average` : ''}</b></div>
      </div>}
    </div>);
  } else if (pane === 'players') {
    const any = leaders.some((l) => l.rows.length);
    body = !any ? <div className="dim" style={{ padding: '.6rem' }}>{program ? 'No player stats yet this season.' : 'Player stats are not kept for this team.'}</div> : (
      <div className="tvleaders">{leaders.filter((l) => l.rows.length).map(({ cat, title: t, sub, rows: list }) => (
        <div key={cat}>
          <h3 className="cap" style={{ margin: '.3rem 0' }}>{t}</h3>
          {list.map((x, i) => { const p = save.players[x.playerId]!; return (
            <div className="lead" key={x.playerId}><span className="dim">{i + 1}</span>
              <div><b>{p.name}</b><small>{p.position} · {sub(x.stats as unknown as Record<string, number>)}</small></div>
              <span className="v">{Math.round(x.value)}</span></div>); })}
        </div>))}
      </div>);
  } else {
    body = (<>
      <div className="ftabs tvgroups">{GROUPS.map(([n], i) => <button key={n} className={group === i ? 'on' : ''} onClick={() => setGroup(i)}>{n}</button>)}</div>
      <table className="stable roster">
        <thead><tr><th style={{ textAlign: 'left' }}>{title}</th><th>Pos</th><th>Yr</th><th>OVR</th><th>POT</th><th>Snaps</th><th style={{ textAlign: 'left' }}>This season</th></tr></thead>
        <tbody>{shown.map((r) => { const s = stats[r.id]; return (
          <tr key={r.id}><td style={{ textAlign: 'left' }}>{r.name}{save.players[r.id] && <Hurt p={save.players[r.id]!} />}</td><td>{r.pos}</td><td>{r.cls}</td><td><b>{r.ovr}</b></td><td className="potcell">{r.pot ?? '—'}</td>
            <td>{s?.snaps ?? 0}</td><td style={{ textAlign: 'left' }} className="dim">{statLine(r.pos, s)}</td></tr>); })}</tbody>
      </table>
      {!shown.length && <div className="dim" style={{ padding: '.6rem' }}>Nobody here.</div>}
    </>);
  }

  const u: Side | null = box ? (box.box.home === save.userTeamId ? 'home' : box.box.away === save.userTeamId ? 'away' : null) : null;
  return (
    <div className="overlay" onClick={onClose}>
      <div className="panel teamview" onClick={(e) => e.stopPropagation()}>
        <div className="tvhead">
          <Crest team={look} size="lg" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ font: '700 1.3rem Inter' }}>{rank ? <span className="dim">#{rank} </span> : null}{look.school}{teamId === save.userTeamId ? <span className="dim" style={{ fontWeight: 500, fontSize: 'max(.85rem, var(--fs-min))' }}> · your team</span> : null}</div>
            <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}><b style={{ color: '#fff' }}>{rec.w}–{rec.l}</b>{confText ? ` (${confText})` : conference ? ` · ${conference}` : ''}{line.games ? ` · ${line.pf.toFixed(1)} points a game, ${line.pa.toFixed(1)} allowed` : ''}</div>
          </div>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
        <div className="tvunits">{UNIT.map(([k, n]) => <div key={k} title={outs[k]?.length ? `Playing without ${outs[k]!.join(', ')} (hurt)` : undefined}><b>{ratings[k]}{outs[k]?.length ? <span className="bad" style={{ fontSize: 'max(.7rem, var(--fs-min))' }}> ✚</span> : null}</b><small>{n}</small></div>)}</div>
        {Object.values(outs).some((v) => v.length) && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', margin: '-.2rem 0 .4rem' }}>Hurt: {Object.values(outs).flat().join(' · ')} (the ratings are the players who play)</div>}
        {guestOnly && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', margin: '-.1rem 0 .4rem' }}>A visiting team from outside the 68 programs: its roster is all the game keeps.</div>}
        <div className="ftabs tvpanes">{PANES.filter(([k]) => !guestOnly || k === 'roster').map(([k, n]) => <button key={k} className={pane === k ? 'on' : ''} onClick={() => setPane(k)}>{n}</button>)}</div>
        <div className="scroll tvbody">{body}</div>
      </div>
      {box && (
        <div className="final tvboxscore" onClick={(e) => { e.stopPropagation(); setBox(null); }}>
          <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()}>
            <BoxView box={box.box} home={lookOf(save, box.box.home)} away={lookOf(save, box.box.away)} user={u} head={box.head} actions={<button className="btn primary wide" onClick={() => setBox(null)}>Close</button>} />
          </div>
        </div>)}
    </div>
  );
}
