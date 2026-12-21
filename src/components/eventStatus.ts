import { useEffect, useState } from 'react';
import type { AdminEvent, EventStatus } from '../api/types';

/** Events are operationally complete after their configured end time, even if Core has not projected the status yet. */
export const effectiveEventStatus = (event: AdminEvent, now: number): EventStatus =>
  (event.status === 'PUBLISHED' || event.status === 'ACTIVE') && Date.parse(event.endsAt) <= now
    ? 'COMPLETED'
    : event.status === 'PUBLISHED' && Date.parse(event.startsAt) <= now ? 'ACTIVE' : event.status;

/** Re-renders at the next scheduled lifecycle transition. */
export function useEventStatusNow(events: readonly AdminEvent[]) {
  const [now, setNow] = useState(Date.now);
  const nextEnd = events.reduce((next, event) => {
    if (event.status !== 'PUBLISHED' && event.status !== 'ACTIVE') return next;
    const start = Date.parse(event.startsAt);
    const end = Date.parse(event.endsAt);
    if (start > now) return Math.min(next, start);
    return end > now ? Math.min(next, end) : next;
  }, Number.POSITIVE_INFINITY);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(nextEnd - Date.now() + 50, 0), 30_000));
    return () => window.clearTimeout(timer);
  }, [nextEnd, now]);

  return now;
}
