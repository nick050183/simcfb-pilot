import { useEffect, useRef, useState } from 'react';
import { loadFootball, type Football } from './football/runtime';
import { ConfirmHost, Logo, Stadium, askConfirm, useBackButton, useEscapeCloses, useNewPopupTapGuard, usePopupFocus } from './ui/common';
import { QuickSetup, type GameConfig } from './ui/QuickSetup';
import { GameScreen } from './game/GameScreen';
import { NewSeason } from './season-ui/NewSeason';
import { NewCareer } from './career-ui/NewCareer';
import { CareerApp } from './career-ui/CareerApp';
import { createCareer } from './career/state';
import { deleteCareerDurable, loadCareerDurable, saveCareerDurable } from './career/persistence';
import type { CareerSave } from './career/types';
import { SeasonApp } from './season-ui/SeasonApp';
import { createSeason } from './season/season';
import { deleteSeason, loadSeason, saveSeason } from './season/store';
import { WEEK_LABEL, type Season } from './season/types';
import { InstallBar } from './ui/Install';
import { UpdateBar } from './ui/Update';
import { HelpHost, openHelp } from './ui/Help';
import { FeedbackHost, FeedbackInvite, FeedbackLink } from './ui/FeedbackSheet';
import { noteSavesAtLoad } from './ui/feedbackInvite';
import { setFeedbackPlace } from './ui/feedback';
import { exportCareer, importCareer, keepStorage, lastBackup } from './ui/backup';
import { reportError, track } from './ui/stats';
/** Which copy of the game this is (vite.config.ts): the commit, and when the server or the build started. */
declare const __BUILT__: string;

type Screen = { name: 'title' } | { name: 'setup' } | { name: 'game'; cfg: GameConfig; key: number } | { name: 'newSeason' } | { name: 'season'; season: Season } | { name: 'newCareer' } | { name: 'career'; save: CareerSave } | { name: 'busy'; what: string };

export function App() {
  const [fb, setFb] = useState<Football | null>(null);
  const [load, setLoad] = useState({ f: 0, what: 'Loading' });
  const [err, setErr] = useState('');
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const [saved, setSaved] = useState<Season | null>(null);
  const [career, setCareer] = useState<CareerSave | null>(null);
  // (the title has looked for a saved career and season - the feedback invitation waits for it, ui/feedbackInvite.ts)
  const [looked, setLooked] = useState(false);
  const [, bump] = useState(0);
  // (8 Oct, round-2 tester: Esc, a double tap on a popup, and Back - for every screen; see ui/common.tsx)
  useEscapeCloses(); useNewPopupTapGuard();
  // (8 Oct, round-4 tester: popups take the keyboard, and it never drops to the top of the page - ui/common.tsx)
  usePopupFocus();
  const fileIn = useRef<HTMLInputElement>(null);
  useBackButton(() => {
    if (screen.name === 'title') return false;
    if (screen.name === 'setup' || screen.name === 'newCareer' || screen.name === 'newSeason') setScreen({ name: 'title' });
    return true;
  });

  useEffect(() => {
    loadFootball((f, what) => setLoad({ f, what })).then((x) => { setFb(x); setLoad({ f: 1, what: '' }); }).catch((e) => { console.error(e); setErr(String(e?.message || e)); reportError(e, 'load'); });
  }, []);
  useEffect(() => {
    if (screen.name !== 'title') return;
    const s = loadSeason().then((x) => { setSaved(x); return !!x; }, () => false);
    const c = loadCareerDurable().then((x) => { setCareer(x); if (x) keepStorage(); return !!x; }).catch(() => { setCareer(null); return false; });
    // (20 Oct: a saved career or season counts as having played, for the feedback invitation)
    void Promise.all([s, c]).then(([a, b]) => { noteSavesAtLoad(a || b); setLooked(true); });
  }, [screen.name]);
  const school = (id: string) => fb?.teams.find((t) => t.id === id)?.school || id;
  const live = saved && saved.phase !== 'DONE' ? saved : null;
  // (20 Oct: a feedback message says where he was and his school - ui/feedback.ts; in a career CareerApp sets its tab and
  // the school, which a new job changes)
  useEffect(() => {
    const s = screen, mine = career?.programs[career.userTeamId]?.sourceSchool ?? '';
    if (s.name === 'career') { setFeedbackPlace({ screen: 'career' }); return; }
    setFeedbackPlace({ screen: s.name === 'game' ? 'quick game' : s.name, team: s.name === 'season' ? school(s.season.user) : s.name === 'game' ? s.cfg.mine.school : mine });
  });

  return (
    <>
      <div className="rotate"><div><b>Turn your phone sideways</b><span className="dim">SimCFB plays in landscape.</span></div></div>
      <UpdateBar />
      {(screen.name === 'title' || screen.name === 'setup') && <Stadium />}
      {screen.name === 'title' && (
        <div className="screen title">
          <Logo />
          <div className="tag">College football, coached by you.</div>
          {fb ? (
            <div className="menu">
              {career && (
                <button className="btn primary" onClick={() => setScreen({ name: 'career', save: career })}>
                  Continue career <small>· {career.programs[career.userTeamId]?.sourceSchool}, {career.year}</small>
                </button>)}
              <button className={'btn' + (career ? '' : ' primary')} onClick={async () => {
                if (career && !await askConfirm('Start a new career? Your saved career will be replaced.')) return;
                setScreen({ name: 'newCareer' });
              }}>New career</button>
              <button className="btn" onClick={() => setScreen({ name: 'setup' })}>Quick game</button>
              {live && <button className="btn" onClick={() => setScreen({ name: 'season', season: live })}>Continue single season <small>· {school(live.user)}</small></button>}
              <div className="backup">
                <button className="linkbtn" onClick={() => openHelp()}>How to play</button>
                {/* (20 Oct: players had no way to reach the owner from the game) */}
                <FeedbackLink />
                {career && <button className="linkbtn" onClick={async () => { await exportCareer(career); bump((x) => x + 1); }}>Back up the career</button>}
                {/* (8 Oct, round-4 tester: a label around a hidden file input - no Tab stop, no Enter. A real button opens the file picker) */}
                <button className="linkbtn" onClick={() => fileIn.current?.click()}>Load a backup</button>
                <input ref={fileIn} type="file" accept=".simcfb" hidden onChange={async (e) => {
                  const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
                  // (8 Oct, round-4 tester: on a slow phone the title froze 5-8 s with no sign of work - the busy screen first,
                  // a frame to draw it, then the work)
                  setScreen({ name: 'busy', what: 'Loading your career' });
                  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
                  const c = await importCareer(f);
                  if (!c) { setScreen({ name: 'title' }); alert('That is not a SimCFB career backup.'); return; }
                  if (career && !await askConfirm(`Replace your saved career with ${c.programs[c.userTeamId]?.sourceSchool}, ${c.year}?`)) { setScreen({ name: 'title' }); return; }
                  await deleteCareerDurable(); await saveCareerDurable(c); setScreen({ name: 'career', save: c });
                }} />
              </div>
              {/* (7 Oct, getting ready to publish: the career lives only in this browser - say when it was last saved to a file) */}
              {career && (() => { const at = lastBackup(career.careerId), days = at ? Math.floor((Date.now() - at) / 864e5) : null, stale = days === null || days >= 14; return (
                <div className={'backupnote' + (stale ? ' stale' : '')}>{days === null ? 'Never backed up.' : days === 0 ? 'Backed up today.' : `Backed up ${days} day${days === 1 ? '' : 's'} ago.`}{stale ? ' Your career lives only in this browser: back it up now and then to keep it safe, or to move it to another device.' : ''}</div>); })()}
            </div>
          ) : (
            <div className="loading">
              <div className="dim" style={{ fontSize: '.9rem' }}>{err ? <span className="bad">Couldn't load the game: {err}</span> : `${load.what}…`}</div>
              <div className="bar"><div style={{ width: `${Math.round(load.f * 100)}%` }} /></div>
            </div>
          )}
          {fb && <InstallBar />}
          <div className="foot">Free to play · single player · saves stay on this device · v0.2 · {__BUILT__}<div className="statsnote">Anonymous play stats help improve the game. No names or emails.</div></div>
        </div>
      )}
      {screen.name === 'setup' && fb && <QuickSetup fb={fb} onBack={() => setScreen({ name: 'title' })} onStart={(cfg) => { track('quick_game_started', { mode: cfg.mode, team: cfg.mine.school }); setScreen({ name: 'game', cfg, key: Date.now() }); }} />}
      {screen.name === 'game' && fb && (
        <GameScreen key={screen.key} fb={fb} cfg={screen.cfg} kind="quick" onQuit={async () => { if (await askConfirm('Leave this game? It ends here and goes back to the setup.')) setScreen({ name: 'setup' }); }} quitLabel="Quit to setup"
          actions={[
            { label: 'Rematch', primary: true, onClick: () => setScreen({ name: 'game', cfg: { ...screen.cfg, seed: (Math.random() * 4e9) >>> 0 }, key: Date.now() }) },
            { label: 'New game', onClick: () => setScreen({ name: 'setup' }) },
            { label: 'Main menu', onClick: () => setScreen({ name: 'title' }) },
          ]} />
      )}
      {screen.name === 'newSeason' && fb && (
        <NewSeason fb={fb} onBack={() => setScreen({ name: 'title' })} onStart={async (user, quarter, mode) => {
          await deleteSeason();
          const s = createSeason(fb.teams, user, { quarter, mode });
          await saveSeason(s);
          setScreen({ name: 'season', season: s });
        }} />
      )}
      {screen.name === 'newCareer' && fb && (
        <NewCareer fb={fb} onBack={() => setScreen({ name: 'title' })} onStart={async (user, start) => {
          setScreen({ name: 'busy', what: 'Building the world: 68 programs, 7,140 players, 1,800 recruits' });
          await new Promise((r) => setTimeout(r, 50));
          await deleteCareerDurable();
          const c = createCareer(user, undefined, start);
          await saveCareerDurable(c);
          track('career_started', { team: c.programs[c.userTeamId]?.sourceSchool ?? user, start });
          setScreen({ name: 'career', save: c });
        }} />
      )}
      {screen.name === 'busy' && <><Stadium /><div className="screen title"><Logo /><div className="dim">{screen.what}…</div><div className="busybar" style={{ width: '14rem' }}><i /></div></div></>}
      {screen.name === 'career' && fb && <CareerApp key={screen.save.careerId} fb={fb} initial={screen.save} onMenu={() => setScreen({ name: 'title' })} />}
      {screen.name === 'season' && fb && <SeasonApp key={screen.season.created} fb={fb} initial={screen.season} onMenu={() => setScreen({ name: 'title' })} />}
      {/* (8 Oct, round-4 tester: no help after the Start here card's "Got it" - How to play, from anywhere) */}
      <HelpHost />
      {/* (20 Oct, the owner: invite every player to send feedback as he comes in, never forced - ui/feedbackInvite.ts) */}
      {screen.name === 'title' && <FeedbackInvite at="title" ready={!!fb && looked} />}
      <FeedbackHost />
      <ConfirmHost />
    </>
  );
}
