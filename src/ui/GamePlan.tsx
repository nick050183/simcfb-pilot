// The game plan, set before kickoff: how the coach calls this game - run or pass, deep shots, the coverage he likes,
// how often he blitzes, fourth down. It guides every call the coach makes (simming, watching, and the snaps the user
// does not call); the clock and the down still come first (game/coach.js THE HEAD COACH'S SETTINGS).
import { STYLE_HELP, STYLE_OPTIONS, type CoachStyle } from '../career/strategy';

export function GamePlanRows({ value, onChange }: { value: CoachStyle; onChange: (key: keyof CoachStyle, v: string) => void }) {
  return (<>
    {STYLE_OPTIONS.map((o) => {
      const cur = value[o.key] ?? o.def;
      return (
        <div key={o.key} className="stylerow">
          <span className="lbl">{o.name} <span className="dim" style={{ textTransform: 'none', letterSpacing: 0 }}>· {STYLE_HELP[o.key]}</span></span>
          <div className="seg">{o.options.map(([k, n]) => <button key={k} className={cur === k ? 'on' : ''} onClick={() => onChange(o.key, k)}>{n}</button>)}</div>
        </div>);
    })}
    <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', marginTop: '.3rem' }}>A lean, not a rule: a run-first team still throws on 3rd and long and when the clock is running out.</div>
  </>);
}
