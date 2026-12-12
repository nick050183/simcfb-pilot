import { describe, expect, it, vi } from 'vitest';
import { FEEDBACK_URL, feedbackPage, sendFeedback, setFeedbackPlace } from './feedback';

const fake = (status: number | 'throw') => {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (status === 'throw') throw new TypeError('Failed to fetch');
    return new Response(status === 200 ? 'ok' : 'empty', { status });
  }) as unknown as typeof fetch;
  return { f, calls };
};

describe('sendFeedback', () => {
  it('does not contact the network when sandbox feedback is disabled', async () => {
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'));
    try {
      const ok = await sendFeedback({ message: 'Sandbox check', contact: '', page: 'title', team: '', website: '' });
      expect(ok).toBe(false);
      expect(request).not.toHaveBeenCalled();
    } finally { request.mockRestore(); }
  });
  it('posts the fields as JSON to the one URL, and is true on 200', async () => {
    const { f, calls } = fake(200);
    const ok = await sendFeedback({ message: 'The Roster tab froze', contact: '  u/coach ', page: 'career:roster', team: 'Purdue', website: '', build: 'abc123' }, f);
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(FEEDBACK_URL);
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ message: 'The Roster tab froze', contact: 'u/coach', page: 'career:roster', team: 'Purdue', build: 'abc123', website: '' });
  });
  it('is false on a refusal or a network error', async () => {
    expect(await sendFeedback({ message: 'x', contact: '', page: 'title', team: '', website: '' }, fake(400).f)).toBe(false);
    expect(await sendFeedback({ message: 'x', contact: '', page: 'title', team: '', website: '' }, fake('throw').f)).toBe(false);
  });
  it('keeps the message to 4000 characters', async () => {
    const { f, calls } = fake(200);
    await sendFeedback({ message: 'a'.repeat(5000), contact: '', page: 'title', team: '', website: '' }, f);
    expect(JSON.parse(String(calls[0]!.init.body)).message).toHaveLength(4000);
  });
});

describe('feedbackPage', () => {
  it('says where he was, and what he opened it from', () => {
    setFeedbackPlace({ screen: 'title', sub: '' });
    expect(feedbackPage()).toBe('title');
    expect(feedbackPage('help')).toBe('help');
    setFeedbackPlace({ screen: 'career', sub: 'home' });
    expect(feedbackPage()).toBe('career:home');
    expect(feedbackPage('help')).toBe('help (career:home)');
    setFeedbackPlace({ screen: 'title', sub: '' });
  });
});
