import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { getVenueImage, getVenueImageStatus, uploadVenueImage } from '../api/admin';
import type { Venue } from '../api/types';
import { VenueImageDialog } from './VenueImageDialog';

vi.mock('../api/admin', () => ({
  getVenueImage: vi.fn(),
  getVenueImageStatus: vi.fn(),
  uploadVenueImage: vi.fn(),
  removeVenueImage: vi.fn(),
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('explains pending verification and offers Done once the photo is approved', async () => {
  const createObjectURL = vi.fn(() => 'blob:venue');
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }));
  const venue: Venue = { venueId: 'venue-1', name: 'Nadodi', countryCode: 'MY', region: null, city: 'Kuala Lumpur', timezoneId: 'Asia/Kuala_Lumpur', status: 'ACTIVE', etag: '"1"', createdAt: '2026-01-01T00:00:00Z' };
  vi.mocked(getVenueImageStatus).mockResolvedValue({ status: null, hasApprovedImage: false, etag: '"1"' });
  vi.mocked(uploadVenueImage).mockResolvedValue({ status: 'PENDING', hasApprovedImage: false, etag: '"2"' });
  vi.mocked(getVenueImage).mockResolvedValue(new Blob(['image']));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const close = vi.fn();
  render(<QueryClientProvider client={queryClient}>
    <VenueImageDialog venue={venue} communityId="olga" manage close={close} />
  </QueryClientProvider>);

  await userEvent.upload(await screen.findByLabelText(/Choose a photo/), new File(['image'], 'venue.png', { type: 'image/png' }));
  await userEvent.click(screen.getByRole('button', { name: 'Upload for review' }));

  expect(await screen.findByText(/Verification is in progress/)).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Close', { selector: 'button' })).toBeEnabled());
  const approved = { status: 'APPROVED' as const, hasApprovedImage: true, etag: '"2"' };
  vi.mocked(getVenueImageStatus).mockResolvedValue(approved);
  act(() => { queryClient.setQueryData(['venue-image-status', 'olga', venue.venueId], approved); });

  expect(await screen.findByText(/Verification is complete/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Done' }));
  expect(close).toHaveBeenCalledOnce();
});
