// HOW TO PLAY (8 Oct, round-4 tester: the Start here card's "Got it" was the only help, and it never came back; the money,
// the play caller's words and the practice maths were left to guess). One page, short plain sections and a glossary,
// opened from anywhere - the career's top bar, the title, the Pause menu, the play caller, the practice card - by
// openHelp(section). The App holds it (HelpHost), over every screen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { resetTips, useScrollCue } from './common';
import { setStatsOn, statsOn } from './stats';
import { FeedbackLink } from './FeedbackSheet';

const EVENT = 'simcfb:help';
/** Opens How to play, at a section (its id below) or at the top. */
export function openHelp(section = '') { window.dispatchEvent(new CustomEvent(EVENT, { detail: section })); }
/** A small link to a section of How to play. */
export function HelpLink({ to = '', children = 'How this works' }: { to?: string; children?: ReactNode }) {
  return <button className="linkbtn helplink" onClick={(e) => { e.stopPropagation(); openHelp(to); }}>{children}</button>;
}

type Section = { id: string; title: string; body: ReactNode };
const SECTIONS: Section[] = [
  { id: 'season', title: 'A season', body: <>
    <p>You coach one of the 68 Power Four programs, Notre Dame included, for as many years as you like. Every other school is run by the computer, by the same rules as you.</p>
    <p><b>The season:</b> twelve games over fourteen weeks (the weeks without a game are <b>byes</b>), then championship week (each conference's top two), then the twelve-team playoff and the bowls. The Heisman is voted after championship week.</p>
    <p><b>The offseason</b> is a few steps, each one button on Home: pick next year's non-conference games, <b>retention</b> (who stays), the <b>transfer portal</b>, <b>signing day</b> for the recruits, the spring portal, the rosters set, then a summer of development - and the next season.</p>
    <p>Each week, Home shows what is in hand: play or sim your game, then the rest of the country plays. Everything saves on this device as you go. To keep a copy or move it, use <b>Back up the career</b> on the title screen.</p>
  </> },
  { id: 'tabs', title: 'The tabs', body: <>
    <p><b>Home</b>: the week in hand - your next game, the matchup, the button to play it - or the offseason's next step.</p>
    <p><b>Roster</b>: your players, the depth chart (who starts) and their pay.</p>
    <p><b>Recruiting</b>: the high-school prospects, your board, your offers, the news, the class rankings - and the portal while it is open.</p>
    <p><b>Practice</b>: how each week's time is split, and what to drill for the next opponent.</p>
    <p><b>Staff</b>: your head coach and coordinators - extend, fire, hire.</p>
    <p><b>Season</b>: your schedule, the scores, the Top 25, the standings, the national leaders, the playoff bracket, and <b>History</b> - your past seasons and recruiting classes.</p>
    <p>Your staff runs every part you leave alone. Change anything and that part is yours.</p>
  </> },
  { id: 'money', title: 'Money', body: <>
    <p>One budget a year pays your coaches and your players' <b>NIL</b> (what each player is paid). Tap <b>Available</b> in the top bar to see it.</p>
    <p><b>Available</b> is what is left of <b>this year's</b> budget after the coaches, the players and what you have promised. Raises, coaches and portal transfers come out of it.</p>
    <p><b>Next year's room</b> (on Recruiting) is what next year's budget has left once the players who stay and the recruits who committed are paid. <b>High-school recruiting offers come out of next year's room</b>: a recruit is paid from the year he arrives.</p>
    <p><b>Money left over at the end of the year does not carry over.</b> Each year's budget is set fresh: the school's base, the games you scheduled, last postseason's bowl or playoff money, the boosters (happy or not with your results) and, if you took one, the donor. So spend it.</p>
  </> },
  { id: 'recruiting', title: 'Recruiting', body: <>
    <p>About 1,800 high-school prospects a year. Put the ones you want on your <b>board</b> (up to 35) and make <b>offers</b>: an offer costs nothing until he commits. Then his NIL comes out of next year's room.</p>
    <p>A prospect weighs the money against his ask, how much he likes your school, the playing time and your staff's attention. The more players on your board, the less <b>attention</b> each one gets.</p>
    <p>Prospects <b>commit</b> during the year (and can change their minds); on <b>signing day</b>, in the offseason, the ones with your offer sign or go where they like best. Signing is final.</p>
    <p><b>Auto manage</b> (on the Recruiting tab) lets your staff fill your board and make offers for you every week. It never changes what you did yourself.</p>
  </> },
  { id: 'portal', title: 'Retention and the portal', body: <>
    <p><b>Retention</b> opens the offseason: every player decides whether to stay. Underpaid players, and backups with no way onto the field, may leave for the transfer portal. Raise the ones you want to keep on the Roster tab (or press Staff's raises), or leave Auto manage on and the staff pays the ones it wants to keep.</p>
    <p>The <b>transfer portal</b> is the market for players leaving their school. It runs in rounds: every program makes or raises its bids each round, and a player with a clear best offer signs. A bid costs nothing while it stands; his NIL is paid when he picks you. Your open bids together can come to at most 1.5 times what you have available.</p>
  </> },
  { id: 'practice', title: 'Practice', body: <>
    <p>Each week's time is split three ways: <b>game prep</b> (getting ready for this opponent), <b>development</b> (every player gets better, the young ones most) and <b>recruiting</b> (time with the prospects on your board).</p>
    <p>The <b>practice focus</b> puts game-prep points on your units. Three each is even; more on a unit makes it play better in this game only, and your coach leans on what you drilled; a unit you take points from plays a little worse. Game prep multiplies what the points above three add (40% is normal, <b>All in</b> counts 1.6x): for a big game, go all in. What a unit loses for points below three stays the same, so more prep never makes a unit worse. The better your head coach motivates, the more it counts too.</p>
    <p>The matchup card on Home compares your units with the opponent's: <b>Even</b> is within 3 rating points, an <b>Edge</b> 3 or more, a <b>Big edge</b> 8 or more. Practice runs by itself when the week moves on; with Auto manage on, the staff plans each week.</p>
  </> },
  { id: 'games', title: 'Playing a game', body: <>
    <p>Pick how you play it on Home. Rough times for a whole game:</p>
    <ul>
      <li><b>Sim</b>: straight to the final score. About 10 seconds.</li>
      <li><b>Watch key</b>: the coaches call it; you watch the big moments. About 15 minutes.</li>
      <li><b>Call key</b>: you call 3rd and 4th downs, goal to go and the late game, and each call plays out on the field; the coach calls the rest. About 45-60 minutes.</li>
      <li><b>Watch all</b>: every snap on the field. 25 minutes or more.</li>
      <li><b>Call all</b>: you call every snap on both sides, and every snap plays out. Two to three hours.</li>
    </ul>
    <p>To finish sooner: <b>Fast</b> or <b>Instant</b> on the feed between key plays, <b>Skip</b> on a play on the field, <b>Next key play</b> when watching every snap, or switch to another way of playing - <b>Sim</b> finishes it at once - from the Pause menu.</p>
    <p>The <b>game plan</b> (before kickoff) is how your coach calls the plays you do not: run or pass, deep shots, coverage, blitzing, 4th down. You can change how you play it from the Pause menu (Esc on a keyboard).</p>
    <p>Calling a play: pick a formation tab, then a play (the coach's pick is marked COACH), then Snap. <b>Coach's call</b> lets the coach pick that one for you.</p>
  </> },
];
type Term = [string, string];
const GLOSSARY: [string, Term[]][] = [
  ['The program', [
    ['NIL', 'Name, image and likeness: what a college player is paid. Here it is each player\'s pay, out of your budget.'],
    ['Available', 'What is left of this year\'s budget. Unspent money does not carry over to next year.'],
    ['Next year\'s room', 'What next year\'s budget has left for new players. Recruiting offers are paid from it.'],
    ['Prestige', 'A program\'s pull: how much recruits and players want to be there, and how big its budget is. Winning raises it; losing lowers it.'],
    ['Personnel budget', 'What the school puts in each year for coaches and players, before scheduling, bowl and booster money.'],
    ['Team rating', 'The team\'s strength in one number: the average of its seven unit ratings (quarterback, backs, receivers, line and so on).'],
    ['OVR', 'Overall: how good a player is now.'],
    ['POT', 'Potential: where a player is on course to be as a senior, with normal coaching.'],
    ['Bye', 'A week with no game.'],
    ['Retention', 'The start of the offseason, when each player decides to stay or leave.'],
    ['Portal', 'The transfer portal: the market for players leaving their school.'],
    ['Board', 'The prospects you are recruiting (up to 35).'],
    ['Class rank', 'Your recruiting class against every program\'s, by the stars and quality of the players who committed or signed.'],
    ['Attention', 'Your staff\'s recruiting time per prospect: up to 12 on your board each get it all; more than that and it is shared.'],
    ['Auto manage', 'Your staff handles that part (recruiting, or the practice plan) until you change it. It never undoes your own choices.'],
  ]],
  ['On the field', [
    ['Key play', '3rd and 4th downs, goal to go, the last two minutes of a half, a close 4th quarter and overtime.'],
    ['Momentum', 'Big plays, scores and stops swing it; the team that has it plays a little better. It fades on its own.'],
    ['Edge', 'On the matchup card: your unit against theirs. Even is within 3 rating points, an Edge 3 or more, a Big edge 8 or more.'],
    ['Flip', 'Run the same play to the other side (its mirror image).'],
    ['Hurry', 'Snap it quickly: only 8-16 seconds come off a running clock before the snap.'],
    ['Milk', 'Use the play clock: about 36-40 seconds come off a running clock. For protecting a lead.'],
    ['Pocket', 'The quarterback stays in the pocket and throws it away or dumps it off rather than run.'],
    ['Take off', 'The quarterback runs as soon as he sees room.'],
  ]],
  ['Defence', [
    ['Dime', 'Six defensive backs: built to stop the pass, light against the run.'],
    ['Nickel', 'Five defensive backs: the usual answer to three receivers.'],
    ['Nickel Bear', 'A nickel with the line pinched over the middle: for short yardage against three receivers.'],
    ['4-3', 'Four linemen and three linebackers: the balanced base defence.'],
    ['3-4', 'Three linemen and four linebackers: more ways to bring pressure.'],
    ['4-4 Stack', 'Four linemen and four linebackers: eight near the line against the run.'],
    ['Bear 46', 'A heavy front with a safety brought down: smothers inside runs, open to deep passes.'],
    ['Goal Line 6-2', 'Six linemen and two linebackers: for the goal line and 4th and inches.'],
    ['Man', 'Each defender covers one receiver wherever he goes.'],
    ['Zone', 'Each defender covers an area of the field and whoever comes into it.'],
    ['Cover 2', 'Two safeties split the deep field in halves; zones underneath.'],
    ['Cover 3', 'Three defenders split the deep field in thirds; zones underneath.'],
    ['Cover 4', 'Four defenders split the deep field in quarters: hard to beat deep.'],
    ['Blitz', 'More than four rushers go after the quarterback, with man coverage behind them.'],
    ['Press', 'Corners jam the receivers at the line: no quick throws, but a corner who loses is beaten deep.'],
    ['Cushion', 'Corners play deep, on top of everything: no deep ball, but short throws are open.'],
    ['Sell out', 'Everyone commits at the snap - to the run or to the pass. Right, and it is stuffed; wrong, and it is a big play.'],
  ]],
];

function HelpPage({ start, onClose }: { start: string; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null), tabsCue = useScrollCue<HTMLDivElement>();
  const [tipsReset, setTipsReset] = useState(false);
  const [stats, setStats] = useState(statsOn);
  const go = (id: string) => { const el = body.current?.querySelector<HTMLElement>(`[data-help="${id}"]`); if (el && body.current) body.current.scrollTop = el.offsetTop - body.current.offsetTop - 4; };
  useEffect(() => { if (start) go(start); }, [start]);
  return (
    <div className="overlay helpov" onClick={onClose}>
      <div className="panel helpview" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="How to play">
        <div className="helphead"><div style={{ flex: 1, font: '700 1.3rem Inter' }}>How to play</div><FeedbackLink from="help" /><button className="btn primary" onClick={onClose}>Close</button></div>
        <div className="ftabs helptabs" ref={tabsCue}>{[...SECTIONS.map((s) => [s.id, s.title]), ['glossary', 'Glossary']].map(([id, t]) => <button key={id} onClick={() => go(id!)}>{t}</button>)}</div>
        <div className="scroll helpbody" ref={body}>
          {SECTIONS.map((s) => <section key={s.id} data-help={s.id}><h3 className="cap">{s.title}</h3>{s.body}</section>)}
          <section data-help="glossary"><h3 className="cap">Glossary</h3>
            {GLOSSARY.map(([group, terms]) => (<div key={group} className="gloss"><h4>{group}</h4>
              <dl>{terms.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></div>))}
          </section>
          <section><button className="btn" onClick={() => { resetTips(); setTipsReset(true); }}>Show the tips again</button>{tipsReset && <span className="dim" style={{ marginLeft: '.6rem' }}>Done: each screen's tip shows again the next time you open it.</span>}</section>
          {/* (9 Oct, launching: the play stats can be turned off - ui/stats.ts) */}
          <section><label className="autobox" data-on={stats ? '1' : '0'}>
            <input type="checkbox" checked={stats} onChange={(e) => { setStatsOn(e.target.checked); setStats(e.target.checked); }} />
            <span><b>Share anonymous play stats</b> <span className="dim">How many play, for how long, and when the game breaks. No names, emails or saves.</span></span>
          </label></section>
        </div>
      </div>
    </div>
  );
}

/** The App's: How to play over any screen, when something calls openHelp. */
export function HelpHost() {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const f = (e: Event) => setOpen((e as CustomEvent<string>).detail ?? ''); window.addEventListener(EVENT, f); return () => window.removeEventListener(EVENT, f); }, []);
  return open === null ? null : <HelpPage start={open} onClose={() => setOpen(null)} />;
}
