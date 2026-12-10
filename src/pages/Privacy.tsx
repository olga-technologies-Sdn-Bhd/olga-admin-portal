import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getPrivacyRequests, setPrivacyRequestStatus } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import type { PrivacyRequest, PrivacyStatus } from '../api/types';
import { Pagination, usePagination } from '../components/Pagination';
import { useConfirm, useToast } from '../components/feedback';
import { ActionMenu, Badge, ListCount, PageHeader, QueryState, errorMessage, fmtDate, statusLabel, useNow } from '../components/ui';

const closed = (p: PrivacyRequest) => p.status === 'COMPLETED' || p.status === 'REJECTED';

export function Privacy() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const now = useNow();
  const [filter, setFilter] = useState<'active' | 'history'>('active');
  const requests = useQuery({ queryKey: ['privacy', community.communityId], queryFn: () => getPrivacyRequests(community.communityId) });
  const update = useMutation({
    mutationFn: ({ p, s }: { p: PrivacyRequest; s: PrivacyStatus }) => setPrivacyRequestStatus(community.communityId, p.privacyRequestId, s, p.etag),
    onSuccess: (_, { s }) => {
      toast('success', `Request marked ${s.toLowerCase()}`);
      qc.invalidateQueries({ queryKey: ['privacy', community.communityId] });
      qc.invalidateQueries({ queryKey: ['stats', community.communityId] });
    },
    onError: (e) => toast('error', `Update failed: ${errorMessage(e)}`),
  });
  const rows = (requests.data ?? []).filter((request) => closed(request) === (filter === 'history')).sort((a, b) => {
    if (filter === 'history') return Date.parse(b.completedAt ?? b.createdAt) - Date.parse(a.completedAt ?? a.createdAt);
    return (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity);
  });
  const { pageRows, ...pager } = usePagination(rows);

  const finish = async (p: PrivacyRequest, s: 'COMPLETED' | 'REJECTED') => {
    const ok = await confirm({
      title: s === 'COMPLETED' ? 'Mark request complete?' : 'Reject request?',
      message: s === 'COMPLETED'
        ? `Confirm that you have fulfilled this request for member ${p.memberId}.`
        : `This closes the request from member ${p.memberId} without completing it.`,
      confirmLabel: s === 'COMPLETED' ? 'Mark complete' : 'Reject', danger: s === 'REJECTED',
    });
    if (ok) update.mutate({ p, s });
  };

  return (
    <>
      <PageHeader title="Privacy requests" subtitle="Member data access, export and deletion requests" />
      <section className="card">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Filter privacy requests">
            <button aria-pressed={filter === 'active'} onClick={() => { setFilter('active'); pager.setPage(1); }}>Needs attention</button>
            <button aria-pressed={filter === 'history'} onClick={() => { setFilter('history'); pager.setPage(1); }}>History</button>
          </div>
          <ListCount count={requests.data ? rows.length : undefined} singular="request" />
        </div>
        <QueryState isLoading={requests.isLoading} error={requests.error} empty={requests.isSuccess && rows.length === 0}
          emptyText={filter === 'active' ? 'No privacy requests need attention.' : 'No closed privacy requests yet.'} emptyIcon="lock" onRetry={() => void requests.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Privacy requests" tabIndex={0}>
            <table>
              <thead><tr><th>Request</th><th>Member</th><th>Received</th><th>Due</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {pageRows.map((p) => {
                  const overdue = !closed(p) && p.dueAt !== null && Date.parse(p.dueAt) < now;
                  const pending = update.isPending && update.variables?.p.privacyRequestId === p.privacyRequestId;
                  return (
                    <tr key={p.privacyRequestId}>
                      <td><Link className="record-link" to={communityUrl(community.communityId, `privacy/${encodeURIComponent(p.privacyRequestId)}`)}><strong>{statusLabel(p.requestType)}</strong></Link><span className="sub">{p.privacyRequestId}</span></td>
                      <td>{p.memberId}</td>
                      <td>{fmtDate(p.createdAt)}</td>
                      <td className={overdue ? 'error' : undefined}>{fmtDate(p.dueAt)}{overdue && <span className="sub">Overdue</span>}</td>
                      <td><Badge value={p.status} /></td>
                      <td>
                        <div className="row-actions">
                          {hasPermission('PRIVACY_MANAGE') && p.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ p, s: 'VERIFIED' })}>{pending ? 'Updating…' : 'Verify identity'}</button>}
                          {hasPermission('PRIVACY_MANAGE') && p.status === 'VERIFIED' && <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ p, s: 'PROCESSING' })}>{pending ? 'Updating…' : 'Start processing'}</button>}
                          {hasPermission('PRIVACY_MANAGE') && p.status === 'PROCESSING' && <button className="btn btn-sm btn-primary" disabled={pending} onClick={() => void finish(p, 'COMPLETED')}>{pending ? 'Updating…' : 'Mark complete'}</button>}
                          {hasPermission('PRIVACY_MANAGE') && !closed(p) && <ActionMenu label={`More actions for request ${p.privacyRequestId}`}><button className="btn btn-sm btn-danger" disabled={pending} onClick={() => void finish(p, 'REJECTED')}>Reject request</button></ActionMenu>}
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
