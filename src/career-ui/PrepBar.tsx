// GAME PREP, WHERE THE POINTS ARE SET (9 Oct, the owner: "I almost want to show the Game Prep % in the screen where they select
// which positions to put the points on, so they know whether it's low or high ... for a big game I'm almost always going to want
// 100% on game prep"). The week's game prep, how much it multiplies the focus, and the week's presets (All in among them), one tap.
import { SPLIT_PRESETS, type WeekSplit } from '../career/weekly';

/** How the game-prep share reads: low, middling, high, or all in. */
export const prepLevel = (game: number): { word: string; cls: string } =>
  game >= 90 ? { word: 'all in', cls: 'gold' } : game > 50 ? { word: 'high', cls: 'green' } : game > 25 ? { word: 'middling', cls: '' } : { word: 'low', cls: 'red' };

export function PrepBar({ split, mult, coach = 1, preset, onPreset, locked = false, showRest = true }: {
  split: WeekSplit;
  /** What game prep alone multiplies the focus by this week (0.6x at none, 1.0x at 40%, 1.6x all in). */
  mult: number;
  /** The head coach's motivator multiplier on top of it (1 = average). */
  coach?: number;
  preset?: string;
  onPreset?: (key: string) => void;
  locked?: boolean;
  showRest?: boolean;
}) {
  const lv = prepLevel(split.game);
  return (
    <div className="prepbar" data-level={lv.word}>
      <div className="prepline">
        <b>Game prep {split.game}%</b>
        <span className={'pill ' + lv.cls}>{lv.word}</span>
        {/* (9 Oct, the final tester: "the focus counts 1.6x (2.8x with your coach)" was not explained - what counts more, and that a
            unit you take points from never loses more for it) */}
        <span className="prepx" title="Points above three on a unit make it better for this game; game prep and your head coach multiply that gain. Points taken from a unit cost the same at any game prep.">focus gains count <b>{mult.toFixed(1)}x</b>{Math.abs(coach - 1) >= 0.05 && <> (<b>{(mult * coach).toFixed(1)}x</b> with your head coach)</>}</span>
      </div>
      <div className="prepmeter" aria-hidden="true"><i style={{ width: `${Math.max(2, split.game)}%` }} /></div>
      {onPreset && !locked && (
        <div className="ftabs" style={{ flexWrap: 'wrap', margin: '.3rem 0 .1rem' }}>
          <span className="dim" style={{ alignSelf: 'center', fontSize: 'max(.78rem, var(--fs-min))' }}>The week:</span>
          {Object.entries(SPLIT_PRESETS).map(([k, p]) => <button key={k} className={(preset === k ? 'on ' : '') + (k === 'ALL_IN' ? 'st' : '')} onClick={() => onPreset(k)}>{p.name}</button>)}
        </div>)}
      <div className="dim prephint">Game prep multiplies the gains from the focus points; more prep never makes a unit worse. For a big game, go all in.{showRest ? ` Development ${split.dev}%, recruiting ${split.rec}%.` : ''}</div>
    </div>);
}
