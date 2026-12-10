import { describe, expect, it } from 'vitest';
import { eventTimeInput, eventTimeInstant, eventTimeZone } from './eventTime';

describe('event scheduling time zone', () => {
  it('keeps a venue’s wall-clock time independent of the browser time zone', () => {
    const zone = eventTimeZone('kl', [{ venueId: 'kl', timezoneId: 'Asia/Kuala_Lumpur' }]);
    const instant = eventTimeInstant('2026-12-11T09:00', zone)?.toISOString();
    expect(instant).toBe('2026-12-11T01:00:00.000Z');
    expect(eventTimeInput(instant!, zone)).toBe('2026-12-11T09:00');
  });

  it('rejects skipped and repeated times and preserves an unchanged saved occurrence', () => {
    const zone = 'America/New_York';
    expect(eventTimeInstant('2026-03-08T02:30', zone)).toBeNull();
    expect(eventTimeInstant('2026-11-01T01:30', zone)).toBeNull();
    const original = '2026-11-01T06:30:00.000Z';
    expect(eventTimeInstant('2026-11-01T01:30', zone, original)?.toISOString()).toBe(original);
  });

  it('falls back to UTC when venue data is unavailable and rejects invalid dates', () => {
    expect(eventTimeZone(null)).toBe('UTC');
    expect(eventTimeZone('venue', [{ venueId: 'venue', timezoneId: 'Invalid/Zone' }])).toBe('UTC');
    expect(eventTimeInstant('2026-02-30T09:00', 'UTC')).toBeNull();
  });
});
