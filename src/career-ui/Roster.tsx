// The roster: 105 players by position in depth-chart order, each player's ratings, NIL, development and season
// stats. The depth chart: best first unless you move players; the starters play until they tire, then the next men in
// come on (the game's fatigue), so the order of the backups matters too. In retention, each player's risk of entering the portal and why, and his salary to
// raise if you want to keep him.
// (8 Oct, the owner on his phone: "we take up 1/3 of the screen to show budget while the stuff we want to see on the left
// is TIIIINY". On a phone the table takes the screen, the budget is a strip (a tap opens the whole of it), and a player
// opens as a popup from his row, his contract and his raise in it.)
import { injuryOf, SEASON_ENDING } from '../career/injuries';
import { useMemo, useState } from 'react';
import { budgetSummary } from '../career/economy';
import { retentionAssessment } from '../career/retention';
import { retainProgram } from '../career/cpu/rosterAi';
import { ShortRooms } from './ShortRooms';
import { ROSTER_MINIMUM } from '../career/rosterNeeds';
import { programMagnetism, updatePlayerSalary } from '../career/state';
import { orderDepth, setDepthChart } from '../career/simTeams';
import { potentialOf, potentialWord } from '../career/potential';
import { Sheet, askConfirm, usePhoneLayout, useScrollCue } from '../ui/common';
const potOf = (p: CareerPlayer) => potentialOf(p.overall, p.class, p.developmentOutlook);
type SortKey = 'name' | 'pos' | 'yr' | 'ovr' | 'pot' | 'nil' | 'risk';
const YEARS = ['FR', 'SO', 'JR', 'SR'];
import type { CareerPlayer, CareerSave } from '../career/types';
import { lateMoneyHint, money } from './look';
import { AmountRow, Hurt, RatingsGrid, Stars, amountCheck } from './widgets';

const ORDER = ['QB', 'RB', 'FB', 'WR', 'TE', 'OT', 'OG', 'C', 'DT', 'EDGE', 'LB', 'CB', 'S', 'K', 'P', 'LS'];
const STARTERS: Record<string, number> = { QB: 1, RB: 1, FB: 1, WR: 3, TE: 1, OT: 2, OG: 2, C: 1, DT: 2, EDGE: 2, LB: 3, CB: 3, S: 2, K: 1, P: 1, LS: 1 };
// (7 Oct, the desk tester: "Uncertain" next to the stars, with nothing to say what - it is where his NIL value is heading)
const trend = (p: CareerPlayer) => (p.trajectoryMarketPremium >= 1.1 ? ['breaking out', 'good'] : p.trajectoryMarketPremium >= 1.03 ? ['rising', 'good'] : p.trajectoryMarketPremium <= 0.97 ? ['cooling', 'bad'] : ['steady', 'dim']);

export function Roster({ save, commit, openBudget }: { save: CareerSave; commit: (s: CareerSave) => CareerSave; openBudget?: () => void }) {
  const user = save.userTeamId, program = save.programs[user]!;
  const phone = usePhoneLayout();
  const [pos, setPos] = useState('');
  const [view, setView] = useState<'ROSTER' | 'DEPTH'>('ROSTER');
  const [sel, setSel] = useState<string | null>(null);
  // (on a phone the injury report is a chip among the positions until it is opened: it filled the screen over the roster)
  const [injOpen, setInjOpen] = useState(false);
  const posCue = useScrollCue<HTMLDivElement>();
  // (7 Oct, the owner: "should be able to sort by portal risk and every other facet": a header sorts, again reverses)
  const [sortBy, setSortBy] = useState<{ key: SortKey; desc: boolean } | null>(null);
  const retention = save.phase === 'RETENTION';
  const magnetism = programMagnetism(program);
  const players = useMemo(() => program.roster.map((id) => save.players[id]!).filter(Boolean), [save, program]);
  const byPos = useMemo(() => {
    const m: Record<string, CareerPlayer[]> = {};
    for (const p of players) (m[p.position] = m[p.position] || []).push(p);
    for (const k of Object.keys(m)) m[k] = orderDepth(m[k], program.depthChart?.[k]);
    return m;
  }, [players, program.depthChart]);
  const depthPos = pos || 'QB';
  // (6 Oct, the user: the injured go to the bottom of the depth chart by themselves, and back to their place when they
  // are healed, without the user moving anybody. The chart keeps his place; the screen and the game skip him meanwhile.)
  const fullList = byPos[depthPos] ?? [];
  const depthList = fullList.filter((p) => !injuryOf(p)), hurtList = fullList.filter((p) => injuryOf(p));
  const custom = !!program.depthChart?.[depthPos];
  const move = (i: number, d: number) => {
    const healthy = depthList.map((p) => p.id), j = i + d;
    if (j < 0 || j >= healthy.length) return;
    [healthy[i], healthy[j]] = [healthy[j]!, healthy[i]!];
    // (the hurt keep their places in the saved order: the healthy are reordered around them)
    let k = 0; const ids = fullList.map((p) => (injuryOf(p) ? p.id : healthy[k++]!));
    commit(setDepthChart(save, depthPos, ids));
  };
  const injured = players.filter((p) => injuryOf(p)).sort((a, b) => (injuryOf(b)!.weeks - injuryOf(a)!.weeks));
  const roleOf = (p: string, i: number) => {
    const n = STARTERS[p] ?? 1;
    if (i < n) return ['Starter', 'good'];
    if (['QB', 'K', 'P', 'LS', 'FB'].includes(p)) return [i === n ? 'Backup' : 'Depth', 'dim'];
    return i < n * 2 ? ['Rotation', 'gold'] : ['Depth', 'dim'];
  };
  const shown = ORDER.filter((p) => !pos || p === pos).flatMap((p) => (byPos[p] ?? []).map((pl, i) => ({ pl, starter: i < (STARTERS[p] ?? 1) })));
  const player = sel ? save.players[sel] : undefined;
  const stats = player ? save.season.stats?.players[player.id] : undefined;
  const budget = budgetSummary(save, program);
  const risk = (p: CareerPlayer) => retentionAssessment(p, magnetism);
  const sorted = useMemo(() => {
    if (!sortBy) return shown;
    const val = (pl: CareerPlayer): number | string => sortBy.key === 'name' ? pl.name : sortBy.key === 'pos' ? ORDER.indexOf(pl.position) : sortBy.key === 'yr' ? YEARS.indexOf(pl.class)
      : sortBy.key === 'ovr' ? pl.overall : sortBy.key === 'pot' ? potOf(pl) : sortBy.key === 'nil' ? pl.salary : retention ? risk(pl).probability : 0;
    return shown.slice().sort((a, b) => { const x = val(a.pl), y = val(b.pl); const c = typeof x === 'string' ? x.localeCompare(y as string) : (x as number) - (y as number); return (sortBy.desc ? -c : c) || b.pl.overall - a.pl.overall; });
  }, [shown, sortBy, retention]);   // eslint-disable-line react-hooks/exhaustive-deps
  const head = (key: SortKey, label: string, title?: string, left = false, extra?: React.ReactNode) => {
    const on = sortBy?.key === key;
    return <th title={title ?? `Sort by ${label.toLowerCase()} (again to reverse)`} style={{ cursor: 'pointer', userSelect: 'none', ...(left ? { textAlign: 'left' as const } : {}) }}
      onClick={() => setSortBy(on ? { key, desc: !sortBy!.desc } : { key, desc: !['name', 'pos', 'yr'].includes(key) })}>{label}{on ? (sortBy!.desc ? ' ▼' : ' ▲') : ''}{extra}</th>;
  };
  // (8 Oct, round-5 tester: at 844 x 390 the list had room for three players - the Roster/Depth switch and the money, the
  // positions, the injury report and the key each took a row. On a phone they share one row that scrolls - the switch, the
  // positions with the injury report as a chip, the money at its end - and the key is in the table's head)
  const injuredChip = phone && view === 'ROSTER' && injured.length > 0 && (
    <button className={'injchip' + (injOpen ? ' on' : '')} onClick={() => setInjOpen((v) => !v)} aria-expanded={injOpen} title="The injury report">Injured {injured.length}</button>);
  const posChips = (
    <div className="ftabs rosterpos" style={{ flexWrap: 'wrap' }} ref={posCue}>{view === 'ROSTER' && <button className={!pos ? 'on' : ''} onClick={() => setPos('')}>All {players.length}/105</button>}
      {injuredChip}
      {ORDER.map((p) => { const n = byPos[p]?.length ?? 0, short = n < (ROSTER_MINIMUM as Record<string, number>)[p]; return <button key={p} className={pos === p ? 'on' : ''} onClick={() => setPos(p)} style={short ? { color: 'var(--bad)' } : undefined}>{p} {n}</button>; })}</div>);
  const injuryReport = (
    <div className="injuryreport">
      <h3 className="cap">Injury report · {injured.length}{phone && <button className="linkbtn" style={{ float: 'right' }} onClick={() => setInjOpen(false)}>Hide ▴</button>}</h3>
      {injured.map((pl) => { const i = injuryOf(pl)!; return <div key={pl.id} className="kv click" onClick={() => setSel(pl.id)}><span>{pl.position} {pl.name} <span className="dim">({pl.overall})</span></span><span className="bad">{i.weeks >= SEASON_ENDING ? 'out for the season' : `out ${i.weeks} week${i.weeks === 1 ? '' : 's'}`} · {i.kind}</span></div>; })}
    </div>);
  // the player: his page (a column on a desktop, a popup on a phone) and his contract (the budget column's foot, or the popup's)
  const detail = player ? (<>
    <div className="rtop">
      <div><div className="big" style={{ font: '600 1.25rem Inter' }}>{player.name}</div>
        <div className="dim" style={{ fontSize: '.88rem' }}>{player.position} · {player.class} · {player.archetype} · {player.weight} lb</div>
        <div><Stars n={player.recruitingStars} /> <span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }} title="Where his NIL value is heading, by how he is developing">NIL value </span><span className={trend(player)[1]} style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{trend(player)[0]}</span></div></div>
      <div className="ovrpot"><div className="ovr"><b>{player.overall}</b><small>OVR</small></div><div className="ovr pot"><b>{potOf(player)}</b><small>POT</small></div></div>
    </div>
    <div className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))', marginBottom: '.3rem' }}>Potential {potOf(player)}: {player.class === 'SR' ? 'his last year' : `${potentialWord(player.overall, potOf(player))} room to grow`} — where he is on course to be as a senior. Breakthroughs and setbacks move it.</div>
    <RatingsGrid ratings={player.ratings} position={player.position} all />
    {stats && stats.games > 0 && (<>
      <h3 className="cap" style={{ marginTop: '.8rem' }}>{save.year} season · {stats.games} games{stats.snaps ? ` · ${stats.snaps} snaps` : ''}</h3>
      <div className="dim" style={{ fontSize: '.88rem', lineHeight: 1.6 }}>
        {stats.passAttempts > 0 && <div>Passing {stats.completions}/{stats.passAttempts}, {stats.passingYards} yds, {stats.passingTouchdowns} TD, {stats.interceptionsThrown} INT</div>}
        {stats.rushingAttempts > 0 && <div>Rushing {stats.rushingAttempts} for {stats.rushingYards}, {stats.rushingTouchdowns} TD</div>}
        {stats.receptions > 0 && <div>Receiving {stats.receptions} for {stats.receivingYards}, {stats.receivingTouchdowns} TD</div>}
        {(stats.tackles > 0 || stats.sacks > 0 || stats.interceptions > 0) && <div>Defence {stats.tackles} tackles, {stats.sacks} sacks, {stats.interceptions} INT</div>}
        {stats.fieldGoalsAttempted > 0 && <div>Kicking {stats.fieldGoalsMade}/{stats.fieldGoalsAttempted} field goals</div>}
      </div>
    </>)}
  </>) : <div className="dim">Pick a player to see him.</div>;
  const contract = player && (<>
    <h3 className="cap" style={{ marginTop: '1rem' }}>Contract</h3>
    <div className="kv"><span>NIL a year</span><b>{money(player.salary)}</b></div>
    <div className="kv"><span>Market value</span><b>{money(player.marketValue)}</b></div>
    <div className="kv"><span>Asking</span><b>{money(player.requestedSalary)}</b></div>
    {retention && (() => {
      const r = risk(player);
      return (<>
        <div className="kv"><span>Portal risk</span><b className={r.probability >= 0.35 ? 'bad' : r.probability >= 0.15 ? 'gold' : 'good'}>{Math.round(r.probability * 100)}%</b></div>
        <div className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))', margin: '.2rem 0 .5rem' }}>{r.reasons.join(' · ')}</div>
        <PayBox key={player.id} player={player} base={save.retentionBase?.[player.id]} magnetism={magnetism}
          onPay={(v) => { const n = updatePlayerSalary(save, player.id, v); if (n.players[player.id]!.salary === player.salary && v > player.salary) alert('Not enough budget for that raise.'); commit(n); }} />
        <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
          {save.retentionBase?.[player.id] != null && save.retentionBase[player.id] !== player.salary && <button className="btn" style={{ flex: 1, padding: 0 }} onClick={() => commit(updatePlayerSalary(save, player.id, save.retentionBase![player.id]!))}>Back to his old pay ({money(save.retentionBase[player.id]!)})</button>}
        </div>
      </>);
    })()}
  </>);
  return (
    <div className={'hubgrid rostergrid' + (view === 'DEPTH' ? ' depthview' : '') + (phone ? ' onecol' : '')}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className="rosterbar">
          <div className="seg">
            <button className={view === 'ROSTER' ? 'on' : ''} onClick={() => setView('ROSTER')}>Roster</button>
            <button className={view === 'DEPTH' ? 'on' : ''} onClick={() => { setView('DEPTH'); if (!pos) setPos('QB'); }}>{phone ? 'Depth' : 'Depth chart'}</button>
          </div>
          {phone && posChips}
          {/* (on a phone the budget is this strip: what is available - the top bar's figure - and a tap for the rest) */}
          {phone && <button className="budgetstrip" onClick={openBudget} title={`This year's budget: what it is made of (players' NIL ${money(budget.playerPayroll)})`}><span className="dim">Available</span> <b className={budget.available < 0 ? 'bad' : 'good'}>{money(budget.available)}</b> ›</button>}
        </div>
        {!phone && posChips}
        {view === 'DEPTH' ? (
          <div className="scroll" key="depth" style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem', margin: '.2rem 0 .4rem' }}>
              <span className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', flex: 1 }}>{custom ? 'Your order.' : 'Best first (automatic).'} Starters play until they tire; the rotation men come in for them.<span className="rolekey"> The number's colour: <span className="good">starter</span>, <span className="gold">rotation</span>, depth.</span></span>
              {custom && <button className="btn" style={{ minHeight: '2rem', padding: '0 .7rem' }} onClick={() => commit(setDepthChart(save, depthPos, null))}>Best first</button>}
            </div>
            {/* (8 Oct, round-3 tester: at 667 x 375 the table was 266 px in a 242 px column - each ▼ half cut off, and a tap on it
                did nothing - and the arrows were 25 px. On a narrow screen the budget column goes, the role is the number's colour,
                a long name gives way, and the arrows are a finger wide) */}
            <table className="stable roster depth">
              <thead><tr><th>#</th><th style={{ textAlign: 'left' }}>Player</th><th>Yr</th><th>OVR</th><th title="Potential: where he is on course to be as a senior">POT</th><th className="rolecol">Role</th><th /></tr></thead>
              <tbody>{depthList.map((pl, i) => { const [role, cls] = roleOf(depthPos, i); return (
                <tr key={pl.id} className={'click' + (sel === pl.id ? ' me' : '')} onClick={() => setSel(pl.id)}>
                  <td className={cls} title={role}>{i + 1}</td><td className="nm" style={{ textAlign: 'left' }}>{pl.name}<Hurt p={pl} /></td><td>{pl.class}</td><td><b>{pl.overall}</b></td><td className="potcell">{potOf(pl)}</td><td className={cls + ' rolecol'}>{role}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn mini depthmove" disabled={i === 0} onClick={(e) => { e.stopPropagation(); move(i, -1); }} aria-label="Move up">▲</button>
                    <button className="btn mini depthmove" disabled={i === depthList.length - 1} onClick={(e) => { e.stopPropagation(); move(i, 1); }} aria-label="Move down">▼</button>
                  </td>
                </tr>); })}</tbody>
            </table>
            {hurtList.length > 0 && (<>
              <h3 className="cap" style={{ marginTop: '.7rem' }}>Injured · back in his place when healed</h3>
              <table className="stable roster"><tbody>{hurtList.map((pl) => { const i = injuryOf(pl)!; return (
                <tr key={pl.id} className={'click dim' + (sel === pl.id ? ' me' : '')} onClick={() => setSel(pl.id)}>
                  <td style={{ textAlign: 'left' }}>{pl.name}<Hurt p={pl} /></td><td>{pl.class}</td><td><b>{pl.overall}</b></td><td style={{ textAlign: 'left' }}>{i.kind}</td>
                </tr>); })}</tbody></table>
            </>)}
            {!fullList.length && <div className="dim" style={{ padding: '.6rem' }}>Nobody at this position.</div>}
          </div>
        ) : <div className="scroll" key="roster" style={{ flex: 1 }}>
          {!pos && <ShortRooms save={save} />}
          {injured.length > 0 && (phone ? injOpen : !pos) && injuryReport}
          {retention && (<div className="retainbar">
            <div className="retaintext"><b>Retention</b> <span className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))' }}>· raises {money(program.roster.reduce((t, id) => t + Math.max(0, (save.players[id]?.salary ?? 0) - (save.retentionBase?.[id] ?? save.players[id]?.salary ?? 0)), 0))} · {money(budget.available)} available, and the pay of every player who leaves comes back to it when retention is done. Staff's raises fills it in the staff's way (the players it wants to keep, paid what they ask, best first, as far as the money goes); change anything after.</span></div>
            {/* (9 Oct, the final tester: "Available $135K" read as keeping no one - the leavers' pay comes back, and it says so) */}
            {/* (8 Oct, round-2 tester: two different things were called "Auto manage" - the Recruiting/Practice switch and this
                one-time fill-in of the raises) */}
            <button className="btn primary" onClick={() => commit(retainProgram(save, save.userTeamId))}>Staff's raises</button>
            {save.retentionBase && <button className="btn" onClick={() => { let n = save; for (const [id, v] of Object.entries(save.retentionBase!)) if (n.players[id] && n.players[id]!.salary !== v) n = updatePlayerSalary(n, id, v); commit(n); }}>Reset</button>}
          </div>)}
          {/* (7 Oct, the desk tester: the green dot had no key) */}
          {(!phone || sortBy) && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', margin: '-.2rem 0 .3rem' }}>{!phone && <><span className="starter" />starter · </>}{sortBy ? <>sorted by the column marked ▲▼ · <button className="linkbtn" onClick={() => setSortBy(null)}>back to depth order</button></> : 'tap a column to sort'}</div>}
          <table className={'stable roster' + (retention ? ' retaining' : '')}>
            <thead><tr>{head('name', 'Player', undefined, true, phone && <span className="thkey"><span className="starter" />starter</span>)}{head('pos', 'Pos')}{head('yr', 'Yr')}{head('ovr', 'OVR')}{head('pot', 'POT', 'Potential: where he is on course to be as a senior (click to sort)')}{head('nil', 'NIL')}{retention && head('risk', 'Risk', 'Portal risk: the chance he leaves (click to sort)')}</tr></thead>
            <tbody>{sorted.map(({ pl, starter }) => {
              const r = retention ? risk(pl) : null;
              return (
                <tr key={pl.id} className={'click' + (sel === pl.id ? ' me' : '')} onClick={() => setSel(pl.id)}>
                  <td style={{ textAlign: 'left' }}>{starter && <span className="starter" title="Starter" />}{pl.name}<Hurt p={pl} /></td><td>{pl.position}</td><td>{pl.class}</td><td><b>{pl.overall}</b></td><td className="potcell">{potOf(pl)}</td><td>{money(pl.salary)}</td>
                  {r && <td className={r.probability >= 0.35 ? 'bad' : r.probability >= 0.15 ? 'gold' : 'good'}>{Math.round(r.probability * 100)}%</td>}
                </tr>);
            })}</tbody>
          </table>
          {phone && !sortBy && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', margin: '.4rem 0 .2rem' }}>Tap a column's name to sort by it, a player to see him.</div>}
        </div>}
      </div>
      {/* (9 Oct, the final tester: in retention the raise was under the ratings on a phone - the contract first there) */}
      {phone ? (player && <Sheet title={<>{player.name} <span className="dim">{player.position}</span></>} onClose={() => setSel(null)}>{retention ? <>{contract}{detail}</> : <>{detail}{contract}</>}</Sheet>) : (<>
        <div className="panel scroll">{detail}</div>
        <div className="panel scroll">
          <h3 className="cap">Budget</h3>
          <div className="kv"><span>This year</span><b>{money(budget.annualBudget)}</b></div>
          <div className="kv"><span>Players' NIL</span><b>{money(budget.playerPayroll)}</b></div>
          <div className="kv"><span>Coaches</span><b>{money(budget.coachPayroll)}</b></div>
          <div className="kv"><span>Offers out</span><b>{money(budget.reserved)}</b></div>
          <div className="kv"><span>Available</span><b className={budget.available < 0 ? 'bad' : 'good'}>{money(budget.available)}</b></div>
          {lateMoneyHint(save, budget.available) && <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))' }}>{lateMoneyHint(save, budget.available)}</div>}
          {contract}
        </div>
      </>)}
    </div>
  );
}


/** A retention offer: any amount (his ask and multiples of it as quick picks), with the portal risk it would leave. */
function PayBox({ player, base, magnetism, onPay }: { player: CareerPlayer; base?: number; magnetism: number; onPay: (v: number) => void }) {
  const [amount, setAmount] = useState(Math.max(player.salary, player.requestedSalary));
  const risk = retentionAssessment({ ...player, salary: amount }, magnetism).probability;
  const pay = Math.round(amount / 5000) * 5000, check = amountCheck(pay, player.requestedSalary, 1);
  return (
    <div className="offerbox" style={{ marginBottom: '.4rem' }}>
      <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>NIL a year · he asks {money(player.requestedSalary)}{base != null ? ` · was ${money(base)}` : ''}</div>
      <AmountRow amount={amount} setAmount={setAmount} />
      <div className="seg" style={{ flexWrap: 'wrap' }}>{[1, 1.25, 1.5, 2].map((m) => <button key={m} className={Math.abs(amount - player.requestedSalary * m) < 5000 ? 'on' : ''} onClick={() => setAmount(Math.round(player.requestedSalary * m / 5000) * 5000)}>{m === 1 ? 'His ask' : `${m}x`}</button>)}</div>
      <div className="kv"><span>Portal risk at that</span><b className={risk >= 0.35 ? 'bad' : risk >= 0.15 ? 'gold' : 'good'}>{Math.round(risk * 100)}%</b></div>
      {(check.block || check.warn) && <div className={check.block ? 'bad' : 'gold'} style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>{check.block ?? check.warn}</div>}
      <button className="btn primary" disabled={!!check.block} onClick={async () => { if (check.warn && !await askConfirm(`Pay ${player.name} ${money(pay)}? ${check.warn}`)) return; onPay(pay); }}>Pay {money(pay)}</button>
    </div>
  );
}
