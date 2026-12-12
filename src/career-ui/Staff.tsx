// The staff: your head coach and two coordinators (their four ratings drive development, recruiting and motivation),
// their contracts, the coaches out of work, and coaches at other programs you can try to hire away.
// (6 Oct, the user: "I offered someone HC and instead it deleted my DC" - the hire-away offers took their job from a
// selector in another panel. Now every action names the job it is for, says what it costs, and asks before it
// replaces anyone; what happened is said at the top.)
import { useMemo, useState } from 'react';
import { evaluateCoachInterest, inspectProgramStaff, makeCoachOffer, resolveCoachOffer } from '../career/staffMarket';
import { fireCoach, hireCoach, promoteCoordinator, renegotiateCoach } from '../career/state';
import { budgetSummary } from '../career/economy';
import { coachMarketScore, coachSalary } from '../career/coachMarket';
import { sideDevelopment } from '../career/weekly';
const coachScore = (role: CoachRole, c: CareerCoach) => coachMarketScore(role, c.ratings);
import type { CoachRole } from '../career/data/programTypes';
import type { CareerCoach, CareerSave } from '../career/types';
import { money } from './look';
import { PaneTabs, askConfirm, paneClass } from '../ui/common';
import { Tip } from '../ui/Tip';

const ROLES: [CoachRole, string][] = [['HC', 'Head coach'], ['OC', 'Offensive coordinator'], ['DC', 'Defensive coordinator']];
const TITLE: Record<CoachRole, string> = { HC: 'head coach', OC: 'offensive coordinator', DC: 'defensive coordinator' };
const R = ({ c }: { c: CareerCoach }) => (
  <div className="coachr"><span>Off. dev <b>{c.ratings.offenseDeveloper}</b></span><span>Def. dev <b>{c.ratings.defenseDeveloper}</b></span><span>Recruiter <b>{c.ratings.recruiter}</b></span><span>Motivator <b>{c.ratings.motivator}</b></span></div>
);
const RolePick = ({ value, set, label }: { value: CoachRole; set: (r: CoachRole) => void; label: string }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', marginBottom: '.5rem' }}><span className="dim" style={{ fontSize: 'max(.82rem, var(--fs-min))' }}>{label}</span>
    <div className="seg">{ROLES.map(([r]) => <button key={r} className={value === r ? 'on' : ''} onClick={() => set(r)}>{r}</button>)}</div></div>
);

export function Staff({ save, commit }: { save: CareerSave; commit: (s: CareerSave) => CareerSave }) {
  const user = save.userTeamId, program = save.programs[user]!;
  const firstOpen = ROLES.map(([r]) => r).find((r) => !program.staff[r]) ?? 'HC';
  const [hireRole, setHireRole] = useState<CoachRole>(firstOpen);
  const [awayRole, setAwayRole] = useState<CoachRole>(firstOpen);
  const [school, setSchool] = useState('');
  const [onlyAfford, setOnlyAfford] = useState(true);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  // (8 Oct, the owner on his phone: three columns squeezed into tiny print - on a phone one at a time, from a row of tabs)
  const [pane, setPane] = useState(0);
  const act = (fn: () => CareerSave, done: string) => { try { commit(fn()); setNote({ bad: false, text: done }); } catch (e) { setNote({ bad: true, text: String((e as Error).message || e) }); } };
  const others = school ? inspectProgramStaff(save, school) : [];
  const budget = budgetSummary(save, program);
  const seat = (r: CoachRole) => program.staff[r];
  // (6 Oct, the user: "I still can't find anyone cheaper" - the list was the best 40 by quality, so the cheap coaches were
  // never shown. Now: the ones you can afford first, best first; then the rest, cheapest first)
  // (in the season a departing coach is still paid this year - a buyout - so his salary does not count toward a new one)
  const inSeason = ['REGULAR_SEASON', 'CONFERENCE_CHAMPIONSHIPS', 'PLAYOFF'].includes(save.phase);
  const room = budget.available + (inSeason ? 0 : seat(hireRole)?.salary ?? 0);
  const pool = useMemo(() => {
    const rows = save.unemployedCoaches.filter((c) => hireRole === 'HC' || c.backgroundRole === hireRole || c.backgroundRole === (hireRole === 'OC' ? 'OFFENSIVE' : 'DEFENSIVE')).map((c) => ({ c, pay: coachSalary(hireRole, c.ratings) }));
    const can = rows.filter((x) => x.pay <= room).sort((a, b) => coachScore(hireRole, b.c) - coachScore(hireRole, a.c));
    const cannot = rows.filter((x) => x.pay > room).sort((a, b) => a.pay - b.pay);
    return { can, cannot };
  }, [save, hireRole, room]);
  return (<>
    {note && <div className="shortrooms" style={note.bad ? undefined : { borderColor: 'rgba(80,200,120,.45)', background: 'rgba(80,200,120,.08)' }}>
      {note.bad && <b className="bad">Couldn't do that: </b>}{note.text}
      <button className="linkbtn" style={{ marginLeft: '.6rem' }} onClick={() => setNote(null)}>OK</button></div>}
    <Tip id="staff" title="Your staff" help="money">
      <li><b>Offense / Defense developer:</b> how fast that side's players grow, and how high they end up. The head coach and that side's coordinator are averaged.</li>
      <li><b>Recruiter:</b> how hard the staff recruits, and how much recruits like you.</li>
      <li><b>Motivator</b> (head coach): how much the week's practice focus counts on game day.</li>
      <li>Salaries come out of the same budget as players' NIL.</li>
    </Tip>
    <PaneTabs names={['Your staff', 'Out of work', 'Hire one away']} on={pane} set={setPane} />
    <div className="hubgrid panes">
      <div className={'panel scroll' + paneClass(0, pane)}>
        <h3 className="cap">Your staff · {money(budget.available)} available</h3>
        <div className="kv" style={{ fontSize: '.9rem' }} title="Each side's development is the head coach's and its coordinator's developer ratings averaged: how fast the players grow, and how high their potential settles"><span>Offense development <b>{sideDevelopment(program.staff, 'offense')}</b></span><span>Defense development <b>{sideDevelopment(program.staff, 'defense')}</b></span></div>
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', margin: '-.2rem 0 .5rem' }}>One budget pays the coaches and the players: {money(budget.annualBudget)} this year - staff {money(budget.coachPayroll)}, players {money(budget.playerPayroll)}, promised to recruits and offers {money(budget.reserved)}. A coach who leaves frees his salary.</div>
        {ROLES.map(([r, title]) => {
          const c = seat(r);
          const promote = async () => {
            if (!c) return;
            const pay = coachSalary('HC', c.ratings), hc = seat('HC');
            const msg = `Make ${c.name} your head coach at ${money(pay)} a year?` + (hc ? `\n${hc.name}, your head coach, leaves.` : '') + `\nYour ${TITLE[r]} seat opens: hire one from the coaches out of work.`;
            if (await askConfirm(msg)) act(() => promoteCoordinator(save, r as 'OC' | 'DC'), `${c.name} is your head coach (${money(pay)} a year). Your ${TITLE[r]} seat is open.`);
          };
          return (
            <div key={r} className="coachcard">
              <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>{title}</div>
              {c ? (<>
                <div style={{ display: 'flex', alignItems: 'baseline' }}><b style={{ fontSize: '1.05rem' }}>{c.name}</b><span className="dim" style={{ marginLeft: 'auto', fontSize: 'max(.85rem, var(--fs-min))' }}>{money(c.salary)} a year · through {c.contractEndYear}</span></div>
                {c.contractEndYear <= save.year && <div className="pill gold" style={{ display: 'inline-block', margin: '.2rem 0', fontSize: 'max(.75rem, var(--fs-min))', whiteSpace: 'normal' }}>Final year: extend him or he leaves when the offseason starts{save.staffRecruits ? ' (Auto manage re-signs him at his ask if the money is there)' : ''}</div>}
                <R c={c} />
                {/* (7 Oct, the phone tester: Fire was a 19x18 text link beside Extend - real buttons, apart) */}
                <div className="actrow">
                  {(() => { const yrs = r === 'HC' ? 4 : 3, to = save.year + yrs; return c.contractEndYear >= to ? <span className="dim" style={{ fontSize: 'max(.85rem, var(--fs-min))', alignSelf: 'center' }}>Signed through {c.contractEndYear}</span>
                    : <button className="btn sm" onClick={() => act(() => renegotiateCoach(save, r, c.askingSalary, yrs), `${c.name} extended through ${to} at ${money(c.askingSalary)} a year.`)}>Extend through {to} at {money(c.askingSalary)}</button>; })()}
                  {r !== 'HC' && <button className="btn sm" onClick={promote}>Promote to head coach ({money(coachSalary('HC', c.ratings))})</button>}
                  <button className="btn sm danger" style={{ marginLeft: 'auto' }} onClick={async () => { if (await askConfirm(`Fire ${c.name}? ${inSeason ? `His ${money(c.salary)} is still owed this year (a buyout); the` : `His ${money(c.salary)} comes back to the budget and the`} ${TITLE[r]} seat opens.`)) act(() => fireCoach(save, r), `${c.name} fired. The ${TITLE[r]} seat is open.`); }}>Fire</button>
                </div>
              </>) : (<div>
                <div className="bad" style={{ fontSize: '.88rem' }}>Empty. Hire one from the coaches out of work or another program; if you don't, the staff hires the best you can afford when you continue.</div>
                <button className="btn mini" style={{ marginTop: '.3rem' }} onClick={() => { setHireRole(r); setAwayRole(r); setPane(1); }}>Find {/^[aeiou]/.test(TITLE[r]) ? 'an' : 'a'} {TITLE[r]}</button>
              </div>)}
            </div>);
        })}
      </div>
      {/* (8 Oct, round-5 tester: on a phone the coach lists began half way down - the pane's title (its tab says it), the role,
          and the money choice each a row. The title goes, the choices share a row, a coach's ratings are one line) */}
      <div className={'panel' + paneClass(1, pane)} style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <h3 className="cap panecap">Coaches out of work</h3>
        <div className="staffpicks">
          <RolePick value={hireRole} set={setHireRole} label="Hiring a" />
          <div className="seg" style={{ marginBottom: '.4rem' }}><button className={onlyAfford ? 'on' : ''} onClick={() => setOnlyAfford(true)}>Only ones I can afford</button><button className={onlyAfford ? '' : 'on'} onClick={() => setOnlyAfford(false)}>Everyone</button></div>
        </div>
        <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginBottom: '.4rem' }}>{seat(hireRole) ? `Your ${TITLE[hireRole]} is ${seat(hireRole)!.name}: hiring one replaces him.` : `Your ${TITLE[hireRole]} seat is empty.`} A head coach is paid more than a coordinator.</div>
        <div className="scroll list" style={{ flex: 1 }}>
          <div className="dim" style={{ fontSize: 'max(.78rem, var(--fs-min))', margin: '.1rem 0 .3rem' }}>{pool.can.length ? `${pool.can.length} you can afford (${money(room)}), best first` : `Nobody fits the ${money(Math.max(0, room))} you have${onlyAfford ? ' - press Everyone to see the cheapest' : ' - the cheapest are below'}${seat(hireRole) ? '.' : '; if you continue with the seat empty, the staff hires the cheapest.'}`}</div>
          {(onlyAfford ? pool.can : [...pool.can, ...pool.cannot]).map(({ c, pay }, i) => {
            const cur = seat(hireRole);
            const divider = i === pool.can.length && pool.can.length > 0 ? <div className="dim cap" style={{ fontSize: 'max(.75rem, var(--fs-min))', margin: '.5rem 0 .2rem' }}>Over your budget · cheapest first</div> : null;
            const hire = async () => {
              if (cur && !await askConfirm(`Hire ${c.name} as your ${TITLE[hireRole]} for ${money(pay)} a year?\n${cur.name} leaves (${inSeason ? `his ${money(cur.salary)} is still owed this year - a buyout` : `his ${money(cur.salary)} counts toward it`}).`)) return;
              act(() => hireCoach(save, c.id, hireRole), `${c.name} is your ${TITLE[hireRole]} (${money(pay)} a year)${cur ? `; ${cur.name} left` : ''}.`);
            };
            return (<div key={c.id}>{divider}
              <div className="it coachit" style={{ opacity: pay > room ? .6 : 1 }}>
                <div style={{ display: 'flex' }}><b>{c.name}</b><span className={pay > room ? 'bad' : 'dim'} style={{ marginLeft: 'auto', fontSize: 'max(.85rem, var(--fs-min))' }}>{money(pay)} a year as {hireRole}</span></div>
                <R c={c} />
                {/* (8 Oct, round-2 tester: "Replace X for $9.00M" asked "Hire ...?" and then refused - said up front, as hiring away does) */}
                {pay > room && <div className="bad" style={{ fontSize: 'max(.8rem, var(--fs-min))', marginTop: '.2rem' }}>{money(pay)} is more than you can pay: {money(Math.max(0, room))}{!inSeason && cur ? `, counting ${cur.name}'s salary` : ''}.</div>}
                {/* (8 Oct, round-3 tester: "Replace Nolan Albright for $7.85M" took two lines and was cut at 667 - his last name) */}
                <button className="btn sm" style={{ marginTop: '.35rem' }} disabled={pay > room} onClick={hire} title={cur ? `${c.name} replaces ${cur.name}` : undefined}>{cur ? `Replace ${cur.name.split(' ').slice(-1)[0]}: ${money(pay)}` : `Hire as ${hireRole}: ${money(pay)}`}</button>
              </div></div>);
          })}
        </div>
      </div>
      <div className={'panel' + paneClass(2, pane)} style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <h3 className="cap panecap">Hire one away</h3>
        <div className="staffpicks">
          <select value={school} onChange={(e) => setSchool(e.target.value)}>
            <option value="">Pick a program…</option>
            {Object.values(save.programs).filter((p) => p.id !== user).sort((a, b) => a.sourceSchool.localeCompare(b.sourceSchool)).map((p) => <option key={p.id} value={p.id}>{p.sourceSchool}</option>)}
          </select>
          <div style={{ marginTop: '.5rem' }}><RolePick value={awayRole} set={setAwayRole} label="For your" /></div>
        </div>
        <div className="scroll list" style={{ flex: 1 }}>
          {others.map(({ coach, role: theirRole }) => {
            const offer = save.offers.find((o) => o.kind === 'COACH' && o.teamId === user && o.targetId === coach.id && o.status === 'ACTIVE');
            const amount = offer?.coachRole === awayRole ? offer.amount : Math.max(coach.salary, coachSalary(awayRole, coach.ratings));
            const cur = seat(awayRole);
            // (7 Oct, the phone tester: "Offer DC at $9.25M" with $7.62M available - refused only after the tap. What the
            // offer can come to, as makeCoachOffer counts it: what is available, his offer as it stands, the seat's salary
            // out of the season)
            const canPay = budget.available + (offer?.amount ?? 0) + (inSeason ? 0 : cur?.salary ?? 0), over = Math.round(amount / 50_000) * 50_000 > canPay;
            let interest: { acceptanceProbability: number; reasons: readonly string[] } | null = null;
            try { interest = evaluateCoachInterest(save, coach.id, user, awayRole, amount); } catch { interest = null; }
            const ask = async () => {
              if (!offer) return;
              const r = offer.coachRole!, held = seat(r);
              if (held && !await askConfirm(`If ${coach.name} says yes, he replaces your ${TITLE[r]} ${held.name}, who leaves. Ask him?`)) return;
              try {
                const res = resolveCoachOffer(save, offer.id); commit(res.save);
                setNote({ bad: !res.accepted, text: res.accepted ? `${coach.name} said yes: he is your ${TITLE[r]} (${money(offer.amount)} a year)${held ? `; ${held.name} left` : ''}.` : `${coach.name} turned down the ${TITLE[r]} job.` });
              } catch (e) { setNote({ bad: true, text: String((e as Error).message || e) }); }
            };
            return (
              <div key={coach.id} className="it" style={{ display: 'block' }}>
                <div style={{ display: 'flex' }}><b>{coach.name}</b><span className="dim" style={{ marginLeft: 'auto', fontSize: 'max(.85rem, var(--fs-min))' }}>their {theirRole} · {money(coach.salary)}</span></div>
                <R c={coach} />
                {interest && <div className="dim" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>As your {TITLE[awayRole]} at {money(amount)}: {Math.round(interest.acceptanceProbability * 100)}% likely · {interest.reasons.slice(0, 2).join(' · ')}</div>}
                {offer && <div style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>Your offer: {TITLE[offer.coachRole!]} at {money(offer.amount)}</div>}
                {over && <div className="bad" style={{ fontSize: 'max(.8rem, var(--fs-min))' }}>{money(amount)} is more than you can pay: {money(Math.max(0, canPay))}{!inSeason && cur ? `, counting ${cur.name}'s salary` : ''}.</div>}
                <div className="actrow">
                  <button className="btn sm" disabled={over} onClick={() => act(() => makeCoachOffer(save, user, coach.id, awayRole, amount), `Offered ${coach.name} the ${TITLE[awayRole]} job at ${money(amount)} a year. Ask for his answer when you are ready.`)}>{offer ? 'Change the offer to' : 'Offer'} {awayRole} at {money(amount)}</button>
                  {offer && <button className="btn sm" onClick={ask}>Ask for his answer</button>}
                </div>
                {cur && !offer && <div className="dim" style={{ fontSize: 'max(.75rem, var(--fs-min))' }}>If he takes it he replaces {cur.name}.</div>}
              </div>);
          })}
          {school && !others.length && <div className="dim">No staff listed.</div>}
        </div>
      </div>
    </div>
  </>);
}
