import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { pageAuditEvents } from '../api/admin';
import { useCommunity } from '../admin/adminContextState';
import { FilterSummary, ListCount, PageHeader, QueryState, fmtDate, statusLabel } from '../components/ui';
import { LoadMoreRecords } from '../components/Pagination';

const emptyFilters = { actor: '', action: '', resource: '', from: '', to: '' };

export function Audit() {
  const community = useCommunity();
  const [filters, setFilters] = useState(emptyFilters);
  const invalidDates = !!filters.from && !!filters.to && filters.from > filters.to;
  const query = useInfiniteQuery({
    queryKey: ['audit-events', community.communityId, 'page', filters],
    queryFn: ({ pageParam }) => pageAuditEvents(community.communityId, filters, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: !invalidDates,
  });
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const actions = [...new Set([filters.action, ...rows.map((item) => item.action)].filter(Boolean))].sort();
  const setFilter = (key: keyof typeof filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
  };
  const labels = [
    filters.actor.trim() && `Actor: ${filters.actor.trim()}`, filters.action && `Action: ${statusLabel(filters.action)}`,
    filters.resource.trim() && `Record: ${filters.resource.trim()}`, filters.from && `From: ${filters.from}`, filters.to && `Through: ${filters.to}`,
  ].filter(Boolean);
  return <>
    <PageHeader title="Audit log" subtitle="Review actions taken in this company." />
    <section className="card">
      <div className="toolbar audit-filters">
        <label>Actor ID<input type="search" maxLength={64} value={filters.actor} onChange={(e) => setFilter('actor', e.target.value)} /></label>
        <label>Action code<input type="search" list="audit-actions" maxLength={128} value={filters.action} onChange={(e) => setFilter('action', e.target.value)} />
          <datalist id="audit-actions">{actions.map((action) => <option key={action} value={action}>{statusLabel(action)}</option>)}</datalist>
        </label>
        <label>Record type or ID<input type="search" maxLength={64} value={filters.resource} onChange={(e) => setFilter('resource', e.target.value)} /></label>
        <label>From date (UTC)<input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} /></label>
        <label>Through date (UTC)<input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} /></label>
        <ListCount count={query.data && !invalidDates ? rows.length : undefined} singular="entry" plural="entries" />
      </div>
      <FilterSummary labels={labels} onClear={() => setFilters(emptyFilters)} />
      {invalidDates && <p className="error pad" role="alert">The start date must be on or before the end date.</p>}
      <QueryState isLoading={query.isLoading} error={query.error} empty={query.isSuccess && !invalidDates && !rows.length} emptyText={labels.length ? 'No audit entries match these filters.' : 'No audit entries yet.'} onRetry={() => void query.refetch()} />
      {!!rows.length && !invalidDates && <div className="table-wrap" role="region" aria-label="Audit entries" tabIndex={0}><table><thead><tr><th>Action</th><th>Actor ID</th><th>Record</th><th>Time (UTC)</th></tr></thead><tbody>
        {rows.map((value) => <tr key={value.auditEventId}><td>{statusLabel(value.action)}{value.correlationId && <span className="sub">Ref {value.correlationId}</span>}</td><td>{value.actorId ?? '—'}</td><td>{value.resourceType ? statusLabel(value.resourceType) : '—'}<span className="sub">{value.resourceId}</span></td><td>{fmtDate(value.occurredAt, 'UTC')}</td></tr>)}
      </tbody></table></div>}
      {!invalidDates && query.hasNextPage && <LoadMoreRecords pending={query.isFetching} load={() => void query.fetchNextPage()} />}
    </section>
  </>;
}
