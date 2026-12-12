// The final, over the field: the result and the full box score (BoxView), with what to do next.
import type { GameState, LogEntry, Side, TeamData } from '../football/runtime';
import { boxScore, scoringEntries } from '../season/box';
import { BoxView } from '../ui/BoxView';

export interface Action { label: string; primary?: boolean; onClick: () => void }
/** onReplay: watch a play again on the field; onAllPlays: the list of every play. */
export function Final({ s, user, actions, onReplay, onAllPlays }: { s: GameState; user: Side; actions: Action[]; onReplay?: (e: LogEntry) => void; onAllPlays?: () => void }) {
  const won = s.score[user] > s.score[user === 'home' ? 'away' : 'home'];
  const box = boxScore('final', s.teams.home.id, s.teams.away.id, s, false);
  // each scoring play's film: its own, or (a score noted apart from its play) the play just before it
  const replays = onReplay ? scoringEntries(s.log).map((i) => {
    const e = s.log[i]!, f = e.film ? e : [...s.log.slice(0, i)].reverse().find((x) => x.film && x.q === e.q);
    return f ? () => onReplay(f) : null;
  }) : undefined;
  return (
    <div className="final">
      {/* (7 Oct, the phone tester: the big "You win" sat in the buttons that stay on screen, over the Total yards and Rushing
          rows - it heads the column now) */}
      <BoxView box={box} home={s.teams.home as TeamData} away={s.teams.away as TeamData} user={user} head="Final" replays={replays}
        verdict={<div className="verdict" style={{ color: won ? 'var(--good)' : 'var(--bad)' }}>{won ? 'You win' : 'You lose'}</div>}
        actions={<div style={{ display: 'grid', gap: '.45rem' }}>
          {actions.map((a) => <button key={a.label} className={'btn wide' + (a.primary ? ' primary' : '')} onClick={a.onClick}>{a.label}</button>)}
          {onAllPlays && <button className="btn wide" onClick={onAllPlays}>Watch any play ▶</button>}
        </div>} />
    </div>
  );
}
