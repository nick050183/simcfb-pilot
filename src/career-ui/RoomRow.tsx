// NEXT YEAR'S ROOM, line by line (9 Oct, the owner on Florida's Recruiting tab in week 7 of 2027: "Next year's room $2.00M
// ... Not quite sure how it is even calculated. Why would it use this year's figures at all?"). The figure was right - in
// the season next year's budget is a guess, and the players who stay are counted at today's pay - but nothing showed the
// sum. The row opens it (on Recruiting and in the Available popup).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { roomBreakdown } from '../career/economy';
import type { CareerSave } from '../career/types';
import { Sheet } from '../ui/common';
import { money } from './look';

const NOTE = { display: 'block', fontSize: 'max(.75rem, var(--fs-min))', lineHeight: 1.35 } as const;
const TEXT = { fontSize: 'max(.82rem, var(--fs-min))', lineHeight: 1.45, margin: '.45rem 0 0' } as const;

export function RoomRow({ save }: { save: CareerSave }) {
  const [open, setOpen] = useState(false);
  const r = roomBreakdown(save, save.programs[save.userTeamId]!);
  const row = (label: string, v: number, sign: '' | '+' | '−', sub?: string) => (
    <div className="kv"><span>{label}{sub ? <small className="dim" style={NOTE}>{sub}</small> : null}</span><b style={{ whiteSpace: 'nowrap' }}>{sign ? `${sign} ` : ''}{money(v)}</b></div>);
  return (<>
    <button className="kv kvbtn" onClick={() => setOpen(true)} title="How next year's room is worked out">
      <span>Next year's room <small className="dim">· recruiting offers</small></span>
      <b className={r.nextYear < 0 ? 'bad' : ''}>{money(r.nextYear)} <span className="dim" aria-hidden>›</span></b>
    </button>
    {/* (on the body: inside a panel its blur made the panel the popup's frame, and it opened squeezed into the right column) */}
    {open && createPortal(<Sheet title="Next year's room" onClose={() => setOpen(false)}>
      <div className="dim" style={{ ...TEXT, margin: '0 0 .4rem' }}>What {r.season ? "next year's" : "this year's"} budget has left once everyone already on it is paid. A recruit's NIL comes out of it when he commits.</div>
      {r.season
        ? row("Next year's budget (estimate)", r.budget + r.extra, '', `base ${money(r.budget)} ${r.extra < 0 ? '−' : '+'} ${money(Math.abs(r.extra))}, about half of this year's extra money${r.donor ? ' besides the donor' : ''} (next year's bowls, boosters and scheduling aren't known yet)`)
        : row("This year's budget", r.budget, '', 'in the offseason, the year your recruits arrive has begun')}
      {/* (10 Oct: the donor's money is certain while he pays, so it counts in full - it was left out, or half counted) */}
      {r.donor > 0 && row(`Your donor (through ${r.donorThrough})`, r.donor, '+', 'he pays next year too, so this is certain')}
      {row('Coaches', r.coaches, '−')}
      {r.season
        ? row("Returning players at today's pay", r.players, '−', `seniors already left out (${money(r.seniors)})`)
        : row('Players on the roster, at their pay', r.players, '−')}
      {row('Recruits who committed', r.committed, '−')}
      {r.coachOffers > 0 && row('Other standing offers', r.coachOffers, '−', "coach offers: what they'd add to the staff's pay")}
      <div className="kv" style={{ borderTop: '1px solid var(--line)', marginTop: '.2rem', paddingTop: '.3rem' }}><span><b style={{ color: 'var(--txt)' }}>= Next year's room</b></span><b className={r.nextYear < 0 ? 'bad' : 'good'}>{money(r.nextYear)}</b></div>
      {r.season ? <>
        <div className="dim" style={TEXT}>Raises at retention usually cost more than the pay freed by players who leave, so plan for this to shrink a little.</div>
        <div className="dim" style={TEXT}>This year's <b style={{ color: 'var(--txt)' }}>Available</b> money can't be used for recruits: they're paid from the year they arrive.</div>
      </> : <div className="dim" style={TEXT}>Recruits who sign now are paid from this year's budget, so this is close to your Available money.</div>}
    </Sheet>, document.body)}
  </>);
}
