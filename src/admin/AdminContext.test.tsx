import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminContext } from '../api/types';
import { Layout } from '../components/Layout';
import { setConfigForTests } from '../config';
import { AdminContextGate, CommunityBoundary, EntryRoute, PlatformBoundary } from './AdminContext';
import { useAdminContext } from './adminContextState';

let adminContext: AdminContext;
vi.mock('../api/admin', () => ({ getAdminContext: () => Promise.resolve(adminContext) }));

const community = (communityId: string, name: string) => ({ communityId, name, status: 'ACTIVE' as const, defaultLocale: 'en-IN' });
const Location = () => <span>{useLocation().pathname}</span>;
const SwitchToAcme = () => {
  const { context, switchCommunity } = useAdminContext();
  return context.communities.some((value) => value.communityId === 'acme')
    ? <button onClick={() => void switchCommunity('acme')}>Switch to Acme</button> : null;
};

function renderRoutes(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><AdminContextGate><Routes>
    <Route index element={<EntryRoute />} />
    <Route element={<PlatformBoundary requireSci={false} />}>
      <Route path="platform/errors" element={<Location />} />
    </Route>
    <Route path="communities/:communityId" element={<CommunityBoundary />}>
      <Route path="overview" element={<><Location /><SwitchToAcme /></>} />
      <Route path="settings" element={<Location />} />
    </Route>
  </Routes></AdminContextGate></MemoryRouter></QueryClientProvider>);
  return { ...result, client };
}

function renderLayout() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/communities/olga/overview']}><AdminContextGate><Routes>
    <Route path="communities/:communityId" element={<CommunityBoundary />}><Route element={<Layout />}><Route path="overview" element={<span>Overview page</span>} /></Route></Route>
  </Routes></AdminContextGate></MemoryRouter></QueryClientProvider>);
}

describe('admin company context', () => {
  beforeEach(() => {
    setConfigForTests({ useMocks: true });
    adminContext = { actorId: 'adm_1', displayName: 'Admin', isPlatformAdmin: false, roles: ['Olga.CommunityAdmin'], permissions: ['COMMUNITY_READ', 'STATS_READ'], communities: [community('olga', 'OLGA')] };
  });

  it('denies a direct Error Monitor link to community admins', async () => {
    renderRoutes('/platform/errors');
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByText('/platform/errors')).not.toBeInTheDocument();
  });

  it('allows platform admins to monitor errors independently of SCI permissions', async () => {
    adminContext = { ...adminContext, isPlatformAdmin: true, roles: ['Olga.PlatformAdmin'] };
    renderRoutes('/platform/errors');
    expect(await screen.findByText('/platform/errors')).toBeInTheDocument();
  });

  it('automatically enters the only active company', async () => {
    renderRoutes();
    expect(await screen.findByText('/communities/olga/overview')).toBeInTheDocument();
  });

  it('requires selection when multiple companies are available', async () => {
    adminContext.communities.push(community('acme', 'Acme'));
    renderRoutes();
    await userEvent.click(await screen.findByRole('button', { name: 'Acme' }));
    expect(await screen.findByText('/communities/acme/overview')).toBeInTheDocument();
  });

  it('opens an accessible section for a company with an encoded ID', async () => {
    adminContext.communities = [community('north & west', 'North and West')];
    adminContext.permissions = ['COMMUNITY_READ'];
    renderRoutes();
    expect(await screen.findByText('/communities/north%20%26%20west/settings')).toBeInTheDocument();
  });

  it('denies an unassigned direct company URL', async () => {
    renderRoutes('/communities/acme/overview');
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
  });

  it('removes the previous company cache when switching', async () => {
    adminContext.communities.push(community('acme', 'Acme'));
    const { client } = renderRoutes('/communities/olga/overview');
    client.setQueryData(['events', 'olga', {}], [{ eventId: 'old' }]);
    await userEvent.click(await screen.findByRole('button', { name: 'Switch to Acme' }));
    expect(client.getQueryData(['events', 'olga', {}])).toBeUndefined();
    expect(await screen.findByText('/communities/acme/overview')).toBeInTheDocument();
  });

  it('shows navigation only for granted permissions', async () => {
    renderLayout();
    expect(await screen.findByRole('link', { name: /Company settings/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Events/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /SCI governance/ })).not.toBeInTheDocument();
  });
});
