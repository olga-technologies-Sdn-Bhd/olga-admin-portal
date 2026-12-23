import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { isVersionConflict } from '../components/DraftRecovery';
import { checkInAttendee, getAttendees, getAuditEvents, getEvent, getEventReport, getEventReportCsv, getMember, getModerationReport, getPrivacyRequest, getSciApproval, getVenues, setEventCheckInPolicy, setMemberStatus, setPrivacyRequestStatus, setReportStatus, updateReportWorkflow } from '../api/admin';
import { ApiError, mocksEnabled } from '../api/client';
import type { AdminEvent } from '../api/types';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import { useConfirm, useReasonConfirm, useToast } from '../components/feedback';
import { EventCancellationDialog } from '../components/EventCancellationDialog';
import { EventLiveControls } from '../components/EventLiveControls';
import { EventReopenDialog } from '../components/EventReopenDialog';
import { Badge, ListCount, PageHeader, QueryState, errorMessage, fmtDate, personalDataRequestLabel, statusLabel } from '../components/ui';
import { eventTimeZone } from '../components/eventTime';
import { effectiveEventStatus, useEventStatusNow } from '../components/eventStatus';
import { Pagination, usePagination } from '../components/Pagination';
import { sciChangeLabel } from '../components/sciLabels';

const back = (to: string, label: string) => <Link className="btn" to={to}>← {label}</Link>;

function Missing({ loading, error, label }: { loading: boolean; error: Error | null; label: string }) {
  const missing = !error || (error instanceof ApiError && error.status === 404);
  return <QueryState isLoading={loading} error={missing ? null : error} empty={!loading && missing} emptyText={`${label} could not be found.`} />;
}

export function EventDetails() {
  const community = useCommunity();
  const { id = '' } = useParams();
  return <EventRecord key={communityUrl(community.communityId, `events/${encodeURIComponent(id)}`)} id={id} />;
}

function EventRecord({ id }: { id: string }) {
  const community = useCommunity();
  const [params] = useSearchParams();
  const { hasPermission } = useAdminContext();
  const queryClient = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const policyAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const [cancelling, setCancelling] = useState<AdminEvent | null>(null);
  const [reopening, setReopening] = useState<AdminEvent | null>(null);
  const [search, setSearch] = useState('');
  const attendeeKey = ['attendees', community.communityId, id];
  const eventQuery = useQuery({ queryKey: ['events', community.communityId, id], queryFn: () => getEvent(community.communityId, id) });
  const event = eventQuery.data;
  const policy = useMutation({
    mutationFn: ({ record, required }: { record: AdminEvent; required: boolean }) => {
      const fingerprint = JSON.stringify([record.etag, required]);
      const attempt = policyAttempt.current?.fingerprint === fingerprint
        ? policyAttempt.current : { fingerprint, key: crypto.randomUUID() };
      policyAttempt.current = attempt;
      return setEventCheckInPolicy(community.communityId, record, required, attempt.key);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['events', community.communityId, id], updated);
      void queryClient.invalidateQueries({ queryKey: ['events', community.communityId] });
      void queryClient.invalidateQueries({ queryKey: ['audit-events', community.communityId] });
      toast('success', 'Check-in policy updated.');
    },
    onError: (error) => {
      toast('error', errorMessage(error));
      if (error instanceof ApiError && (error.status === 409 || error.status === 412)) void eventQuery.refetch();
    },
  });
  const now = useEventStatusNow(event ? [event] : []);
  const displayedStatus = event && effectiveEventStatus(event, now);
  const returnView = encodeURIComponent(params.get('view') ?? (displayedStatus === 'ACTIVE' ? 'LIVE' : displayedStatus === 'PUBLISHED' ? 'UPCOMING' : displayedStatus ?? 'UPCOMING'));
  const canReadHistory = hasPermission('AUDIT_READ');
  const history = useQuery({
    queryKey: ['audit-events', community.communityId, 'EVENT', id],
    queryFn: () => getAuditEvents(community.communityId, { type: 'EVENT', id }),
    enabled: canReadHistory && Boolean(event),
  });
  const report = useQuery({
    queryKey: ['event-report', community.communityId, id],
    queryFn: () => getEventReport(community.communityId, id),
    enabled: displayedStatus === 'COMPLETED',
  });
  const downloadReport = useMutation({
    mutationFn: () => getEventReportCsv(community.communityId, id),
    onSuccess: (csv) => {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `event-report-${id}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onError: (error) => toast('error', `Report download failed. ${errorMessage(error)}`),
  });
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId), enabled: hasPermission('VENUE_READ') && !!event?.venueId });
  const attendees = useQuery({ queryKey: attendeeKey, queryFn: () => getAttendees(community.communityId, id), enabled: Boolean(event) });
  const checkIn = useMutation({
    mutationFn: (memberId: string) => checkInAttendee(community.communityId, id, memberId),
    onSuccess: () => toast('success', 'Attendee checked in.'),
    onError: (error) => toast('error', `Check-in could not be confirmed. ${errorMessage(error)}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: attendeeKey }),
  });
  const term = search.trim().toLowerCase();
  const visibleAttendees = (attendees.data ?? []).filter((value) =>
    value.displayName.toLowerCase().includes(term) || value.memberId.toLowerCase().includes(term));
  const checkedInCount = attendees.data?.filter((value) => value.status === 'CHECKED_IN').length;
  const { pageRows, ...pager } = usePagination(visibleAttendees);
  if (!event) return <Missing loading={eventQuery.isLoading} error={eventQuery.error} label="Event" />;
  const editable = displayedStatus !== 'CANCELLED' && displayedStatus !== 'COMPLETED';
  const canCheckIn = hasPermission('EVENT_MANAGE') && editable && (event.status === 'PUBLISHED' || event.status === 'ACTIVE');
  const zone = eventTimeZone(event.venueId, venues.data);
  const venue = venues.data?.find((value) => value.venueId === event.venueId);
  const changeCheckInPolicy = async () => {
    const required = !event.checkInRequired;
    const accepted = await confirm({
      title: required ? 'Require check-in for matching?' : 'Make check-in optional for matching?',
      message: required ? 'Attendees must check in before they can use event matching.' : 'Registered attendees can use matching without being checked in.',
      confirmLabel: 'Save policy',
    });
    if (accepted) policy.mutate({ record: event, required });
  };
  return <>
    <PageHeader title={event.name} actions={<div className="row-actions">
      {back(`${communityUrl(community.communityId, 'events')}?view=${returnView}`, 'Back to events')}
      {hasPermission('EVENT_MANAGE') && editable && <>
        <Link className="btn btn-primary" to={`${communityUrl(community.communityId, 'events')}?view=${returnView}&edit=${encodeURIComponent(event.eventId)}`}>Edit dates &amp; details</Link>
        <button type="button" className="btn btn-danger" onClick={() => setCancelling(event)}>Cancel event</button>
      </>}
      {hasPermission('EVENT_MANAGE') && !editable && <Link className="btn" to={`${communityUrl(community.communityId, 'events')}?view=${returnView}&duplicate=${encodeURIComponent(event.eventId)}`}>Duplicate as new event</Link>}
      {hasPermission('EVENT_MANAGE') && (event.status === 'COMPLETED' || event.status === 'CANCELLED') &&
        attendees.isSuccess && attendees.data.length === 0 &&
        <button type="button" className="btn btn-primary" onClick={() => setReopening(event)}>Reopen as draft</button>}
    </div>} />
    <section className="card pad detail-page">
      {displayedStatus === 'CANCELLED' && <div className="form-note"><h2>Event cancelled</h2><p>{event.cancellationReason || 'No cancellation reason recorded.'} · {fmtDate(event.updatedAt, zone)}</p></div>}
      <div className="detail-grid">
        <div><span>Status</span><Badge value={displayedStatus ?? event.status} toneOverride={displayedStatus === 'COMPLETED' ? 'ok' : undefined} /></div><div><span>Venue</span><strong>{event.venue ?? 'To be confirmed'}</strong></div>
        {venue && <div><span>Venue location</span><strong>{[venue.details?.address, venue.details?.locality, venue.city, venue.region, venue.countryCode].filter(Boolean).join(', ')}</strong></div>}
        <div><span>Starts</span><strong>{fmtDate(event.startsAt, zone)}</strong></div><div><span>Ends</span><strong>{fmtDate(event.endsAt, zone)}</strong></div>
        <div><span>Time zone</span><strong>{zone}</strong></div><div><span>Event ID</span><code>{event.eventId}</code></div>
        <div><span>Hosted by</span><strong>{event.origin === 'MEMBER' ? event.hostMemberId ?? 'Member' : 'Admin'}</strong></div><div><span>Capacity</span><strong>{event.capacity ?? 'Not limited'}</strong></div>
        <div><span>Minimum attendees</span><strong>{event.minAttendees ?? 'None'}</strong></div><div><span>Venue package</span><strong>{event.venuePackage ?? 'None'}</strong></div>
        {event.theme && <div><span>Theme</span><strong>{event.theme}</strong></div>}{event.customVenueText && <div><span>Venue notes</span><strong>{event.customVenueText}</strong></div>}
      </div>
      {event.description && <p>{event.description}</p>}
    </section>
    {hasPermission('EVENT_MANAGE') && cancelling && <EventCancellationDialog event={cancelling} onClose={() => setCancelling(null)} />}
    {hasPermission('EVENT_MANAGE') && reopening && <EventReopenDialog communityId={community.communityId} event={reopening} zone={zone} close={() => setReopening(null)} />}
    {displayedStatus === 'COMPLETED' && <section className="card">
      <div className="card-head">
        <h2>Event outcomes</h2>
        {!mocksEnabled() && report.isSuccess && <button type="button" className="btn btn-sm" disabled={downloadReport.isPending} onClick={() => downloadReport.mutate()}>
          {downloadReport.isPending ? 'Downloading…' : 'Download attendance CSV'}
        </button>}
      </div>
      <QueryState isLoading={report.isLoading} error={report.error} onRetry={() => void report.refetch()} />
      {report.data && <div className="detail-grid pad">
        <div><span>Registrations</span><strong>{report.data.registrations}</strong></div>
        <div><span>Check-ins</span><strong>{report.data.checkIns}</strong></div>
        <div><span>No-shows</span><strong>{report.data.noShows}</strong></div>
        <div><span>Connections made</span><strong>{report.data.connectionsMade}</strong></div>
        {report.data.matches !== null && <div><span>Matches</span><strong>{report.data.matches}</strong></div>}
      </div>}
    </section>}
    <section className="card"><div className="card-head"><h2>Attendees</h2><span className="muted">{event.attendeeCount} registered · {checkedInCount ?? '—'} checked in{editable && ` · ${event.liveCount} live`}</span></div>
      <div className="toolbar">
        <input type="search" aria-label="Search attendees" placeholder="Search by name or member ID" value={search} onChange={(e) => { setSearch(e.target.value); pager.setPage(1); }} />
        <button type="button" className="btn" disabled={attendees.isFetching || checkIn.isPending} onClick={() => void attendees.refetch()}>Refresh attendees</button>
        {canCheckIn && <button type="button" className="btn" disabled={policy.isPending} onClick={() => void changeCheckInPolicy()}>
          {policy.isPending ? 'Saving policy…' : event.checkInRequired ? 'Check-in required for matching' : 'Check-in optional for matching'}
        </button>}
        <ListCount count={attendees.data ? visibleAttendees.length : undefined} singular="attendee" />
      </div>
      <QueryState isLoading={attendees.isLoading} error={attendees.error} empty={attendees.isSuccess && visibleAttendees.length === 0} emptyText={attendees.data?.length ? 'No attendees match your search.' : 'Nobody has registered yet.'} emptyIcon="users" />
      {!!visibleAttendees.length && <div className="table-wrap" role="region" aria-label="Attendees" tabIndex={0}><table><thead><tr><th>Member</th><th>Registered</th><th>Status</th>{canCheckIn && <th>Check-in</th>}</tr></thead><tbody>
        {pageRows.map((value) => <tr key={value.memberId}>
          <td><strong>{value.displayName}</strong><span className="sub">{value.memberId}</span>{value.headline && <span className="sub">{value.headline}</span>}</td>
          <td>{fmtDate(value.registeredAt)}</td>
          <td><Badge value={value.status} />{value.checkedInAt && <span className="sub">{fmtDate(value.checkedInAt)}</span>}</td>
          {canCheckIn && <td>{value.status === 'REGISTERED' && <button type="button" className="btn btn-sm"
            aria-label={`Check in ${value.displayName} (${value.memberId})`} disabled={checkIn.isPending || attendees.isError}
            onClick={() => checkIn.mutate(value.memberId)}>{checkIn.isPending && checkIn.variables === value.memberId ? 'Checking in…' : 'Check in'}</button>}</td>}
        </tr>)}
      </tbody></table></div>}
      <Pagination {...pager} />
    </section>
    {canCheckIn && <EventLiveControls communityId={community.communityId} eventId={id} zone={zone} />}
    {canReadHistory && <section className="card">
      <div className="card-head"><h2>Event history</h2></div>
      <QueryState isLoading={history.isLoading} error={history.error}
        empty={history.isSuccess && !history.data.length} emptyText="No history recorded for this event."
        onRetry={() => void history.refetch()} />
      {!!history.data?.length && <div className="table-wrap" role="region" aria-label="Event history" tabIndex={0}>
        <table>
          <thead><tr><th>Action</th><th>Actor</th><th>Time ({zone})</th></tr></thead>
          <tbody>{history.data.map((entry) => <tr key={entry.auditEventId}>
            <td><strong>{statusLabel(entry.action)}</strong>{entry.correlationId && <span className="sub">Ref {entry.correlationId}</span>}</td>
            <td>{entry.actorId === 'event-completion' ? 'Automatic' : entry.actorId ?? '—'}</td>
            <td>{fmtDate(entry.occurredAt, zone)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>}
  </>;
}

type WorkflowAction = { label: string; description: string; run: (reason?: string) => Promise<unknown>; danger?: boolean; reasonRequired?: boolean };

function DetailActions({ actions, resource }: { actions: WorkflowAction[]; resource: string }) {
  const { id = '' } = useParams();
  const reasons = useRef<Record<string, string>>({});
  const { communityId } = useCommunity();
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const confirmReason = useReasonConfirm();
  const toast = useToast();
  const change = useMutation({
    mutationFn: ({ action, reason }: { action: WorkflowAction; reason?: string }) => action.run(reason),
    onSuccess: async (_, { action }) => {
      delete reasons.current[`${communityId}:${resource}:${id}:${action.label}`];
      toast('success', 'Status updated.');
      await Promise.all([resource, 'stats', 'audit-events'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, communityId] })));
    },
    onError: async (error) => {
      toast('error', errorMessage(error));
      if (error instanceof ApiError && (error.status === 409 || error.status === 412))
        await queryClient.invalidateQueries({ queryKey: [resource, communityId] });
    },
  });
  async function review(action: WorkflowAction) {
    const reasonKey = `${communityId}:${resource}:${id}:${action.label}`;
    const options = { title: `${action.label}?`, message: action.description, confirmLabel: action.label, danger: action.danger, initialReason: reasons.current[reasonKey] };
    if (action.reasonRequired) {
      const reason = await confirmReason(options);
      if (reason) { reasons.current[reasonKey] = reason; change.mutate({ action, reason }); }
    } else if (await confirm(options)) change.mutate({ action });
  }
  return <>{actions.map((action) => <button type="button" key={action.label} className={`btn${action.danger ? ' btn-danger' : ''}`}
    disabled={change.isPending} onClick={() => void review(action)}>{change.isPending && change.variables?.action.label === action.label ? 'Saving…' : action.label}</button>)}
    {isVersionConflict(change.error) && <span role="alert">This record changed. Your reason is kept; review the latest details and choose the action again.</span>}</>;
}

export function MemberDetails() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['members', community.communityId, id], queryFn: () => getMember(community.communityId, id) });
  const value = query.data;
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="Person" />;
  const actions: WorkflowAction[] = [];
  if (value.profileStatus === 'HIDDEN' || value.profileStatus === 'PENDING_REVIEW') actions.push({
    label: value.profileStatus === 'HIDDEN' ? 'Reinstate profile' : 'Approve profile',
    description: 'Set this profile to active.',
    run: () => setMemberStatus(community.communityId, id, 'ACTIVE', value.etag),
  });
  if (value.profileStatus === 'ACTIVE' || value.profileStatus === 'PENDING_REVIEW') actions.push({
    label: 'Suspend profile', description: 'Hide this profile and end the member’s active live sessions.', danger: true, reasonRequired: true,
    run: (reason) => setMemberStatus(community.communityId, id, 'HIDDEN', value.etag, reason),
  });
  return <><PageHeader title={value.displayName || 'Unnamed member'} actions={<div className="row-actions">
    {back(communityUrl(community.communityId, 'members'), 'Back to people')}
    {hasPermission('MEMBER_MANAGE') && <DetailActions resource="members" actions={actions} />}
  </div>} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.profileStatus} /></div><div><span>Role</span><strong>{value.roleCategory ?? '—'}</strong></div>
      <div><span>Who can see this profile</span><strong>{statusLabel(value.visibility)}</strong></div><div><span>Profile completion</span><strong>{Math.round(value.completenessScore)}%</strong></div>
      <div><span>Joined</span><strong>{fmtDate(value.createdAt)}</strong></div><div><span>Last updated</span><strong>{fmtDate(value.updatedAt)}</strong></div>
      <div><span>Member ID</span><code>{value.memberId}</code></div>
      <div><span>Organisation</span><strong>{value.organization || '—'}</strong></div>
      <div><span>Industry</span><strong>{value.industry || '—'}</strong></div>
      <div><span>City</span><strong>{value.city || '—'}</strong></div>
      <div><span>Offerings</span><strong>{value.offeringCount ?? '—'}</strong></div>
      <div><span>Offering readiness</span><strong>{value.matchingReady == null ? '—' : value.matchingReady ? 'Ready' : 'Needs information'}</strong></div>
      <div><span>Email</span><strong>{value.emailVerified == null ? '—' : value.emailVerified ? 'Verified' : 'Needs verification'}</strong></div>
      <div><span>Mobile</span><strong>{value.phoneVerified == null ? '—' : value.phoneVerified ? 'Verified' : 'Needs verification'}</strong></div>
    </div>{value.headline && <p>{value.headline}</p>}</section></>;
}

export function ModerationDetails() {
  const community = useCommunity();
  const { hasPermission, context } = useAdminContext();
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['reports', community.communityId, id], queryFn: () => getModerationReport(community.communityId, id), refetchInterval: 30_000 });
  const value = query.data;
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="Report" />;
  const actions: WorkflowAction[] = [];
  const open = value.status === 'OPEN' || value.status === 'TRIAGED';
  const currentOwner = value.assignedAdminPrincipalId === context.actorId;
  if (open && !mocksEnabled()) {
    if (!value.assignedAdminPrincipalId) actions.push({
      label: 'Assign to me', description: 'Show the team that you are responsible for reviewing this safety case.',
      run: () => updateReportWorkflow(community.communityId, id, value.etag, 'CLAIM'),
    });
    if (currentOwner) actions.push({
      label: 'Release assignment', description: 'Return this case to the unassigned queue so someone else can take it.',
      run: () => updateReportWorkflow(community.communityId, id, value.etag, 'RELEASE'),
    });
    if (!value.escalatedAt) actions.push({
      label: 'Escalate for review', description: 'Put the case in the Escalated queue and tell the team why it needs additional review.', reasonRequired: true,
      run: (reason) => updateReportWorkflow(community.communityId, id, value.etag, 'ESCALATE', reason),
    });
    if (value.escalatedAt && value.assignedAdminPrincipalId && !currentOwner) actions.push({
      label: 'Take over escalated case', description: 'Make yourself responsible for this escalated case.', reasonRequired: true,
      run: (reason) => updateReportWorkflow(community.communityId, id, value.etag, 'TAKE_ESCALATED', reason),
    });
  }
  const mayDecide = !value.assignedAdminPrincipalId || currentOwner;
  if (mayDecide && value.status === 'OPEN') actions.push({
    label: 'Mark reviewed', description: 'Move this report to the reviewed queue.',
    run: () => setReportStatus(community.communityId, id, 'TRIAGED', value.etag),
  });
  if (mayDecide && open) actions.push(
    { label: 'Record completed action', description: 'Describe the action already taken, then close this case. To suspend the person, use Review / suspend profile first.', reasonRequired: true,
      run: (reason) => setReportStatus(community.communityId, id, 'ACTIONED', value.etag, reason) },
    { label: 'Close without action', description: 'Remove this report from the active queue.', danger: true, reasonRequired: true,
      run: (reason) => setReportStatus(community.communityId, id, 'CLOSED', value.etag, reason) });
  return <><PageHeader title={value.subjectDisplayName || 'Moderation report'} actions={<div className="row-actions">
    {back(communityUrl(community.communityId, 'moderation'), 'Back to safety & moderation')}
    {value.subjectMemberId && hasPermission('MEMBER_READ') && <Link className="btn" to={communityUrl(community.communityId, `members/${encodeURIComponent(value.subjectMemberId)}`)}>{hasPermission('MEMBER_MANAGE') ? 'Review / suspend profile' : 'View profile'}</Link>}
    {hasPermission('MODERATION_MANAGE') && <DetailActions resource="reports" actions={actions} />}
  </div>} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.status} /></div><div><span>Priority</span><Badge value={value.priority} /></div>
      <div><span>Case owner</span><strong>{currentOwner ? 'You' : value.assignedAdminName ?? (value.assignedAdminPrincipalId ? 'Assigned' : 'Unassigned')}</strong></div>
      {value.escalatedAt && <div><span>Escalated for review</span><strong>{fmtDate(value.escalatedAt)}</strong></div>}
      <div><span>Subject</span><strong>{value.subjectDisplayName ?? value.subjectMemberId ?? 'Unknown'}</strong></div><div><span>Source</span><strong>{statusLabel(value.sourceType)}</strong></div>
      <div><span>Reported content</span><strong>{value.resourceType ? statusLabel(value.resourceType) : '—'}</strong></div><div><span>Reported</span><strong>{fmtDate(value.createdAt)}</strong></div>
      <div><span>Report ID</span><code>{value.reportId}</code></div>
    </div></section></>;
}

const deletionGuidance: Record<string, string> = {
  PRIVACY_ENTRA_MAPPING_REQUIRED: 'Verify the original Entra account link or obtain evidence that the account was removed. A missing local profile does not confirm deletion.',
  PRIVACY_ANALYTICS_MAPPING_REQUIRED: 'Verify legacy analytics aliases or confirm that this member has no attributed events.',
};

export function PrivacyDetails() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['privacy', community.communityId, id], queryFn: () => getPrivacyRequest(community.communityId, id), refetchInterval: 30_000 });
  const value = query.data;
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="Privacy request" />;
  const actions: WorkflowAction[] = [];
  if (value.requestType !== 'EXPORT' && value.status === 'OPEN') actions.push({ label: 'Identity verified', description: 'Confirm that you verified the requester’s identity.',
    run: () => setPrivacyRequestStatus(community.communityId, id, 'VERIFIED', value.etag) });
  if (!['DELETE', 'EXPORT'].includes(value.requestType) && value.status === 'VERIFIED') actions.push({ label: 'Start processing', description: 'Mark the verified request as in progress.',
    run: () => setPrivacyRequestStatus(community.communityId, id, 'PROCESSING', value.etag) });
  if (value.requestType !== 'DELETE' && value.canComplete) actions.push({ label: 'Close completed request', description: 'Close the request now that the required work has completion evidence.', reasonRequired: true,
    run: (reason) => setPrivacyRequestStatus(community.communityId, id, 'COMPLETED', value.etag, reason) });
  if (value.status !== 'COMPLETED' && value.status !== 'REJECTED' && !(value.requestType === 'DELETE' && ['VERIFIED', 'PROCESSING'].includes(value.status))) actions.push({ label: 'Reject request', description: 'Close this request without fulfilling it.', danger: true, reasonRequired: true,
    run: (reason) => setPrivacyRequestStatus(community.communityId, id, 'REJECTED', value.etag, reason) });
  return <><PageHeader title={personalDataRequestLabel(value.requestType)} actions={<div className="row-actions">
    {back(communityUrl(community.communityId, 'privacy'), 'Back to personal data requests')}
    {hasPermission('PRIVACY_MANAGE') && <DetailActions resource="privacy" actions={actions} />}
  </div>} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Member</span><strong>{value.memberDisplayName || 'Member name unavailable'}</strong><span className="sub">Member ID {value.memberId}</span></div>
      <div><span>Status</span><Badge value={value.displayStatus ?? value.status} toneOverride={value.needsAttention ? 'bad' : undefined} /></div><div><span>Request ID</span><code>{value.privacyRequestId}</code></div>
      <div><span>Received</span><strong>{fmtDate(value.createdAt)}</strong></div>
      <div><span>Due</span><strong>{fmtDate(value.dueAt)}</strong></div><div><span>Completed</span><strong>{fmtDate(value.completedAt)}</strong></div>
    </div>
      {value.requestType === 'EXPORT' && <p>{value.exportGeneratedAt
        ? `The self-service export was generated on ${fmtDate(value.exportGeneratedAt)}. Core has no confirmation that the member saved the file.`
        : value.status === 'COMPLETED' ? 'This legacy request was closed without a self-service generation record.'
          : value.status === 'REJECTED' ? 'This request was rejected.'
            : 'The member downloads their own copy from their signed-in account. This request closes automatically when the export is generated.'}</p>}
      {value.requestType === 'DELETE' && value.status === 'PROCESSING' && <p>{value.needsAttention
        ? 'Cleanup needs intervention. Review the failed task below; completed work is preserved and retries continue automatically.'
        : 'Deletion is running automatically. No manual completion is needed.'}</p>}
      {!!value.tasks?.length && <details open={value.needsAttention}><summary>Cleanup progress</summary>
        <div className="table-wrap"><table><thead><tr><th>Area</th><th>Status</th><th>Attempts</th><th>Next action</th></tr></thead>
          <tbody>{value.tasks.map(task => <tr key={`${task.domainCode}:${task.actionType}`}>
            <td>{task.domainCode}</td><td>{task.status}</td><td>{task.attemptCount}</td><td>
              {task.lastErrorCode ? (deletionGuidance[task.lastErrorCode] ?? 'Check worker permissions, storage access, or schema for this area.') : task.completedAt ? `Completed ${fmtDate(task.completedAt)}` : 'Automatic cleanup pending'}
              {task.lastErrorCode && <span className="sub">{task.lastErrorCode}</span>}
              {task.nextAttemptAt && <span className="sub">Retry {fmtDate(task.nextAttemptAt)}</span>}
            </td></tr>)}</tbody></table></div></details>}
      {value.status === 'PROCESSING' && !['DELETE', 'EXPORT'].includes(value.requestType) && !value.canComplete &&
        <p>This request stays open until its required tasks have completion evidence.</p>}
    </section></>;
}

export function SciChangeDetails() {
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['sci-approval', id], queryFn: () => getSciApproval(id) });
  const value = query.data;
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="SCI change" />;
  return <><PageHeader title={sciChangeLabel(value.changeType)} actions={back('/platform/sci', 'Back to SCI governance')} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.status} /></div><div><span>Record ID</span><code>{value.resourceId}</code></div>
      <div><span>Requested by</span><strong>{value.requestedBy}</strong></div><div><span>Requested</span><strong>{fmtDate(value.requestedAt)}</strong></div>
      <div><span>Approved by</span><strong>{value.approvedBy ?? '—'}</strong></div><div><span>Applied</span><strong>{fmtDate(value.appliedAt)}</strong></div>
    </div><h2>Proposed changes</h2><pre className="payload-preview">{JSON.stringify(value.payload, null, 2)}</pre></section></>;
}
