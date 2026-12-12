// The career: the August career's world (src/career) on SimCFB's screens. One save holds everything: the programs
// and their staffs, every player, the recruits, the offers, the phase of the year and the season. Saved on the device
// after every step. The week: practice (your plan, or the staff's), your game in any of the five modes on the
// simulation, then the rest of the country on the quick sim; the offseason: one step at a time from Home.
import { FullscreenButton, fromHomeScreen, isIos } from '../ui/Install';
import { UpdateChip, onFlush } from '../ui/Update';
import { HelpLink, openHelp } from '../ui/Help';
import { setFeedbackPlace } from '../ui/feedback';
import { FeedbackInvite } from '../ui/FeedbackSheet';
import { Tip } from '../ui/Tip';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Football, Side } from '../football/runtime';
import { PLAY_MODES, type PlayMode } from '../football/situation';
import { GameScreen } from '../game/GameScreen';
import { boxScore, type BoxScore } from '../season/box';
import { BoxView } from '../ui/BoxView';
import { ShortRooms, confirmOffseasonStep, unreadRecruitingSummary } from './ShortRooms';
import { ROSTER_MINIMUM } from '../career/rosterNeeds';
import { portalRounds } from '../career/portal';
import { realSite } from '../career/schedule';
import { Crest, Logo, Stadium, askConfirm, keyPress, prefs, tipsSeen, useOnBack, usePhoneLayout, useScrollCue, usingKeyboard } from '../ui/common';
import { careerArchiveFromGame, careerLeaders } from '../career/gameResults';
import { loadCareerGameArchive, saveCareerDurable, saveCareerGameArchive } from '../career/persistence';
import { commitBox, finishWeek, isNeutralSite, isOffseason, jobFor, offseasonStep, practiceIfNeeded, runOffseasonDevelopment, userGameThisWeek, weekGames } from '../career/run';
import { budgetSummary } from '../career/economy';
import type { CareerPlayer, CareerSave, SeasonGame } from '../career/types';
import { workerRunner } from './runner';
import { exportCareer, keepStorage, lastBackup } from '../ui/backup';
import { GamePlanRows } from '../ui/GamePlan';
import { setStyle } from '../career/strategy';
import { weekKey } from '../career/weekly';
import { KIND_LABEL, kindLabel, NO_BOX_NOTE, OpenTeam, PHASE_LABEL, TeamLink, TeamName, gameLabel, latestRanking, lookOf, money, rankOf, recordOf, scoreFor, useBoxHere, weekLabel } from './look';
import { RoomRow } from './RoomRow';
import { playoffBracket, playoffYears } from '../career/playoff';
import { BOWL_WIN_BONUS, postseasonPay } from '../career/postseason';
import { Roster } from './Roster';
import { Recruiting } from './Recruiting';
import { Practice } from './Practice';
import { Matchup, MatchupRows, PracticeFocus, focusLine } from './Matchup';
import { LEADER_CATEGORIES, TeamView } from './TeamView';
import { ScreenGuard } from '../ui/ScreenGuard';
import { heismanBallot } from '../career/heisman';
import { retentionAssessment } from '../career/retention';
import { programMagnetism } from '../career/state';
import { Scheduling } from './Scheduling';
import { Staff } from './Staff';
import { track } from '../ui/stats';

type SeasonTab = 'schedule' | 'scores' | 'rankings' | 'standings' | 'leaders' | 'playoff' | 'history';
type Tab = 'home' | 'roster' | 'recruiting' | 'practice' | 'staff' | 'season' | SeasonTab;
const TABS: [Tab, string][] = [['home', 'Home'], ['roster', 'Roster'], ['recruiting', 'Recruiting'], ['practice', 'Practice'], ['staff', 'Staff'], ['season', 'Season']];
const SEASON_TABS: [SeasonTab, string][] = [['schedule', 'Schedule'], ['scores', 'Scores'], ['rankings', 'Top 25'], ['standings', 'Standings'], ['leaders', 'Leaders'], ['playoff', 'Playoff'], ['history', 'History']];
const isSeasonTab = (t: Tab): t is SeasonTab => SEASON_TABS.some(([k]) => k === t);
/** The boosters' reasons, as saved (8 Oct, round-4 tester: older saves say "1 wins against 5.1 expected"). */
const whyText = (why?: readonly string[]) => (why ?? []).map((x) => x.replace(/^1 wins /, '1 win ')).join(', ');

export function CareerApp({ fb, initial, onMenu }: { fb: Football; initial: CareerSave; onMenu: () => void }) {
  const [save, setSaveState] = useState(initial);
  const [tab, setTab] = useState<Tab>('home');
  const [view, setView] = useState<'hub' | 'game' | 'week'>('hub');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [box, setBox] = useState<{ box: BoxScore; head: string } | null>(null);
  const [pregame, setPregame] = useState(false);
  // (20 Oct: a feedback message says which tab he was on, and for which school - ui/feedback.ts)
  const mySchool = save.programs[save.userTeamId]?.sourceSchool ?? '';
  useEffect(() => { setFeedbackPlace({ sub: view === 'hub' ? tab : view, team: mySchool }); }, [tab, view, mySchool]);
  useEffect(() => () => setFeedbackPlace({ sub: '' }), []);
  const [budgetOpen, setBudgetOpen] = useState(false);
  // (a team's page, from any team's name - look.tsx TeamLink)
  const [teamOpen, setTeamOpen] = useState<string | null>(null);
  const tabsCue = useScrollCue<HTMLDivElement>(), planCue = useScrollCue<HTMLDivElement>();
  // (the Playoff tab, once there is a bracket to show)
  const hasPlayoff = useMemo(() => playoffYears(save).length > 0, [save]);
  // (each time the user kicks a game off it plays out fresh: the schedule's seed is the same every time the game is
  // replayed - quit and play it again and it was the same game, the user's 31-30 to Campbell twice)
  const [attempt, setAttempt] = useState(() => (Math.random() * 4294967296) >>> 0);
  // (practice not run when the user goes to play: the popup offers the staff's plan, or the user's own)
  const [mode, setMode] = useState<PlayMode>(() => prefs.get('mode', 'callKey'));
  // (writing a 2 MB save on every slider step made the screens lag: save a moment after the last change, and at
  // once when the page is hidden or closed)
  const pending = useRef<CareerSave | null>(null), saveTimer = useRef(0);
  const flush = useRef(() => { const s = pending.current; if (!s) return; pending.current = null; clearTimeout(saveTimer.current); void saveCareerDurable(s); keepStorage(); }).current;
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', flush);
    // (a new release's Reload waits for the save to be written - ui/Update.tsx)
    const off = onFlush(async () => { const s = pending.current; if (!s) return; pending.current = null; clearTimeout(saveTimer.current); await saveCareerDurable(s); });
    return () => { off(); document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', flush); flush(); };
  }, [flush]);
  // (9 Oct, getting ready to launch: ask the browser to keep the site's storage as soon as a career is open, not only at the first save)
  useEffect(() => { keepStorage(); }, []);
  // (9 Oct, the play stats - ui/stats.ts: a season played to its end, once per year)
  useEffect(() => {
    if (save.phase !== 'SCHEDULE_SELECTION') return;
    const k = `stats.season.${save.careerId}.${save.season.year}`;
    if (prefs.get(k, false)) return;
    prefs.set(k, true);
    const rec = recordOf(save, save.userTeamId), first = Number(/^(\d{4}) Career started/.exec(save.history.events[0] ?? '')?.[1]) || 2026;
    track('season_finished', { year: save.season.year - first + 1, wins: rec.w, losses: rec.l, champion: save.history.champions.some((c) => c.year === save.season.year && c.teamId === save.userTeamId) });
  }, [save.phase, save.season.year]);
  const commit = (next: CareerSave) => { setSaveState(next); pending.current = next; clearTimeout(saveTimer.current); saveTimer.current = window.setTimeout(flush, 600); return next; };
  // a long step (a week's practice for 68 programs, an offseason step): show it, then run it.
  // (8 Oct, round-2 tester: two taps on "Winter portal, round 1 of 4" landed on round 3, and two on "Early signing day"
  // skipped the late one - a step is over in 150 ms, so the second tap of a double tap pressed the next step's button.
  // A step does not start while one runs, nor in the moment after one ends - nor do the buttons that leave the hub.
  // 9 Oct, the final tester: the first Sim the week right after Continue was ignored - 600 ms swallowed a real tap; a double
  // tap's second tap comes within about 300 ms)
  const stepping = useRef(false), stepEnd = useRef(0);
  const cooling = () => stepping.current || performance.now() - stepEnd.current < 350;
  const step = async (label: string, fn: () => CareerSave | Promise<CareerSave>, now = false): Promise<boolean> => {
    if (stepping.current || (!now && cooling())) return false;
    stepping.current = true; setBusy(label); setErr('');
    await new Promise((r) => setTimeout(r, 30));
    try { commit(await fn()); } catch (e) { console.error(e); setErr(String((e as Error).message || e)); } finally { setBusy(null); stepping.current = false; stepEnd.current = performance.now(); }
    return true;
  };
  // (8 Oct: Back - see ui/common.tsx useBackButton: a tab goes back to Home, Home saves and goes to the title; the game handles its own)
  const toMenu = async () => { pending.current = null; clearTimeout(saveTimer.current); await saveCareerDurable(save); onMenu(); };
  useOnBack(() => { if (view === 'hub') { if (tab !== 'home') setTab('home'); else void toMenu(); } return true; }, view !== 'game');
  const openBox = async (g: SeasonGame) => {
    if (!g.result) return;
    const a = await loadCareerGameArchive(g.result.archiveId);
    if (a) setBox({ box: a.box, head: gameLabel(g) });
    else setErr('That box score is not on this device.');
  };
  const user = save.userTeamId, me = save.programs[user]!;
  const game = userGameThisWeek(save);

  if (view === 'game' && game) {
    const job = jobFor(save, game), side: Side = game.homeTeamId === user ? 'home' : 'away';
    return (
      <GameScreen kind="career" fb={fb} cfg={{ mine: (side === 'home' ? job.home : job.away) as never, theirs: (side === 'home' ? job.away : job.home) as never, side, mode, quarter: 900, seed: (game.seed ^ attempt) >>> 0, prep: job.prep, venue: job.venue }}
        onFinal={(s) => {
          const b = boxScore(game.id, game.homeTeamId, game.awayTeamId, s, false);
          const next = commitBox(save, job, b);
          commit(next);
          // (8 Oct, round-3 tester: a reload on the Final screen, before Continue, lost the game - the record unchanged and the
          // game replayable, a loss re-rolled. The save waited 600 ms, and a reload cut its write short. The result is written
          // now, and the final shows when it is on the device)
          pending.current = null; clearTimeout(saveTimer.current);
          return Promise.all([saveCareerDurable(next), saveCareerGameArchive(careerArchiveFromGame(next, game, b))]).then(() => keepStorage(), (e) => console.error(e));
        }}
        actions={[{ label: 'Continue', primary: true, onClick: () => setView('week') }]}
        onQuit={async () => { if (await askConfirm('Leave this game? It starts over from the kickoff when you come back.')) setView('hub'); }} quitLabel="Back to the career (this game starts over)" />
    );
  }
  if (view === 'week') return <Week save={save} onDone={(next) => { stepEnd.current = performance.now(); commit(next); setView('hub'); setTab('home'); }} openBox={openBox} box={box} closeBox={() => setBox(null)} />;

  const rec = recordOf(save, user), rank = rankOf(save, user), budget = budgetSummary(save, me);
  const recNews = unreadRecruitingSummary(save);
  return (
    <OpenTeam.Provider value={setTeamOpen}>
    <div className="screen">
      <Stadium />
      <div className="topbar" style={{ position: 'relative' }}>
        <Logo />
        <div className="tabs scrolltabs" ref={tabsCue}>{TABS.map(([k, n]) => <button key={k} className={tab === k || (k === 'season' && isSeasonTab(tab)) ? 'on' : ''} onClick={() => setTab(k === 'season' ? 'schedule' : k)}
          title={k === 'recruiting' && recNews ? `Recruiting news to look at: ${recNews.text}` : undefined}>{n}{k === 'recruiting' && recNews && tab !== 'recruiting' && <span className="navbadge" aria-label={`, ${recNews.n} new`}>{recNews.n}</span>}</button>)}</div>
        <div className="statpill">
          <span className="k wide-only">{save.year}</span><span className="sep wide-only" />
          {/* (8 Oct, round-4 tester: a bare "# 3") */}
          {rank && <><span className="k rkw">Rank</span> <span className="rank" title={`Rank #${rank} in the Top 25`}>#{rank}</span><span className="sep rank" /></>}
          <span className="recw">{rec.w}–{rec.l}</span><span className="sep recw" />
          {/* (7 Oct, the phone tester: "Budget$12.3M", explained only on a mouse's hover, and the same figure under four
              names. It is what is available this year - the Roster's, Recruiting's and Staff's "available" - and a tap explains it) */}
          <button className="statbtn" onClick={() => setBudgetOpen(true)} title="What this year's budget is made of"><span className="k">Available</span> {money(budget.available)}</button><span className="sep" />
          <span className="k wide-only">{PHASE_LABEL[save.phase] ?? save.phase}</span>
          <Crest team={lookOf(save, user)} />
        </div>
        <UpdateChip />
        <button className="iconbtn helpbtn" onClick={() => openHelp()} title="How to play: the season, the money, the words" aria-label="How to play"><span className="long">Help</span><span className="short">?</span></button>
        <FullscreenButton className="iconbtn" />
        <button className="iconbtn" onClick={() => void toMenu()}>Menu</button>
      </div>
      {err && <div className="errbar" onClick={() => setErr('')}>{err}</div>}
      {budgetOpen && (() => { const p = save.programs[save.userTeamId]!; return (
        <div className="overlay" onClick={() => setBudgetOpen(false)}>
          <div className="panel" style={{ maxHeight: 'calc(100% - 1rem)', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <h3 className="cap" style={{ margin: 0 }}>{save.year} budget</h3>
            {/* (8 Oct, round-4 tester: Purdue sat on $9.16M all season and lost it at retention - nothing said it would go, or that
                recruiting offers come out of another figure) */}
            <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', lineHeight: 1.45 }}>One budget pays the staff and the players. What is left of it this year is <b style={{ color: 'var(--txt)' }}>available</b>: raises, coaches and transfers come out of it (the same figure on the Roster, Recruiting and Staff tabs).</div>
            <div>
              <div className="kv"><span>This year's budget</span><b>{money(budget.annualBudget)}</b></div>
              <div className="kv"><span>The staff</span><b>− {money(budget.coachPayroll)}</b></div>
              <div className="kv"><span>The players' NIL</span><b>− {money(budget.playerPayroll)}</b></div>
              <div className="kv"><span>Promised (commitments and offers)</span><b>− {money(budget.reserved)}</b></div>
              <div className="kv"><span><b style={{ color: 'var(--txt)' }}>Available</b></span><b className={budget.available < 0 ? 'bad' : 'good'}>{money(budget.available)}</b></div>
              <RoomRow save={save} />
            </div>
            <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', lineHeight: 1.45 }}>High-school recruiting offers come out of <b style={{ color: 'var(--txt)' }}>next year's room</b> instead: a recruit is paid from the year he arrives. <b style={{ color: 'var(--txt)' }}>Money not spent by the end of the year does not carry over</b>: each year's budget is set fresh. <HelpLink to="money">More on money</HelpLink></div>
            {(p.boosterPay || p.postseasonPay) ? <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>The budget includes {p.boosterPay ? `the boosters' ${money(p.boosterPay)} (${whyText(p.boosterWhy)})` : ''}{p.boosterPay && p.postseasonPay ? ' and ' : ''}{p.postseasonPay ? `last postseason's ${money(p.postseasonPay)}` : ''}.</div> : null}
            <button className="btn primary" onClick={() => setBudgetOpen(false)}>Close</button>
          </div>
        </div>); })()}
      {pregame && (() => {
        const g = userGameThisWeek(save), opp = g ? (g.homeTeamId === save.userTeamId ? g.awayTeamId : g.homeTeamId) : null;
        const practicing = save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS' || save.phase === 'PLAYOFF';
        // (8 Oct, the owner on his phone: "maybe let them choose the practice stuff AFTER they already agree to play the game?
        // Instead of forcing them to read those tiny letters" - this week's practice is here first, at a finger's size. It
        // runs by itself at kickoff, as the plan stands - weekly.ts currentPlan)
        return (
          <div className="overlay" onClick={() => setPregame(false)}>
            <div className="panel pregame" ref={planCue} onClick={(e) => e.stopPropagation()}>
              <h3 className="cap" style={{ margin: 0 }}>Before kickoff{opp ? <> · vs <TeamName save={save} id={opp} /></> : null}</h3>
              {practicing && opp && (
                <div className="practiceowed">
                  <h3 className="cap" style={{ margin: '.1rem 0 .3rem' }}>This week's practice</h3>
                  {/* (9 Oct, the owner: the focus is decided against the matchup - the same four rows, with this week's points in them) */}
                  <div className="matchup short" style={{ marginTop: 0, marginBottom: '.4rem' }}><MatchupRows save={save} commit={commit} opp={opp} short /></div>
                  <PracticeFocus save={save} commit={commit} opp={opp} big />
                </div>)}
              <h3 className="cap" style={{ margin: '.9rem 0 0' }}>Game plan</h3>
              <div className="dim" style={{ fontSize: '.88rem', margin: '.2rem 0 .4rem' }}>How your coach calls this game: every play you do not call yourself, and the whole game if you sim it.</div>
              <GamePlanRows value={save.programs[save.userTeamId]!.strategy ?? {}} onChange={(k, v) => commit(setStyle(save, k, v))} />
              <div className="stickyacts">
                <button className="btn" onClick={() => setPregame(false)}>Back</button>
                <button className="btn primary" style={{ flex: 1 }} onClick={() => { setPregame(false); setAttempt((Math.random() * 4294967296) >>> 0); void step('Practice', () => practiceIfNeeded(save), true).then((ok) => { if (ok) setView('game'); }); }}>{mode === 'sim' ? 'Sim the game' : 'Kick off'}</button>
              </div>
            </div>
          </div>);
      })()}
      <div className="hub" style={{ position: 'relative' }}>
        <ScreenGuard key={tab} onBack={() => setTab('home')}>
        {tab === 'home' && <Home save={save} commit={commit} mode={mode} setMode={(m) => { setMode(m); prefs.set('mode', m); }}
          onPlay={() => { if (!cooling()) setPregame(true); }}
          onSimWeek={() => { if (!cooling()) setView('week'); }} onStep={(label, fn) => step(label, () => fn(save))} openBox={openBox} goTab={setTab} />}
        {tab === 'roster' && <Roster save={save} commit={commit} openBudget={() => setBudgetOpen(true)} />}
        {tab === 'recruiting' && <Recruiting save={save} commit={commit} />}
        {tab === 'practice' && <Practice save={save} commit={commit} step={step} />}
        {tab === 'staff' && <Staff save={save} commit={commit} />}
        {isSeasonTab(tab) && <div className="ftabs" style={{ marginBottom: '.5rem' }}>{SEASON_TABS.filter(([k]) => k !== 'playoff' || hasPlayoff).map(([k, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}</button>)}</div>}
        {tab === 'schedule' && <Schedule save={save} openBox={openBox} />}
        {tab === 'scores' && <Scores save={save} openBox={openBox} />}
        {tab === 'rankings' && <Rankings save={save} />}
        {tab === 'standings' && <Standings save={save} />}
        {tab === 'leaders' && <Leaders save={save} />}
        {tab === 'playoff' && <Playoff save={save} openBox={openBox} />}
        {tab === 'history' && <History save={save} openBox={openBox} />}
        </ScreenGuard>
      </div>
      {/* (the bar moves while a long step holds the page: it is drawn apart from the page's work - signing day froze a phone tester's tab for 20 s) */}
      {busy && <div className="overlay"><div className="panel" style={{ textAlign: 'center' }}><b>{busy}…</b><div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>All 68 programs at once.</div><div className="busybar"><i /></div></div></div>}
      {box && <BoxModal save={save} box={box} onClose={() => setBox(null)} />}
      {teamOpen && <TeamView save={save} teamId={teamOpen} onClose={() => setTeamOpen(null)} />}
      {/* (20 Oct: the feedback invitation, if he left the title before it came - on Home, not in the offseason's steps) */}
      <FeedbackInvite at="home" ready={tab === 'home' && !isOffseason(save)} />
    </div>
    </OpenTeam.Provider>
  );
}

function BoxModal({ save, box, onClose }: { save: CareerSave; box: { box: BoxScore; head: string }; onClose: () => void }) {
  const u: Side | null = box.box.home === save.userTeamId ? 'home' : box.box.away === save.userTeamId ? 'away' : null;
  return (
    <div className="final" onClick={onClose}>
      <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()}>
        {/* (9 Oct, the owner after Tennessee Tech 17, Alabama 10: "I can't even see their roster" - the names open the teams) */}
        <BoxView box={box.box} home={lookOf(save, box.box.home)} away={lookOf(save, box.box.away)} user={u} head={box.head} actions={<button className="btn primary wide" onClick={onClose}>Close</button>}
          nameLink={(x, name) => <TeamLink save={save} id={box.box[x]} rank={false}>{name}</TeamLink>} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ home: what this part of the year asks of you
function Home({ save, commit, mode, setMode, onPlay, onSimWeek, onStep, openBox, goTab }: {
  save: CareerSave; commit: (s: CareerSave) => CareerSave; mode: PlayMode; setMode: (m: PlayMode) => void;
  onPlay: () => void; onSimWeek: () => void; onStep: (label: string, fn: (s: CareerSave) => CareerSave) => void; openBox: (g: SeasonGame) => void; goTab: (t: Tab) => void;
}) {
  const user = save.userTeamId, me = save.programs[user]!, g = userGameThisWeek(save);
  const [scout, setScout] = useState<string | null>(null);
  const [report, setReport] = useState(false);
  const here = useBoxHere();
  // (and the season's end: the champion, your season and the Heisman before the offseason - it went straight to Scheduling)
  const recapKey = `recap.${save.careerId}.${save.season.year}`;
  const [recapDone, setRecapDone] = useState(() => prefs.get(recapKey, false));
  // (7 Oct, the desk tester: the offseason card kept its scroll into the next step, its title off the top)
  // (8 Oct, round-2 tester: on desktop the practice focus was cut in half by "How you play it" - "More below" says there is more)
  const cardRef = useScrollCue<HTMLDivElement>();
  useEffect(() => { cardRef.current?.scrollTo({ top: 0 }); }, [save.phase, save.portalRound, save.portalWindow, save.practice.week, save.season.week]);
  const week = weekGames(save);
  const featured = week.filter((x) => x.homeTeamId !== user && x.awayTeamId !== user)
    .map((x) => ({ x, r: (rankOf(save, x.homeTeamId) ?? 40) + (rankOf(save, x.awayTeamId) ?? 40) })).sort((a, b) => a.r - b.r).slice(0, 6).map((a) => a.x);
  const last = save.season.schedule.filter((x) => x.result && (x.homeTeamId === user || x.awayTeamId === user)).sort((a, b) => b.week - a.week)[0];
  // (8 Oct, round-3 tester: the standings showed the top seven only - Purdue, 1-2, was not on them and nothing said they
  // were cut. The top rows, then a gap and your own row, with each row's place)
  const confAll = save.season.standings.filter((r) => save.programs[r.teamId]!.conference === me.conference);
  const cut = <T extends { teamId: string },>(rows: readonly T[], n: number): (T & { at: number } | null)[] => { const all = rows.map((r, i) => ({ ...r, at: i + 1 })), mine = all.findIndex((r) => r.teamId === user); return mine < n ? all.slice(0, n) : [...all.slice(0, n - 1), null, all[mine]!]; };
  // (8 Oct: on a phone the standings are part of a narrow column - the top two, then you)
  const phone = usePhoneLayout();
  const confRows = cut(confAll, phone ? 3 : 7);
  // (the offseason report's row: on a game week, and - 7 Oct, the desk tester - on a bye week too, where it could not be opened)
  const reportRow = save.offseasonReport && save.offseasonReport.year === save.year && save.season.week <= 3 && !isOffseason(save) && (() => { const r = save.offseasonReport.rows, up = r.filter((x) => x.after > x.before); return (
    <button className="lastgame" style={{ marginTop: '.5rem' }} onClick={() => setReport(true)}><span className="pill green">Offseason</span><span>{up.length} players improved · {(r.reduce((a, x) => a + x.after - x.before, 0) / Math.max(1, r.length)).toFixed(1)} a player</span><span className="dim" style={{ marginLeft: 'auto' }}>Report</span></button>); })();
  let main: React.ReactNode;
  if (isOffseason(save)) main = <OffseasonCard save={save} onStep={onStep} goTab={goTab} />;
  else if (g && g.result) {
    const won = g.result.winnerId === user;
    main = (<>
      <h3 className="cap">{weekLabel(save.season.week, save)}</h3>
      <div style={{ font: '600 1.6rem Inter', margin: '.5rem 0', color: won ? 'var(--good)' : 'var(--bad)' }}>{won ? 'Won' : 'Lost'} {scoreFor(g, user).slice(2)}</div>
      <div className="dim" style={{ fontSize: '.95rem' }}>The rest of the country still has games to finish this week.</div>
      {here(g) && <button className="btn" style={{ marginTop: '.8rem' }} onClick={() => openBox(g)}>Box score</button>}
      <div style={{ flex: 1 }} />
      <button className="btn primary wide" onClick={onSimWeek}>Finish the week</button>
    </>);
  } else if (g) {
    // (7 Oct, the desk tester: the conference championship read "at ORE · Away" - it is played at a neutral site, as the playoff's later rounds are)
    const oppId = g.homeTeamId === user ? g.awayTeamId : g.homeTeamId, home = g.homeTeamId === user, neutral = isNeutralSite(g);
    const plan = save.practice.resolvedThisWeek ? 'done' : !save.practice.autoPlan ? 'your plan, runs at kickoff' : save.practice.override?.at === weekKey(save) ? "the staff's plan with your changes, runs at kickoff" : "the staff's plan, runs at kickoff";
    const seed = (save.season.playoffField ?? []).indexOf(user) + 1;
    main = (<>
      <div style={{ display: 'flex', alignItems: 'center' }}><h3 className="cap" style={{ margin: 0 }}>{g.gameType && g.gameType !== 'REGULAR' ? kindLabel(g) : 'Next game'}</h3>
        {g.protectedRivalry && <span className="pill red" style={{ marginLeft: 'auto' }}>Rivalry</span>}{g.conferenceGame && (!g.gameType || g.gameType === 'REGULAR') && <span className="pill" style={{ marginLeft: g.protectedRivalry ? '.4rem' : 'auto' }}>Conference</span>}</div>
      {/* (where the user stands in the postseason, in a line: a bowl is not the playoff, a playoff game is as the #N seed) */}
      {g.gameType === 'BOWL' && <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>You are not in the playoff: this is your bowl game{g.purse ? `, worth ${money(g.purse)} to next year's budget (${money(g.purse + BOWL_WIN_BONUS)} with a win)` : ''}.</div>}
      {g.gameType?.startsWith('PLAYOFF') || g.gameType === 'NATIONAL_CHAMPIONSHIP' ? seed > 0 && <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>You are the #{seed} seed. <button className="linkbtn" onClick={() => goTab('playoff')}>The bracket</button></div> : null}
      <div className="vs">
        <button className="t teamlink" title="Your team: roster, schedule and stats" onClick={() => setScout(user)}><Crest team={lookOf(save, user)} size="lg" /><b>{rankOf(save, user) ? `#${rankOf(save, user)} ` : ''}{me.sourceSchool}</b><small>{recordOf(save, user).w}–{recordOf(save, user).l}</small></button>
        <div className="mid"><b>{home || neutral ? 'vs' : 'at'}</b>{weekLabel(save.season.week, save)}<br />{neutral ? 'Neutral site' : home ? 'Home' : 'Away'}{neutral && realSite(g) && <small className="dim site">{realSite(g)}</small>}</div>
        <button className="t teamlink" title="Their team: roster, schedule and stats" onClick={() => setScout(oppId)}><Crest team={lookOf(save, oppId)} size="lg" /><b>{rankOf(save, oppId) ? `#${rankOf(save, oppId)} ` : ''}{lookOf(save, oppId).school}</b><small>{recordOf(save, oppId).w}–{recordOf(save, oppId).l}</small></button>
      </div>
      <ShortRooms save={save} goTab={goTab} />
      {(save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS' || save.phase === 'PLAYOFF') && <button className="lastgame practicerow" onClick={() => goTab('practice')}><span className={'pill ' + (save.practice.resolvedThisWeek ? 'green' : 'gold')}>Practice</span><span>{phone ? focusLine(save) : `This week: ${plan}`}</span><span className="dim" style={{ marginLeft: 'auto' }}>Open</span></button>}
      {reportRow}
      {(save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS' || save.phase === 'PLAYOFF') && oppId && <Matchup save={save} commit={commit} opp={oppId} onScout={setScout} />}
      {/* (8 Oct, round-2 tester: on a phone the mode's two rows and the button hid all four matchup rows - there the mode is a
          compact pick beside the button, its line under them) */}
      <div className="opts playopts" style={{ marginTop: 'auto', paddingTop: '.5rem' }}>
        <div className="modepick"><div className="lbl">How you play it</div><div className="seg">{PLAY_MODES.map((m) => <button key={m.id} className={mode === m.id ? 'on' : ''} title={m.why} onClick={() => setMode(m.id)}>{m.short}</button>)}</div><div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginTop: '.2rem' }}>{PLAY_MODES.find((m) => m.id === mode)?.why}</div><div className="modetip">{PLAY_MODES.find((m) => m.id === mode)?.tip}</div></div>
        <select className="modeselect" value={mode} aria-label="How you play it" title={PLAY_MODES.find((m) => m.id === mode)?.why} onChange={(e) => setMode(e.target.value as PlayMode)}>{PLAY_MODES.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <button className="btn primary wide" onClick={onPlay}>{mode === 'sim' ? 'Sim the game' : 'Play game'}</button>
        <div className="modeline">{PLAY_MODES.find((m) => m.id === mode)?.tip}</div>
      </div>
    </>);
  } else {
    const line = noGameLine(save);
    main = (<>
      <h3 className="cap">{weekLabel(save.season.week, save)}</h3>
      <div style={{ font: '600 1.6rem Inter', margin: '.5rem 0' }}>{line.title}</div>
      <div className="dim" style={{ fontSize: '.95rem', lineHeight: 1.5 }}>{line.body}</div>
      {reportRow}
      {save.season.playoffField && <button className="btn" style={{ marginTop: '.8rem' }} onClick={() => goTab('playoff')}>The playoff bracket</button>}
      <div style={{ flex: 1 }} />
      <div className="opts" style={{ paddingTop: '.5rem' }}><button className="btn primary wide" onClick={onSimWeek}>Sim the week</button></div>
    </>);
  }
  if (save.phase === 'SCHEDULE_SELECTION') return recapDone ? <Scheduling save={save} commit={commit} goTab={goTab} onDone={async () => { if (await confirmOffseasonStep(save)) onStep('Lock the schedule', offseasonStep); }} />
    : <SeasonRecap save={save} goTab={goTab} onDone={() => { prefs.set(recapKey, true); setRecapDone(true); }} />;
  const off = isOffseason(save);
  const focusHere = !phone && g && !g.result && (save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS' || save.phase === 'PLAYOFF') ? (g.homeTeamId === user ? g.awayTeamId : g.homeTeamId) : null;
  // (8 Oct, the owner on his phone: on a phone the card is the screen, the country and the standings a column beside it - styles.css .homegrid)
  return (
    <div className="hubgrid homegrid">
      {/* (9 Oct, the owner: the first screen says there are five ways to play a game, so Sim is not taken for the only one - one
          first-time card, replacing the old "Start here" card, which pushed the opponent off a phone) */}
      {/* (9 Oct, the final tester: on a bye week it pointed at a Play button that was not there) */}
      {!off && g && !g.result && <Tip id="home" title="Five ways to play a game" help="games">
        <li><b>Call key plays:</b> you call 3rd and 4th downs, goal to go and the late game. The coach calls the rest.</li>
        <li><b>Call every play:</b> you call every snap.</li>
        <li><b>Watch key plays:</b> the coaches call it; you see the big moments.</li>
        <li><b>Watch every play:</b> the coaches call it; every snap on the field.</li>
        <li><b>Sim the game:</b> straight to the final score. Only one of five.</li>
        <li>Pick yours next to the Play button. Switch mid-game from Pause.</li>
        <li><b>Roster, Recruiting, Practice and Staff</b> run your program. Your staff handles them until you step in.</li>
      </Tip>}
      <SafariNotice save={save} wait={!off && !!g && !g.result} />
      {scout && <TeamView save={save} teamId={scout} onClose={() => setScout(null)} />}
      {report && save.offseasonReport && (
        <div className="overlay" onClick={() => setReport(false)}>
          <div className="panel teamview" onClick={(e) => e.stopPropagation()}>
            <div className="tvhead"><div style={{ flex: 1 }}><div style={{ font: '700 1.25rem Inter' }}>The offseason report</div><div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>Spring practice, summer workouts and preseason camp: what every player became.</div></div><button className="btn" onClick={() => setReport(false)}>Close</button></div>
            <div className="scroll" style={{ maxHeight: '60vh' }}>
              <table className="stable roster"><thead><tr><th style={{ textAlign: 'left' }}>Player</th><th>Pos</th><th>Yr</th><th>Before</th><th>Now</th><th>Change</th></tr></thead>
                <tbody>{save.offseasonReport.rows.slice().sort((a, b) => (b.after - b.before) - (a.after - a.before) || b.after - a.after).map((x) => (
                  <tr key={x.id}><td style={{ textAlign: 'left' }}>{x.name}</td><td>{x.pos}</td><td>{x.cls}</td><td>{x.before}</td><td><b>{x.after}</b></td><td className={x.after > x.before ? 'good' : x.after < x.before ? 'bad' : 'dim'}>{x.after > x.before ? '+' : ''}{x.after - x.before}</td></tr>))}</tbody></table>
            </div>
          </div>
        </div>
      )}
      <div className="panel matchcard" ref={cardRef}>{main}</div>
      {/* (7 Oct, the desk tester: all seventeen offseason weeks showed last year's champion and Top 10 here, and the conference
          standings at 0-0 on the right, while who left, who joined and the user's offers were squeezed under the step's card.
          The offseason's two panels are the step in hand now: the comings and goings, the user's offers and his class) */}
      {off ? <OffseasonMiddle save={save} /> : (
        <div className="panel scroll list">
          {/* (9 Oct, the final tester: on a desktop the practice focus was under the fold of the game card while this column was
              mostly empty - the week's focus heads it, the country's games under it) */}
          {focusHere && <div className="matchup homefocus"><PracticeFocus save={save} commit={commit} opp={focusHere} /></div>}
          <h3 className="cap" style={focusHere ? { marginTop: '.8rem' } : undefined}>Around the country</h3>
          {featured.map((x) => {
            const inner = (<><div style={{ flex: '1 0 auto', maxWidth: '72%', display: 'grid', gap: '.25rem', justifyItems: 'start' }}><TeamLink save={save} id={x.awayTeamId} /><TeamLink save={save} id={x.homeTeamId} /></div>
              <span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', textAlign: 'right', flex: '0 1 auto', minWidth: 0, marginLeft: 'auto' }}>{x.result ? scoreFor(x) : x.gameType && x.gameType !== 'REGULAR' ? kindLabel(x) : ''}</span></>);
            // (an unplayed game is a row, not a button that does nothing - 7 Oct, the desk tester)
            return x.result && here(x) ? <div className="it" role="button" tabIndex={0} key={x.id} onClick={() => openBox(x)} onKeyDown={keyPress(() => openBox(x))}>{inner}</div> : <div className="it" key={x.id}>{inner}</div>;
          })}
        </div>)}
      {off ? <OffseasonOffers save={save} goTab={goTab} /> : (
        <div className="panel scroll stand">
          {/* (8 Oct, round-2 tester: an independent's "standings" were one row, Notre Dame's - the Top 10 instead) */}
          {me.conference === 'Independent' ? (<>
            <h3 className="cap">{(latestRanking(save)?.week ?? 0) === 0 ? 'Preseason Top 10' : 'Top 10'}</h3>
            <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', marginBottom: '.2rem' }}>{me.sourceSchool} is an independent: no conference standings.</div>
            <table className="stable tight homestand">
              <tbody>{cut(latestRanking(save)?.rows ?? [], 10).map((r) => r ? <tr key={r.teamId} className={r.teamId === user ? 'me' : ''}><td className="nm"><TeamLink save={save} id={r.teamId} /></td><td>{r.wins}–{r.losses}</td></tr> : <tr key="gap"><td colSpan={2} className="dim" style={{ textAlign: 'left' }}>…</td></tr>)}</tbody>
            </table>
          </>) : (<>
          <h3 className="cap">{me.conference} standings</h3>
          {/* (8 Oct, round-2 tester: "1-0" on top and "Won 54-21" on the card, and the standings still 0-0) */}
          {g?.result && <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', marginBottom: '.2rem' }}>Your game counts here when the week is finished.</div>}
          <table className="stable tight homestand confstand">
            <thead><tr><th /><th /><th>Conf</th><th>All</th></tr></thead>
            <tbody>{confRows.map((r) => r ? <tr key={r.teamId} className={r.teamId === user ? 'me' : ''}><td className="dim at">{r.at}</td><td className="nm"><TeamLink save={save} id={r.teamId} rank={false} /></td><td>{r.conferenceWins}–{r.conferenceLosses}</td><td>{r.wins}–{r.losses}</td></tr> : <tr key="gap"><td /><td colSpan={3} className="dim" style={{ textAlign: 'left' }}>…</td></tr>)}</tbody>
          </table>
          </>)}
          {last && (<>
            <h3 className="cap" style={{ marginTop: '1rem' }}>Last game</h3>
            {(() => { const inner = (<><span className={'pill ' + (last.result!.winnerId === user ? 'green' : 'red')}>{last.result!.winnerId === user ? 'W' : 'L'}</span>
              <span>{lookOf(save, last.awayTeamId).abbr} {last.result!.awayScore}, {lookOf(save, last.homeTeamId).abbr} {last.result!.homeScore}</span></>);
              return here(last) ? <button className="it lastgame" onClick={() => openBox(last)}>{inner}<span className="dim" style={{ marginLeft: 'auto' }}>Box score</span></button> : <div className="it lastgame">{inner}</div>; })()}
          </>)}
        </div>)}
    </div>
  );
}

/** Where the user stands when he has no game this week (7 Oct, the desk tester: a first-round bye read "No game for you this
 *  week - watch how the rest of it plays out", and being knocked out of the playoff was never said). */
function noGameLine(save: CareerSave): { title: string; body: string } {
  const user = save.userTeamId;
  if (save.phase === 'REGULAR_SEASON') return { title: 'Bye week', body: 'No game this week. Practice still runs and the rest of the country plays.' };
  if (save.phase === 'CONFERENCE_CHAMPIONSHIPS') return { title: 'No title game for you', body: `You are not in the ${save.programs[user]!.conference} championship game. The playoff field and the bowls are picked after this week.` };
  const opp = (g: SeasonGame) => lookOf(save, g.homeTeamId === user ? g.awayTeamId : g.homeTeamId).school;
  const post = save.season.schedule.filter((g) => g.result && (g.homeTeamId === user || g.awayTeamId === user) && g.gameType && g.gameType !== 'REGULAR' && g.gameType !== 'CONFERENCE_CHAMPIONSHIP').sort((a, b) => b.week - a.week)[0];
  if (post) {
    const won = post.result!.winnerId === user, score = scoreFor(post, user).slice(2);
    if (post.gameType === 'BOWL') return { title: 'Your season is over', body: `You ${won ? 'won' : 'lost'} the ${post.bowl ?? 'bowl game'} against ${opp(post)}, ${score}. The playoff plays on: watch how it ends.` };
    if (!won) return { title: 'Your season is over', body: `It ended in the ${(KIND_LABEL[post.gameType!] ?? 'playoff').toLowerCase()} against ${opp(post)}, ${score}. Watch how the rest of the playoff plays out.` };
  }
  const seed = (save.season.playoffField ?? []).indexOf(user) + 1;
  if (seed > 0 && seed <= 4 && !post) return { title: `A first-round bye as the #${seed} seed`, body: 'Seeds 1 to 4 skip the first round. You play in the quarterfinals next week, against the winner of a first-round game.' };
  if (!seed) return { title: 'No postseason game', body: 'You are not in the playoff and did not get a bowl game. Watch how the rest of it plays out.' };
  return { title: 'No game for you this week', body: 'Watch how the rest of it plays out.' };
}

/** The offseason's middle panel: who left and who joined (from the portal on, through the summer), or last season's
 *  champion and final Top 10 before anything has happened. */
function OffseasonMiddle({ save }: { save: CareerSave }) {
  // (6 Oct, the user: "I resolved the portal and didn't get to see who left" - and then "this is sloppy, I can't see
  // who joined": who left and who joined, each scrolling; the joined are the transfers and the class)
  const mine = (...k: string[]) => (save.news ?? []).filter((n) => k.includes(n.kind) && n.year === save.year);
  const ovr = (t: string) => +(t.match(/\((\d+)\)/)?.[1] ?? 0) || +(t.match(/^(\d)★/)?.[1] ?? 0) * 10;
  const out = mine('portal-out').sort((a, b) => ovr(b.text) - ovr(a.text)), inn = mine('portal-in', 'signed').sort((a, b) => (a.kind === b.kind ? ovr(b.text) - ovr(a.text) : a.kind === 'portal-in' ? -1 : 1));
  const short = (t: string) => t.replace(' has decided to leave you for the transfer portal', ' left').replace(' entered the transfer portal', ' left').replace(' transferred to you from ', ' from ').replace(' signed with you.', ' (recruit)');
  if (['PORTAL', 'HIGH_SCHOOL_RECRUITING', 'ROSTER_FINALIZATION', 'SPRING', 'SUMMER', 'PRESEASON'].includes(save.phase) && (out.length || inn.length)) return (
    <div className="panel offmid">
      <h3 className="cap">Who left · {out.length}</h3>
      <div className="scroll">{out.map((n) => <div key={n.id} className="row bad">{short(n.text)}</div>)}{!out.length && <div className="dim row">Nobody.</div>}</div>
      <h3 className="cap" style={{ marginTop: '.6rem' }}>Who joined · {inn.length}</h3>
      <div className="scroll">{inn.map((n) => <div key={n.id} className="row good">{short(n.text)}</div>)}{!inn.length && <div className="dim row">Nobody yet.</div>}</div>
    </div>);
  const c = save.history.champions[save.history.champions.length - 1];
  return (
    <div className="panel scroll list">
      <h3 className="cap">{c?.year ?? save.year} champion</h3>
      {c ? <div className="it"><TeamName save={save} id={c.teamId} rank={false} /><span className="dim" style={{ marginLeft: 'auto' }}>beat {lookOf(save, c.runnerUpTeamId).school}</span></div> : <div className="dim">—</div>}
      <h3 className="cap" style={{ marginTop: '1rem' }}>Final Top 10</h3>
      {((save.season.previousFinalPoll ?? latestRanking(save)?.rows) ?? []).slice(0, 10).map((r) => <div className="it" key={r.teamId}><span className="rkn">{r.rank}</span><TeamLink save={save} id={r.teamId} rank={false} /><span className="dim rec" style={{ marginLeft: 'auto' }}>{r.wins}–{r.losses}</span></div>)}
    </div>);
}

/** The offseason's right panel: the user's open offers (portal bids in the portal, recruiting offers otherwise) - ahead or
 *  behind - and the recruiting class he has so far. */
function OffseasonOffers({ save, goTab }: { save: CareerSave; goTab: (t: Tab) => void }) {
  const user = save.userTeamId, portal = save.phase === 'PORTAL';
  const offers = save.offers.filter((o) => o.teamId === user && o.status === 'ACTIVE' && o.kind === (portal ? 'PORTAL' : 'RECRUIT'));
  const rows = offers.map((o) => {
    if (portal) { const p = save.players[o.targetId]; const top = Math.max(0, ...save.offers.filter((x) => x.kind === 'PORTAL' && x.status === 'ACTIVE' && x.targetId === o.targetId && x.teamId !== user).map((x) => x.amount));
      return { id: o.id, name: p ? `${p.position} ${p.name} (${p.overall})` : o.targetId, amount: o.amount, ahead: o.amount >= top }; }
    const r = save.recruits.find((x) => x.id === o.targetId);
    if (!r || r.committedTeamId === user || r.signingStatus === 'SIGNED') return null;
    return { id: o.id, name: `${r.stars}★ ${r.position} ${r.name}`, amount: o.amount, ahead: r.interest[0]?.teamId === user };
  }).filter((x): x is { id: string; name: string; amount: number; ahead: boolean } => !!x).sort((a, b) => b.amount - a.amount);
  const cls = save.recruits.filter((r) => (r.signedTeamId ?? r.committedTeamId) === user).sort((a, b) => b.stars - a.stars);
  return (
    <div className="panel scroll">
      <h3 className="cap">{portal ? 'Your portal bids' : 'Your recruiting offers'} · {rows.length}</h3>
      {rows.map((x) => <div key={x.id} className="kv" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}><span>{x.name}</span><b className={x.ahead ? 'good' : 'bad'} title={x.ahead ? 'Your offer leads' : 'Another school leads'}>{money(x.amount)} {x.ahead ? '▲' : '▼'}</b></div>)}
      {!rows.length && <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>None open.</div>}
      <h3 className="cap" style={{ marginTop: '1rem' }}>Your recruiting class · {cls.length}</h3>
      {cls.map((r) => <div key={r.id} className="kv" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}><span>{r.stars}★ {r.position} {r.name}</span><span className="dim">{r.signingStatus === 'SIGNED' ? 'signed' : 'committed'}</span></div>)}
      {!cls.length && <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>Nobody yet.</div>}
      <button className="btn sm" style={{ marginTop: '.6rem' }} onClick={() => goTab('recruiting')}>Recruiting</button>
    </div>);
}

/** THE SEASON'S END (7 Oct, the desk tester: win the title game and the season just ended - "You win", one card of scores,
 *  then Scheduling: no champion, no record, no Heisman). The national champion, your season, the Heisman and the money the
 *  postseason earned, before the offseason starts. */
function SeasonRecap({ save, onDone, goTab }: { save: CareerSave; onDone: () => void; goTab: (t: Tab) => void }) {
  const user = save.userTeamId, year = save.season.year;
  const champ = save.history.champions.find((c) => c.year === year), mine = champ?.teamId === user;
  const vote = (save.history.heismans ?? []).find((v) => v.year === year);
  const rec = recordOf(save, user), final = latestRanking(save)?.rows.find((r) => r.teamId === user);
  const post = save.season.schedule.filter((g) => g.result && (g.homeTeamId === user || g.awayTeamId === user) && g.gameType && g.gameType !== 'REGULAR').sort((a, b) => a.week - b.week);
  const pay = postseasonPay(save.season.schedule, user);
  const school = (id: string) => lookOf(save, id).school;
  return (
    <div className="hubgrid homegrid">
      <div className="panel matchcard">
        <h3 className="cap">The {year} season is over</h3>
        {champ && (mine
          ? <><div className="verdict good">National champions!</div><div style={{ fontSize: '.95rem' }}>You beat {school(champ.runnerUpTeamId)} {champ.score} in the title game.</div></>
          : <><div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>National champion</div><div style={{ display: 'flex', alignItems: 'center', gap: '.6rem', margin: '.3rem 0' }}><Crest team={lookOf(save, champ.teamId)} size="lg" /><div><div style={{ font: '700 1.4rem Inter' }}>{school(champ.teamId)}</div><div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>beat {school(champ.runnerUpTeamId)} {champ.score}</div></div></div></>)}
        <h3 className="cap" style={{ marginTop: '1rem' }}>Your season</h3>
        <div className="kv"><span>Record</span><b>{rec.w}–{rec.l}{rec.cw + rec.cl ? <span className="dim" style={{ fontWeight: 500 }}> ({rec.cw}–{rec.cl} in the {save.programs[user]!.conference})</span> : null}</b></div>
        <div className="kv"><span>Final ranking</span><b>{final && final.rank <= 25 ? `#${final.rank}` : 'Unranked'}</b></div>
        {post.map((g) => <div className="kv" key={g.id}><span>{gameLabel(g)}</span><b className={g.result!.winnerId === user ? 'good' : 'bad'}>{scoreFor(g, user)} <span className="dim" style={{ fontWeight: 500 }}>vs {school(g.homeTeamId === user ? g.awayTeamId : g.homeTeamId)}</span></b></div>)}
        {!post.length && <div className="kv"><span>Postseason</span><b className="dim">no bowl game</b></div>}
        <div className="kv"><span>Postseason money</span><b className={pay ? 'good' : 'dim'}>{pay ? `+${money(pay)} to next year's budget` : 'none'}</b></div>
        {/* (8 Oct, round-3 tester: "Contract ending" was on the game weeks' card only - not here or on Scheduling, the last two
            screens before the coaches leave) */}
        <ShortRooms save={save} goTab={goTab} />
        <div style={{ flex: 1 }} />
        {/* (the backup line sits with the button, on screen on a phone - in the card it was below the fold) */}
        <div className="opts" style={{ paddingTop: '.5rem' }}><BackupNudge save={save} /><button className="btn primary wide" onClick={onDone}>On to the offseason</button></div>
      </div>
      <div className="panel scroll wraplines">
        <h3 className="cap">{year} Heisman Trophy</h3>
        <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))', marginBottom: '.2rem' }}>Voted after championship week: the records are before the bowls and the playoff.</div>
        {vote ? vote.finalists.map((c, i) => (
          <div className={'lead' + (c.teamId === user ? ' me' : '')} key={c.playerId}>
            <span className={i === 0 ? 'gold' : 'dim'}>{i === 0 ? '★' : i + 1}</span><Crest team={lookOf(save, c.teamId)} size="sm" />
            <div><b>{c.name}</b>{i === 0 ? <span className="gold"> - winner</span> : null}<small>{c.position} · {lookOf(save, c.teamId).abbr} ({c.record} at the vote) · {c.line}</small></div>
            <span className="v">{c.points}</span>
          </div>)) : <div className="dim">No vote this year.</div>}
      </div>
      <div className="panel scroll list">
        <h3 className="cap">Final Top 10</h3>
        {(latestRanking(save)?.rows ?? []).slice(0, 10).map((r) => <div className={'it' + (r.teamId === user ? ' on' : '')} key={r.teamId}><span className="rkn">{r.rank}</span><TeamLink save={save} id={r.teamId} rank={false} /><span className="dim rec" style={{ marginLeft: 'auto' }}>{r.wins}–{r.losses}</span></div>)}
      </div>
    </div>);
}

// KEEPING THE CAREER (9 Oct, getting ready to launch: a career lives only in this browser). An iPhone's or iPad's Safari
// erases a website's storage after about a week unvisited - the career with it - unless the game is on the Home Screen.
// Said once on this device (prefs 'safariNotice'), after the first-visit tip, with the backup at hand. The tip's look (ui/Tip.tsx).
// (10 Oct, the night phone tester: it came only on the next visit to Home - it now shows as the tip is put away, 'simcfb:tip')
function SafariNotice({ save, wait }: { save: CareerSave; wait: boolean }) {
  const [open, setOpen] = useState(() => isIos() && !fromHomeScreen() && !prefs.get('safariNotice', false));
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((x) => x + 1); window.addEventListener('simcfb:tip', f); return () => window.removeEventListener('simcfb:tip', f); }, []);
  if (!open || (wait && !tipsSeen.has('home') && !prefs.get('tip.home', false))) return null;
  const done = () => { prefs.set('safariNotice', true); setOpen(false); };
  return (
    <div className="overlay tipov" onClick={done}>
      <div className="panel tippanel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keep your career safe">
        <h4>Keep your career safe</h4>
        <ul><li>Safari can erase your career if you don't visit for a week. Add SimCFB to your Home Screen (tap <b>Share</b>, then <b>Add to Home Screen</b>), or back up your career now.</li></ul>
        <div className="tipacts">
          <button className="btn primary" data-autofocus onClick={async () => { await exportCareer(save); done(); }}>Back up</button>
          <button className="btn" onClick={done}>Got it</button>
        </div>
      </div>
    </div>);
}
/** A season done is a lot to lose: one line when the career was never backed up, or not for a month (the title says it too). */
function BackupNudge({ save }: { save: CareerSave }) {
  const [, bump] = useState(0);
  const at = lastBackup(save.careerId);
  if (at && Date.now() - at < 30 * 864e5) return null;
  return (
    <div className="backupnote stale" style={{ margin: 0, maxWidth: 'none', textAlign: 'left' }}>
      {at ? 'Your last backup is over a month old.' : 'This career has never been backed up.'} It lives only in this browser. <button className="linkbtn" onClick={async () => { await exportCareer(save); bump((x) => x + 1); }}>Back it up now</button>
    </div>);
}

const OFFSEASON_COPY: Record<string, { title: string; body: string; action: string; tab?: Tab; tabLabel?: string }> = {
  SCHEDULE_SELECTION: { title: 'Scheduling', body: 'Pick next year\'s non-conference games: tougher opponents pay more into next year\'s budget. Continue and the staff fills any open dates.', action: 'Lock the schedule, start the offseason' },
  RETENTION: { title: 'Retention', body: 'Players decide whether to stay. Underpaid players, and backups with no path to the field, may enter the portal. With Auto manage on (Recruiting tab) your staff pays the players it wants to keep what they ask, best first, as far as the money goes; otherwise raise salaries yourself on the Roster tab.', action: 'Resolve retention', tab: 'roster', tabLabel: 'Roster and salaries' },
  PORTAL: { title: 'The transfer portal', body: 'Players from every program, and the best of the Group of Five and FCS moving up, are on the market. Four rounds of bidding: every program makes or raises its offers each round, and a player with a clear best offer may sign. A bid costs nothing while it stands: his NIL comes out of your budget when he picks you (and he passes you over if the money is not there then). Your open bids together can come to at most 1.5x what you have available. Watch who is outbidding you on the Recruiting tab and raise before the next round.', action: 'Next portal round', tab: 'recruiting', tabLabel: 'Portal offers' },
  HIGH_SCHOOL_RECRUITING: { title: 'Signing day', body: 'Recruits with your offer sign, or go to the program they like best. Most sign early; the rest sign on the late day.', action: 'Signing day', tab: 'recruiting', tabLabel: 'Recruiting board' },
  ROSTER_FINALIZATION: { title: 'Summer: the rosters are set', body: 'Every program fills its open places to 105: first with the best transfers still on the market it can pay (the summer portal), then with walk-ons. Then the next recruiting class goes on the board.', action: 'Set the rosters' },
  SPRING: { title: 'Offseason development', body: 'Spring practice, summer workouts and preseason camp: seventeen weeks of development for every player, run by your staff (development and recruiting, by your plan on the Practice tab or the staff\'s). One click, then the report on who grew.', action: 'Run the offseason' },
  SUMMER: { title: 'Summer workouts', body: 'Eight weeks of development and recruiting. Each week practices by itself, by the plan on the Practice tab.', action: 'Next week', tab: 'practice', tabLabel: 'Practice plan' },
  PRESEASON: { title: 'Preseason camp', body: 'Four weeks, then the season. Each week practices by itself, by the plan on the Practice tab.', action: 'Next week', tab: 'practice', tabLabel: 'Practice plan' },
};
function OffseasonCard({ save, onStep, goTab }: { save: CareerSave; onStep: (label: string, fn: (s: CareerSave) => CareerSave) => void; goTab: (t: Tab) => void }) {
  const c0 = OFFSEASON_COPY[save.phase] ?? { title: save.phase, body: '', action: 'Continue' };
  // (the portal's spring window: the same screen, after signing day)
  const c = save.phase === 'PORTAL' && save.portalWindow === 'SPRING' ? { ...c0, title: 'The spring portal', body: 'After signing day: the players who lost their place to the new arrivals, and last winter\'s unsigned at lower asks. Two rounds of bidding, then the summer: the rosters are set.' } : c0;
  const practicing = ['SPRING', 'SUMMER', 'PRESEASON'].includes(save.phase);
  const label = save.phase === 'HIGH_SCHOOL_RECRUITING' ? (save.recruits.some((r) => r.signingStatus === 'SIGNED') ? 'Late signing day' : 'Early signing day') : save.phase === 'PORTAL' ? `${save.portalWindow === 'SPRING' ? 'Spring' : 'Winter'} portal, round ${(save.portalRound ?? 0) + 1} of ${portalRounds(save)}` : c.action;
  return (<>
    <h3 className="cap">{save.year} offseason</h3>
    <div style={{ font: '600 1.6rem Inter', margin: '.3rem 0 .5rem' }}>{c.title}{practicing ? ` · week ${save.practice.week}` : ''}</div>
    {/* (8 Oct, round-3 tester: on a phone "No head coach, no offensive coordinator" was below the fold, under the budget - and
        Resolve retention hired a $7.85M head coach without a word. The warnings come first, and say who the staff would hire) */}
    <ShortRooms save={save} goTab={goTab} />
    <div className="dim" style={{ fontSize: '.95rem', lineHeight: 1.5 }}>{c.body}</div>
    {c.tab && <button className="btn" style={{ marginTop: '.8rem' }} onClick={() => goTab(c.tab!)}>{c.tabLabel}</button>}
    {save.phase !== 'SCHEDULE_SELECTION' && <BudgetReport save={save} />}
    <div style={{ flex: 1 }} />
    {/* (7 Oct, the phone tester: Resolve retention, the portal rounds and Signing day were the last thing in a card that
        scrolls, below the screen - like Play game before: on screen at the bottom, .panel.matchcard > .opts) */}
    <div className="opts" style={{ gap: '.45rem', paddingTop: '.5rem' }}>
      {practicing && save.phase !== 'SPRING' && <button className="btn wide" onClick={() => onStep('To the season', (s) => { let n = s, i = 0; while (n.phase !== 'REGULAR_SEASON' && i++ < 40) n = offseasonStep(n); return n; })}>Skip to the season</button>}
      <button className="btn primary wide" onClick={async () => {
        // (overnight 7 Oct: with Auto manage off and no raises given, "Resolve retention" let 44 players walk - an 85 QB among
        // them - with no word first. Say how many are likely to go.)
        if (save.phase === 'RETENTION' && !save.staffRecruits) {
          const me = save.programs[save.userTeamId]!, mag = programMagnetism(me), base = save.retentionBase ?? {};
          const raised = me.roster.some((id) => (save.players[id]?.salary ?? 0) > (base[id] ?? Infinity));
          const risks = me.roster.map((id) => save.players[id]).filter((p) => p).map((p) => retentionAssessment(p!, mag).probability);
          const likely = Math.round(risks.reduce((a, b) => a + b, 0)), very = risks.filter((r) => r >= .5).length;
          if (!raised && likely >= 5 && !await askConfirm(`Auto manage is off and you have not given any raises: about ${likely} of your players are likely to leave.\n\nResolve retention anyway? (Cancel, then press Staff's raises on the Roster tab, or raise players yourself.)`)) return;
        }
        if (!await confirmOffseasonStep(save)) return;
        onStep(label, save.phase === 'SPRING' ? runOffseasonDevelopment : offseasonStep);
      }}>{label}</button>
    </div>
  </>);
}

// ------------------------------------------------------------------ the week around the country
function Week({ save, onDone, openBox, box, closeBox }: { save: CareerSave; onDone: (s: CareerSave) => void; openBox: (g: SeasonGame) => void; box: { box: BoxScore; head: string } | null; closeBox: () => void }) {
  const [state, setState] = useState(save);
  const [scores, setScores] = useState<Record<string, BoxScore>>({});
  const [done, setDone] = useState<CareerSave | null>(null);
  const [err, setErr] = useState('');
  // (9 Oct, the owner: the week's scores and their box scores opened no team - a team's name opens it here too, as on Scores)
  const [teamOpen, setTeamOpen] = useState<string | null>(null);
  const games = useMemo(() => weekGames(save).slice().sort((a, b) => ((rankOf(save, a.homeTeamId) ?? 50) + (rankOf(save, a.awayTeamId) ?? 50)) - ((rankOf(save, b.homeTeamId) ?? 50) + (rankOf(save, b.awayTeamId) ?? 50))), [save]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    finishWeek(save, workerRunner, (b, s) => {
      const g = s.season.schedule.find((x) => x.id === b.id)!;
      void saveCareerGameArchive(careerArchiveFromGame(s, g, b));
      setState(s); setScores((m) => ({ ...m, [b.id]: b }));
    }).then((next) => setDone(next)).catch((e) => { console.error(e); setErr(String(e.message || e)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const n = games.filter((g) => g.result || scores[g.id]).length;
  // (8 Oct, round-4 tester, keyboard only: the focus was lost with the Finish the week button - Continue takes it when it can be pressed)
  const goOn = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (done && usingKeyboard()) goOn.current?.focus(); }, [done]);
  return (
    <OpenTeam.Provider value={setTeamOpen}>
    <div className="screen">
      <Stadium />
      <div className="topbar" style={{ position: 'relative' }}>
        <Logo /><div className="tabs"><button className="on" tabIndex={-1}>{weekLabel(save.season.week, save)} · around the country</button></div>
        <div className="statpill"><span className="k">Final</span>{n}/{games.length}</div>
        <UpdateChip />
      </div>
      <div className="panel" style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, marginTop: '.7rem' }}>
        <div className="bar" style={{ marginBottom: '.7rem' }}><div style={{ width: `${Math.round(n / Math.max(1, games.length) * 100)}%`, background: 'var(--good)', transition: 'width .2s' }} /></div>
        {err && <div className="bad">The week stopped: {err}</div>}
        <div className="scoregrid scroll">
          {games.map((g) => {
            const b = scores[g.id], r = g.result || (b && { homeScore: b.score.home, awayScore: b.score.away, winnerId: b.score.home > b.score.away ? g.homeTeamId : g.awayTeamId });
            const live = state.season.schedule.find((x) => x.id === g.id) ?? g;
            const inner = (<>
                {[g.awayTeamId, g.homeTeamId].map((id) => (
                  <div key={id} className={'row' + (r && r.winnerId === id ? ' win' : '')}>
                    <TeamLink save={save} id={id} /><span className="pts">{r ? (id === g.homeTeamId ? r.homeScore : r.awayScore) : ''}</span>
                  </div>))}
                <small className="dim">{r ? 'Final' : 'Playing…'}{g.homeTeamId === save.userTeamId || g.awayTeamId === save.userTeamId ? ' · your game' : ''}</small></>);
            // (a card that holds team links is not itself a button: the Scores tab's card)
            return r ? <div key={g.id} className="scorecard" role="button" tabIndex={0} onClick={() => openBox(live)} onKeyDown={keyPress(() => openBox(live))}>{inner}</div>
              : <div key={g.id} className="scorecard pending">{inner}</div>;
          })}
        </div>
        <button ref={goOn} className="btn primary" style={{ marginTop: '.7rem', alignSelf: 'flex-end', minWidth: '14rem' }} disabled={!done} onClick={() => done && onDone(done)}>{done ? 'Continue' : 'Playing the games…'}</button>
      </div>
      {box && <BoxModal save={state} box={box} onClose={closeBox} />}
      {teamOpen && <TeamView save={state} teamId={teamOpen} onClose={() => setTeamOpen(null)} />}
    </div>
    </OpenTeam.Provider>
  );
}

// ------------------------------------------------------------------ the season's tabs
function Schedule({ save, openBox }: { save: CareerSave; openBox: (g: SeasonGame) => void }) {
  const user = save.userTeamId, here = useBoxHere();
  // (8 Oct, the owner: "here I should be able to click on a team just like I can in other screens" - the opponent's name opens
  // the team; the row itself still opens a played game's box score)
  const [team, setTeam] = useState<string | null>(null);
  const games = save.season.schedule.filter((g) => g.homeTeamId === user || g.awayTeamId === user).sort((a, b) => a.week - b.week);
  // (7 Oct, the desk tester: the schedule skipped the bye weeks without a word - each open week of the regular season is a row)
  const lastWeek = Math.max(0, ...save.season.schedule.filter((g) => !g.gameType || g.gameType === 'REGULAR').map((g) => g.week));
  const byes = Array.from({ length: lastWeek }, (_, i) => i + 1).filter((w) => !games.some((g) => g.week === w));
  const rows = [...games.map((g) => ({ week: g.week, g })), ...byes.map((week) => ({ week, g: null }))].sort((a, b) => a.week - b.week);
  const missing = games.some((g) => g.result && !here(g));
  return (
    <div className="panel scroll" style={{ flex: 1 }}>
      {team && <TeamView save={save} teamId={team} onClose={() => setTeam(null)} />}
      <h3 className="cap">{save.year} schedule</h3>
      <table className="stable sched">
        <thead><tr><th>Week</th><th style={{ textAlign: 'left' }}>Opponent</th><th /><th>Result</th></tr></thead>
        <tbody>{rows.map(({ week, g }) => {
          if (!g) return (<tr key={`bye-${week}`}><td>{week}</td><td style={{ textAlign: 'left' }} className="dim">Bye</td><td /><td className="dim">{week === save.season.week ? 'This week' : ''}</td></tr>);
          const opp = g.homeTeamId === user ? g.awayTeamId : g.homeTeamId, open = !!g.result && here(g);
          return (<tr key={g.id} className={open ? 'click' : ''} onClick={() => open && openBox(g)}>
            <td>{g.week <= 14 ? g.week : kindLabel(g)}</td>
            <td style={{ textAlign: 'left' }}><span className="dim">{g.homeTeamId === user || isNeutralSite(g) ? 'vs ' : 'at '}</span><button className="teamlink" title="Their team: roster, schedule and stats" onClick={(e) => { e.stopPropagation(); setTeam(opp); }}><TeamName save={save} id={opp} /></button>{isNeutralSite(g) && <span className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}> · neutral site{realSite(g) ? `: ${realSite(g)}` : ''}</span>}</td>
            <td>{g.protectedRivalry ? <span className="pill red">Rivalry</span> : g.conferenceGame ? <span className="pill">Conf</span> : null}</td>
            <td className={g.result ? (g.result.winnerId === user ? 'good' : 'bad') : 'dim'}>{g.result ? scoreFor(g, user) : g.week === save.season.week ? 'This week' : ''}</td>
          </tr>);
        })}</tbody>
      </table>
      <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', padding: '.4rem 0' }}>Tap a team's name to see the team; tap a played game for its box score.{missing ? ` ${NO_BOX_NOTE}` : ''}{save.archivedGames.length ? ' Past seasons are under History.' : ''}</div>
    </div>
  );
}
function Scores({ save, openBox }: { save: CareerSave; openBox: (g: SeasonGame) => void }) {
  const here = useBoxHere();
  const played = [...new Set(save.season.schedule.filter((g) => g.result).map((g) => g.week))].sort((a, b) => a - b);
  const [week, setWeek] = useState(played[played.length - 1] ?? 1);
  if (!played.length) return <div className="panel" style={{ flex: 1 }}><div className="dim">No games played yet this season.</div></div>;
  const games = weekGames(save, week).filter((g) => g.result).sort((a, b) => ((rankOf(save, a.homeTeamId) ?? 50) + (rankOf(save, a.awayTeamId) ?? 50)) - ((rankOf(save, b.homeTeamId) ?? 50) + (rankOf(save, b.awayTeamId) ?? 50)));
  return (
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
      <div className="ftabs"><span className="dim" style={{ alignSelf: 'center', fontSize: 'max(.85rem, var(--fs-min))', marginRight: '.2rem' }}>Week</span>
        {played.map((w) => <button key={w} className={week === w ? 'on' : ''} onClick={() => setWeek(w)}>{w <= 14 ? w : (save.season.playoffField ? ['Conf', '1st rd · bowls', 'QF', 'SF', 'Title'] : ['Conf', 'QF', 'SF', 'Final'])[w - 15] ?? `Wk ${w}`}</button>)}</div>
      {games.some((g) => !here(g)) && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginBottom: '.4rem' }}>{NO_BOX_NOTE}</div>}
      <div className="scoregrid scroll">
        {games.map((g) => {
          const inner = (<>{[g.awayTeamId, g.homeTeamId].map((id) => (
            <div key={id} className={'row' + (g.result!.winnerId === id ? ' win' : '')}><TeamLink save={save} id={id} /><span className="pts">{id === g.homeTeamId ? g.result!.homeScore : g.result!.awayScore}</span></div>))}
            <small className="dim">{g.gameType && g.gameType !== 'REGULAR' ? kindLabel(g) : 'Final'}</small></>);
          return here(g) ? <div key={g.id} className="scorecard" role="button" tabIndex={0} onClick={() => openBox(g)} onKeyDown={keyPress(() => openBox(g))}>{inner}</div> : <div key={g.id} className="scorecard nobox">{inner}</div>;
        })}
      </div>
    </div>
  );
}
/** THE PLAYOFF (7 Oct, the desk tester: there was no bracket anywhere, a first-round bye read "No game for you this week"):
 *  the twelve seeds and every round's games and results, from the season's schedule (career/playoff.ts reads it). */
function Playoff({ save, openBox }: { save: CareerSave; openBox: (g: SeasonGame) => void }) {
  const user = save.userTeamId, here = useBoxHere();
  const b = useMemo(() => playoffBracket(save) ?? (playoffYears(save)[0] ? playoffBracket(save, playoffYears(save)[0]!) : null), [save]);
  if (!b) return <div className="panel" style={{ flex: 1 }}><div className="dim">The twelve-team playoff field is picked after championship week: the four best conference champions and the eight best of the rest, seeded by the Top 25.</div></div>;
  const ROUND_NAMES = b.size === 12 ? ['First round', 'Quarterfinals', 'Semifinals', 'National Championship'] : ['Quarterfinals', 'Semifinals', 'National Championship'];
  const side = (id: string, seed: number | null, g: SeasonGame) => (
    <div className={'row' + (g.result?.winnerId === id ? ' win' : '') + (id === user ? ' me' : '')}><span className="rk" style={{ width: '1.3rem' }}>{seed ?? ''}</span><TeamLink save={save} id={id} rank={false} /><span className="pts">{g.result ? (id === g.homeTeamId ? g.result.homeScore : g.result.awayScore) : ''}</span></div>);
  return (
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <h3 className="cap">{b.year} playoff{b.champion ? ` · champion: ${lookOf(save, b.champion).school}` : ''}</h3>
      <div className="playoffview scroll">
        <div className="pocol">
          <h3 className="cap">The field</h3>
          {b.field.map((f) => <div key={f.teamId} className={'poseed' + (f.teamId === user ? ' me' : '')}><span className="rkn">{f.seed}</span><TeamLink save={save} id={f.teamId} rank={false} />{b.size === 12 && f.seed <= 4 && <span className="dim" style={{ marginLeft: 'auto', fontSize: 'max(.78rem, var(--fs-min))' }}>bye</span>}</div>)}
        </div>
        {ROUND_NAMES.map((name) => {
          const r = b.rounds.find((x) => x.label === name);
          return (
            <div className="pocol" key={name}>
              <h3 className="cap">{name}</h3>
              {r ? r.games.map((v) => {
                const inner = (<>{side(v.awayTeamId, v.awaySeed, v.game)}{side(v.homeTeamId, v.homeSeed, v.game)}<small className="dim">{v.game.bowl ? `${v.game.bowl} · ` : ''}{v.played ? 'Final' : v.game.week === save.season.week ? 'This week' : 'To play'}</small></>);
                return v.played && here(v.game) ? <div key={v.game.id} className="scorecard" role="button" tabIndex={0} onClick={() => openBox(v.game)} onKeyDown={keyPress(() => openBox(v.game))}>{inner}</div> : <div key={v.game.id} className="scorecard nobox">{inner}</div>;
              }) : <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>When the round before is played.</div>}
            </div>);
        })}
      </div>
    </div>
  );
}
/** HISTORY (8 Oct, round-4 tester: from retention on, Season showed the new year only - last year's record, schedule and
 *  box scores, and the past recruiting classes, could not be reached). Your program year by year, read from what the save
 *  keeps: the games of past seasons (archivedGames) and this one's, the champions and the Heisman votes, the recruits
 *  (a signed recruit's id carries his class year), and the final ranking and class rank (yearLog.ts - kept from 8 Oct on;
 *  before that, last season's final poll only). A year opens to its games - box scores where this device has them - and
 *  the class that arrived that year. */
function History({ save, openBox }: { save: CareerSave; openBox: (g: SeasonGame) => void }) {
  const user = save.userTeamId, me = save.programs[user]!, here = useBoxHere();
  const [open, setOpen] = useState<number | null>(null);
  const years = useMemo(() => {
    const mine = (g: SeasonGame) => !!g.result && (g.homeTeamId === user || g.awayTeamId === user);
    const yearOf = (g: SeasonGame) => +(g.id.match(/^(\d{4})-/)?.[1] ?? g.result?.archiveId.split(':')[1] ?? 0);
    const games = new Map<number, SeasonGame[]>(), classes = new Map<number, CareerPlayer[]>();
    const add = <T,>(m: Map<number, T[]>, y: number, x: T) => { const l = m.get(y); if (l) l.push(x); else m.set(y, [x]); };
    for (const g of save.archivedGames) if (mine(g)) add(games, yearOf(g), g);
    for (const g of save.season.schedule) if (mine(g)) add(games, save.season.year, g);
    for (const p of Object.values(save.players)) { const m = p.id.startsWith(user + '-') ? p.id.slice(user.length + 1).match(/^(\d{4})-recruit-/) : null; if (m) add(classes, +m[1]!, p); }
    return [...new Set([...games.keys(), ...classes.keys()])].filter((y) => y > 0).sort((a, b) => b - a).map((y) => ({
      y, games: (games.get(y) ?? []).sort((a, b) => a.week - b.week),
      cls: (classes.get(y) ?? []).sort((a, b) => b.recruitingStars - a.recruitingStars || b.overall - a.overall),
    }));
  }, [save.archivedGames, save.season, save.players, user]);
  const ranked = (rank: number | null | undefined) => (rank == null ? 'Unranked' : rank <= 25 ? `#${rank}` : 'Unranked');
  const finalRank = (y: number): string | null => {
    const at = (rows?: readonly { teamId: string; rank: number }[]) => { if (!rows?.length) return null; return ranked(rows.find((r) => r.teamId === user)?.rank); };
    if (y === save.season.year) { const r = at(latestRanking(save)?.rows); return !r || save.phase === 'SCHEDULE_SELECTION' ? r : save.season.schedule.some((g) => g.result) ? `${r} now` : `${r} preseason`; }
    if (y === save.season.year - 1 && save.season.previousFinalPoll) return at(save.season.previousFinalPoll);
    const l = save.yearLog?.[y]; return l && 'finalRank' in l ? ranked(l.finalRank) : null;
  };
  const won = (g: SeasonGame) => g.result!.winnerId === user;
  const postseason = (games: SeasonGame[]) => {
    const out: string[] = [], ccg = games.find((g) => g.gameType === 'CONFERENCE_CHAMPIONSHIP');
    if (ccg) out.push(won(ccg) ? `${me.conference} champions` : `lost the ${me.conference} title game`);
    const last = games.filter((g) => g.gameType && g.gameType !== 'REGULAR' && g.gameType !== 'CONFERENCE_CHAMPIONSHIP').at(-1);
    if (last) out.push(last.gameType === 'NATIONAL_CHAMPIONSHIP' ? (won(last) ? 'won the national title' : 'lost the national title game')
      : last.gameType === 'BOWL' ? `${won(last) ? 'won' : 'lost'} the ${last.bowl ?? 'bowl game'}`
        : `${won(last) ? 'won' : 'out in'} the ${(KIND_LABEL[last.gameType!] ?? 'playoff').toLowerCase()}`);
    return out.join(' · ');
  };
  const missing = years.some(({ games }) => games.some((g) => !here(g)));
  if (!years.length) return <div className="panel" style={{ flex: 1 }}><h3 className="cap">History</h3><div className="dim">Your first season is under way: each year shows here as it is played, with its games and its recruiting class.</div></div>;
  return (
    <div className="panel scroll" style={{ flex: 1 }}>
      <h3 className="cap">{me.sourceSchool} by year</h3>
      <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginBottom: '.3rem' }}>Tap a year for its games and its recruiting class.</div>
      {years.map(({ y, games, cls }) => {
        const w = games.filter(won).length, l = games.length - w;
        const conf = games.filter((g) => g.conferenceGame && (!g.gameType || g.gameType === 'REGULAR')), cw = conf.filter(won).length, cl = conf.length - cw;
        const live = y === save.season.year && save.phase !== 'SCHEDULE_SELECTION';
        const champ = save.history.champions.some((c) => c.year === y && c.teamId === user);
        const heis = (save.history.heismans ?? []).find((v) => v.year === y && v.winner.teamId === user);
        const log = save.yearLog?.[y], rank = finalRank(y), post = postseason(games), isOpen = open === y;
        return (
          <div key={y} className={'histyear' + (isOpen ? ' open' : '')}>
            <button className="histrow" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : y)}>
              <b className="hy">{y}</b>
              <span className="hrec">{games.length ? <>{w}–{l}{cw + cl ? <small className="dim"> · {cw}–{cl} conf</small> : null}</> : <span className="dim">to come</span>}</span>
              <span className="hrank" title={live ? 'In the Top 25 now' : 'Final ranking'}>{rank ?? <span className="dim">—</span>}</span>
              <span className="hpost dim">{post || (live ? (games.length ? 'season under way' : '') : games.length ? 'no bowl' : '')}</span>
              {champ && <span className="pill gold">National champions</span>}
              {heis && <span className="pill gold">Heisman: {heis.winner.position} {heis.winner.name}</span>}
              <span className="dim hmore">{isOpen ? 'Hide' : 'Open'}</span>
            </button>
            {isOpen && (
              <div className="histbody">
                <div>
                  <h3 className="cap" style={{ fontSize: 'max(.75rem, var(--fs-min))' }}>{y} games</h3>
                  {games.length ? <table className="stable sched"><tbody>{games.map((g) => {
                    const opp = g.homeTeamId === user ? g.awayTeamId : g.homeTeamId, box = here(g);
                    return (<tr key={g.id} className={box ? 'click' : ''} onClick={() => box && openBox(g)}>
                      <td className="dim" style={{ whiteSpace: 'nowrap' }}>{g.week <= 14 ? `Wk ${g.week}` : kindLabel(g)}</td>
                      <td style={{ textAlign: 'left' }}><span className="dim">{g.homeTeamId === user || isNeutralSite(g) ? 'vs ' : 'at '}</span><TeamLink save={save} id={opp} rank={false} /></td>
                      <td className={won(g) ? 'good' : 'bad'} style={{ whiteSpace: 'nowrap' }}>{scoreFor(g, user)}{box ? <span className="dim" style={{ fontSize: 'max(.72rem, var(--fs-min))' }}> · box</span> : null}</td>
                    </tr>); })}</tbody></table> : <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>No games played yet.</div>}
                </div>
                <div>
                  <h3 className="cap" style={{ fontSize: 'max(.75rem, var(--fs-min))' }}>Recruiting class of {y}</h3>
                  {log?.classRank != null && <div className="kv"><span>Class rank</span><b>#{log.classRank}</b></div>}
                  {cls.length ? <>
                    <div className="kv"><span>Signed</span><b>{log?.classCommits ?? cls.length} · {(cls.reduce((a, p) => a + p.recruitingStars, 0) / cls.length).toFixed(1)}★ avg</b></div>
                    {cls.map((p) => <div key={p.id} className="kv" style={{ fontSize: 'max(.82rem, var(--fs-min))' }}><span>{p.recruitingStars}★ {p.position} {p.name}</span><span className={p.teamId === user ? '' : 'dim'}>{p.teamId === user ? `${p.class} · ${p.overall}` : p.teamId ? `now at ${lookOf(save, p.teamId).school}` : 'left'}</span></div>)}
                  </> : <div className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))' }}>{y === save.year && ['RETENTION', 'PORTAL', 'HIGH_SCHOOL_RECRUITING'].includes(save.phase) ? 'Signs on signing day.' : 'No class signed this year (a career starts mid-cycle, with the class already on the roster).'}</div>}
                </div>
              </div>)}
          </div>);
      })}
      {missing && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', padding: '.4rem 0' }}>{NO_BOX_NOTE}</div>}
      {years.some(({ y }) => finalRank(y) === null && y < save.season.year) && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', padding: '.2rem 0' }}>—: that year's final ranking was not kept (it is now, as each season ends).</div>}
    </div>
  );
}
// (9 Oct, the final tester: the names on the Top 25 and the standings did not look like links - they are, as on Schedule and Home)
function Rankings({ save }: { save: CareerSave }) {
  const [team, setTeam] = useState<string | null>(null);
  const r = latestRanking(save), rows = (r?.rows ?? []).slice(0, 25);
  const col = (list: typeof rows) => (
    <table className="stable"><tbody>{list.map((x) => {
      const mv = x.previousRank == null || x.previousRank > 25 ? null : x.previousRank - x.rank;
      return (<tr key={x.teamId} className={'click' + (x.teamId === save.userTeamId ? ' me' : '')} onClick={() => setTeam(x.teamId)}>
        <td style={{ width: '2rem' }}><b>{x.rank}</b></td><td style={{ textAlign: 'left' }}><TeamLink save={save} id={x.teamId} rank={false} /></td>
        <td>{x.wins}–{x.losses}</td><td style={{ width: '3rem' }} className={mv == null ? 'dim' : mv > 0 ? 'good' : mv < 0 ? 'bad' : 'dim'}>{mv == null ? '' : mv > 0 ? `▲${mv}` : mv < 0 ? `▼${-mv}` : '–'}</td></tr>);
    })}</tbody></table>
  );
  return (<>
    {team && <TeamView save={save} teamId={team} start="schedule" onClose={() => setTeam(null)} />}
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <h3 className="cap">{!r || r.week === 0 ? 'Preseason Top 25' : `Top 25 · ${weekLabel(r.week).toLowerCase()}`}</h3>
      <div className="twocol scroll">{col(rows.slice(0, 13))}{col(rows.slice(13))}</div>
      <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginTop: '.4rem' }}>Tap a team for its schedule, results and stats.</div>
    </div>
  </>);
}
function Standings({ save }: { save: CareerSave }) {
  const [conf, setConf] = useState(save.programs[save.userTeamId]!.conference);
  const [team, setTeam] = useState<string | null>(null);
  const rows = save.season.standings.filter((r) => save.programs[r.teamId]!.conference === conf);
  return (<>
    {team && <TeamView save={save} teamId={team} start="schedule" onClose={() => setTeam(null)} />}
    <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="ftabs">{['SEC', 'Big Ten', 'ACC', 'Big 12', 'Independent'].map((c) => <button key={c} className={conf === c ? 'on' : ''} onClick={() => setConf(c as typeof conf)}>{c}</button>)}</div>
      {conf === 'Independent' && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.3rem' }}>Independents play no conference schedule: their record is all there is here. The Top 25 is on the Season tab.</div>}
      <div className="scroll">
        <table className="stable">
          <thead><tr><th style={{ width: '2rem' }} /><th style={{ textAlign: 'left' }}>Team</th><th>Conf</th><th>Overall</th><th>Points</th><th>Allowed</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r.teamId} className={'click' + (r.teamId === save.userTeamId ? ' me' : '')} onClick={() => setTeam(r.teamId)}><td>{i + 1}</td><td style={{ textAlign: 'left' }}><TeamLink save={save} id={r.teamId} /></td><td>{r.conferenceWins}–{r.conferenceLosses}</td><td>{r.wins}–{r.losses}</td><td>{r.pointsFor}</td><td>{r.pointsAgainst}</td></tr>)}</tbody>
        </table>
      </div>
    </div>
  </>);
}
// (the leader boards live with the team view, which shows a team's best players the same way)
const LEAD = LEADER_CATEGORIES;
function Leaders({ save }: { save: CareerSave }) {
  const [team, setTeam] = useState<string | null>(null);
  const votes = save.history.heismans ?? [], cur = votes.at(-1);
  // (the race while the season is on - the same ballot the vote uses (heisman.ts) - until the vote after championship week)
  const live = useMemo(() => !(cur && cur.year === save.season.year) && (save.phase === 'REGULAR_SEASON' || save.phase === 'CONFERENCE_CHAMPIONSHIPS') && Object.keys(save.season.stats?.players ?? {}).length ? heismanBallot(save).slice(0, 6) : null, [save, cur]);
  if (!Object.keys(save.season.stats?.players ?? {}).length && !(save.history.heismans ?? []).length) return <div className="panel" style={{ flex: 1 }}><div className="dim">The national leaders show here once games are played.</div></div>;
  return (<>
    {team && <TeamView save={save} teamId={team} start="players" onClose={() => setTeam(null)} />}
    {/* (the Heisman in its own row above the leaders - inside their grid it spilled over them) */}
    {/* (7 Oct, the phone tester: on a phone the Heisman card took the screen and the nine leader lists got 25-34 px each,
        printed over each other. On a short screen the whole column scrolls; the lists keep their height everywhere) */}
    <div className="leaderscol" style={{ display: 'flex', flexDirection: 'column', gap: '.8rem', flex: 1, minHeight: 0 }}>
      {live && live.length > 0 ? (<div className="panel" style={{ flex: '0 0 auto' }}>
        <h3 className="cap">Heisman watch · {weekLabel(save.season.week, save).toLowerCase()}</h3>
        <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginBottom: '.3rem' }}>How the voters see it today: the numbers, the position (quarterbacks first), and the team (a winner, a conference champion, a top-10 team). Voted after championship week.</div>
        <div className="heisgrid">{live.map((c, i) => (
          <div className={'lead click' + (c.teamId === save.userTeamId ? ' me' : '')} key={c.playerId} onClick={() => setTeam(c.teamId)}>
            <span className="dim">{i + 1}</span><Crest team={lookOf(save, c.teamId)} size="sm" />
            <div><b>{c.name}</b><small>{c.position} · {lookOf(save, c.teamId).abbr} ({c.record}{c.rank ? `, #${c.rank}` : ''}) · {c.line}</small></div>
            <span className="v">{c.points}</span>
          </div>))}</div>
        {votes.length > 0 && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.4rem' }}>Past winners: {votes.slice().reverse().map((v) => `${v.year} ${v.winner.position} ${v.winner.name} (${lookOf(save, v.winner.teamId).abbr})`).join(' · ')}</div>}
      </div>) : cur && (<div className="panel" style={{ flex: '0 0 auto' }}>
        <h3 className="cap">{cur.year} Heisman Trophy</h3>
        <div className="heisgrid">{cur.finalists.map((c, i) => (
          <div className={'lead click' + (c.teamId === save.userTeamId ? ' me' : '')} key={c.playerId} onClick={() => setTeam(c.teamId)}>
            <span className={i === 0 ? 'gold' : 'dim'}>{i === 0 ? '★' : i + 1}</span><Crest team={lookOf(save, c.teamId)} size="sm" />
            <div><b>{c.name}</b>{i === 0 ? <span className="gold"> - winner</span> : null}<small>{c.position} · {lookOf(save, c.teamId).abbr} ({c.record}{c.rank ? `, #${c.rank}` : ''} at the vote) · {c.line}</small></div>
            <span className="v">{c.points}</span>
          </div>))}</div>
        {votes.length > 1 && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.4rem' }}>Past winners: {votes.slice(0, -1).reverse().map((v) => `${v.year} ${v.winner.position} ${v.winner.name} (${lookOf(save, v.winner.teamId).abbr})`).join(' · ')}</div>}
      </div>)}
    <div className="leadgrid scroll">
      {LEAD.map(([cat, title, sub]) => (
        <div className="panel" key={cat}>
          <h3 className="cap">{title}</h3>
          {careerLeaders(save, cat, undefined, 6).map((x, i) => {
            const p = save.players[x.playerId]!;
            return (
              <div className={'lead click' + (x.teamId === save.userTeamId ? ' me' : '')} key={x.playerId} onClick={() => setTeam(x.teamId)}>
                <span className="dim">{i + 1}</span><Crest team={lookOf(save, x.teamId)} size="sm" />
                <div><b>{p.name}</b><small>{p.position} · {lookOf(save, x.teamId).abbr} · {sub(x.stats as unknown as Record<string, number>)}</small></div>
                <span className="v">{Math.round(x.value)}</span>
              </div>);
          })}
        </div>))}
    </div>
    </div>
  </>);
}

/** THIS YEAR'S BUDGET (7 Oct, the owner: "if I got additional money from the boosters I need a report for that"): the offseason
 *  card shows what the year's money is made of - the program's base, the games it scheduled, last season's bowl or playoff
 *  run, and the boosters' gift or cut with their reasons. */
function BudgetReport({ save }: { save: CareerSave }) {
  const p = save.programs[save.userTeamId]!;
  const boost = p.boosterPay ?? 0, post = p.postseasonPay ?? 0, games = Math.max(0, (p.scheduleRevenueBonus ?? 0) - boost - post - (p.donorPay ?? 0));
  const floor = p.annualBudget - (p.basePersonnelBudget + (p.scheduleRevenueBonus ?? 0));
  const row = (label: string, v: number, note?: string, cls?: string) => (
    <div className="kv" style={{ alignItems: 'baseline' }}><span>{label}{note ? <small className="dim" style={{ display: 'block', fontSize: 'max(.75rem, var(--fs-min))' }}>{note}</small> : null}</span><b className={cls}>{v < 0 ? '-' : ''}{money(Math.abs(v))}</b></div>);
  return (
    <div className="budgetreport">
      <h3 className="cap" style={{ marginBottom: '.3rem' }}>{save.year} budget</h3>
      {row('Program base', p.basePersonnelBudget, 'what the school puts in, by its standing')}
      {row('Games you scheduled', games, "last offseason's non-conference picks")}
      {post > 0 && row("Last season's postseason", post, 'bowl or playoff money, this year only', 'good')}
      {(p.donorPay ?? 0) > 0 && row('The donor', p.donorPay!, `your starting donor, through ${p.donor?.through ?? ''}`, 'good')}
      {p.boosterPay !== undefined && row('Boosters', boost, whyText(p.boosterWhy), boost > 0 ? 'good' : boost < 0 ? 'bad' : undefined)}
      {floor > 0 && row('Owed already', floor, 'raised to cover what the program has already promised')}
      <div className="kv" style={{ borderTop: '1px solid var(--line)', marginTop: '.2rem', paddingTop: '.25rem' }}><span><b>This year</b></span><b>{money(p.annualBudget)}</b></div>
    </div>);
}
