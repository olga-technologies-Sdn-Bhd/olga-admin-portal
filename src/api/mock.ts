import type { AdminContext, AdminEvent, AdminMember, Attendee, DashboardStats, EventInput, ModerationReport, PrivacyRequest, SciChangeApproval, SciChangeProposal, Venue, VenueInput, VenuePackage, VenuePackageInput } from './types';

const day = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * day).toISOString();
const delay = <T,>(value: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(value)), 150));

const names = ['Aisha Khan', 'Ben Carter', 'Chloe Martin', 'Dev Patel', 'Elena Rossi', 'Farah Ali', 'George Lee', 'Hana Suzuki', 'Ivan Petrov', 'Julia Costa', 'Kofi Mensah', 'Lina Haddad'];
const roles = ['Engineering', 'Product', 'Design', 'Sales', 'Marketing', 'Founder'];
const statuses: AdminMember['profileStatus'][] = ['ACTIVE', 'ACTIVE', 'ACTIVE', 'DRAFT', 'HIDDEN'];

const members: AdminMember[] = names.map((n, i) => ({
  memberId: `mbr_${(1000 + i).toString(36)}`,
  displayName: n,
  headline: `${roles[i % roles.length]} lead`,
  roleCategory: roles[i % roles.length],
  profileStatus: statuses[i % statuses.length],
  visibility: 'MEMBERS',
  completenessScore: 25 * (1 + (i % 4)),
  etag: '"1"',
  createdAt: iso(-60 + i * 3),
  updatedAt: iso(-10 + i),
}));

const venues: Venue[] = [
  { venueId: 'ven_olympia', availability: 'PLATFORM', ownerCommunityId: 'olga', availableForBooking: true, name: 'Olympia London', countryCode: 'GB', region: null, city: 'London', timezoneId: 'Europe/London', status: 'ACTIVE', etag: '"1"', createdAt: iso(-90) },
];

const event = (eventId: string, name: string, start: number, status: AdminEvent['status'], attendeeCount: number): AdminEvent => ({
  eventId, communityId: 'olga', name, description: null, startsAt: iso(start), endsAt: iso(start + 0.2), status,
  liveModeEnabled: true, checkInRequired: false, venueId: 'ven_olympia', venue: 'Olympia London', attendeeCount, liveCount: 0, etag: '"1"', createdAt: iso(-30), updatedAt: iso(-1),
});
const events: AdminEvent[] = [
  event('evt_london_tech', 'London Tech Week Mixer', 3, 'PUBLISHED', members.length),
  event('evt_design', 'Design Leaders Meetup', 21, 'DRAFT', 0),
  event('evt_ai_summit', 'AI Summit Networking', -5, 'COMPLETED', 312),
];

const eventAttendees: Record<string, Attendee[]> = {
  evt_london_tech: members.map(({ memberId, displayName, headline }) => ({
    memberId, displayName, headline, registeredAt: iso(-1), status: 'REGISTERED', checkedInAt: null, isLive: false,
  })),
};

export const attendeesForEvent = (eventId: string) => delay(eventAttendees[eventId] ?? []);

export function checkInAttendee(eventId: string, memberId: string) {
  const event = events.find((value) => value.eventId === eventId);
  if (event?.status !== 'PUBLISHED' && event?.status !== 'ACTIVE') throw new Error('This event is closed for check-in.');
  const attendee = eventAttendees[eventId]?.find((value) => value.memberId === memberId);
  if (attendee?.status === 'CHECKED_IN') return delay(undefined);
  if (attendee?.status !== 'REGISTERED') throw new Error('This registration cannot be checked in.');
  attendee.status = 'CHECKED_IN';
  attendee.checkedInAt = new Date().toISOString();
  return delay(undefined);
}

const reports: ModerationReport[] = [
  { reportId: 'case-001', sourceType: 'MEMBER_REPORT', subjectMemberId: members[4].memberId, subjectDisplayName: members[4].displayName, resourceType: 'PROFILE', resourceId: members[4].memberId, priority: 'NORMAL', status: 'OPEN', etag: '"1"', createdAt: iso(-1), closedAt: null },
];

const privacyRequests: PrivacyRequest[] = [
  { privacyRequestId: 'prv_001', memberId: members[3].memberId, memberDisplayName: members[3].displayName, requestType: 'EXPORT', status: 'OPEN', etag: '"1"', createdAt: iso(-2), dueAt: iso(28), verifiedAt: null, completedAt: null },
];

const data = { members, events, venues, reports, privacyRequests };
type Data = typeof data;
type Row<K extends keyof Data> = Data[K][number];

export const list = <K extends keyof Data>(k: K) => delay(data[k]);

export const adminContext = () => delay<AdminContext>({
  actorId: 'adm_mock', displayName: 'Local Administrator', isPlatformAdmin: true,
  roles: ['Olga.PlatformAdmin'],
  permissions: ['COMMUNITY_SWITCH', 'COMMUNITY_READ', 'STATS_READ', 'EVENT_READ', 'EVENT_MANAGE', 'MEMBER_READ', 'MEMBER_MANAGE', 'VENUE_READ', 'VENUE_MANAGE', 'MODERATION_READ', 'MODERATION_MANAGE', 'PRIVACY_READ', 'PRIVACY_MANAGE', 'AUDIT_READ', 'SCI_ADMIN'],
  communities: [{ communityId: 'olga', name: 'OLGA', status: 'ACTIVE', defaultLocale: 'en-IN' }],
});

export function patch<K extends keyof Data>(k: K, key: keyof Row<K>, value: string, changes: Partial<Row<K>>) {
  const row = (data[k] as Row<K>[]).find((x) => x[key] === value);
  if (!row) throw new Error('Not found');
  Object.assign(row, changes, { etag: nextEtag(row.etag), updatedAt: new Date().toISOString() });
  return delay(row);
}

export function createEvent(input: EventInput, publish: boolean) {
  const now = new Date().toISOString();
  const row: AdminEvent = {
    ...input, eventId: `evt_${crypto.randomUUID().slice(0, 8)}`, communityId: 'olga', status: publish ? 'PUBLISHED' : 'DRAFT',
    checkInRequired: false, venue: venues.find((v) => v.venueId === input.venueId)?.name ?? null, attendeeCount: 0, liveCount: 0, etag: '"1"', createdAt: now, updatedAt: now,
  };
  events.push(row);
  return delay(row);
}

export function createVenue(input: VenueInput) {
  const row: Venue = { availability: 'COMMUNITY', ownerCommunityId: 'olga', availableForBooking: true, ...input, venueId: `ven_${crypto.randomUUID().slice(0, 8)}`, status: 'ACTIVE', etag: '"1"', createdAt: new Date().toISOString() };
  venues.push(row);
  return delay(row);
}

const venuePackages: VenuePackage[] = [];

export const listVenuePackages = (venueId?: string) => delay(venuePackages.filter((value) => !venueId || value.venueId === venueId));

export function createVenuePackage(input: VenuePackageInput) {
  const row: VenuePackage = { ...input, venuePackageId: `pkg_${crypto.randomUUID()}`, status: 'ACTIVE', etag: '"1"' };
  venuePackages.push(row);
  return delay(row);
}

export function updateVenuePackage(id: string, input: Omit<VenuePackageInput, 'venueId'>) {
  const row = venuePackages.find((value) => value.venuePackageId === id);
  if (!row) throw new Error('Venue package not found.');
  Object.assign(row, input, { etag: nextEtag(row.etag) });
  return delay(row);
}

export function stats(): Promise<DashboardStats> {
  const now = Date.now();
  return delay({
    totalMembers: members.length,
    activeMembers: members.filter((m) => m.profileStatus === 'ACTIVE').length,
    upcomingEvents: events.filter((e) => e.status === 'PUBLISHED' && Date.parse(e.startsAt) > now).length,
    openReports: reports.filter((r) => r.status === 'OPEN' || r.status === 'TRIAGED').length,
    pendingPrivacyRequests: privacyRequests.filter((p) => p.status !== 'COMPLETED' && p.status !== 'REJECTED').length,
    connectionsLast7Days: 57,
  });
}

const nextEtag = (etag: string) => `"${Number(etag.replaceAll('"', '')) + 1}"`;

const sciApprovals: SciChangeApproval[] = [];
export const listSciApprovals = () => delay(sciApprovals);

export function createSciApproval(input: SciChangeProposal) {
  const requestedAt = new Date().toISOString();
  const value: SciChangeApproval = {
    ...input, changeApprovalId: crypto.randomUUID(), payloadHash: 'mock',
    requestedBy: 'adm_mock', requestedAt, approvedBy: 'adm_mock', approvedAt: requestedAt,
    status: 'APPROVED', appliedAt: null, allowedActions: ['APPLY'], etag: '"1"',
  };
  sciApprovals.unshift(value);
  return delay(value);
}

export function updateSciApproval(id: string, changes: Partial<SciChangeApproval>) {
  const value = sciApprovals.find((approval) => approval.changeApprovalId === id);
  if (!value) throw new Error('SCI approval not found');
  Object.assign(value, changes, { etag: nextEtag(value.etag) });
  return delay(value);
}
