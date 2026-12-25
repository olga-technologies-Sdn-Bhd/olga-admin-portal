import { useMemo, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { pageMembers, setMemberStatus } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import { PROFILE_STATUSES, type AdminMember, type ProfileStatus } from '../api/types';
import { LoadMoreRecords } from '../components/Pagination';
import { useReasonConfirm, useToast } from '../components/feedback';
import { ActionMenu, Badge, FilterSummary, ListCount, PageHeader, QueryState, SortableHeader, errorMessage, statusLabel } from '../components/ui';

const verb: Record<ProfileStatus, string> = { ACTIVE: 'reinstated', HIDDEN: 'suspended', DRAFT: 'moved to draft', PENDING_REVIEW: 'sent for review' };

export function Members() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useReasonConfirm();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<{ key: 'displayName' | 'roleCategory' | 'completenessScore' | 'profileStatus' | 'createdAt'; direction: 'asc' | 'desc' }>({ key: 'createdAt', direction: 'desc' });
  const members = useInfiniteQuery({
    queryKey: ['members', community.communityId, 'page', status, search.trim()],
    queryFn: ({ pageParam }) => pageMembers(community.communityId, status, search.trim(), pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const update = useMutation({
    mutationFn: ({ m, s, reason }: { m: AdminMember; s: ProfileStatus; reason?: string }) => setMemberStatus(community.communityId, m.memberId, s, m.etag, reason),
    onSuccess: (_, { m, s }) => {
      toast('success', `${m.displayName} ${s === 'ACTIVE' && m.profileStatus === 'PENDING_REVIEW' ? 'approved' : verb[s]}`);
      qc.invalidateQueries({ queryKey: ['members', community.communityId] });
      qc.invalidateQueries({ queryKey: ['stats', community.communityId] });
    },
    onError: (e) => toast('error', `Update failed: ${errorMessage(e)}`),
  });

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (members.data?.pages.flatMap((page) => page.items) ?? []).filter((m) =>
      (!status || m.profileStatus === status) &&
      (!q || m.displayName.toLowerCase().includes(q) || m.memberId.toLowerCase().includes(q) || (m.headline ?? '').toLowerCase().includes(q)))
      .sort((a, b) => {
        const left = sort.key === 'createdAt' ? Date.parse(a.createdAt) : (a[sort.key] ?? '');
        const right = sort.key === 'createdAt' ? Date.parse(b.createdAt) : (b[sort.key] ?? '');
        const result = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
        return sort.direction === 'asc' ? result : -result;
      });
  }, [members.data, search, status, sort]);
  const changeSort = (key: typeof sort.key) => setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }));

  const suspend = async (m: AdminMember) => {
    const ok = await confirm({
      title: `Suspend ${m.displayName}?`,
      message: 'Their profile is hidden from other members and they are taken out of any live event until reinstated.',
      confirmLabel: 'Suspend', danger: true,
    });
    if (ok) update.mutate({ m, s: 'HIDDEN', reason: ok });
  };

  return (
    <>
      <PageHeader title="People" />
      <section className="card">
        <div className="toolbar">
          <input type="search" aria-label="Search members" placeholder="Search by name, ID or headline" value={search} onChange={(e) => { setSearch(e.target.value); }} />
          <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); }}>
            <option value="">All statuses</option>
            {PROFILE_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
          <ListCount count={members.data ? rows.length : undefined} singular="member" />
        </div>
        <FilterSummary labels={[search.trim() && `Search: ${search.trim()}`, status && `Status: ${statusLabel(status)}`].filter(Boolean) as string[]}
          onClear={() => { setSearch(''); setStatus(''); }} />
        <QueryState isLoading={members.isLoading} error={members.error} empty={members.isSuccess && rows.length === 0} emptyIcon="users"
          emptyText={search.trim() || status ? 'No members match these filters.' : 'No members yet.'} onRetry={() => void members.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Members" tabIndex={0}>
            <table>
              <thead><tr>
                <SortableHeader label="Member" active={sort.key === 'displayName'} direction={sort.direction} onSort={() => changeSort('displayName')} />
                <SortableHeader label="Role" active={sort.key === 'roleCategory'} direction={sort.direction} onSort={() => changeSort('roleCategory')} />
                <SortableHeader label="Profile completion" active={sort.key === 'completenessScore'} direction={sort.direction} onSort={() => changeSort('completenessScore')} />
                <SortableHeader label="Status" active={sort.key === 'profileStatus'} direction={sort.direction} onSort={() => changeSort('profileStatus')} />
                <th scope="col" className="actions-column">Actions</th>
              </tr></thead>
              <tbody>
                {rows.map((m) => {
                  const pending = update.isPending && update.variables?.m.memberId === m.memberId;
                  return <tr key={m.memberId}>
                    <td><Link className="record-link" to={communityUrl(community.communityId, `members/${encodeURIComponent(m.memberId)}`)}><strong>{m.displayName || 'Unnamed member'}</strong></Link><span className="sub">{m.headline || m.memberId}</span>{m.headline && <span className="sub">{m.memberId}</span>}</td>
                    <td>{m.roleCategory ?? '—'}{m.organization && <span className="sub">{m.organization}</span>}{m.industry && <span className="sub">{m.industry}</span>}</td>
                    <td><span className="progress"><span style={{ width: `${m.completenessScore}%` }} /></span>{Math.round(m.completenessScore)}%</td>
                    <td><Badge value={m.profileStatus} /></td>
                    <td>
                      <div className="row-actions">
                        {hasPermission('MEMBER_MANAGE') && m.profileStatus === 'PENDING_REVIEW' && <button className="btn btn-sm btn-primary" disabled={pending} onClick={() => update.mutate({ m, s: 'ACTIVE' })}>{pending ? 'Approving…' : 'Approve'}</button>}
                        {hasPermission('MEMBER_MANAGE') && (m.profileStatus === 'HIDDEN'
                          ? <button className="btn btn-sm" disabled={pending} onClick={() => update.mutate({ m, s: 'ACTIVE' })}>{pending ? 'Reinstating…' : 'Reinstate'}</button>
                          : m.profileStatus === 'PENDING_REVIEW'
                            ? <ActionMenu label={`More actions for ${m.displayName}`}><button className="btn btn-sm btn-danger" disabled={pending} onClick={() => void suspend(m)}>Suspend</button></ActionMenu>
                            : <button className="btn btn-sm btn-danger" disabled={pending} onClick={() => void suspend(m)}>{pending ? 'Suspending…' : 'Suspend'}</button>)}
                      </div>
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
        {members.hasNextPage && <LoadMoreRecords pending={members.isFetching} load={() => void members.fetchNextPage()} />}
      </section>
    </>
  );
}
