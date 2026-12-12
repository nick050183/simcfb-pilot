// Recruiting: the national class (about 1,800 high-school prospects a year) and, in the portal phase, the transfer
// portal. Your board holds 35 targets; an offer reserves NIL out of this year's budget; recruits commit and can
// decommit; signing day is final. The class rankings show where your class stands.
import { useEffect, useMemo, useRef, useState } from 'react';
import { makeOffer, recruitOfferCap } from '../career/state';
import { MAX_RECRUITING_TARGETS, rejectRecruitCommitment, recruitingNeeds, targetRecruit, untargetRecruit, withdrawRecruitOffer } from '../career/recruiting';
import { recruitingClassRankings } from '../career/recruitingRankings';
import { budgetSummary, releaseOffer } from '../career/economy';
import { retentionKeep, staffStopped, startOverRecruiting } from '../career/cpu/rosterAi';
import { StaffStopped } from './ShortRooms';
import { currentPlan } from '../career/weekly';
import { portalBoard, portalRounds, portalStars } from '../career/portal';
import { distanceMiles } from '../career/affinity';
import { HIGH_SCHOOL_BY_ID } from '../career/data/highSchools';
import { newsKey, unreadActionNews } from '../career/news';
import type { CareerSave, Recruit } from '../career/types';
import { Crest, Sheet, askConfirm, usePhoneLayout, useScrollCue } from '../ui/common';
import { potentialOf, potentialWord } from '../career/potential';
import { TeamLink, lateMoneyHint, lookOf, money } from './look';
import { OfferBox, RatingsGrid, Stars } from './widgets';
import { Tip } from '../ui/Tip';
import { RoomRow } from './RoomRow';

type Sort = 'FIT' | 'AFFINITY' | 'OVERALL' | 'POTENTIAL' | 'STARS' | 'DISTANCE';
const SORTS: [Sort, string][] = [['FIT', 'Best chance'], ['AFFINITY', 'Likes you most'], ['OVERALL', 'Best right now'], ['POTENTIAL', 'Highest potential'], ['STARS', 'Stars'], ['DISTANCE', 'Closest']];
// (a recruit arrives a freshman: his potential is his growth over four years)
const potOf = (r: { overall: number; initialDevelopmentOutlook: number }) => potentialOf(r.overall, 'FR', r.initialDevelopmentOutlook);
type Mode = 'NEWS' | 'ALL' | 'TARGETED' | 'OFFERED' | 'COMMITTED' | 'PORTAL' | 'CLASSES';
const NEWS_MARK: Record<string, [string, string]> = { commit: ['Committed', 'green'], signed: ['Signed', 'green'], 'portal-in': ['Transfer in', 'green'], lost: ['Lost', 'red'], decommit: ['Decommit', 'red'], 'portal-out': ['Portal', 'red'], 'portal-gone': ['Lost', 'red'], 'transfer-landed': ['Landed', ''], national: ['National', ''], outbid: ['Outbid', 'red'], raised: ['Raised', 'green'], 'let-go': ['Let go', ''], injury: ['Injury', 'red'], heisman: ['Heisman', 'gold'], staff: ['Staff', ''] };
const POSITIONS = ['QB', 'RB', 'FB', 'WR', 'TE', 'OT', 'OG', 'C', 'DT', 'EDGE', 'LB', 'CB', 'S', 'K', 'P', 'LS'];
const RADII: [number, string][] = [[0, 'Nation'], [1000, '1,000 mi'], [600, '600 mi'], [300, '300 mi'], [150, '150 mi']];

export function Recruiting({ save, commit }: { save: CareerSave; commit: (s: CareerSave) => CareerSave }) {
  const user = save.userTeamId, me = save.programs[user]!;
  // (8 Oct, round-5 tester: outbid and lost recruits were news nobody was pointed to - the Recruiting tab's badge and
  // Home's line say so, and the tab opens on the News while there is some; opening it marks it read)
  const [mode, setMode] = useState<Mode>(() => (unreadActionNews(save).length ? 'NEWS' : save.phase === 'PORTAL' ? 'PORTAL' : 'ALL'));
  const topNews = save.news?.[0], topKey = topNews ? newsKey(topNews) : undefined;
  useEffect(() => { if (mode === 'NEWS' && topKey && save.newsSeen !== topKey) commit({ ...save, newsSeen: topKey }); }, [mode, topKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [pos, setPos] = useState('');
  const [stars, setStars] = useState(0);
  const [radius, setRadius] = useState(0);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('FIT');
  const [limit, setLimit] = useState(60);
  const [sel, setSel] = useState<string | null>(null);
  const [newsMine, setNewsMine] = useState(true);
  const [err, setErr] = useState('');
  // (8 Oct, the owner on his phone: on a phone the list is the screen; a prospect opens as a popup, the class and the money behind a button)
  const phone = usePhoneLayout();
  const [classOpen, setClassOpen] = useState(false);
  // (8 Oct, round-5 tester: at 844 x 390 three prospects showed - the tabs, the filters and the key each took a row. On a
  // phone the filters and the key are a popup from a button in the tabs' row, which says how many filters are on)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const tabsCue = useScrollCue<HTMLDivElement>(), filtersCue = useScrollCue<HTMLDivElement>();
  // (8 Oct, round-4 tester, keyboard only: his board and offer buttons were 57 Tabs after the list. Picked with Enter, the
  // focus goes to them; Esc there goes back to his row)
  const detail = useRef<HTMLDivElement>(null), listRef = useRef<HTMLDivElement>(null);
  const choose = (id: string, e: { detail: number }) => {
    setSel(id);
    if (e.detail === 0) requestAnimationFrame(() => { const d = detail.current; (d?.querySelector<HTMLElement>('.pacts > button:not(:disabled)') ?? d?.querySelector<HTMLElement>('.pacts .btn.primary:not(:disabled)') ?? d?.querySelector<HTMLElement>('button:not(:disabled)'))?.focus(); });
  };
  const act = (fn: () => CareerSave) => { try { setErr(''); commit(fn()); } catch (e) { setErr(String((e as Error).message || e)); } };
  // (what the user does himself is his: Auto manage never changes it - save.myPicks, cpu/rosterAi.ts)
  const pick = (s: CareerSave, id: string, v: 'keep' | 'skip'): CareerSave => ({ ...s, myPicks: { ...(s.myPicks ?? {}), [id]: v } });
  const offerFor = (id: string, kind: 'RECRUIT' | 'PORTAL') => save.offers.find((o) => o.teamId === user && o.targetId === id && o.kind === kind && o.status === 'ACTIVE') ?? null;
  const targeted = (r: Recruit) => (r.targetedTeamIds ?? []).includes(user);
  const targetCount = save.recruits.filter((r) => r.signingStatus !== 'SIGNED' && targeted(r)).length;
  const budget = budgetSummary(save, me);
  // (9 Oct, the owner's Florida in week 7: Auto manage on and nobody offered. In the season the staff keeps some of next
  // year's room back for the raises at retention and counts half of every open offer - cpu/rosterAi.ts staffRecruitingMoney)
  const keep = retentionKeep(save, user);
  const stopsStaff = (id: string) => (amt: number) => { if (!save.staffRecruits || staffStopped(save)) return false; try { return !!staffStopped(makeOffer(save, 'RECRUIT', id, amt)); } catch { return false; } };
  const classes = useMemo(() => recruitingClassRankings(save), [save]);
  const myClass = classes.find((c) => c.teamId === user);
  const dist = (r: Recruit) => distanceMiles(me.location.latitude, me.location.longitude, r.homeLat, r.homeLon);
  const interestOf = (r: Recruit) => r.interest.find((i) => i.teamId === user)?.probability ?? null;
  const likes = (r: Recruit) => r.nativeAffinityByTeam[user] ?? 0;
  // (8 Oct, round-2 tester: the rows said only "likes you 35 · 44%" - no money, nobody leading. The race's money: yours,
  // and the leader's - or, when you lead, the nearest rival's)
  const race = (r: Recruit) => {
    const mine = offerFor(r.id, 'RECRUIT')?.amount ?? null, lead = r.interest[0];
    const other = lead && lead.teamId !== user ? lead : r.interest.find((x) => x.teamId !== user && x.nilOffer > 0);
    return { mine, ahead: lead?.teamId === user, other: other && other.nilOffer > 0 ? other : null };
  };
  const rivalMoney = (r: Recruit) => { const top = r.interest.filter((x) => x.teamId !== user).sort((a, b) => b.nilOffer - a.nilOffer)[0]; return top && top.nilOffer > 0 ? { amount: top.nilOffer, school: lookOf(save, top.teamId).school } : null; };

  const list = useMemo(() => {
    if (mode === 'PORTAL' || mode === 'CLASSES' || mode === 'NEWS') return [];
    const term = q.trim().toLowerCase();
    return save.recruits.filter((r) => {
      if (mode !== 'COMMITTED' && r.signingStatus === 'SIGNED') return false;   // (signed players: on Your class, not on the market)
      if (mode === 'TARGETED' && !targeted(r)) return false;
      if (mode === 'OFFERED' && !offerFor(r.id, 'RECRUIT')) return false;
      if (mode === 'COMMITTED' && (r.signedTeamId ?? r.committedTeamId) !== user) return false;
      if (pos && r.position !== pos) return false;
      if (stars && r.stars !== stars) return false;
      if (radius && dist(r) > radius) return false;
      if (term && !`${r.name} ${r.position} ${r.homeCity} ${r.homeState}`.toLowerCase().includes(term)) return false;
      return true;
    }).map((r) => ({ r, d: dist(r) })).sort(({ r: a, d: da }, { r: b, d: db }) =>
      sort === 'AFFINITY' ? likes(b) - likes(a) || b.overall - a.overall
        : sort === 'OVERALL' ? b.overall - a.overall || b.stars - a.stars
          : sort === 'POTENTIAL' ? potOf(b) - potOf(a) || b.overall - a.overall
          : sort === 'STARS' ? b.stars - a.stars || b.overall - a.overall
            : sort === 'DISTANCE' ? da - db || b.overall - a.overall
              : (interestOf(b) ?? likes(b) / 100) - (interestOf(a) ?? likes(a) / 100) || b.overall - a.overall).map((x) => x.r);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save, mode, pos, stars, radius, q, sort]);
  const portal = useMemo(() => save.portal.map((p) => ({ entry: p, player: save.players[p.playerId]! })).filter((x) => x.player && (!pos || x.player.position === pos) && (!stars || portalStars(x.player.overall) === stars)).sort((a, b) => b.player.overall - a.player.overall), [save, pos, stars]);

  const news = useMemo(() => (save.news ?? []).filter((n) => !newsMine || n.mine), [save.news, newsMine]);
  // (what Show more counts: the news, the portal or the prospects - it counted the prospects on the news, and the news stopped at 200)
  const count = mode === 'NEWS' ? news.length : mode === 'PORTAL' ? portal.length : list.length;
  const filtering = mode !== 'CLASSES' && mode !== 'NEWS';
  const filtersOn = [q.trim(), pos, stars, mode !== 'PORTAL' && radius, mode !== 'PORTAL' && sort !== 'FIT'].filter(Boolean).length;
  const filterRow = (
    <div className={'filters' + (phone ? ' sheetfilters' : ' compact')} ref={phone ? undefined : filtersCue}>
      <input placeholder="Name or town" value={q} onChange={(e) => setQ(e.target.value)} />
      <select value={pos} onChange={(e) => setPos(e.target.value)}><option value="">All positions</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
      {<select value={stars} onChange={(e) => setStars(+e.target.value)} title={mode === 'PORTAL' ? 'Transfer stars: what he is now' : 'Stars'}><option value={0}>All stars</option>{[5, 4, 3, 2].map((s) => <option key={s} value={s}>{s}★</option>)}</select>}
      {mode !== 'PORTAL' && <select value={radius} onChange={(e) => setRadius(+e.target.value)}>{RADII.map(([r, n]) => <option key={r} value={r}>{n}</option>)}</select>}
      {mode !== 'PORTAL' && <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} title="Sort">{SORTS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>}
    </div>);
  const legend = (<>
    {/* (8 Oct, round-4 tester: "75·90", "likes you 73 · 86%" - bare numbers) */}
    {mode !== 'CLASSES' && mode !== 'NEWS' && mode !== 'PORTAL' && <div className="listlegend" title="Stars and rating now · potential (where he is on course to be as a senior). Likes you: how much he likes your school, 0-100. The % is his chance of picking you as it stands. ▲ your offer leads, ▼ another school's does.">now·potential · likes you (0-100) · % his chance of picking you · ▲ you lead ▼ you trail</div>}
    {mode === 'PORTAL' && <div className="listlegend" title="Stars and rating now: what he is today. ▲ he leans to you, ▼ another school leads.">★ and rating now · ▲ he leans to you ▼ another school leads</div>}
  </>);
  const recruit = sel ? save.recruits.find((r) => r.id === sel) : undefined;
  const portalSel = sel ? portal.find((x) => x.entry.playerId === sel) : undefined;
  // (7 Oct, the phone tester: a prospect's board and offer buttons were at the foot of the right column, ~450 px of
  // scrolling under Auto manage. They go with him now, right under his name)
  const actErr = err ? <div className="bad" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{err}</div> : null;
  const recruitActs = recruit && (recruit.signingStatus === 'SIGNED'
    ? <div className="pacts">{actErr}<div className="dim">Signed with {save.programs[recruit.signedTeamId!]!.sourceSchool}. Signing is final.</div></div>
    : (<div className="pacts">{actErr}
      {!targeted(recruit) && !offerFor(recruit.id, 'RECRUIT') ? <button className="btn" disabled={targetCount >= MAX_RECRUITING_TARGETS} onClick={() => act(() => pick(targetRecruit(save, user, recruit.id), recruit.id, 'keep'))}>Add to your board</button>
        : !offerFor(recruit.id, 'RECRUIT') && <button className="btn" onClick={() => act(() => pick(untargetRecruit(save, user, recruit.id), recruit.id, 'skip'))}>Remove from your board</button>}
      {/* (8 Oct, round-4 tester: which money an offer spends was nowhere near the offer) */}
      <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))' }}>{recruit.committedTeamId === user ? 'Committed to you: his NIL is set aside' : 'Free until he commits; then his NIL comes'} out of <b style={{ color: 'var(--txt)' }}>next year's room</b> ({money(budget.nextYear)} left){recruit.committedTeamId === user ? '' : '. He can commit to you only when it fits'}.</div>
      <OfferBox ask={recruit.askingSalary} active={offerFor(recruit.id, 'RECRUIT')?.amount ?? null} rival={rivalMoney(recruit)}
        cap={{ amount: recruitOfferCap(save, recruit.id), why: "next year's room, or three times his ask, whichever is more" }} stopsStaff={stopsStaff(recruit.id)}
        onOffer={(amt) => act(() => pick(makeOffer(save, 'RECRUIT', recruit.id, amt), recruit.id, 'keep'))}
        onWithdraw={async () => { const o = offerFor(recruit.id, 'RECRUIT'); if (!o) return;
          // (10 Oct, overnight testers: Withdraw on a recruit who had committed to you lost him at one click, next to Release)
          if (recruit.committedTeamId === user && !await askConfirm(`Withdraw your offer to ${recruit.name}? He has committed to you, and without an offer he cannot sign with you.`)) return;
          act(() => pick(withdrawRecruitOffer(save, o.id), recruit.id, 'skip')); }} />
      {recruit.committedTeamId === user && <button className="btn" onClick={async () => { if (await askConfirm(`Release ${recruit.name}'s commitment? He will not come back.`)) act(() => rejectRecruitCommitment(save, user, recruit.id)); }}>Release his commitment</button>}
    </div>));
  const portalActs = portalSel && (<div className="pacts">{actErr}
    <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))' }}>Free while it stands; his NIL comes out of <b style={{ color: 'var(--txt)' }}>this year's available money</b> ({money(budget.available)}) when he picks you.</div>
    <OfferBox ask={portalSel.entry.askingSalary} active={offerFor(portalSel.player.id, 'PORTAL')?.amount ?? null} disabled={save.phase !== 'PORTAL'}
      rival={(() => { const top = portalBoard(save, portalSel.entry).filter((x) => x.offer.teamId !== user).sort((a, b) => b.offer.amount - a.offer.amount)[0]; return top ? { amount: top.offer.amount, school: lookOf(save, top.offer.teamId).school } : null; })()}
      onOffer={(amt) => act(() => pick(makeOffer(save, 'PORTAL', portalSel.player.id, amt), portalSel.player.id, 'keep'))}
      onWithdraw={() => { const o = offerFor(portalSel.player.id, 'PORTAL'); if (o) act(() => pick(releaseOffer(save, o.id, 'WITHDRAWN'), portalSel.player.id, 'skip')); }} />
  </div>);
  return (
    <div className={'hubgrid recgrid' + (phone ? ' onecol' : '')}>
      <Tip id="recruiting" title="Recruiting" help="recruiting">
        <li>Put high-school prospects on your <b>board</b> and make <b>NIL offers</b>. The money comes out of next year's budget when a recruit commits.</li>
        <li>Other schools bid too. Watch the <b>News</b> for being outbid, and raise.</li>
        <li><b>Auto manage</b> lets the staff do it. It never changes your own picks.</li>
        <li>In the offseason the <b>transfer portal</b> opens: players from other schools, and you bid NIL money for them.</li>
      </Tip>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <StaffStopped save={save} short={phone} />
        <div className={phone ? 'ftabrow' : 'contents'}>
        <div className="ftabs rectabs" ref={tabsCue}>
          {/* (8 Oct, round-4 tester: the row was cut at "Class ra" on a desktop - "Rankings", and on a wide screen it wraps) */}
          {([['NEWS', `News${(save.news ?? []).filter((n) => n.mine).length ? ` ${(save.news ?? []).filter((n) => n.mine && n.year === save.year).length}` : ''}`], ['ALL', 'Prospects'], ['TARGETED', `Board ${targetCount}/${MAX_RECRUITING_TARGETS}`], ['OFFERED', 'Offered'], ['COMMITTED', 'Your class'], ...(save.phase === 'PORTAL' ? [['PORTAL', `Portal ${save.portal.length}`]] : []), ['CLASSES', 'Rankings']] as [Mode, string][]).map(([k, n]) =>
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => { setMode(k); setLimit(60); }}>{n}</button>)}
        </div>
        {phone && filtering && <button className={'filterbtn' + (filtersOn ? ' on' : '')} onClick={() => setFiltersOpen(true)} title="Search, filters, sort, and what the numbers mean">Filter{filtersOn ? ` · ${filtersOn}` : ''} ▾</button>}
        {phone && <button className="budgetstrip" onClick={() => setClassOpen(true)} title="Auto manage, your class, the money and the needs">Auto <span className={save.staffRecruits ? 'good' : 'dim'}>{save.staffRecruits ? 'on' : 'off'}</span> · room <b className={budget.nextYear < 0 ? 'bad' : ''}>{money(budget.nextYear)}</b> ›</button>}
        </div>
        {phone && filtering && filtersOpen && <Sheet title={mode === 'PORTAL' ? 'Find transfers' : 'Find prospects'} onClose={() => setFiltersOpen(false)}>
          {filterRow}
          <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', lineHeight: 1.45, margin: '.5rem 0' }}>{mode === 'PORTAL'
            ? <>On each row: his stars and rating now. <b className="good">▲</b> he leans to you, <b className="bad">▼</b> another school leads, with the money each has offered.</>
            : <>On each row: his stars, his rating now · his potential (where he is on course to be as a senior), how much he likes your school (0-100) and, in green, his chance of picking you as it stands. <b className="good">▲</b> your offer leads, <b className="bad">▼</b> another school's does.</>}</div>
          <button className="btn primary wide" onClick={() => setFiltersOpen(false)}>Show {count} {mode === 'PORTAL' ? 'transfer' : 'player'}{count === 1 ? '' : 's'}</button>
        </Sheet>}
        {mode === 'NEWS' && <div className="seg" style={{ marginBottom: '.5rem' }}><button className={newsMine ? 'on' : ''} onClick={() => { setNewsMine(true); setLimit(60); }}>Your program</button><button className={!newsMine ? 'on' : ''} onClick={() => { setNewsMine(false); setLimit(60); }}>Everything</button></div>}
        {filtering && !phone && filterRow}
        {!phone && legend}
        <div className="scroll list" style={{ flex: 1 }} ref={listRef}>
          {mode === 'NEWS' ? (() => {
            const items = news;
            if (!items.length) return <div className="dim" style={{ padding: '.6rem' }}>Nothing yet. Commitments, decommitments, signings and the transfer portal show up here as they happen.</div>;
            return items.slice(0, limit).map((n) => { const [mark, cls] = NEWS_MARK[n.kind] ?? ['', '']; const r = n.playerId ? save.recruits.find((x) => x.id === n.playerId) : undefined; return (
              <button key={n.id} className="it newsrow" onClick={(e) => { if (r) choose(r.id, e); }}>
                <span className="dim when">{n.year} · {n.when}</span>
                <span className={'pill ' + cls}>{mark}</span>
                <span className="txt">{n.text}</span>
              </button>); });
          })() : mode === 'CLASSES' ? (
            <table className="stable">
              <thead><tr><th>#</th><th style={{ textAlign: 'left' }}>Program</th><th>Commits</th><th>5★/4★</th><th>Avg ★</th><th>Avg OVR</th></tr></thead>
              <tbody>{!classes.some((c) => c.commits > 0) && <tr><td colSpan={6} className="dim" style={{ textAlign: 'left', padding: '.6rem' }}>No commits yet anywhere: the rankings fill in as prospects commit.</td></tr>}
                {classes.filter((c) => c.commits > 0).slice(0, 40).map((c) => <tr key={c.teamId} className={c.teamId === user ? 'me' : ''}><td>{c.rank}</td><td style={{ textAlign: 'left' }}><TeamLink save={save} id={c.teamId} /></td><td>{c.commits}</td><td>{c.fiveStars}/{c.fourStars}</td><td>{c.averageStars.toFixed(2)}</td><td>{Math.round(c.averageQuality)}</td></tr>)}</tbody>
            </table>
          ) : mode === 'PORTAL' ? portal.slice(0, limit).map(({ entry, player }) => (
            <button key={player.id} className={'it' + (sel === player.id ? ' on' : '')} onClick={(e) => choose(player.id, e)}>
              <div style={{ flex: 1, minWidth: 0 }}><b>{player.name}</b><small>{player.position} · {player.class} · from {lookOf(save, entry.previousTeamId).school}</small></div>
              {/* (8 Oct, round-3 tester: the portal's rows said only "Outbid" or "3 offers" - the money race, as on the high-school rows:
                  yours, and his favourite's - or, when you lead, the nearest rival's) */}
              <div style={{ textAlign: 'right' }}><Stars n={portalStars(player.overall)} /> <b>{player.overall}</b>{(() => {
                const b = portalBoard(save, entry), mine = offerFor(player.id, 'PORTAL'), ahead = b[0]?.offer.teamId === user, other = b.find((x) => x.offer.teamId !== user);
                if (!mine && !other) return <small>asks {money(entry.askingSalary)}</small>;
                return (<small className="racemoney" title={mine ? (ahead ? 'He leans to you' : 'Another school leads') : 'His favourite and its offer'}>
                  {mine && <span className={ahead ? 'good' : 'bad'}>you {money(mine.amount)} {ahead ? '▲' : '▼'}</span>}{mine && other && ' · '}{other && <>{lookOf(save, other.offer.teamId).abbr} {money(other.offer.amount)}</>}{!mine && b.length > 1 ? ` · ${b.length} offers` : ''}</small>);
              })()}</div>
            </button>
          )) : list.slice(0, limit).map((r) => {
            const commitTo = r.signedTeamId ?? r.committedTeamId, i = interestOf(r);
            return (
              <button key={r.id} className={'it' + (sel === r.id ? ' on' : '')} onClick={(e) => choose(r.id, e)}>
                <div style={{ flex: 1, minWidth: 0 }}><b>{r.name}</b>{r.archetype?.startsWith('Generational') && <span className="pill gold" style={{ marginLeft: '.35rem', fontSize: 'max(.68rem, var(--fs-min))' }} title="A once-in-a-generation prospect: he can become a 97-99">Generational</span>}<small>{r.position} · {r.homeCity}, {r.homeState} · {Math.round(dist(r))} mi</small></div>
                <div style={{ textAlign: 'right' }}>
                  <Stars n={r.stars} /> <span className="ovrpill" title="Overall now · potential">{r.overall}<i>·</i>{potOf(r)}</span>
                  <small>{commitTo ? <span className={commitTo === user ? 'good' : 'dim'}>{r.signingStatus === 'SIGNED' ? 'Signed' : 'Committed'} · {lookOf(save, commitTo).abbr}</span> : <>likes you {Math.round(likes(r))}{i != null && <span className="good"> · {Math.round(i * 100)}%</span>}</>}</small>
                  {!commitTo && (() => { const x = race(r); if (x.mine == null && !x.other) return null; return (
                    <small className="racemoney" title={x.mine != null ? (x.ahead ? 'He leans to you' : 'Another school leads') : 'The leader and his offer'}>
                      {x.mine != null && <span className={x.ahead ? 'good' : 'bad'}>you {money(x.mine)} {x.ahead ? '▲' : '▼'}</span>}{x.mine != null && x.other && ' · '}{x.other && <>{lookOf(save, x.other.teamId).abbr} {money(x.other.nilOffer)}</>}</small>); })()}
                </div>
              </button>);
          })}
          {mode !== 'CLASSES' && count > limit && <button className="btn wide" onClick={() => setLimit((l) => l + 60)}>Show more ({count - limit})</button>}
          {mode !== 'CLASSES' && mode !== 'NEWS' && !count && <div className="dim" style={{ padding: '.6rem' }}>{q || pos || stars || radius ? 'Nobody matches.' : mode === 'COMMITTED' ? 'No commits yet.' : mode === 'OFFERED' ? 'You have no offers out.' : mode === 'TARGETED' ? 'Your board is empty: add prospects from the list.' : mode === 'PORTAL' ? 'Nobody in the portal.' : 'Nobody matches.'}</div>}
        </div>
      </div>

      {(() => { const body = (<>
        {recruit ? (<>
          <div className="rtop">
            <div><div className="big" style={{ font: '600 1.25rem Inter' }}>{recruit.name}</div>
              <div className="dim" style={{ fontSize: '.88rem' }}>{recruit.position}{recruit.archetype && !recruit.archetype.startsWith(recruit.position + ' ') ? ` · ${recruit.archetype}` : ''} · {recruit.weight} lb</div>
              <div><Stars n={recruit.stars} /> <span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{recruit.personality.toLowerCase()}</span></div></div>
            <div className="ovrpot"><div className="ovr"><b>{recruit.overall}</b><small>OVR</small></div><div className="ovr pot"><b>{potOf(recruit)}</b><small>POT</small></div></div>
          </div>
          {recruitActs}
          <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', margin: '.5rem 0' }}>{HIGH_SCHOOL_BY_ID.get(recruit.highSchoolId)?.name ?? 'High school'} · {recruit.homeCity}, {recruit.homeState} · {Math.round(dist(recruit))} miles away</div>
          <div className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))', marginBottom: '.3rem' }}>Potential {potOf(recruit)}: {potentialWord(recruit.overall, potOf(recruit))} room to grow — where he is on course to be as a senior, with normal coaching.</div>
          <RatingsGrid ratings={recruit.ratings} position={recruit.position} />
          {recruit.interest.length > 0 && <>
            <h3 className="cap" style={{ marginTop: '.8rem' }}>Where he's leaning</h3>
            <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', marginBottom: '.2rem' }}>Among the schools recruiting him{recruit.interest.length === 1 ? ' (only one so far)' : ''}, and the NIL each has offered (he asks {money(recruit.askingSalary)}). Money counts with no ceiling: twice his ask is worth about a big brand, ten times wins him almost anywhere.</div>
            {recruit.interest.slice().sort((a, b) => b.probability - a.probability).slice(0, 6).map((x) => <RaceRow key={x.teamId} save={save} t={x.teamId} p={x.probability} me={x.teamId === user} amount={x.nilOffer || undefined} ask={recruit.askingSalary} pct />)}
          </>}
          <h3 className="cap" style={{ marginTop: '.8rem' }}>Schools he likes</h3>
          {(() => {
            const top = Object.entries(recruit.nativeAffinityByTeam).sort((a, b) => b[1] - a[1]);
            const rows = top.slice(0, 5), mine = top.findIndex(([t]) => t === user);
            return <>{rows.map(([t, v]) => <RaceRow key={t} save={save} t={t} p={v / 100} me={t === user} />)}
              {mine >= 5 && <RaceRow save={save} t={user} p={(recruit.nativeAffinityByTeam[user] ?? 0) / 100} me rank={mine + 1} />}</>;
          })()}
          {/* (9 Oct, the owner: a $2.96M offer, twice his ask, did not fit $2.00M of room - and nothing said his ask would) */}
          {recruit.waitingOn === user && (() => { const amt = offerFor(recruit.id, 'RECRUIT')?.amount ?? recruit.askingSalary, ask = recruit.askingSalary, room = budget.nextYear; return (
            <div className="bad" style={{ fontSize: 'max(.85rem, var(--fs-min))', marginTop: '.3rem' }}>He is ready to commit to you, but your budget cannot fit his {money(amt)}. {amt <= room ? 'Free up money (or lower the offer) before another school takes him.'
              : ask <= room ? `Next year's room is ${money(room)}: an offer at his ask (${money(ask)}) would fit.`
                : `Next year's room is ${money(room)}, less than even his ask (${money(ask)}): it takes freeing up next year's money before another school takes him.`}</div>); })()}
          <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.3rem' }}>{recruit.committedTeamId ? `Committed to ${save.programs[recruit.committedTeamId]!.sourceSchool} · ${recruit.commitmentStrength >= 150 ? 'firm' : recruit.commitmentStrength >= 100 ? 'solid' : 'soft, could flip'}` : `Open · commitment progress ${Math.round(recruit.commitmentStrength)}/100`}{recruit.relationshipByTeam?.[user] != null ? ` · relationship ${Math.round(recruit.relationshipByTeam[user]!)}` : ''}</div>
        </>) : portalSel ? (<>
          <div className="rtop">
            <div><div className="big" style={{ font: '600 1.25rem Inter' }}>{portalSel.player.name}</div>
              <div className="dim" style={{ fontSize: '.88rem' }}>{portalSel.player.position} · {portalSel.player.class} · from {lookOf(save, portalSel.entry.previousTeamId).school}</div>
              <Stars n={portalStars(portalSel.player.overall)} /> <span className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>transfer · was a {portalSel.player.recruitingStars}★ recruit</span></div>
            <div className="ovrpot"><div className="ovr"><b>{portalSel.player.overall}</b><small>OVR</small></div><div className="ovr pot"><b>{potentialOf(portalSel.player.overall, portalSel.player.class, portalSel.player.developmentOutlook)}</b><small>POT</small></div></div>
          </div>
          <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', margin: '.5rem 0' }}>Market value {money(portalSel.player.marketValue)} · asks {money(portalSel.entry.askingSalary)}</div>
          {portalActs}
          <h3 className="cap" style={{ marginTop: '.6rem' }}>The bidding · {save.portalWindow === 'SPRING' ? 'spring' : 'winter'} window, round {(save.portalRound ?? 0) + 1} of {portalRounds(save)}</h3>
          {(() => { const b = portalBoard(save, portalSel.entry); if (!b.length) return <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>No offers yet.</div>; const lo = b.at(-1)!.utility - 5, span = Math.max(1, b[0]!.utility - lo); return <>
            <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', marginBottom: '.2rem' }}>Every offer on the table, his favourite first: the money against his ask, the program, the playing time.</div>
            {b.slice(0, 8).map((row, i) => <RaceRow key={row.offer.teamId} save={save} t={row.offer.teamId} p={Math.max(.04, (row.utility - lo) / span)} me={row.offer.teamId === user} amount={row.offer.amount} ask={portalSel.entry.askingSalary} lead={i === 0} />)}
          </>; })()}
          <RatingsGrid ratings={portalSel.player.ratings} position={portalSel.player.position} />
        </>) : <div className="dim">Pick a player to see him.</div>}
      </>);
      return phone ? ((recruit || portalSel) && <Sheet title={recruit?.name ?? portalSel?.player.name} onClose={() => setSel(null)}>{body}</Sheet>)
        : <div className="panel scroll" ref={detail} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('.overlay, .final')) { const row = listRef.current?.querySelector<HTMLElement>('.it.on'); if (row) { e.preventDefault(); row.focus(); } } }}>{body}</div>; })()}

      {(() => { const body = (<>
        <h3 className="cap">Your class</h3>
        <label className="autobox" data-on={!!save.staffRecruits ? '1' : '0'}>
          <input type="checkbox" checked={!!save.staffRecruits} onChange={(e) => commit({ ...save, staffRecruits: e.target.checked })} />
          <span><b>Auto manage</b> <span className="dim">{!!save.staffRecruits ? 'on: your staff helps recruit' : 'off: only the offers you make'}</span></span>
        </label>
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.4rem', lineHeight: 1.45 }}>{save.staffRecruits
          ? <>Every week your staff adds the best prospects it can get and offers them. <b style={{ color: 'var(--txt)' }}>It never changes anything you do yourself</b>: your offers stand, and a player you take off stays off. {keep > 0 ? `It keeps about ${money(keep)} of next year's room back for raises at retention, and every` : 'Every'} open offer, yours too, counts about half against what it has left.</>
          : 'Nobody recruits for you: only the offers you make. Tick Auto manage and the staff fills in the rest, never touching yours.'}</div>
        {/* (8 Oct, round-5 tester: "Start over" read like starting the career over - it is the board and the offers) */}
        {save.staffRecruits && <button className="btn" style={{ marginBottom: '.5rem' }} title="Withdraw every open offer and clear the board (commitments stay), then the staff builds a new one" onClick={async () => { if (await askConfirm(`Rebuild your recruiting board?\n\nEvery open offer is withdrawn and your board cleared${save.phase === 'PORTAL' ? ' (portal bids too)' : ''}. Your commitments stay, and so does the rest of your career. Then your staff builds a fresh board and makes new offers right away.`)) act(() => startOverRecruiting(save)); }}>Rebuild my board</button>}
        {/* (8 Oct, round-4 tester: "Class rank #16 · Commits 0" at the start of a year) */}
        <div className="kv"><span>Class rank</span><b>{myClass && myClass.commits > 0 ? `#${myClass.rank}` : '—'}</b></div>
        <div className="kv"><span>Commits</span><b className={myClass?.commits ? '' : 'dim'}>{myClass?.commits || 'None yet'}</b></div>
        <div className="kv"><span>Board</span><b>{targetCount}/{MAX_RECRUITING_TARGETS}</b></div>
        <div className="kv" title="What is left of this year's budget: raises, coaches and transfers come out of it. Unspent money does not carry over to next year."><span>Available this year <small className="dim">· transfers</small></span><b className={budget.available < 0 ? 'bad' : ''}>{money(budget.available)}</b></div>
        {lateMoneyHint(save, budget.available) && <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))' }}>{lateMoneyHint(save, budget.available)}</div>}
        <RoomRow save={save} />
        {save.phase === 'PORTAL' && <div className="kv" title="Portal bids cost nothing while they stand; a player's NIL is paid when he picks you. Your open bids together can come to at most 1.5x your available money."><span>Open portal bids</span><b className={budget.portalOut > Math.max(0, budget.available) * 1.5 ? 'bad' : ''}>{money(budget.portalOut)} <span className="dim" style={{ fontWeight: 400 }}>of {money(Math.max(0, budget.available) * 1.5)}</span></b></div>}
        {/* (9 Oct, the final tester: "share 0%" in an offseason step, where no week is practised) */}
        {['SPRING', 'SUMMER', 'PRESEASON', 'REGULAR_SEASON', 'CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF'].includes(save.phase)
          ? <div className="kv"><span>Recruiting share of the week</span><b>{currentPlan(save).split.rec}%</b></div>
          : <div className="kv"><span>Recruiting share of the week</span><b className="dim">no practice weeks now</b></div>}
        <div className="kv"><span>Attention per recruit</span><b className={targetCount > 12 ? 'gold' : ''}>{Math.round(Math.min(1, 12 / Math.max(1, targetCount)) * 100)}%</b></div>
        <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', margin: '.3rem 0' }}>Offers are free. A recruit's NIL comes out of next year's room when he commits. The more players on your board, the thinner your staff's attention. The recruiting share is set on the Practice tab.</div>
        {err && !recruit && !portalSel && <div className="bad" style={{ fontSize: 'max(.85rem, var(--fs-min))', margin: '.4rem 0' }}>{err}</div>}
        <h3 className="cap" style={{ marginTop: '1rem' }}>Needs</h3>
        {recruitingNeeds(save, user).filter((n) => n.remaining > 0).slice(0, 8).map((n) => <div className="kv" key={n.position}><span>{n.position}</span><span className="dim">{n.outgoingSeniors} leaving · {n.incoming} coming · <b className="gold">{n.remaining} open</b></span></div>)}
      </>);
      return phone ? (classOpen && <Sheet title="Your class, the money and the needs" onClose={() => setClassOpen(false)}>{body}</Sheet>)
        : <div className="panel scroll" style={{ display: 'flex', flexDirection: 'column' }}>{body}</div>; })()}
    </div>
  );
}

function RaceRow({ save, t, p, offered, me, rank, amount, ask, lead, pct }: { save: CareerSave; t: string; p: number; offered?: boolean; me?: boolean; rank?: number; amount?: number; ask?: number; lead?: boolean; pct?: boolean }) {
  const look = lookOf(save, t);
  return (
    <div className={'race-row' + (amount != null ? (pct ? ' money' : ' money1') : '')}><Crest team={look} size="sm" />
      <span className="nm" style={me ? { fontWeight: 700 } : undefined}>{rank ? `${rank}. ` : ''}{look.school}{offered ? ' · offered' : ''}{lead ? ' · leads' : ''}</span>
      <div className="bar"><div style={{ width: `${Math.round(p * 100)}%`, background: look.colors.primary }} /></div>
      {pct && <span className="n">{Math.round(p * 100)}%</span>}
      {amount != null ? <span className="n amt" title={ask ? `${(amount / ask).toFixed(1)}x his ask` : undefined}>{money(amount)}</span> : !pct && <span className="n">{Math.round(p * 100)}%</span>}</div>);
}
