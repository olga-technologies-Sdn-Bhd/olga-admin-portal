import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAuditEvents } from '../api/admin';
import { useCommunity } from '../admin/adminContextState';
import { FilterSummary, ListCount, PageHeader, QueryState, fmtDate, statusLabel } from '../components/ui';
import { Pagination, usePagination } from '../components/Pagination';

const emptyFilters = { actor: '', action: '', resource: '', from: '', to: '' };

export function Audit() {
  const community = useCommunity();
  const query = useQuery({ queryKey: ['audit-events', community.communityId], queryFn: () => getAuditEvents(community.communityId) });
  const [filters, setFilters] = useState(emptyFilters);
  const contains = (value: string | null, text: string) => (value ?? '').toLowerCase().includes(text.trim().toLowerCase());
  const rows = (query.data ?? []).filter((item) => {
    const time = Date.parse(item.occurredAt);
    return contains(item.actorId, filters.actor)
      && (!filters.action || item.action === filters.action)
      && (contains(item.resourceId, filters.resource) || contains(item.resourceType, filters.resource))
      && (!filters.from || time >= Date.parse(filters.from))
      && (!filters.to || time < Date.parse(filters.to) + 86_400_000);
  }).sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const actions = [...new Set(query.data?.map((item) => item.action))].sort();
  const { pageRows, ...pager } = usePagination(rows);
  const setFilter = (key: keyof typeof filters, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    pager.setPage(1);
  };
  const labels = [
    filters.actor.trim() && `Actor: ${filters.actor.trim()}`, filters.action && `Action: ${statusLabel(filters.action)}`,
    filters.resource.trim() && `Record: ${filters.resource.trim()}`, filters.from && `From: ${filters.from}`, filters.to && `Through: ${filters.to}`,
  ].filter(Boolean);
  const invalidDates = !!filters.from && !!filters.to && filters.from > filters.to;
  return <>
    <PageHeader title="Audit log" subtitle="Review actions taken in this company." />
    <section className="card">
      <div className="toolbar audit-filters">
        <label>Actor ID<input type="search" value={filters.actor} onChange={(e) => setFilter('actor', e.target.value)} /></label>
        <label>Action<select value={filters.action} onChange={(e) => setFilter('action', e.target.value)}>
          <option value="">All actions</option>{actions.map((action) => <option key={action} value={action}>{statusLabel(action)}</option>)}
        </select></label>
        <label>Record type or ID<input type="search" value={filters.resource} onChange={(e) => setFilter('resource', e.target.value)} /></label>
        <label>From date (UTC)<input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} /></label>
        <label>Through date (UTC)<input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} /></label>
        <ListCount count={query.data && !invalidDates ? rows.length : undefined} singular="entry" plural="entries" />
      </div>
      <FilterSummary labels={labels} onClear={() => { setFilters(emptyFilters); pager.setPage(1); }} />
      {invalidDates && <p className="error pad" role="alert">The start date must be on or before the end date.</p>}
      <QueryState isLoading={query.isLoading} error={query.error} empty={query.isSuccess && !invalidDates && !rows.length} emptyText={labels.length ? 'No audit entries match these filters.' : 'No audit entries yet.'} onRetry={() => void query.refetch()} />
      {!!pageRows.length && !invalidDates && <div className="table-wrap" role="region" aria-label="Audit entries" tabIndex={0}><table><thead><tr><th>Action</th><th>Actor ID</th><th>Record</th><th>Time (UTC)</th></tr></thead><tbody>
        {pageRows.map((value) => <tr key={value.auditEventId}><td>{statusLabel(value.action)}</td><td>{value.actorId ?? '—'}</td><td>{value.resourceType ? statusLabel(value.resourceType) : '—'}<span className="sub">{value.resourceId}</span></td><td>{fmtDate(value.occurredAt, 'UTC')}</td></tr>)}
      </tbody></table></div>}
      {!invalidDates && <Pagination {...pager} />}
    </section>
  </>;
}
