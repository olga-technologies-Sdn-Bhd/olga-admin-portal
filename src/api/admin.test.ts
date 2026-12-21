import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setConfigForTests } from '../config';
import { applySciApproval, checkInAttendee, createEvent, createSciApproval, getEvents, getSciApprovals, getVenueOverlap, getVenuePackages, getVenues, pageEvents, publishEvent, updateVenue, updateVenuePackage } from './admin';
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

  it('sends the ETag from a venue list item when editing that venue', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify([{
        venue_id: 'venue/one', name: 'Venue', country_code: 'GB', timezone_id: 'Europe/London',
        city: null, region: null, status: 'ACTIVE', created_at: '2026-12-01T09:00:00Z', e_tag: '"7"',
      }])))
      .mockResolvedValueOnce(new Response(JSON.stringify({ venue_id: 'venue/one', e_tag: '"8"' })));

    const [venue] = await getVenues('north & west');
    expect(venue.etag).toBe('"7"');

    const updated = await updateVenue('north & west', venue, {
      name: 'Updated venue', countryCode: venue.countryCode, timezoneId: venue.timezoneId,
      city: venue.city, region: venue.region, status: venue.status,
    }, 'venue-edit-key');

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.example.test/v1/admin/communities/north%20%26%20west/venues/venue%2Fone',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ 'If-Match': '"7"', 'Idempotency-Key': 'venue-edit-key' }),
      }),
    );
    expect(updated.etag).toBe('"8"');
  });

  it('publishes an event using the ETag nested in a cursor page', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        items: [{ event_id: 'evt_1', status: 'DRAFT', e_tag: '"12"' }], next_cursor: 'opaque+/=',
      })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ event_id: 'evt_1', e_tag: '"13"' }), {
        headers: { ETag: '"14"' },
      }));

    const page = await pageEvents('olga', 'DRAFT', '', null);
    expect(page.nextCursor).toBe('opaque+/=');
    const [event] = page.items;
    const published = await publishEvent('olga', event.eventId, event.etag, 'publish-key');

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.example.test/v1/admin/communities/olga/events/evt_1/publish',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'If-Match': '"12"', 'Idempotency-Key': 'publish-key' }),
      }),
    );
    expect(published.etag).toBe('"14"');
  });

  it.each(['ACTIVE', 'RETIRED'] as const)('updates a venue package to %s with its list ETag', async (status) => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify([{
        venue_package_id: 'pkg_1', venue_id: 'ven_1', name: 'Dinner', description: null,
        price_minor: 5000, currency: 'MYR', min_guests: 1, max_guests: 20, status: 'ACTIVE', e_tag: '"3"',
      }])))
      .mockResolvedValueOnce(new Response(JSON.stringify({ venue_package_id: 'pkg_1', e_tag: '"4"' })));

    const [value] = await getVenuePackages('owner');
    await updateVenuePackage('owner', value, { ...value, status }, 'package-key');

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://api.example.test/v1/admin/communities/owner/venue-packages/pkg_1',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({ 'If-Match': '"3"', 'Idempotency-Key': 'package-key' }),
        body: JSON.stringify({
          name: 'Dinner', description: null, price_minor: 5000, currency: 'MYR', min_guests: 1, max_guests: 20, status,
        }),
      }),
    );
  });

  it('encodes overlap parameters and maps the advisory response', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ has_overlap: true })));
    const startsAt = '2026-12-21T09:00:00+05:30';
    const endsAt = '2026-12-21T10:00:00+05:30';

    await expect(getVenueOverlap('north & west', 'venue/one', startsAt, endsAt, 'event/one'))
      .resolves.toEqual({ hasOverlap: true });

    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe('/v1/admin/communities/north%20%26%20west/venues/venue%2Fone/overlap');
    expect(Object.fromEntries(url.searchParams)).toEqual({ startsAt, endsAt, eventId: 'event/one' });
  });

  it('treats SCI cursors as opaque values', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ items: [], next_cursor: null })));
    const cursor = 'signed+/=token & value';
    await expect(getSciApprovals(cursor)).resolves.toEqual({ items: [], nextCursor: null });
    const [url] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).searchParams.get('cursor')).toBe(cursor);
  });

  it('preserves SCI payload keys in both request and response', async () => {
    const payload = { customKey: { wire_key: 1 } };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ change_approval_id: 'a', payload })));
    const result = await createSciApproval({
      changeType: 'CORE_RULE', resourceType: 'SCI_PRODUCT_CONFIG', resourceId: 'id', payload,
    });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      change_type: 'CORE_RULE', resource_type: 'SCI_PRODUCT_CONFIG', resource_id: 'id', payload,
    });
    expect(result).toMatchObject({ changeApprovalId: 'a', payload });
  });
});
