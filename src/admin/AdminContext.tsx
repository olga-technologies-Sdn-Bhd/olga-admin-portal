import { createContext, useContext, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getAdminContext } from '../api/admin';
import type { AdminCommunity, AdminContext as AdminContextValue } from '../api/types';
import { QueryState } from '../components/ui';

interface PortalAdminState {
  context: AdminContextValue;
  community: AdminCommunity | null;
  hasPermission: (permission: string) => boolean;
  switchCommunity: (communityId: string) => Promise<void>;
}

const PortalAdminContext = createContext<PortalAdminState | null>(null);

export function AdminContextGate({ children }: { children: ReactNode }) {
  const query = useQuery({ queryKey: ['admin-context'], queryFn: getAdminContext, staleTime: 60_000 });
  if (query.isLoading) return <div className="center-screen"><p className="muted">Loading administrator access…</p></div>;
  if (query.error) return <div className="center-screen"><div className="card auth-card"><h1>Access unavailable</h1><QueryState isLoading={false} error={query.error} /></div></div>;
  if (!query.data || query.data.communities.length === 0 && !query.data.isPlatformAdmin) {
    return <AccessDenied message="Your administrator account has no active company access." />;
  }
  return <AdminContextRouter context={query.data}>{children}</AdminContextRouter>;
}

function AdminContextRouter({ context, children }: { context: AdminContextValue; children: ReactNode }) {
  const location = useLocation();
  const encodedCommunityId = /^\/communities\/([^/]+)/.exec(location.pathname)?.[1];
  const communityId = encodedCommunityId ? decodeURIComponent(encodedCommunityId) : undefined;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const community = communityId ? context.communities.find((value) => value.communityId === communityId && value.status === 'ACTIVE') ?? null : null;

  const switchCommunity = async (nextCommunityId: string) => {
    if (!context.communities.some((value) => value.communityId === nextCommunityId && value.status === 'ACTIVE')) return;
    if (communityId) {
      await queryClient.cancelQueries({ predicate: (query) => query.queryKey.includes(communityId) });
      queryClient.removeQueries({ predicate: (query) => query.queryKey.includes(communityId) });
    }
    navigate(`/communities/${encodeURIComponent(nextCommunityId)}/overview`);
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
  const { communityId = '' } = useParams();
  const { context } = useAdminContext();
  if (!context.communities.some((value) => value.communityId === communityId && value.status === 'ACTIVE')) {
    return <AccessDenied message="This company is unavailable or is not assigned to your administrator account." />;
  }
  return <Outlet />;
}

export function EntryRoute() {
  const { context } = useAdminContext();
  const active = context.communities.filter((value) => value.status === 'ACTIVE');
  if (active.length === 1) return <Navigate replace to={`/communities/${encodeURIComponent(active[0].communityId)}/overview`} />;
  if (active.length === 0 && context.isPlatformAdmin) return <Navigate replace to="/platform/sci" />;
  return <CompanySelection />;
}

function CompanySelection() {
  const { context, switchCommunity } = useAdminContext();
  return <div className="center-screen"><section className="card auth-card"><h1>Select a company</h1><p className="muted">Choose the company you want to administer.</p>
    {context.communities.filter((value) => value.status === 'ACTIVE').map((value) =>
      <button className="btn btn-block" key={value.communityId} onClick={() => void switchCommunity(value.communityId)}>{value.name}</button>)}
  </section></div>;
}

function AccessDenied({ message }: { message: string }) {
  return <div className="center-screen"><section className="card auth-card"><h1>Access denied</h1><p className="muted">{message}</p></section></div>;
}

export function PlatformBoundary() {
  const { context, hasPermission } = useAdminContext();
  return context.isPlatformAdmin && hasPermission('SCI_ADMIN') ? <Outlet /> : <AccessDenied message="Platform administration permission is required." />;
}

export function PermissionBoundary({ permission, children }: { permission: string; children: ReactNode }) {
  return useAdminContext().hasPermission(permission) ? children : <AccessDenied message="You do not have permission to view this section." />;
}

export function useAdminContext() {
  const value = useContext(PortalAdminContext);
  if (!value) throw new Error('useAdminContext must be used inside AdminContextGate');
  return value;
}

export function useCommunity() {
  const value = useAdminContext();
  if (!value.community) throw new Error('A company-scoped route is required');
  return value.community;
}

export const communityUrl = (communityId: string, path: string) =>
  `/communities/${encodeURIComponent(communityId)}/${path.replace(/^\//, '')}`;
