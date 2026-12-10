import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getReports, setReportStatus } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import type { ModerationReport, ReportStatus } from '../api/types';
import { Pagination, usePagination } from '../components/Pagination';
import { useConfirm, useToast } from '../components/feedback';
import { ActionMenu, Badge, ListCount, PageHeader, QueryState, errorMessage, fmtDate, statusLabel } from '../components/ui';

export function Moderation() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<'active' | 'history' | 'all'>('active');
  const reports = useQuery({ queryKey: ['reports', community.communityId], queryFn: () => getReports(community.communityId) });
  const refresh = () => ['reports', 'stats', 'members'].forEach((k) => qc.invalidateQueries({ queryKey: [k, community.communityId] }));
  const update = useMutation({
    mutationFn: ({ r, s }: { r: ModerationReport; s: ReportStatus }) =>
      setReportStatus(community.communityId, r.reportId, s, r.etag),
    onSuccess: (_, { s }) => { toast('success', s === 'ACTIONED' ? 'Action recorded.' : s === 'TRIAGED' ? 'Report marked as reviewed.' : 'Report closed.'); refresh(); },
    onError: (e) => toast('error', `Update failed: ${errorMessage(e)}`),
  });
  const rows = (reports.data ?? []).filter((r) => filter === 'all' || (filter === 'active') === needsAttention(r));
  const { pageRows, ...pager } = usePagination(rows);

  const markActioned = async (r: ModerationReport) => {
    const ok = await confirm({ title: 'Record action taken?', message: `This closes the report about ${name(r)}. To change the member’s status, use People.`, confirmLabel: 'Record action taken' });
    if (ok) update.mutate({ r, s: 'ACTIONED' });
  };
  const close = async (r: ModerationReport) => {
    const ok = await confirm({ title: 'Close without action?', message: `The report on ${name(r)} will be closed and no action taken.`, confirmLabel: 'Close report' });
    if (ok) update.mutate({ r, s: 'CLOSED' });
  };

  return (
    <>
      <PageHeader title="Moderation" subtitle="Reports and flagged content" />
      <section className="card">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Filter reports">
            <button aria-pressed={filter === 'active'} onClick={() => { setFilter('active'); pager.setPage(1); }}>Needs attention</button>
            <button aria-pressed={filter === 'history'} onClick={() => { setFilter('history'); pager.setPage(1); }}>History</button>
            <button aria-pressed={filter === 'all'} onClick={() => { setFilter('all'); pager.setPage(1); }}>All reports</button>
          </div>
          <ListCount count={reports.data ? rows.length : undefined} singular="report" />
        </div>
        <QueryState isLoading={reports.isLoading} error={reports.error} empty={reports.isSuccess && rows.length === 0}
          emptyText={filter === 'active' ? 'No reports need attention.' : filter === 'history' ? 'No closed reports yet.' : 'No reports yet.'} emptyIcon="shield" onRetry={() => void reports.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Moderation reports" tabIndex={0}>
            <table>
              <thead><tr><th>Subject</th><th>Source</th><th>Content</th><th>Priority</th><th>Reported</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {pageRows.map((r) => {
                  const open = needsAttention(r);
                  const pending = update.isPending && update.variables?.r.reportId === r.reportId;
                  return (
                    <tr key={r.reportId}>
                      <td><Link className="record-link" to={communityUrl(community.communityId, `moderation/${encodeURIComponent(r.reportId)}`)}><strong>{name(r)}</strong></Link><span className="sub">{r.subjectMemberId ?? '—'}</span></td>
                      <td>{statusLabel(r.sourceType)}</td>
                      <td>{r.resourceType ? statusLabel(r.resourceType) : '—'}<span className="sub">{r.resourceId}</span></td>
                      <td><Badge value={r.priority} /></td>
                      <td>{fmtDate(r.createdAt)}</td>
                      <td><Badge value={r.status} /></td>
                      <td>
                        <div className="row-actions">
                          {hasPermission('MODERATION_MANAGE') && r.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ r, s: 'TRIAGED' })}>{pending ? 'Updating…' : 'Mark reviewed'}</button>}
                          {hasPermission('MODERATION_MANAGE') && r.status === 'TRIAGED' && <button className="btn btn-sm" disabled={pending} onClick={() => void markActioned(r)}>{pending ? 'Updating…' : 'Record action taken'}</button>}
                          {hasPermission('MODERATION_MANAGE') && open && <ActionMenu label={`More actions for ${name(r)}`}>
                            {r.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => void markActioned(r)}>Record action taken</button>}
                            <button className="btn btn-sm" disabled={pending} onClick={() => void close(r)}>Close without action</button>
                          </ActionMenu>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...pager} />
      </section>
    </>
  );
}

const name = (r: ModerationReport) => r.subjectDisplayName || r.subjectMemberId || 'Unknown member';
const needsAttention = (r: ModerationReport) => r.status === 'OPEN' || r.status === 'TRIAGED';
