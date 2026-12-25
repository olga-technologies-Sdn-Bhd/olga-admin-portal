import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { pagePrivacyRequests, setPrivacyRequestStatus } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import type { PrivacyRequest, PrivacyStatus } from '../api/types';
import { LoadMoreRecords } from '../components/Pagination';
import { useConfirm, useReasonConfirm, useToast } from '../components/feedback';
import { ActionMenu, Badge, ListCount, PageHeader, QueryState, errorMessage, fmtDate, personalDataRequestLabel, useNow } from '../components/ui';

const closed = (p: PrivacyRequest) => p.status === 'COMPLETED' || p.status === 'REJECTED';

export function Privacy() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useReasonConfirm();
  const confirmIdentity = useConfirm();
  const now = useNow();
  const [filter, setFilter] = useState<'active' | 'needs_attention' | 'history'>('active');
  const requests = useInfiniteQuery({
    queryKey: ['privacy', community.communityId, 'page', filter],
    queryFn: ({ pageParam }) => pagePrivacyRequests(community.communityId, filter, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: 30_000,
  });
  const update = useMutation({
    mutationFn: ({ p, s, reason }: { p: PrivacyRequest; s: PrivacyStatus; reason?: string }) => setPrivacyRequestStatus(community.communityId, p.privacyRequestId, s, p.etag, reason),
    onSuccess: (_, { s }) => {
      toast('success', `Request marked ${s.toLowerCase()}`);
      qc.invalidateQueries({ queryKey: ['privacy', community.communityId] });
      qc.invalidateQueries({ queryKey: ['stats', community.communityId] });
    },
    onError: (e) => toast('error', `Update failed: ${errorMessage(e)}`),
  });
  const rows = (requests.data?.pages.flatMap((page) => page.items) ?? []).filter((request) =>
    filter === 'needs_attention' ? request.needsAttention : closed(request) === (filter === 'history')).sort((a, b) => {
    if (filter === 'history') return Date.parse(b.completedAt ?? b.createdAt) - Date.parse(a.completedAt ?? a.createdAt);
    return (a.dueAt ? Date.parse(a.dueAt) : Infinity) - (b.dueAt ? Date.parse(b.dueAt) : Infinity);
  });

  const finish = async (p: PrivacyRequest, s: 'COMPLETED' | 'REJECTED') => {
    const ok = await confirm({
      title: s === 'COMPLETED' ? 'Mark request complete?' : 'Reject request?',
      message: s === 'COMPLETED'
        ? `Confirm that you have fulfilled this request for member ${p.memberId}.`
        : `This closes the request from member ${p.memberId} without completing it.`,
      confirmLabel: s === 'COMPLETED' ? 'Mark complete' : 'Reject', danger: s === 'REJECTED',
    });
    if (ok) update.mutate({ p, s, reason: ok });
  };
  const verify = async (p: PrivacyRequest) => {
    if (await confirmIdentity({ title: 'Confirm identity verification?',
      message: 'Continue only after you have verified that the request came from the member or their authorized representative.',
      confirmLabel: 'Identity verified' }))
      update.mutate({ p, s: 'VERIFIED' });
  };

  return (
    <>
      <PageHeader title="Personal data requests" subtitle="Handle requests from members to access, download, correct, or delete their own data." />
      <section className="card">
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Filter personal data requests">
            <button aria-pressed={filter === 'active'} onClick={() => { setFilter('active'); }}>Active requests</button>
            <button aria-pressed={filter === 'needs_attention'} onClick={() => { setFilter('needs_attention'); }}>Needs attention</button>
            <button aria-pressed={filter === 'history'} onClick={() => { setFilter('history'); }}>Closed requests</button>
          </div>
          <ListCount count={requests.data ? rows.length : undefined} singular="request" />
        </div>
        <QueryState isLoading={requests.isLoading} error={requests.error} empty={requests.isSuccess && rows.length === 0}
          emptyText={filter === 'history' ? 'No closed personal data requests yet.' : filter === 'needs_attention' ? 'No requests need intervention.' : 'No active personal data requests.'} emptyIcon="lock" onRetry={() => void requests.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Personal data requests" tabIndex={0}>
            <table>
              <thead><tr><th>Member and request</th><th>Received</th><th>Due</th><th>Status</th><th scope="col" className="actions-column">Actions</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const overdue = !closed(p) && p.dueAt !== null && Date.parse(p.dueAt) < now;
                  const pending = update.isPending && update.variables?.p.privacyRequestId === p.privacyRequestId;
                  return (
                    <tr key={p.privacyRequestId}>
                      <td>
                        <Link className="record-link" to={communityUrl(community.communityId, `privacy/${encodeURIComponent(p.privacyRequestId)}`)}>
                          <strong>{p.memberDisplayName || 'Member name unavailable'}</strong>
                          <span className="sub">{personalDataRequestLabel(p.requestType)}</span>
                        </Link>
                        <span className="sub">Member ID {p.memberId}</span>
                      </td>
                      <td>{fmtDate(p.createdAt)}</td>
                      <td className={overdue ? 'error' : undefined}>{fmtDate(p.dueAt)}{overdue && <span className="sub">Overdue</span>}</td>
                      <td><Badge value={p.displayStatus ?? p.status} toneOverride={p.needsAttention ? 'bad' : undefined} />
                        {p.requestType === 'EXPORT' && <span className="sub">{p.exportGeneratedAt ? 'Generated by member' : !closed(p) ? 'Waiting for member to generate export' : p.status === 'COMPLETED' ? 'Generation not recorded' : 'No export generated'}</span>}
                        {p.requestType === 'DELETE' && p.status === 'PROCESSING' && <span className="sub">{p.needsAttention ? 'Open request for the blocked task and next action' : 'Automatic cleanup in progress'}</span>}
                        {p.status === 'PROCESSING' && !['DELETE', 'EXPORT'].includes(p.requestType) && !p.canComplete && <span className="sub">Completion evidence pending</span>}
                      </td>
                      <td>
                        <div className="row-actions">
                          {hasPermission('PRIVACY_MANAGE') && p.requestType !== 'EXPORT' && p.status === 'OPEN' && <button className="btn btn-sm" disabled={pending} onClick={() => void verify(p)}>{pending ? 'Updating…' : 'Confirm identity'}</button>}
                          {hasPermission('PRIVACY_MANAGE') && !['DELETE', 'EXPORT'].includes(p.requestType) && p.status === 'VERIFIED' && <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ p, s: 'PROCESSING' })}>{pending ? 'Updating…' : 'Start processing'}</button>}
                          {hasPermission('PRIVACY_MANAGE') && p.requestType !== 'DELETE' && p.canComplete && <button className="btn btn-sm btn-primary" disabled={pending} onClick={() => void finish(p, 'COMPLETED')}>{pending ? 'Updating…' : 'Close completed request'}</button>}
                          {hasPermission('PRIVACY_MANAGE') && !closed(p) && !(p.requestType === 'DELETE' && ['VERIFIED', 'PROCESSING'].includes(p.status)) && <ActionMenu label={`More actions for request ${p.privacyRequestId}`}><button className="btn btn-sm btn-danger" disabled={pending} onClick={() => void finish(p, 'REJECTED')}>Reject request</button></ActionMenu>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {requests.hasNextPage && <LoadMoreRecords pending={requests.isFetching} load={() => void requests.fetchNextPage()} />}
      </section>
    </>
  );
}
