import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getDashboardStats, getEvents, getVenues } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import { Icon } from '../components/icons';
import { Badge, PageHeader, QueryState, StatCard, fmtDate, useNow } from '../components/ui';
import { eventTimeZone } from '../components/eventTime';

export function Dashboard() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const base = (path: string) => communityUrl(community.communityId, path);
  const stats = useQuery({ queryKey: ['stats', community.communityId], queryFn: () => getDashboardStats(community.communityId), refetchInterval: 30_000 });
  const canReadEvents = hasPermission('EVENT_READ');
  const canManageEvents = canReadEvents && hasPermission('EVENT_MANAGE');
  const events = useQuery({ queryKey: ['events', community.communityId], queryFn: () => getEvents(community.communityId), enabled: canReadEvents, refetchInterval: 30_000 });
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId), enabled: canReadEvents && hasPermission('VENUE_READ') });
  const now = useNow();
  const upcoming = (events.data ?? [])
    .filter((e) => (e.status === 'PUBLISHED' || e.status === 'ACTIVE') && Date.parse(e.endsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, 5);

  return (
    <>
      <PageHeader title="Overview"
        actions={canManageEvents && <Link to={`${base('events')}?new=1`} className="btn btn-primary"><Icon name="plus" /> New event</Link>} />
      <QueryState isLoading={stats.isLoading} error={stats.error} />
      {stats.data && (hasPermission('MODERATION_READ') || hasPermission('PRIVACY_READ')) && (
        <section className="card dashboard-queue">
          <div className="card-head"><h2>Needs attention</h2></div>
          <div className="quick-actions">
            {hasPermission('MODERATION_READ') && <Link to={base('moderation')} className="quick-action"><Icon name="flag" /><strong>Open safety cases</strong><span className="queue-count">{stats.data.openReports}</span></Link>}
            {hasPermission('PRIVACY_READ') && <Link to={base('privacy')} className="quick-action"><Icon name="lock" /><strong>Open personal data requests</strong><span className="queue-count">{stats.data.pendingPrivacyRequests}</span></Link>}
          </div>
        </section>
      )}
      {stats.data && (
        <div className="grid">
          <StatCard label="Total people" value={stats.data.totalMembers} icon="users" />
          <StatCard label="Active people" value={stats.data.activeMembers} icon="activity" tone="ok" />
          <StatCard label="Upcoming events" value={stats.data.upcomingEvents} icon="calendar" tone="info" />
          <StatCard label="Connections (7 days)" value={stats.data.connectionsLast7Days} icon="link" tone="primary" />
        </div>
      )}

      {canReadEvents && <section className="card">
        <div className="card-head"><h2>Upcoming and live events</h2><Link to={base('events')}>View all events</Link></div>
        <QueryState isLoading={events.isLoading} error={events.error} empty={events.isSuccess && upcoming.length === 0}
          emptyText="No upcoming or live events." emptyIcon="calendar" />
        {upcoming.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Upcoming and live events" tabIndex={0}>
            <table>
              <thead><tr><th>Event</th><th>Starts</th><th>Participation</th><th>Status</th></tr></thead>
              <tbody>
                {upcoming.map((e) => {
                  const zone = eventTimeZone(e.venueId, venues.data);
                  return (
                  <tr key={e.eventId}>
                    <td><Link className="record-link" to={base(`events/${encodeURIComponent(e.eventId)}`)}><strong>{e.name}</strong></Link><span className="sub">{e.venue ?? 'Venue to be confirmed'}</span></td>
                    <td>{fmtDate(e.startsAt, zone)}<span className="sub">{zone}</span></td>
                    <td>{e.attendeeCount} registered{e.liveCount > 0 && <span className="sub"><span className="live-dot" />{e.liveCount} live now</span>}</td>
                    <td><Badge value={e.status} /></td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>}
    </>
  );
}
