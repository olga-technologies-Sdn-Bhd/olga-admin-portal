import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useMatch, useNavigate } from 'react-router-dom';
import { getAdminContext } from '../api/admin';
import type { AdminContext as AdminContextValue } from '../api/types';
import { LoadingState, QueryState } from '../components/ui';
import { ConfirmProvider } from '../components/feedback';
import { communityUrl, PortalAdminContext, useAdminContext } from './adminContextState';
import { companyLandingPage } from './navigation';

export function AdminContextGate({ children }: { children: ReactNode }) {
  const query = useQuery({ queryKey: ['admin-context'], queryFn: getAdminContext, staleTime: 60_000 });
  if (query.isLoading) return <div className="center-screen"><LoadingState label="Loading administrator access…" /></div>;
  if (query.error) return <div className="center-screen"><div className="card auth-card"><h1>Couldn’t load your access</h1><QueryState isLoading={false} error={query.error} /><button className="btn" onClick={() => void query.refetch()} disabled={query.isFetching}>Try again</button></div></div>;
  if (!query.data || (!query.data.communities.some((value) => value.status === 'ACTIVE') && !query.data.isPlatformAdmin && !query.data.permissions.includes('ADMIN_PROVISION'))) {
    return <AccessDenied message="Your administrator account has no active company access." />;
  }
  return <AdminContextRouter context={query.data}>{children}</AdminContextRouter>;
}

function AdminContextRouter({ context, children }: { context: AdminContextValue; children: ReactNode }) {
  const communityId = useMatch('/communities/:communityId/*')?.params.communityId;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const community = communityId ? context.communities.find((value) => value.communityId === communityId && value.status === 'ACTIVE') ?? null : null;

  const switchCommunity = async (nextCommunityId: string) => {
    if (!context.communities.some((value) => value.communityId === nextCommunityId && value.status === 'ACTIVE')) return;
    if (communityId && communityId !== nextCommunityId) {
      const previousCompany = { predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[1] === communityId };
      await queryClient.cancelQueries(previousCompany);
      queryClient.removeQueries(previousCompany);
    }
    navigate(communityUrl(nextCommunityId, companyLandingPage(context.permissions)));
  };

  return (
    <PortalAdminContext.Provider value={{
      context, community,
      hasPermission: (permission) => context.permissions.includes(permission),
      switchCommunity,
    }}>
      {children}
    </PortalAdminContext.Provider>
  );
}

export function CommunityBoundary() {
  const { community } = useAdminContext();
  if (!community) {
    return <AccessDenied message="This company is unavailable or your account does not have access to it." showHome />;
  }
  return <ConfirmProvider key={community.communityId}><Outlet /></ConfirmProvider>;
}

export function CommunityIndex() {
  const { context } = useAdminContext();
  return <Navigate replace to={companyLandingPage(context.permissions)} />;
}

export function EntryRoute() {
  const { context } = useAdminContext();
  const active = context.communities.filter((value) => value.status === 'ACTIVE');
  if (active.length === 1) return <Navigate replace to={communityUrl(active[0].communityId, companyLandingPage(context.permissions))} />;
  if (active.length === 0 && context.permissions.includes('ADMIN_PROVISION')) return <Navigate replace to="/manage-admins" />;
  if (active.length === 0) return context.isPlatformAdmin && context.permissions.includes('SCI_ADMIN')
    ? <Navigate replace to="/platform/sci" />
    : <AccessDenied message="Your administrator account has no available sections." />;
  return <CompanySelection />;
}

function CompanySelection() {
  const { context, switchCommunity } = useAdminContext();
  return <div className="center-screen"><section className="card auth-card"><h1>Select a company</h1><p className="muted">Choose the company you want to administer.</p>
    {context.communities.filter((value) => value.status === 'ACTIVE').map((value) =>
      <button className="btn btn-block" key={value.communityId} onClick={() => void switchCommunity(value.communityId)}>{value.name}</button>)}
    {context.permissions.includes('ADMIN_PROVISION') && <Link className="btn btn-block" to="/manage-admins">Manage admins</Link>}
  </section></div>;
}

function AccessDenied({ message, showHome }: { message: string; showHome?: boolean }) {
  return <div className="center-screen"><section className="card auth-card"><h1>Access denied</h1><p className="muted">{message}</p>{showHome && <Link className="btn" to="/">Back to portal</Link>}</section></div>;
}

export function PlatformBoundary({ requireSci = true }: { requireSci?: boolean }) {
  const { context, hasPermission } = useAdminContext();
  return context.isPlatformAdmin && (!requireSci || hasPermission('SCI_ADMIN')) ? <ConfirmProvider key="platform"><Outlet /></ConfirmProvider> : <AccessDenied message="Only platform administrators can open this section." showHome />;
}

export function PermissionBoundary({ permission, children }: { permission: string; children: ReactNode }) {
  return useAdminContext().hasPermission(permission) ? children : <AccessDenied message="Your account does not have access to this section." showHome />;
}
