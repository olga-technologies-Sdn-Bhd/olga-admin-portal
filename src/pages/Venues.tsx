import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { createVenue, getVenues } from '../api/admin';
import { useAdminContext, useCommunity } from '../admin/adminContextState';
import type { Venue } from '../api/types';
import { Pagination, usePagination } from '../components/Pagination';
import { useToast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Badge, FilterSummary, ListCount, Modal, PageHeader, QueryState, errorMessage, fmtDate } from '../components/ui';

const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [...new Set([browserZone, 'UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [])])];

export function Venues() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId) });
  const q = search.trim().toLowerCase();
  const rows = (venues.data ?? []).filter((v) => !q || [v.name, v.city, v.region, v.countryCode].some((x) => x?.toLowerCase().includes(q)));
  const { pageRows, ...pager } = usePagination(rows);

  return (
    <>
      <PageHeader title="Places"
        actions={hasPermission('VENUE_MANAGE') && <button className="btn btn-primary" onClick={() => setParams({ new: '1' })}><Icon name="plus" /> Add a place</button>} />
      <section className="card">
        <div className="toolbar">
          <input type="search" aria-label="Search places" placeholder="Search by name, city or country" value={search} onChange={(e) => { setSearch(e.target.value); pager.setPage(1); }} />
          <ListCount count={venues.data ? rows.length : undefined} singular="place" />
        </div>
        <FilterSummary labels={q ? [`Search: ${search.trim()}`] : []} onClear={() => { setSearch(''); pager.setPage(1); }} />
        <QueryState isLoading={venues.isLoading} error={venues.error} empty={venues.isSuccess && rows.length === 0}
          emptyText={q ? 'No places match your search.' : 'No places yet.'} emptyIcon="venue" onRetry={() => void venues.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Places" tabIndex={0}>
            <table>
              <thead><tr><th>Place</th><th>Location</th><th>Time zone</th><th>Status</th><th>Added</th></tr></thead>
              <tbody>
                {pageRows.map((v) => (
                  <tr key={v.venueId}>
                    <td><strong>{v.name}</strong><span className="sub">{v.venueId}</span></td>
                    <td>{[v.city, v.region].filter(Boolean).join(', ') || '—'}<span className="sub">{v.countryCode}</span></td>
                    <td>{v.timezoneId}</td>
                    <td><Badge value={v.status} /></td>
                    <td>{fmtDate(v.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...pager} />
      </section>
      {hasPermission('VENUE_MANAGE') && params.get('new') === '1' && <VenueForm onClose={() => setParams({}, { replace: true })} />}
    </>
  );
}

/** Also opened from the event form, which passes onCreated to select the new venue. */
export function VenueForm({ onClose, onCreated }: { onClose: () => void; onCreated?: (venue: Venue) => void }) {
  const community = useCommunity();
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', city: '', region: '', countryCode: 'IN', timezoneId: browserZone });
  const [error, setError] = useState<string | null>(null);
  const createRequest = useRef({ fingerprint: '', key: crypto.randomUUID() });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => {
      const input = {
      name: form.name.trim(), countryCode: form.countryCode.trim().toUpperCase(), timezoneId: form.timezoneId,
      city: form.city.trim() || null, region: form.region.trim() || null,
      };
      const fingerprint = JSON.stringify(input);
      if (createRequest.current.fingerprint !== fingerprint) createRequest.current = { fingerprint, key: crypto.randomUUID() };
      return createVenue(community.communityId, input, createRequest.current.key);
    },
    onSuccess: async (v) => {
      toast('success', `${v.name} added`);
      await qc.invalidateQueries({ queryKey: ['venues', community.communityId] });
    },
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.name.trim()) { setError('Place name is required.'); return; }
    if (!/^[a-z]{2}$/i.test(form.countryCode.trim())) { setError('Country must be a 2-letter code, e.g. IN or GB.'); return; }
    save.mutate(undefined, { onSuccess: (venue) => { onCreated?.(venue); onClose(); } });
  };

  return (
    <Modal title="Add a place" subtitle="Events use the time zone you choose here." onClose={onClose} wide>
      <form className="form" onSubmit={submit} noValidate>
        <label className="full">Place name
          <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={200} autoFocus placeholder="e.g. Pune Convention Centre" />
        </label>
        <label>City<input value={form.city} onChange={(e) => set('city', e.target.value)} maxLength={120} /></label>
        <label>Region / state<input value={form.region} onChange={(e) => set('region', e.target.value)} maxLength={120} /></label>
        <label>Country code <span className="hint">ISO 2-letter</span>
          <input value={form.countryCode} onChange={(e) => set('countryCode', e.target.value)} maxLength={2} />
        </label>
        <label>Time zone
          <select value={form.timezoneId} onChange={(e) => set('timezoneId', e.target.value)}>
            {zones.map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        {error && <p className="form-error full" role="alert">{error}</p>}
        <div className="dialog-actions full">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Add place'}</button>
        </div>
      </form>
    </Modal>
  );
}
