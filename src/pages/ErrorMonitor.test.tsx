import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { request } from '../api/client';
import { ErrorMonitor } from './ErrorMonitor';

vi.mock('../admin/adminContextState', () => ({
  useAdminContext: () => ({ context: { actorId: 'admin', isPlatformAdmin: true } }),
}));
vi.mock('../api/client', async importOriginal => ({
  ...await importOriginal<typeof import('../api/client')>(),
  request: vi.fn(), mocksEnabled: () => false,
}));

const from = '2026-01-01T12:00:00Z';
const to = '2026-01-01T12:30:00Z';
const group = { service: 'core-api', component: 'Olga.Core.Api', firstSeen: from, lastSeen: to };

function renderMonitor(lastActivity: Record<string, string>, groups: unknown[]) {
  vi.mocked(request).mockReset().mockResolvedValue({ environment: 'dev', from, to, groups, lastActivity });
  render(<QueryClientProvider client={new QueryClient()}><ErrorMonitor /></QueryClientProvider>);
}

it('does not report zero failures when no logs are available', async () => {
  renderMonitor({}, []);
  expect(await screen.findByText(/Service health is unknown/)).toBeInTheDocument();
  expect(screen.queryByText('Occurrences')).not.toBeInTheDocument();
});

it('defaults to 30 minutes, prioritizes critical groups and filters without another Azure query', async () => {
  renderMonitor({ 'core-api': to }, [
    { ...group, severity: 'Error', issue: 'Database failure', count: 8 },
    { ...group, severity: 'Critical', issue: 'Retries exhausted', count: 1 },
  ]);
  const table = await screen.findByRole('table');
  expect(request).toHaveBeenCalledWith('GET', '/v1/platform-admin/errors?minutes=30');
  expect(screen.getByText('Partial coverage.')).toBeInTheDocument();
  expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Retries exhausted');
  await userEvent.selectOptions(screen.getByLabelText('Severity'), 'Error');
  expect(within(table).queryByText('Retries exhausted')).not.toBeInTheDocument();
  expect(within(table).getByText('Database failure')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Service'), 'nlp-worker');
  expect(screen.getByText(/Service health is unknown/)).toBeInTheDocument();
  expect(screen.queryByText('Occurrences')).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(1);
});
