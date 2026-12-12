import { afterEach, describe, expect, it, vi } from 'vitest';
import { LATER_DAYS, SENT_DAYS, inviteDue } from './feedbackInvite';

const DAY = 864e5, NOW = Date.UTC(2026, 9, 20);

describe('inviteDue', () => {
  it('waits for something played, and for storage that works', () => {
    expect(inviteDue({}, NOW, false)).toBe(false);
    expect(inviteDue(null, NOW, true)).toBe(false);
    expect(inviteDue({}, NOW, true)).toBe(true);
  });
  it('Not now hides it for 3 days', () => {
    expect(inviteDue({ later: NOW - (LATER_DAYS * DAY - 60e3) }, NOW, true)).toBe(false);
    expect(inviteDue({ later: NOW - LATER_DAYS * DAY }, NOW, true)).toBe(true);
  });
  it("Don't ask again hides it for good", () => {
    expect(inviteDue({ never: true }, NOW + 3650 * DAY, true)).toBe(false);
  });
  it('a message sent hides it for 30 days', () => {
    expect(inviteDue({ sent: NOW - 29 * DAY }, NOW, true)).toBe(false);
    expect(inviteDue({ sent: NOW - SENT_DAYS * DAY }, NOW, true)).toBe(true);
  });
});

// (each import of the module is one page load, over the same storage)
const store = new Map<string, string>();
const fakeStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
const pageLoad = async (storage: unknown = fakeStorage) => { vi.resetModules(); vi.stubGlobal('localStorage', storage); return import('./feedbackInvite'); };
afterEach(() => { vi.unstubAllGlobals(); store.clear(); });

describe('one chance per page load', () => {
  it('not on a first visit, even after a game in it; on the next load, once', async () => {
    let m = await pageLoad();
    m.noteSavesAtLoad(false);
    expect(m.claimInviteChance('title')).toBe(false);
    m.notePlayed();
    expect(m.claimInviteChance('home')).toBe(false);
    m = await pageLoad();
    m.noteSavesAtLoad(false);
    expect(m.claimInviteChance('title')).toBe(true);
    expect(m.claimInviteChance('title')).toBe(false);
    m.endInviteChance();
    expect(m.claimInviteChance('home')).toBe(false);
  });
  it('a saved career found at load counts; the title left early leaves Home its chance', async () => {
    const m = await pageLoad();
    m.noteSavesAtLoad(true);
    expect(m.claimInviteChance('title')).toBe(true);
    expect(m.claimInviteChance('home')).toBe(true);
  });
  it('after a send, not for 30 days', async () => {
    let m = await pageLoad();
    m.noteSavesAtLoad(true);
    m.noteFeedbackSent();
    m = await pageLoad();
    m.noteSavesAtLoad(true);
    expect(m.claimInviteChance('title')).toBe(false);
  });
  it('storage that throws: never', async () => {
    const m = await pageLoad({ getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } });
    m.noteSavesAtLoad(true);
    expect(m.claimInviteChance('title')).toBe(false);
    expect(m.noteInvite({ later: 1 })).toBe(false);
  });
});
