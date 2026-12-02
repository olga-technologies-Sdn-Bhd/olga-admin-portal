// Admin data access against Olga.Core /v1/admin/*. With useMocks (local only) the same
// functions run against in-memory data; mocks are imported lazily so they never ship otherwise.
import { ApiError, mocksEnabled, request } from './client';
import type {
  AdminEvent, AdminMember, Attendee, DashboardStats, EventInput, ModerationReport, PrivacyRequest,
  PrivacyStatus, ProfileStatus, ReportStatus, Venue, VenueInput,
  SciAdminConfiguration, SciAdminOverview, SciChangeApproval, SciChangeApprovalPage, SciChangeProposal,
  AdminContext, AdminCommunity, AuditEvent,
} from './types';

const mock = () => import('./mock');
const communityPath = (communityId: string, resource = '') =>
  `/v1/admin/communities/${encodeURIComponent(communityId)}${resource ? `/${resource}` : ''}`;
const itemPath = (communityId: string, resource: string, id: string) =>
  `${communityPath(communityId, resource)}/${encodeURIComponent(id)}`;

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

export async function setMemberStatus(communityId: string, memberId: string, profileStatus: ProfileStatus, etag: string): Promise<AdminMember> {
  if (mocksEnabled()) return (await mock()).patch('members', 'memberId', memberId, { profileStatus });
  return request('PATCH', itemPath(communityId, 'members', memberId), { profileStatus }, { ifMatch: etag });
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

export async function updateEvent(communityId: string, eventId: string, input: EventInput, etag: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', eventId, input);
  return request('PUT', itemPath(communityId, 'events', eventId), input, { ifMatch: etag });
}

export async function publishEvent(communityId: string, eventId: string, etag: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', eventId, { status: 'PUBLISHED' });
  return request('POST', `${itemPath(communityId, 'events', eventId)}/publish`, undefined, { ifMatch: etag });
}

export async function cancelEvent(communityId: string, eventId: string, etag: string): Promise<AdminEvent> {
  if (mocksEnabled()) return (await mock()).patch('events', 'eventId', eventId, { status: 'CANCELLED' });
  return request('POST', `${itemPath(communityId, 'events', eventId)}/cancel`, undefined, { ifMatch: etag });
}

export async function getAttendees(communityId: string, eventId: string): Promise<Attendee[]> {
  return mocksEnabled() ? (await mock()).attendeesForEvent(eventId) : request('GET', `${itemPath(communityId, 'events', eventId)}/attendees`);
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

export async function createVenue(communityId: string, input: VenueInput, idempotencyKey?: string): Promise<Venue> {
  if (mocksEnabled()) return (await mock()).createVenue(input);
  return request('POST', communityPath(communityId, 'venues'), input, { idempotencyKey });
}

export async function getReports(communityId: string): Promise<ModerationReport[]> {
  return mocksEnabled() ? (await mock()).list('reports') : request('GET', communityPath(communityId, 'reports'));
}

export async function setReportStatus(communityId: string, reportId: string, status: ReportStatus, etag: string): Promise<ModerationReport> {
  if (mocksEnabled()) return (await mock()).patch('reports', 'reportId', reportId, { status });
  return request('PATCH', itemPath(communityId, 'reports', reportId), { status }, { ifMatch: etag });
}

export async function getPrivacyRequests(communityId: string): Promise<PrivacyRequest[]> {
  return mocksEnabled() ? (await mock()).list('privacyRequests') : request('GET', communityPath(communityId, 'privacy-requests'));
}

export async function setPrivacyRequestStatus(communityId: string, privacyRequestId: string, status: PrivacyStatus, etag: string): Promise<PrivacyRequest> {
  if (mocksEnabled()) return (await mock()).patch('privacyRequests', 'privacyRequestId', privacyRequestId, { status });
  return request('PATCH', itemPath(communityId, 'privacy-requests', privacyRequestId), { status }, { ifMatch: etag });
}

export async function getAuditEvents(communityId: string): Promise<AuditEvent[]> {
  return mocksEnabled() ? [] : request('GET', communityPath(communityId, 'audit-events'));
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
