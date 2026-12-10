const defaultZone = 'UTC';
export const eventTimeZone = (venueId: string | null, venues: readonly { venueId: string; timezoneId: string }[] = []) => {
  const zone = venues.find((venue) => venue.venueId === venueId)?.timezoneId;
  if (!zone) return defaultZone;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zone });
    return zone;
  } catch {
    return defaultZone;
  }
};

const wallClock = (instant: number, zone: string) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(instant).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
};

export const eventTimeInput = (iso: string, zone: string) => wallClock(Date.parse(iso), zone);

export function eventTimeInstant(input: string, zone: string, existing?: string) {
  const wallTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input) ? Date.parse(`${input}:00Z`) : NaN;
  if (!Number.isFinite(wallTime)) return null;
  if (existing && eventTimeInput(existing, zone) === input) return new Date(existing);
  // Sample offsets on both sides of a possible clock change. Match the wall
  // time exactly and reject both skipped and repeated minutes.
  const candidates = new Set<number>();
  for (const hours of [-36, 0, 36]) {
    const sample = wallTime + hours * 3_600_000;
    const offset = Date.parse(`${wallClock(sample, zone)}:00Z`) - sample;
    const candidate = wallTime - offset;
    if (wallClock(candidate, zone) === input) candidates.add(candidate);
  }
  return candidates.size === 1 ? new Date([...candidates][0]) : null;
}
