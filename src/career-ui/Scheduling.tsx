// SCHEDULING (after the season): next year's non-conference games. What is being decided, the dates to fill, and every
// school that could fill them - with what each pays into next year's budget, what a win does for the playoff case, and
// the chance of winning it, at home, away or at a neutral site. Picks are saved as they are made; Lock the schedule
// moves on, and the staff fills any date left open the way the program usually schedules.
import { useMemo, useState } from 'react';
import { acceptOocOffer, annualRivalsOf, landedGamePayouts, oocOffers, oocSelectionLimit, pickedVenue, removeOocSelection, type OocOffer } from '../career/schedulingMarket';
import type { OocVenue } from '../career/season';
import type { CareerSave } from '../career/types';
import { TeamName, money } from './look';
import { ShortRooms } from './ShortRooms';

type Kind = 'P4' | 'FBS' | 'FCS';
type Sort = 'pay' | 'win' | 'playoff';
const VENUE_NAME: Record<OocVenue, string> = { HOME: 'Home', AWAY: 'Away', NEUTRAL: 'Neutral site' };
const stars = (n: number) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : 'none');

export function Scheduling({ save, commit, onDone, goTab }: { save: CareerSave; commit: (s: CareerSave) => CareerSave; onDone: () => void; goTab?: (t: 'recruiting' | 'staff') => void }) {
  const [kind, setKind] = useState<Kind>('P4');
  const [sort, setSort] = useState<Sort>('pay');
  const [venue, setVenue] = useState<OocVenue>('HOME');
  const [err, setErr] = useState('');
  const user = save.userTeamId, me = save.programs[user]!;
  const picks = save.season.nextSeasonOocSelections, limit = oocSelectionLimit(save), rivals = annualRivalsOf(user);
  const offers = useMemo(() => oocOffers(save), [save]);
  const staffTop = useMemo(() => new Set(offers.slice(0, 3).map((o) => o.opponentId)), [offers]);
  const v = kind === 'P4' ? venue : 'HOME';
  const list = offers.filter((o) => o.kind === kind).slice().sort((a, b) =>
    sort === 'pay' ? (b.payouts[v] ?? 0) - (a.payouts[v] ?? 0) : sort === 'win' ? (b.wins[v] ?? 0) - (a.wins[v] ?? 0) : b.playoffValue - a.playoffValue || (b.payouts[v] ?? 0) - (a.payouts[v] ?? 0));
  const add = (o: OocOffer) => { try { setErr(''); commit(acceptOocOffer(save, o.opponentId, v)); } catch (e) { setErr(String((e as Error).message || e)); } };
  const full = picks.length >= limit;
  // (10 Oct, overnight testers: the total promised 5-8% more than landed - it is what the new year will pay now, game by game)
  const landed = useMemo(() => landedGamePayouts(save), [save]);
  const bonus = Object.values(landed).reduce((sum, x) => sum + x, 0);
  return (
    <div className="hubgrid scheduling" style={{ gridTemplateColumns: 'minmax(0, .85fr) minmax(0, 1.5fr)' }}>
      <div className="panel scroll" style={{ display: 'flex', flexDirection: 'column' }}>
        <h3 className="cap">{save.year + 1} schedule · non-conference games</h3>
        {/* (8 Oct, round-3 tester: a coach whose contract ends leaves when the schedule is locked - say so here) */}
        <ShortRooms save={save} goTab={goTab} />
        {rivals.map((r) => <div key={r} className="slot fixed"><TeamName save={save} id={r} /><span className="dim">Rival · every year</span></div>)}
        {picks.map((id) => (
          <div key={id} className="slot"><TeamName save={save} id={id} /><span className="dim">{VENUE_NAME[pickedVenue(save, id)]} · {money(landed[id] ?? 0)}</span>
            <button className="btn mini wide-btn" onClick={() => commit(removeOocSelection(save, id))}>Remove</button></div>))}
        {Array.from({ length: Math.max(0, limit - picks.length) }, (_, i) => <div key={i} className="slot open"><span className="dim">Open date: pick one, or the staff fills it</span></div>)}
        <div className="kv" style={{ marginTop: '.6rem' }}><span>Next year's budget from these games<small className="dim" style={{ display: 'block', fontSize: 'max(.75rem, var(--fs-min))' }}>{rivals.length ? `${rivals.length === 1 ? 'your rival' : 'your rivals'} included; ` : ''}each school is paid on how it stands next year (this season's results, its seniors gone), so it can differ a little from the list</small></span><b className="good">+{money(bonus)}</b></div>
        {err && <div className="bad" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{err}</div>}
        {/* (9 Oct, the final tester: on a phone the open dates were under the fold, below this - the dates first, then the why) */}
        <div className="dim" style={{ fontSize: '.88rem', lineHeight: 1.5, margin: '.6rem 0 .4rem' }}>
          Your conference sets your conference games and your rivals are on every year. You choose who fills your <b style={{ color: 'var(--text)' }}>{limit} open date{limit === 1 ? '' : 's'}</b>.
          Every game is a trade: <b style={{ color: 'var(--text)' }}>money</b> for next year's NIL budget (a big name pays most; a small school little; a big program comes to you only if your pull is near its own, and neutral sites are for programs of about the same standing),
          <b style={{ color: 'var(--text)' }}> the playoff</b> (beating a good team lifts your strength of schedule; beating an FCS team does nothing) and <b style={{ color: 'var(--text)' }}>the risk</b> of losing.
        </div>
        <div style={{ flex: 1 }} />
        {/* (7 Oct, the phone tester: Lock it was at y=409 on a 390-high screen, under a long column - it stays on screen) */}
        <div className="stickyacts"><button className="btn primary wide" onClick={onDone}>{full ? 'Lock the schedule' : `Lock it (the staff fills ${limit - picks.length} date${limit - picks.length === 1 ? '' : 's'})`}</button></div>
      </div>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className="ftabs">{([['P4', 'Power Four'], ['FBS', 'Group of Five'], ['FCS', 'FCS']] as [Kind, string][]).map(([k, n]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{n}</button>)}</div>
        <div className="filters">
          {kind === 'P4' ? <div className="seg">{(['HOME', 'AWAY', 'NEUTRAL'] as OocVenue[]).map((x) => <button key={x} className={venue === x ? 'on' : ''} onClick={() => setVenue(x)}>{VENUE_NAME[x]}</button>)}</div>
            : <span className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))', alignSelf: 'center' }}>Smaller schools come to you: home games only.</span>}
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="pay">Most money</option><option value="playoff">Best for the playoff</option><option value="win">Easiest win</option></select>
        </div>
        <div className="scroll" style={{ flex: 1 }}>
          <table className="stable">
            <thead><tr><th style={{ textAlign: 'left' }}>School</th><th>Last year</th><th>Win chance</th><th>Money</th><th>Playoff value</th><th /></tr></thead>
            <tbody>{list.map((o) => (
              <tr key={o.opponentId}>
                <td style={{ textAlign: 'left' }}><TeamName save={save} id={o.opponentId} rank={false} />{staffTop.has(o.opponentId) && <span className="pill gold" style={{ marginLeft: '.4rem' }}>Staff likes</span>}</td>
                <td className="dim">{o.lastRank ? `#${o.lastRank}` : o.kind === 'P4' ? 'unranked' : o.kind === 'FCS' ? 'FCS' : 'G5'}</td>
                {/* (9 Oct, the final tester: "0%" on rows that won't play there) */}
                <td className={!o.venues.includes(v) ? 'dim' : (o.wins[v] ?? 0) >= 0.75 ? 'good' : (o.wins[v] ?? 0) < 0.45 ? 'bad' : ''}>{o.venues.includes(v) ? `${Math.round((o.wins[v] ?? 0) * 100)}%` : '–'}</td>
                <td>{o.venues.includes(v) ? <b>{money(o.payouts[v] ?? 0)}</b> : <span className="dim" title={v === 'HOME' ? 'Their pull is too far above yours to come to you' : 'Neutral sites are for established programs of about the same standing'}>won't play {v === 'HOME' ? 'there' : 'neutral'}</span>}</td>
                <td className="gold" title="How much a win helps your playoff case">{stars(o.playoffValue)}</td>
                <td><button className="btn mini wide-btn" disabled={full || !o.venues.includes(v)} onClick={() => add(o)}>Add</button></td>
              </tr>))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
