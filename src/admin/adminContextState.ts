import { createContext, useContext } from 'react';
import type { AdminCommunity, AdminContext } from '../api/types';

export interface PortalAdminState {
  context: AdminContext;
  community: AdminCommunity | null;
  hasPermission: (permission: string) => boolean;
  switchCommunity: (communityId: string) => Promise<void>;
}

export const PortalAdminContext = createContext<PortalAdminState | null>(null);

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
