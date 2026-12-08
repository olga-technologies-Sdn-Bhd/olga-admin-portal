import { useQuery } from '@tanstack/react-query';
import { getAuditEvents } from '../api/admin';
import { useCommunity } from '../admin/adminContextState';
import { PageHeader, QueryState, fmtDate } from '../components/ui';

export function Audit() {
  const community = useCommunity();
  const query = useQuery({ queryKey: ['audit-events', community.communityId], queryFn: () => getAuditEvents(community.communityId) });
  return <>
    <PageHeader title="Audit" subtitle={`Administrative activity for ${community.name}`} />
    <section className="card">
      <QueryState isLoading={query.isLoading} error={query.error} empty={query.isSuccess && query.data.length === 0} emptyText="No audit events." />
      {!!query.data?.length && <div className="table-wrap"><table><thead><tr><th>Action</th><th>Actor</th><th>Resource</th><th>Occurred</th></tr></thead><tbody>
        {query.data.map((value) => <tr key={value.auditEventId}><td>{value.action}</td><td>{value.actorId ?? '—'}</td><td>{value.resourceId ?? value.resourceType ?? '—'}</td><td>{fmtDate(value.occurredAt)}</td></tr>)}
      </tbody></table></div>}
    </section>
  </>;
}
