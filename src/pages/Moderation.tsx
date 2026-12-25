import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { pageReports, setReportStatus } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import type { ModerationReport, ReportStatus } from '../api/types';
import { LoadMoreRecords } from '../components/Pagination';
import { useReasonConfirm, useToast } from '../components/feedback';
import { ActionMenu, Badge, ListCount, PageHeader, QueryState, errorMessage, fmtDate, statusLabel } from '../components/ui';

export function Moderation() {
  const community = useCommunity();
  const { hasPermission, context } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useReasonConfirm();
  const [filter, setFilter] = useState<'active' | 'unassigned' | 'escalated' | 'history' | 'all'>('active');
  const reports = useInfiniteQuery({
    queryKey: ['reports', community.communityId, 'page', filter],
    queryFn: ({ pageParam }) => pageReports(community.communityId, filter, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: 30_000,
  });
  const refresh = () => ['reports', 'stats', 'members'].forEach((k) => qc.invalidateQueries({ queryKey: [k, community.communityId] }));
  const update = useMutation({
    mutationFn: ({ r, s, reason }: { r: ModerationReport; s: ReportStatus; reason?: string }) =>
      setReportStatus(community.communityId, r.reportId, s, r.etag, reason),
    onSuccess: (_, { s }) => { toast('success', s === 'ACTIONED' ? 'Action recorded.' : s === 'TRIAGED' ? 'Report marked as reviewed.' : 'Report closed.'); refresh(); },
    onError: (e) => toast('error', `Update failed: ${errorMessage(e)}`),
  });
  const rows = (reports.data?.pages.flatMap((page) => page.items) ?? []).filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'history') return !needsAttention(r);
    return needsAttention(r) && (filter !== 'unassigned' || !r.assignedAdminPrincipalId)
      && (filter !== 'escalated' || Boolean(r.escalatedAt));
  });

  const markActioned = async (r: ModerationReport) => {
    const ok = await confirm({ title: 'Record completed action and close case?', message: `Describe the action already taken about ${name(r)}. This closes the case. To suspend a profile, go to People.`, confirmLabel: 'Record completed action', initialReason: update.variables?.r.reportId === r.reportId && update.variables.s === 'ACTIONED' ? update.variables.reason : undefined });
    if (ok) update.mutate({ r, s: 'ACTIONED', reason: ok });
  };
  const close = async (r: ModerationReport) => {
    const ok = await confirm({ title: 'Close without action?', message: `The report on ${name(r)} will be closed and no action taken.`, confirmLabel: 'Close report', initialReason: update.variables?.r.reportId === r.reportId && update.variables.s === 'CLOSED' ? update.variables.reason : undefined });
    if (ok) update.mutate({ r, s: 'CLOSED', reason: ok });
  };

  return (
    <>
      <PageHeader title="Safety & moderation" subtitle="Review reports, take any required action on the person’s profile, then record the outcome. Closing a case does not suspend the person." />
      <section className="card">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Filter safety cases">
            <button aria-pressed={filter === 'active'} onClick={() => { setFilter('active'); }}>Needs attention</button>
            <button aria-pressed={filter === 'unassigned'} onClick={() => setFilter('unassigned')}>Unassigned</button>
            <button aria-pressed={filter === 'escalated'} onClick={() => setFilter('escalated')}>Escalated</button>
            <button aria-pressed={filter === 'history'} onClick={() => { setFilter('history'); }}>Closed cases</button>
            <button aria-pressed={filter === 'all'} onClick={() => { setFilter('all'); }}>All cases</button>
          </div>
          <ListCount count={reports.data ? rows.length : undefined} singular="report" />
        </div>
        <QueryState isLoading={reports.isLoading} error={reports.error} empty={reports.isSuccess && rows.length === 0}
          emptyText={filter === 'unassigned' ? 'No unassigned safety cases.' : filter === 'escalated' ? 'No escalated cases need review.' : 'No safety cases in this queue.'} emptyIcon="flag" onRetry={() => void reports.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Safety cases" tabIndex={0}>
            <table>
              <thead><tr><th>Subject</th><th>Report</th><th>Priority</th><th>Owner</th><th>Reported</th><th>Status</th><th scope="col" className="actions-column">Actions</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const open = needsAttention(r);
                  const mayAct = hasPermission('MODERATION_MANAGE') && (!r.assignedAdminPrincipalId || r.assignedAdminPrincipalId === context.actorId);
                  const pending = update.isPending && update.variables?.r.reportId === r.reportId;
                  return (
                    <tr key={r.reportId}>
                      <td><Link className="record-link" to={communityUrl(community.communityId, `moderation/${encodeURIComponent(r.reportId)}`)}><strong>{name(r)}</strong></Link><span className="sub">{r.subjectMemberId ?? '—'}</span></td>
                      <td>{statusLabel(r.sourceType)}<span className="sub">{r.resourceType ? statusLabel(r.resourceType) : 'No linked content'}{r.resourceId ? ` · ${r.resourceId}` : ''}</span></td>
                      <td><Badge value={r.priority} />{r.escalatedAt && open && <span className="sub">Escalated for review</span>}</td>
                      <td>{r.assignedAdminPrincipalId === context.actorId ? 'You' : r.assignedAdminPrincipalId ? 'Assigned' : 'Unassigned'}</td>
                      <td>{fmtDate(r.createdAt)}</td>
                      <td><Badge value={r.status} /></td>
                      <td>
                        <div className="row-actions">
                          {r.subjectMemberId && hasPermission('MEMBER_READ') && <Link className="btn btn-sm" to={communityUrl(community.communityId, `members/${encodeURIComponent(r.subjectMemberId)}`)}>{hasPermission('MEMBER_MANAGE') ? 'Review / suspend profile' : 'View profile'}</Link>}
                          {mayAct && r.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ r, s: 'TRIAGED' })}>{pending ? 'Updating…' : 'Mark reviewed'}</button>}
                          {mayAct && r.status === 'TRIAGED' && <button className="btn btn-sm" disabled={pending} onClick={() => void markActioned(r)}>{pending ? 'Updating…' : 'Record completed action'}</button>}
                          {mayAct && open && <ActionMenu label={`More actions for ${name(r)}`}>
                            {r.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => void markActioned(r)}>Record completed action</button>}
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
        {reports.hasNextPage && <LoadMoreRecords pending={reports.isFetching} load={() => void reports.fetchNextPage()} />}
      </section>
    </>
  );
}

const name = (r: ModerationReport) => r.subjectDisplayName || r.subjectMemberId || 'Unknown member';
const needsAttention = (r: ModerationReport) => r.status === 'OPEN' || r.status === 'TRIAGED';
