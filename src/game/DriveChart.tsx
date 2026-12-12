// The drive chart, for following a game that is being simmed: the field across the screen with the end zones in the
// teams' colours, the team with the ball going left to right, every snap of this drive a step (from where it started to
// where it ended, each one a row higher), the line of scrimmage, the line to gain, and the ball.
import type { Game, LogEntry, Side } from '../football/runtime';

/** What the chart shows: the game as of the last play the feed has shown (the live state is a play ahead of it). */
export interface HudSnap { n: number; ballOn: number; down: number; togo: number; possession: Side; phase: string; final: boolean; quarter: number; clock: number }
export const hudOf = (s: Game['state']): HudSnap => ({ n: s.log.length, ballOn: s.ballOn, down: s.down, togo: s.togo, possession: s.possession as Side, phase: s.phase, final: s.final, quarter: s.quarter, clock: s.clock });
import { downText, other, spotText } from '../football/situation';

interface Step { from: number; to: number; text: string }
/** This drive's snaps: everything the team with the ball has run since it got it. */
function driveSteps(log: LogEntry[], team: Side): Step[] {
  const out: Step[] = [];
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i]!;
    if (e.kind === 'kickoff' || e.kind === 'period' && /Halftime/.test(e.text)) break;
    if (e.film?.kick) break;                                        // (a punt or a kick: the drive before it is over)
    if (e.team && e.team !== team && e.before) break;               // (the other side had the ball)
    if (e.team === team && e.before && e.before.ballOn != null && e.film) {
      const from = e.before.ballOn, to = Math.max(0, Math.min(100, from + (e.yards || 0)));
      out.unshift({ from, to, text: e.text });
    }
  }
  return out.slice(-9);
}

export function DriveChart({ s, hud, neutral }: { s: Game['state']; hud: HudSnap; neutral: boolean }) {
  const off = hud.possession, def = other(off), T = s.teams;
  const steps = driveSteps(s.log.slice(0, hud.n), off);
  const ball = hud.ballOn, scrimmage = hud.phase === 'scrimmage' && !hud.final;
  const own = neutral ? T[off] : T.home, theirs = neutral ? T[def] : T.home;      // (home: the home school's end zones)
  const X = (y: number) => 10 + y;
  const rowY = (i: number) => 21 - i * (steps.length > 6 ? 1.9 : 2.4);
  const yards = Math.round(steps.reduce((a, st) => a + st.to - st.from, 0));
  const ez = (x: number, t: typeof own, flip: boolean) => (
    <g>
      <rect x={x} y={0} width={10} height={30} fill={t.colors.primary} />
      <text x={x + 5} y={15} fill="#fff" fontSize={3.4} fontWeight={800} textAnchor="middle" dominantBaseline="middle" letterSpacing={0.4}
        transform={`rotate(${flip ? 90 : -90} ${x + 5} 15)`}>{(t.school || t.abbr).toUpperCase().slice(0, 14)}</text>
    </g>);
  return (
    <div className="drivechart">
      <svg viewBox="0 0 120 30" preserveAspectRatio="none" role="img" aria-label="Drive chart">
        <rect x={10} y={0} width={100} height={30} fill="#1f4a2a" />
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x={10 + i * 10} y={0} width={5} height={30} fill="#235330" />)}
        {Array.from({ length: 21 }, (_, i) => <line key={i} x1={10 + i * 5} x2={10 + i * 5} y1={0} y2={30} stroke="rgba(255,255,255,.35)" strokeWidth={i % 2 ? 0.12 : 0.25} />)}
        {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((y) => <text key={y} x={X(y)} y={28.6} fill="rgba(255,255,255,.6)" fontSize={2.2} textAnchor="middle">{y > 50 ? 100 - y : y}</text>)}
        {ez(0, own, false)}{ez(110, theirs, true)}
        {scrimmage && <line x1={X(ball)} x2={X(ball)} y1={0} y2={30} stroke="#4aa3ff" strokeWidth={0.45} />}
        {scrimmage && hud.down > 0 && ball + hud.togo < 100 && <line x1={X(ball + hud.togo)} x2={X(ball + hud.togo)} y1={0} y2={30} stroke="#f5d142" strokeWidth={0.45} />}
        {steps.map((st, i) => (
          <rect key={i === steps.length - 1 ? `new${hud.n}` : i} className={i === steps.length - 1 ? (st.to < st.from ? 'grow back' : 'grow') : undefined}
            x={X(Math.min(st.from, st.to))} y={rowY(i) - 0.8} width={Math.max(0.6, Math.abs(st.to - st.from))} height={1.6}
            fill={st.to < st.from ? '#e0565b' : i === steps.length - 1 ? '#ffffff' : '#c9ced6'} rx={0.3}>
            <title>{st.text}</title>
          </rect>))}
        <g className="dball" style={{ transform: `translate(${X(scrimmage ? ball : steps.length ? steps[steps.length - 1]!.to : ball)}px, ${steps.length ? rowY(steps.length - 1) - 3.4 : 14}px)` }}>
          <circle r={2.6} fill={T[off].colors.primary} stroke="#fff" strokeWidth={0.35} />
          <text fill="#fff" fontSize={1.9} fontWeight={800} textAnchor="middle" dominantBaseline="central">{T[off].abbr.slice(0, 4)}</text>
        </g>
      </svg>
      <div className="dcap">
        <b>{T[off].abbr} ball</b>
        {scrimmage && hud.down > 0 && <span>{downText(hud.down, hud.togo, hud.ballOn)} · {spotText(s, off, hud.ballOn)}</span>}
        <span className="dim">{steps.length ? `This drive: ${steps.length} play${steps.length > 1 ? 's' : ''}, ${yards} yd` : 'New drive'}</span>
      </div>
    </div>
  );
}
