import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { ConfirmProvider, ToastProvider } from '../components/feedback';
import { setConfigForTests } from '../config';
import { Members } from './Members';
import { AdminContextGate } from '../admin/AdminContext';

function renderMembers() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const result = render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/communities/olga/members']}>
        <AdminContextGate><ToastProvider><ConfirmProvider><Members /></ConfirmProvider></ToastProvider></AdminContextGate>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, qc };
}

describe('Members', () => {
  beforeEach(() => setConfigForTests({ useMocks: true }));

  it('lists and filters members', async () => {
    renderMembers();
    expect(await screen.findByText('Aisha Khan')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Search members'), 'ben');
    expect(await screen.findByText('Ben Carter')).toBeInTheDocument();
    expect(screen.queryByText('Aisha Khan')).not.toBeInTheDocument();
  });

  it('suspends a member only after confirmation', async () => {
    renderMembers();
    const row = (await screen.findByText('Aisha Khan')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: 'Suspend' }));

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Suspend Aisha Khan?');
    expect(within(dialog).getByRole('button', { name: 'Suspend' })).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Reviewed member case.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));

    expect(await screen.findByText('Aisha Khan suspended')).toBeInTheDocument();
    expect(await within(row).findByRole('button', { name: 'Reinstate' })).toBeInTheDocument();
  });

  it('keeps different searches in separate company-scoped page caches', async () => {
    const { qc } = renderMembers();
    await screen.findByText('Aisha Khan');
    await userEvent.type(screen.getByLabelText('Search members'), 'ben');
    expect(qc.getQueryCache().findAll({ queryKey: ['members', 'olga', 'page'] }).map((query) => query.queryKey))
      .toEqual(expect.arrayContaining([['members', 'olga', 'page', '', ''], ['members', 'olga', 'page', '', 'ben']]));
  });
});
