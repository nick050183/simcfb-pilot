import { injuryOf, injuryText, SEASON_ENDING } from '../career/injuries';
import type { CareerPlayer } from '../career/types';
// Small pieces the career screens share: the ratings grid, stars, an NIL offer box, a confirm-able action.
import { useEffect, useState } from 'react';
import { askConfirm } from '../ui/common';
import type { SourcePlayerRatings, SourcePosition } from '../career/data/programTypes';
import { POSITION_PHYSICAL, POSITION_SKILLS } from '../career/ratings';
import { money } from './look';

const NAMES: Record<string, string> = { SPD: 'Speed', AGI: 'Agility', STR: 'Strength', AWR: 'Awareness', ELU: 'Elusiveness', BSC: 'Ball carrying', CTH: 'Catching', RTE: 'Route running',
  THP: 'Throw power', THA: 'Throw accuracy', RBK: 'Run blocking', PBK: 'Pass blocking', TAK: 'Tackling', COV: 'Coverage', PRS: 'Pass rush', BSH: 'Block shedding',
  PAC: 'Punt accuracy', PST: 'Punt power', KST: 'Kick power', KAC: 'Kick accuracy', RTL: 'Return', DUR: 'Durability' };
export const ratingName = (k: string) => NAMES[k] ?? k;

/** The ratings that matter at this position first (its skills, then its physical traits), with bars. */
export function RatingsGrid({ ratings, position, all = false, deltas }: { ratings: SourcePlayerRatings; position: SourcePosition; all?: boolean; deltas?: Partial<Record<string, number>> }) {
  const main = [...new Set([...(POSITION_SKILLS[position] ?? []), ...(POSITION_PHYSICAL[position] ?? [])])];
  const keys = all ? [...main, ...(Object.keys(ratings) as (keyof SourcePlayerRatings)[]).filter((k) => !main.includes(k))] : main;
  return (
    <div className="rat">
      {keys.map((k) => (
        <div key={k}>
          <span>{ratingName(k)}</span>
          <div className="bar"><div style={{ width: `${ratings[k]}%`, background: ratings[k] >= 85 ? 'var(--good)' : ratings[k] < 65 ? '#8c97ab' : 'var(--blue)' }} /></div>
          <span className="n">{ratings[k]}{deltas?.[k] ? <small className="good"> +{deltas[k]}</small> : null}</span>
        </div>))}
    </div>
  );
}
export const Stars = ({ n }: { n: number }) => <span className="stars">{'★'.repeat(Math.max(0, n))}<span className="mute">{'★'.repeat(Math.max(0, 5 - n))}</span></span>;

/** What a player typed for an amount: 85K, $1.2M, 85,000 - and a bare number under 1,000 is thousands (85 is $85K). */
export function parseMoney(text: string): number | null {
  const m = text.replace(/[$,\s]/g, '').toUpperCase().match(/^(\d*\.?\d+)([KM]?)$/); if (!m) return null;
  const v = parseFloat(m[1]!), unit = m[2] === 'M' ? 1e6 : m[2] === 'K' || v < 1000 ? 1e3 : 1;
  return Math.max(0, Math.round(v * unit));
}
/** An amount with − and + ($50K steps) and a field written the way every other figure is ($85K, $1.20M): it was a raw
 *  "85000" box 264 px wide that the phone tester found cut off in a 145-190 px column (7 Oct). */
export function AmountRow({ amount, setAmount, disabled }: { amount: number; setAmount: (v: number) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => { if (draft === null) return; const v = parseMoney(draft); if (v !== null) setAmount(v); setDraft(null); };
  return (
    <div className="amtrow">
      <button className="btn" disabled={disabled} onClick={() => setAmount(Math.max(0, amount - 50000))} aria-label="50 thousand less">−</button>
      <input value={draft ?? money(amount)} disabled={disabled} title="Type 85K, 1.2M or 85000" aria-label="NIL a year"
        onFocus={(e) => { setDraft(money(amount)); e.currentTarget.select(); }} onChange={(e) => setDraft(e.target.value)} onBlur={done}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <button className="btn" disabled={disabled} onClick={() => setAmount(amount + 50000)} aria-label="50 thousand more">+</button>
    </div>
  );
}

/** A typed amount's sanity (8 Oct, round-2 tester: "1.2M" for a 2-star TE asking $15K went through without a word, and
 *  "Update offer $0K" was taken): nothing below `floor` is an offer; far over the ask gets a note, and a question on the
 *  button. */
export function amountCheck(amt: number, ask: number, floor = 5000, cap?: { amount: number; why: string }): { block?: string; warn?: string } {
  if (amt < floor) return { block: amt <= 0 ? 'An offer of $0 is not an offer: put some money on it.' : `At least ${money(floor)}.` };
  // (9 Oct, the owner: an offer the program could never pay is not made at all - a question was not enough)
  if (cap && amt > cap.amount) return { block: `Too much: the most you can offer is ${money(cap.amount)} (${cap.why}).` };
  if (ask > 0 && amt > ask * 3) return { warn: `That is ${(amt / ask).toFixed(1)} times his ask of ${money(ask)}.` };
  return {};
}
/** An NIL amount (steps of $5,000) with Offer, and Withdraw when an offer is out. `rival`: the most another school has on
 *  the table (8 Oct, round-2 tester: nothing said what it takes to lead). */
export function OfferBox({ ask, active, onOffer, onWithdraw, disabled, rival, cap, stopsStaff }: { ask: number; active?: number | null; onOffer: (amount: number) => void; onWithdraw?: () => void; disabled?: boolean; rival?: { amount: number; school: string } | null; cap?: { amount: number; why: string }; stopsStaff?: (amount: number) => boolean }) {
  const [amount, setAmount] = useState(active ?? ask);
  useEffect(() => { setAmount(active ?? ask); }, [active, ask]);
  // (8 Oct, round-5 tester: "Update offer $250K" changed nothing he could see - the button read the same after. A line says
  // what happened, once the offer on record is the new one - a refused offer says nothing - and goes after a few seconds)
  const [note, setNote] = useState<{ text: string; amount: number } | null>(null);
  useEffect(() => { setNote(null); }, [ask]);
  useEffect(() => { if (!note) return; const t = window.setTimeout(() => setNote(null), 4000); return () => clearTimeout(t); }, [note]);
  const amt = Math.round(amount / 5000) * 5000, check = amountCheck(amt, ask, 5000, cap);
  return (
    <div className="offerbox">
      <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>NIL a year · asks {money(ask)}</div>
      {rival && rival.amount > 0 && <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))' }}>{active != null && active >= rival.amount ? <>Yours is the most on the table ({rival.school} {money(rival.amount)}).</> : <>Most on the table: {rival.school} {money(rival.amount)}. To top it: <button className="linkbtn" disabled={disabled} onClick={() => setAmount(Math.ceil((rival.amount + 1) / 5000) * 5000)}>{money(Math.ceil((rival.amount + 1) / 5000) * 5000)}</button> or more.</>} Money is not all he weighs.</div>}
      <AmountRow amount={amount} setAmount={setAmount} disabled={disabled} />
      <div className="seg" style={{ flexWrap: 'wrap' }} title="Money counts without a ceiling: twice his ask is worth about a big brand">{[1, 1.5, 2, 3].map((m) => <button key={m} disabled={disabled} className={Math.abs(amount - ask * m) < 5000 ? 'on' : ''} onClick={() => setAmount(Math.round(ask * m / 5000) * 5000)}>{m === 1 ? 'Ask' : `${m}x`}</button>)}</div>
      {(check.block || check.warn) && <div className={check.block ? 'bad' : 'gold'} style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>{check.block ?? check.warn}</div>}
      <div className="offeracts">
        <button className="btn primary" disabled={disabled || !!check.block} onClick={async () => { /* (9 Oct, the owner: his own offer stopped his Auto-manage staff and nothing said so - it asks, it does not block) */ const why = [check.warn, stopsStaff?.(amt) && 'This offer leaves your staff no room to recruit until the offseason.'].filter(Boolean).join(' '); if (why && !await askConfirm(`${active != null ? 'Update the offer to' : 'Offer'} ${money(amt)}? ${why}`)) return; setNote({ text: active == null ? `Offer made: ${money(amt)}.` : amt > active ? `Offer raised to ${money(amt)}.` : amt < active ? `Offer lowered to ${money(amt)}.` : `Your offer stays ${money(amt)}.`, amount: amt }); onOffer(amt); }}>{active != null ? 'Update offer' : 'Offer'} {money(amt)}</button>
        {active != null && onWithdraw && <button className="btn" disabled={disabled} onClick={onWithdraw}>Withdraw</button>}
      </div>
      {note && active === note.amount && <div className="good offernote" role="status">{note.text}</div>}
    </div>
  );
}

/** An injured player's tag: how long he is out, and what it is (injuries.ts). */
export function Hurt({ p }: { p: CareerPlayer }) {
  const i = injuryOf(p); if (!i) return null;
  return <span className="pill red" style={{ marginLeft: '.4rem', fontSize: 'max(.7rem, var(--fs-min))' }} title={injuryText(i)}>{i.weeks >= SEASON_ENDING ? 'Out (season)' : `Out ${i.weeks}w`}</span>;
}
