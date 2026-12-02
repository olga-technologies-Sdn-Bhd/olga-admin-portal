import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getReports, setReportStatus } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import type { ModerationReport, ReportStatus } from '../api/types';
import { Pagination, usePagination } from '../components/Pagination';
import { useConfirm, useToast } from '../components/feedback';
import { Badge, PageHeader, QueryState, errorMessage, fmtDate } from '../components/ui';

export function Moderation() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const reports = useQuery({ queryKey: ['reports', community.communityId, { filter }], queryFn: () => getReports(community.communityId) });
  const refresh = () => ['reports', 'stats', 'members'].forEach((k) => qc.invalidateQueries({ queryKey: [k, community.communityId] }));
  const update = useMutation({
    mutationFn: ({ r, s }: { r: ModerationReport; s: ReportStatus }) =>
      setReportStatus(community.communityId, r.reportId, s, r.etag),
    onSuccess: (_, { s }) => { toast('success', `Report marked ${s.toLowerCase()}`); refresh(); },
    onError: (e) => toast('error', `Update failed: ${errorMessage(e)}`),
  });
  const rows = (reports.data ?? []).filter((r) => filter === 'all' || r.status === 'OPEN' || r.status === 'TRIAGED');
  const { pageRows, ...pager } = usePagination(rows);

  const markActioned = async (r: ModerationReport) => {
    const ok = await confirm({ title: 'Mark report actioned?', message: `The moderation report on ${name(r)} will be marked actioned. Member status can be managed separately from Members.`, confirmLabel: 'Mark actioned' });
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
            <button aria-pressed={filter === 'active'} onClick={() => setFilter('active')}>Needs attention</button>
            <button aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All reports</button>
          </div>
        </div>
        <QueryState isLoading={reports.isLoading} error={reports.error} empty={reports.isSuccess && rows.length === 0}
          emptyText="All clear. No reports need attention." emptyIcon="shield" />
        {rows.length > 0 && (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Subject</th><th>Source</th><th>Content</th><th>Priority</th><th>Reported</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {pageRows.map((r) => {
                  const open = r.status === 'OPEN' || r.status === 'TRIAGED';
                  const pending = update.isPending && update.variables?.r.reportId === r.reportId;
                  return (
                    <tr key={r.reportId}>
                      <td><Link className="record-link" to={communityUrl(community.communityId, `moderation/${encodeURIComponent(r.reportId)}`)}><strong>{name(r)}</strong></Link><span className="sub">{r.subjectMemberId ?? '—'}</span></td>
                      <td>{r.sourceType.replace(/_/g, ' ').toLowerCase()}</td>
                      <td>{r.resourceType?.toLowerCase() ?? '—'}<span className="sub">{r.resourceId}</span></td>
                      <td><Badge value={r.priority} /></td>
                      <td>{fmtDate(r.createdAt)}</td>
                      <td><Badge value={r.status} /></td>
                      <td>
                        <div className="row-actions">
                          {hasPermission('MODERATION_MANAGE') && r.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ r, s: 'TRIAGED' })}>{pending ? 'Updating…' : 'Triage'}</button>}
                          {hasPermission('MODERATION_MANAGE') && open && <button className="btn btn-sm" disabled={pending} onClick={() => void markActioned(r)}>{pending ? 'Updating…' : 'Mark actioned'}</button>}
                          {hasPermission('MODERATION_MANAGE') && open && <button className="btn btn-sm" disabled={pending} onClick={() => void close(r)}>{pending ? 'Updating…' : 'Close'}</button>}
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
