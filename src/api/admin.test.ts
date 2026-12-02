import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTests } from '../config';
import { applySciApproval, checkInAttendee, createEvent, getEvents } from './admin';
import { request } from './client';
import type { SciChangeApproval } from './types';

describe('applySciApproval', () => {
  beforeEach(() => {
    setConfigForTests({ apiBaseUrl: 'https://api.example.test', useMocks: false });
  });

  afterEach(() => vi.restoreAllMocks());

  it('sends the approval etag unchanged in If-Match', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
    const approval = {
      changeApprovalId: 'approval_123',
      etag: '"1"',
    } as SciChangeApproval;

    await applySciApproval(approval);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/v1/platform-admin/sci/approvals/approval_123/apply',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'If-Match': '"1"',
          'Idempotency-Key': expect.any(String),
        }),
      }),
    );
  });

  it('scopes event reads to the selected community', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
    await getEvents('north & west');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/v1/admin/communities/north%20%26%20west/events',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('posts check-in for the selected community, event and attendee with an idempotency key', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ status: 'CHECKED_IN' })));

    await checkInAttendee('north & west', 'event/one', 'member?one');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/v1/admin/communities/north%20%26%20west/events/event%2Fone/attendees/member%3Fone/check-in',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Idempotency-Key': expect.any(String) }),
      }),
    );
  });

  it('reuses a supplied idempotency key for a logical create retry', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ event_id: 'evt_1' }), { status: 201 }));

    await createEvent('olga', {
      name: 'Event', description: null, startsAt: '2026-12-01T09:00:00Z', endsAt: '2026-12-01T10:00:00Z', venueId: null, liveModeEnabled: true,
    }, false, 'stable-key');

    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
      headers: expect.objectContaining({ 'Idempotency-Key': 'stable-key' }),
    }));
  });

  it('retains an HTTP ETag with the returned resource', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ event_id: 'evt_1' }), {
      status: 200, headers: { ETag: '"7"' },
    }));
    const value = await request<{ eventId: string; etag?: string }>('GET', '/v1/admin/communities/olga/events/evt_1');
    expect(value.etag).toBe('"7"');
  });
});
