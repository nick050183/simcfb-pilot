// FIRST-TIME TIPS (9 Oct, the owner: "the way mobile games give a quick explainer the first time you open a screen"). One small
// card per screen - a short title, a few short lines, "Got it" - shown once on this device (prefs 'tip.<id>', i.e. the
// localStorage key simcfb.tip.<id>), then never again. It is a popup like the others (.overlay): the focus goes to Got it,
// Esc and a tap outside close it, and a tap in its first 400 ms is ignored (common.tsx). "Show the tips again" is on the Help page.
import { useState, type ReactNode } from 'react';
import { prefs, tipsSeen } from './common';
import { openHelp } from './Help';

export function Tip({ id, title, help, children }: { id: string; title: string; help?: string; children: ReactNode }) {
  const key = 'tip.' + id;
  const [open, setOpen] = useState(() => !tipsSeen.has(id) && !prefs.get(key, false));
  if (!open) return null;
  // ('simcfb:tip': what waits for a tip hears it go - the career's Safari notice, 10 Oct)
  const done = () => { tipsSeen.add(id); prefs.set(key, true); setOpen(false); window.dispatchEvent(new Event('simcfb:tip')); };
  return (
    <div className="overlay tipov" onClick={done}>
      <div className="panel tippanel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <h4>{title}</h4>
        <ul>{children}</ul>
        <div className="tipacts">
          <button className="btn primary" data-autofocus onClick={done}>Got it</button>
          {help !== undefined && <button className="linkbtn" onClick={() => { done(); openHelp(help); }}>? More in How to play</button>}
        </div>
      </div>
    </div>);
}
