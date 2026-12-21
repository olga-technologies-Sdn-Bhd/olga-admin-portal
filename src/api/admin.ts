// Admin data access against Olga.Core /v1/admin/*. With useMocks (local only) the same
// functions run against in-memory data; mocks are imported lazily so they never ship otherwise.
import { ApiError, mocksEnabled, request } from './client';
import type {
  AdminEvent, AdminMember, Attendee, DashboardStats, EventInput, EventReportSummary, ModerationReport, PrivacyRequest,
  PrivacyStatus, ProfileStatus, ReportStatus, Venue, VenueInput, VenuePackage, VenuePackageInput,
  SciAdminConfiguration, SciAdminOverview, SciChangeApproval, SciChangeApprovalPage, SciChangeProposal,
  AdminContext, AdminCommunity, AuditEvent,
} from './types';

const mock = () => import('./mock');
const communityPath = (communityId: string, resource = '') =>
  `/v1/admin/communities/${encodeURIComponent(communityId)}${resource ? `/${resource}` : ''}`;
const itemPath = (communityId: string, resource: string, id: string) =>
  `${communityPath(communityId, resource)}/${encodeURIComponent(id)}`;
interface AdminPage<T> { items: T[]; nextCursor: string | null }

async function getPage<T>(communityId: string, resource: string, cursor: string | null,
  filters: Record<string, string>, mockRows: () => Promise<T[]>): Promise<AdminPage<T>> {
  if (mocksEnabled()) return { items: await mockRows(), nextCursor: null };
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== ''));
  if (cursor) query.set('cursor', cursor);
  return request('GET', `${communityPath(communityId, resource)}?${query}`);
}

export const pageMembers = (communityId: string, status: string, search: string, cursor: string | null) =>
  getPage(communityId, 'members-page', cursor, { status, search }, () => getMembers(communityId));
export const pageReports = (communityId: string, queue: string, cursor: string | null) =>
  getPage(communityId, 'reports-page', cursor, { queue }, () => getReports(communityId));
export const pagePrivacyRequests = (communityId: string, queue: string, cursor: string | null) =>
  getPage(communityId, 'privacy-requests-page', cursor, { queue }, () => getPrivacyRequests(communityId));
export const pageEvents = (communityId: string, status: string, search: string, cursor: string | null) =>
  getPage(communityId, 'events-page', cursor, { status, search }, () => getEvents(communityId));
export const pageAuditEvents = (communityId: string, filters: Record<string, string>, cursor: string | null) =>
  getPage(communityId, 'audit-events-page', cursor, filters, () => getAuditEvents(communityId));

export async function getAdminContext(): Promise<AdminContext> {
  return mocksEnabled() ? (await mock()).adminContext() : request('GET', '/v1/admin/context');
}

export async function getCommunities(): Promise<AdminCommunity[]> {
  return mocksEnabled() ? (await mock()).adminContext().then((value) => value.communities) : request('GET', '/v1/admin/communities');
}

export async function getDashboardStats(communityId: string): Promise<DashboardStats> {
  return mocksEnabled() ? (await mock()).stats() : request('GET', communityPath(communityId, 'stats'));
}

export async function getMembers(communityId: string): Promise<AdminMember[]> {
  return mocksEnabled() ? (await mock()).list('members') : request('GET', communityPath(communityId, 'members'));
}

async function getDetail<T>(communityId: string, resource: string, id: string, rows: () => Promise<T[]>, readId: (row: T) => string): Promise<T> {
  if (!mocksEnabled()) return request('GET', itemPath(communityId, resource, id));
  const row = (await rows()).find((item) => readId(item) === id);
  if (!row) throw new ApiError(404, 'RESOURCE_NOT_FOUND', null);
  return row;
}

export const getMember = (communityId: string, id: string) =>
  getDetail(communityId, 'members', id, () => getMembers(communityId), (row) => row.memberId);
export const getModerationReport = (communityId: string, id: string) =>
  getDetail(communityId, 'reports', id, () => getReports(communityId), (row) => row.reportId);
export const getPrivacyRequest = (communityId: string, id: string) =>
  getDetail(communityId, 'privacy-requests', id, () => getPrivacyRequests(communityId), (row) => row.privacyRequestId);

export async function setMemberStatus(communityId: string, memberId: string, profileStatus: ProfileStatus, etag: string, reason?: string): Promise<AdminMember> {
  if (mocksEnabled()) return (await mock()).patch('members', 'memberId', memberId, { profileStatus });
  return request('PATCH', itemPath(communityId, 'members', memberId), { profileStatus, reason }, { ifMatch: etag });
}

export async function getEvents(communityId: string): Promise<AdminEvent[]> {
  return mocksEnabled() ? (await mock()).list('events') : request('GET', communityPath(communityId, 'events'));
}

export async function getEvent(communityId: string, eventId: string): Promise<AdminEvent> {
  if (!mocksEnabled()) return request('GET', itemPath(communityId, 'events', eventId));
  const value = (await (await mock()).list('events')).find((event) => event.eventId === eventId && event.communityId === communityId);
  if (!value) throw new ApiError(404, 'EVENT_NOT_FOUND', null);
  return value;
}

export async function createEvent(communityId: string, input: EventInput, publish: boolean, idempotencyKey?: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).createEvent(input, publish);
  return request('POST', communityPath(communityId, 'events'), { ...input, publish }, { idempotencyKey });
}

export async function updateEvent(communityId: string, eventId: string, input: EventInput, etag: string, idempotencyKey?: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', eventId, input);
  return request('PUT', itemPath(communityId, 'events', eventId), input, { ifMatch: etag, idempotencyKey });
}

export async function publishEvent(communityId: string, eventId: string, etag: string, idempotencyKey?: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', eventId, { status: 'PUBLISHED' });
  return request('POST', `${itemPath(communityId, 'events', eventId)}/publish`, undefined, { ifMatch: etag, idempotencyKey });
}

export async function cancelEvent(communityId: string, eventId: string, etag: string, reason: string, idempotencyKey: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', eventId, { status: 'CANCELLED', cancellationReason: reason });
  return request('POST', `${itemPath(communityId, 'events', eventId)}/cancel`, { reason }, { ifMatch: etag, idempotencyKey });
}

export async function reopenEvent(communityId: string, event: AdminEvent,
  input: { startsAt: string; endsAt: string; reason: string }, idempotencyKey: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', event.eventId,
    { startsAt: input.startsAt, endsAt: input.endsAt, status: 'DRAFT', cancellationReason: null });
  return request('POST', `${itemPath(communityId, 'events', event.eventId)}/reopen`, input,
    { ifMatch: event.etag, idempotencyKey });
}

export async function getEventReport(communityId: string, eventId: string): Promise<EventReportSummary> {
  if (!mocksEnabled()) return request('GET', `${itemPath(communityId, 'events', eventId)}/report`);
  const event = await getEvent(communityId, eventId);
  const attendees = await getAttendees(communityId, eventId);
  const checkIns = attendees.filter((attendee) => attendee.status === 'CHECKED_IN').length;
  return { registrations: event.attendeeCount, checkIns, noShows: event.attendeeCount - checkIns, connectionsMade: 0, matches: null };
}

export function getEventReportCsv(communityId: string, eventId: string): Promise<string> {
  return request('GET', `${itemPath(communityId, 'events', eventId)}/report.csv`, undefined, { responseType: 'text' });
}

export async function getAttendees(communityId: string, eventId: string): Promise<Attendee[]> {
  return mocksEnabled() ? (await mock()).attendeesForEvent(eventId) : request('GET', `${itemPath(communityId, 'events', eventId)}/attendees`);
}

export interface AdminLiveSession {
  memberId: string;
  displayName: string | null;
  sessionId: string;
  activeUntil: string;
}

export function getLiveSessions(communityId: string, eventId: string): Promise<AdminLiveSession[]> {
  return mocksEnabled() ? Promise.resolve([]) : request('GET', `${itemPath(communityId, 'events', eventId)}/live-sessions`);
}

export function endLiveSession(communityId: string, eventId: string, session: AdminLiveSession, key: string): Promise<void> {
  const member = encodeURIComponent(session.memberId);
  const query = new URLSearchParams({ sessionId: session.sessionId });
  return request('POST', `${itemPath(communityId, 'events', eventId)}/live-sessions/${member}/end?${query}`, undefined, { idempotencyKey: key });
}

export function getEventCheckInQr(communityId: string, eventId: string) {
  return request<{ pngBase64: string; opensAt: string; closesAt: string }>('GET', `${itemPath(communityId, 'events', eventId)}/check-in-qr`);
}

export async function setEventCheckInPolicy(communityId: string, event: AdminEvent, checkInRequired: boolean, idempotencyKey: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', event.eventId, { checkInRequired });
  return request('PUT', `${itemPath(communityId, 'events', event.eventId)}/matching-policy`, { checkInRequired },
    { ifMatch: event.etag, idempotencyKey });
}

export async function checkInAttendee(communityId: string, eventId: string, memberId: string): Promise<void> {
  if (mocksEnabled()) {
    await (await mock()).checkInAttendee(eventId, memberId);
    return;
  }
  await request('POST', `${itemPath(communityId, 'events', eventId)}/attendees/${encodeURIComponent(memberId)}/check-in`);
}

export async function getVenues(communityId: string): Promise<Venue[]> {
  return mocksEnabled() ? (await mock()).list('venues') : request('GET', communityPath(communityId, 'venues'));
}

export async function getVenueOverlap(communityId: string, venueId: string, startsAt: string, endsAt: string, eventId?: string): Promise<{ hasOverlap: boolean }> {
  if (mocksEnabled()) {
    const events = await (await mock()).list('events');
    return { hasOverlap: events.some((event) => event.venueId === venueId && event.eventId !== eventId &&
      (event.status === 'PUBLISHED' || event.status === 'ACTIVE') &&
      Date.parse(event.startsAt) < Date.parse(endsAt) && Date.parse(event.endsAt) > Date.parse(startsAt)) };
  }
  const query = new URLSearchParams({ startsAt, endsAt });
  if (eventId) query.set('eventId', eventId);
  return request('GET', itemPath(communityId, 'venues', venueId) + '/overlap?' + query);
}

export async function createVenue(communityId: string, input: VenueInput, idempotencyKey?: string): Promise<Venue> {
  if (mocksEnabled()) return (await mock()).createVenue(input);
  return request('POST', communityPath(communityId, 'venues'), input, { idempotencyKey });
}

export async function updateVenue(communityId: string, venue: Venue, input: VenueInput & { status: string }, idempotencyKey: string): Promise<Venue> {
  if (mocksEnabled()) return (await mock()).patch('venues', 'venueId', venue.venueId, input);
  return request('PUT', itemPath(communityId, 'venues', venue.venueId), input, { ifMatch: venue.etag, idempotencyKey });
}

export interface VenueImageStatus { status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'FAILED' | 'REMOVED' | null; hasApprovedImage: boolean; etag: string }

export function getVenueImageStatus(communityId: string, id: string): Promise<VenueImageStatus> {
  return request('GET', `${itemPath(communityId, 'venues', id)}/image-status`);
}

export function getVenueImage(communityId: string, id: string): Promise<Blob> {
  return request('GET', `${itemPath(communityId, 'venues', id)}/image`, undefined, { responseType: 'blob' });
}

export function uploadVenueImage(communityId: string, id: string, file: File, etag: string, key: string): Promise<VenueImageStatus> {
  const form = new FormData();
  form.set('file', file);
  return request('PUT', `${itemPath(communityId, 'venues', id)}/image`, form, { ifMatch: etag, idempotencyKey: key });
}

export function removeVenueImage(communityId: string, id: string, etag: string, key: string): Promise<VenueImageStatus> {
  return request('DELETE', `${itemPath(communityId, 'venues', id)}/image`, undefined, { ifMatch: etag, idempotencyKey: key });
}

export async function getVenuePackages(communityId: string, venueId?: string): Promise<VenuePackage[]> {
  if (mocksEnabled()) return (await mock()).listVenuePackages(venueId);
  const query = venueId ? `?venueId=${encodeURIComponent(venueId)}` : '';
  return request('GET', `${communityPath(communityId, 'venue-packages')}${query}`);
}

export async function createVenuePackage(communityId: string, input: VenuePackageInput, idempotencyKey?: string): Promise<VenuePackage> {
  if (mocksEnabled()) return (await mock()).createVenuePackage(input);
  return request('POST', communityPath(communityId, 'venue-packages'), input, { idempotencyKey });
}

export async function updateVenuePackage(communityId: string, value: VenuePackage, input: VenuePackageInput, idempotencyKey?: string): Promise<VenuePackage> {
  const { name, description, priceMinor, currency, minGuests, maxGuests } = input;
  const body = { name, description, priceMinor, currency, minGuests, maxGuests, status: input.status ?? value.status };
  if (mocksEnabled()) return (await mock()).updateVenuePackage(value.venuePackageId, body);
  return request('PUT', itemPath(communityId, 'venue-packages', value.venuePackageId), body, { ifMatch: value.etag, idempotencyKey });
}

export async function getReports(communityId: string): Promise<ModerationReport[]> {
  return mocksEnabled() ? (await mock()).list('reports') : request('GET', communityPath(communityId, 'reports'));
}

export async function updateReportWorkflow(communityId: string, reportId: string, etag: string,
  action: 'CLAIM' | 'RELEASE' | 'ESCALATE' | 'TAKE_ESCALATED', reason?: string): Promise<ModerationReport> {
  return request('POST', `${itemPath(communityId, 'reports', reportId)}/workflow`, { action, reason }, { ifMatch: etag });
}

export async function setReportStatus(communityId: string, reportId: string, status: ReportStatus, etag: string, reason?: string): Promise<ModerationReport> {
  if (mocksEnabled()) return (await mock()).patch('reports', 'reportId', reportId, { status });
  return request('PATCH', itemPath(communityId, 'reports', reportId), { status, reason }, { ifMatch: etag });
}

export async function getPrivacyRequests(communityId: string): Promise<PrivacyRequest[]> {
  return mocksEnabled() ? (await mock()).list('privacyRequests') : request('GET', communityPath(communityId, 'privacy-requests'));
}

export async function setPrivacyRequestStatus(communityId: string, privacyRequestId: string, status: PrivacyStatus, etag: string, reason?: string): Promise<PrivacyRequest> {
  if (mocksEnabled()) return (await mock()).patch('privacyRequests', 'privacyRequestId', privacyRequestId, { status });
  return request('PATCH', itemPath(communityId, 'privacy-requests', privacyRequestId), { status, reason }, { ifMatch: etag });
}

export async function getAuditEvents(communityId: string, resource?: { type: string; id: string }): Promise<AuditEvent[]> {
  const query = resource ? `?${new URLSearchParams({ resourceType: resource.type, resourceId: resource.id })}` : '';
  return mocksEnabled() ? [] : request('GET', communityPath(communityId, 'audit-events') + query);
}

export async function getSciOverview(): Promise<SciAdminOverview> {
  if (mocksEnabled()) return { memberStateCount: 0, readyCount: 0, recalculatingCount: 0, totalSciCount: 0, pendingApprovalCount: 0, failedScoringJobCount: 0, asOf: new Date().toISOString() };
  return request('GET', '/v1/platform-admin/sci/overview');
}

export async function getSciConfiguration(): Promise<SciAdminConfiguration> {
  if (mocksEnabled()) return { scoringConfigId: 'SCI_GLOBAL_V2', scorerVersion: 'sci-v2', status: 'ACTIVE', semanticWeight: .55, complementarityWeight: .30, recencyWeight: .15, estimatedScoreCap: 85, waitlistThreshold: 10, networkThreshold: 30, recencyFullDays: 30, recencyDecayDays: 365, estimatedRecency: .5, productConfigId: 'SCI_PRODUCT_V1', initialGoalValue: 1500, nextGoalIncrement: null, relationshipInactivityDays: 180, outcomeValidityDays: 365, reachOutDefaultThreshold: 70, productStatus: 'ACTIVE', etag: '"mock"' };
  return request('GET', '/v1/platform-admin/sci/configuration');
}

export async function getSciApprovals(cursor: string | null): Promise<SciChangeApprovalPage> {
  if (mocksEnabled()) return { items: await (await mock()).listSciApprovals(), nextCursor: null };
  const params = new URLSearchParams({ limit: '50' });
  if (cursor !== null) params.set('cursor', cursor);
  return request('GET', `/v1/platform-admin/sci/approvals?${params}`);
}

export async function getSciApproval(id: string): Promise<SciChangeApproval> {
  if (!mocksEnabled()) return request('GET', `/v1/platform-admin/sci/approvals/${encodeURIComponent(id)}`);
  const approval = (await (await mock()).listSciApprovals()).find((value) => value.changeApprovalId === id);
  if (!approval) throw new ApiError(404, 'SCI_APPROVAL_NOT_FOUND', null);
  return approval;
}

export async function createSciApproval(input: SciChangeProposal): Promise<SciChangeApproval> {
  if (mocksEnabled()) return (await mock()).createSciApproval(input);
  return request('POST', '/v1/platform-admin/sci/approvals', input);
}

export async function decideSciApproval(value: SciChangeApproval, approve: boolean): Promise<SciChangeApproval> {
  if (mocksEnabled()) return (await mock()).updateSciApproval(value.changeApprovalId, {
    status: approve ? 'APPROVED' : 'REJECTED', allowedActions: approve ? ['APPLY'] : [],
    approvedBy: approve ? 'mock-reviewer' : null, approvedAt: approve ? new Date().toISOString() : null,
  });
  return request('POST', `/v1/platform-admin/sci/approvals/${encodeURIComponent(value.changeApprovalId)}/decision`, { approve }, { ifMatch: value.etag });
}

export async function applySciApproval(value: SciChangeApproval): Promise<SciChangeApproval> {
  if (mocksEnabled()) return (await mock()).updateSciApproval(value.changeApprovalId, {
    status: 'APPLIED', appliedAt: new Date().toISOString(), allowedActions: [],
  });
  return request('POST', `/v1/platform-admin/sci/approvals/${encodeURIComponent(value.changeApprovalId)}/apply`, undefined, { ifMatch: value.etag });
}
