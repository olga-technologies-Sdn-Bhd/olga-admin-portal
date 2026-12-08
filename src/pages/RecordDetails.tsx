import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { checkInAttendee, getAttendees, getEvent, getMembers, getPrivacyRequests, getReports, getSciApproval } from '../api/admin';
import { ApiError } from '../api/client';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import { useToast } from '../components/feedback';
import { Badge, PageHeader, QueryState, errorMessage, fmtDate } from '../components/ui';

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
  const { hasPermission } = useAdminContext();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const attendeeKey = ['attendees', community.communityId, id];
  const eventQuery = useQuery({ queryKey: ['events', community.communityId, id], queryFn: () => getEvent(community.communityId, id) });
  const event = eventQuery.data;
  const attendees = useQuery({ queryKey: attendeeKey, queryFn: () => getAttendees(community.communityId, id), enabled: Boolean(event) });
  const checkIn = useMutation({
    mutationFn: (memberId: string) => checkInAttendee(community.communityId, id, memberId),
    onSuccess: () => toast('success', 'Attendee checked in.'),
    onError: (error) => toast('error', `Check-in could not be confirmed. ${errorMessage(error)}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: attendeeKey }),
  });
  if (!event) return <Missing loading={eventQuery.isLoading} error={eventQuery.error} label="Event" />;
  const canCheckIn = hasPermission('EVENT_MANAGE') && (event.status === 'PUBLISHED' || event.status === 'ACTIVE');
  const term = search.trim().toLowerCase();
  const visibleAttendees = (attendees.data ?? []).filter((value) =>
    value.displayName.toLowerCase().includes(term) || value.memberId.toLowerCase().includes(term));
  const checkedInCount = attendees.data?.filter((value) => value.status === 'CHECKED_IN').length;
  return <>
    <PageHeader title={event.name} subtitle={event.eventId} actions={back(communityUrl(community.communityId, 'events'), 'Back to events')} />
    <section className="card pad detail-page">
      <div className="detail-grid">
        <div><span>Status</span><Badge value={event.status} /></div><div><span>Venue</span><strong>{event.venue ?? 'To be confirmed'}</strong></div>
        <div><span>Starts</span><strong>{fmtDate(event.startsAt)}</strong></div><div><span>Ends</span><strong>{fmtDate(event.endsAt)}</strong></div>
        <div><span>Attendees</span><strong>{event.attendeeCount}</strong></div><div><span>Live now</span><strong>{event.liveCount}</strong></div>
        <div><span>Checked in</span><strong>{checkedInCount ?? '—'}</strong></div>
      </div>
      {event.description && <p>{event.description}</p>}
    </section>
    <section className="card"><div className="card-head"><h2>Attendees</h2></div>
      <div className="toolbar">
        <input type="search" aria-label="Search attendees" placeholder="Search by name or member ID" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button type="button" className="btn" disabled={attendees.isFetching || checkIn.isPending} onClick={() => void attendees.refetch()}>Refresh attendees</button>
      </div>
      <QueryState isLoading={attendees.isLoading} error={attendees.error} empty={attendees.isSuccess && visibleAttendees.length === 0} emptyText={attendees.data?.length ? 'No attendees match your search.' : 'Nobody has registered yet.'} emptyIcon="users" />
      {!!visibleAttendees.length && <div className="table-wrap"><table><thead><tr><th>Member</th><th>Registered</th><th>Status</th>{canCheckIn && <th>Check-in</th>}</tr></thead><tbody>
        {visibleAttendees.map((value) => <tr key={value.memberId}>
          <td><strong>{value.displayName}</strong><span className="sub">{value.memberId}</span>{value.headline && <span className="sub">{value.headline}</span>}</td>
          <td>{fmtDate(value.registeredAt)}</td>
          <td><Badge value={value.status} />{value.checkedInAt && <span className="sub">{fmtDate(value.checkedInAt)}</span>}</td>
          {canCheckIn && <td>{value.status === 'REGISTERED' && <button type="button" className="btn btn-sm"
            aria-label={`Check in ${value.displayName} (${value.memberId})`} disabled={checkIn.isPending || attendees.isError}
            onClick={() => checkIn.mutate(value.memberId)}>{checkIn.isPending && checkIn.variables === value.memberId ? 'Checking in…' : 'Check in'}</button>}</td>}
        </tr>)}
      </tbody></table></div>}
    </section>
  </>;
}

export function MemberDetails() {
  const community = useCommunity();
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['members', community.communityId], queryFn: () => getMembers(community.communityId) });
  const value = query.data?.find((item) => item.memberId === id);
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="Person" />;
  return <><PageHeader title={value.displayName || 'Unnamed member'} subtitle={value.memberId} actions={back(communityUrl(community.communityId, 'members'), 'Back to people')} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.profileStatus} /></div><div><span>Role</span><strong>{value.roleCategory ?? '—'}</strong></div>
      <div><span>Visibility</span><strong>{value.visibility}</strong></div><div><span>Profile complete</span><strong>{Math.round(value.completenessScore)}%</strong></div>
      <div><span>Joined</span><strong>{fmtDate(value.createdAt)}</strong></div><div><span>Last updated</span><strong>{fmtDate(value.updatedAt)}</strong></div>
    </div>{value.headline && <p>{value.headline}</p>}</section></>;
}

export function ModerationDetails() {
  const community = useCommunity();
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['reports', community.communityId], queryFn: () => getReports(community.communityId) });
  const value = query.data?.find((item) => item.reportId === id);
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="Report" />;
  return <><PageHeader title="Moderation report" subtitle={value.reportId} actions={back(communityUrl(community.communityId, 'moderation'), 'Back to moderation')} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.status} /></div><div><span>Priority</span><Badge value={value.priority} /></div>
      <div><span>Subject</span><strong>{value.subjectDisplayName ?? value.subjectMemberId ?? 'Unknown'}</strong></div><div><span>Source</span><strong>{value.sourceType.replace(/_/g, ' ').toLowerCase()}</strong></div>
      <div><span>Resource</span><strong>{value.resourceType ?? '—'}</strong></div><div><span>Reported</span><strong>{fmtDate(value.createdAt)}</strong></div>
    </div></section></>;
}

export function PrivacyDetails() {
  const community = useCommunity();
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['privacy', community.communityId], queryFn: () => getPrivacyRequests(community.communityId) });
  const value = query.data?.find((item) => item.privacyRequestId === id);
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="Privacy request" />;
  return <><PageHeader title="Privacy request" subtitle={value.privacyRequestId} actions={back(communityUrl(community.communityId, 'privacy'), 'Back to requests')} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.status} /></div><div><span>Type</span><strong>{value.requestType.replace(/_/g, ' ').toLowerCase()}</strong></div>
      <div><span>Member</span><strong>{value.memberId}</strong></div><div><span>Received</span><strong>{fmtDate(value.createdAt)}</strong></div>
      <div><span>Due</span><strong>{fmtDate(value.dueAt)}</strong></div><div><span>Completed</span><strong>{fmtDate(value.completedAt)}</strong></div>
    </div></section></>;
}

export function SciChangeDetails() {
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: ['sci-approval', id], queryFn: () => getSciApproval(id) });
  const value = query.data;
  if (!value) return <Missing loading={query.isLoading} error={query.error} label="SCI change" />;
  return <><PageHeader title={value.changeType.replace(/_/g, ' ').toLowerCase()} subtitle={value.changeApprovalId} actions={back('/platform/sci', 'Back to governance')} />
    <section className="card pad detail-page"><div className="detail-grid">
      <div><span>Status</span><Badge value={value.status} /></div><div><span>Resource</span><strong>{value.resourceId}</strong></div>
      <div><span>Requested by</span><strong>{value.requestedBy}</strong></div><div><span>Requested</span><strong>{fmtDate(value.requestedAt)}</strong></div>
      <div><span>Approved by</span><strong>{value.approvedBy ?? '—'}</strong></div><div><span>Applied</span><strong>{fmtDate(value.appliedAt)}</strong></div>
    </div><h2>Proposed payload</h2><pre className="payload-preview">{JSON.stringify(value.payload, null, 2)}</pre></section></>;
}
