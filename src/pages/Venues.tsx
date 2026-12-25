import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { createVenue, createVenuePackage, getVenuePackages, getVenues, updateVenue, updateVenuePackage } from '../api/admin';
import { DraftRecovery, isVersionConflict } from '../components/DraftRecovery';
import { mocksEnabled } from '../api/client';
import { useAdminContext, useCommunity } from '../admin/adminContextState';
import type { Venue, VenueAvailability, VenuePackage } from '../api/types';
import { Pagination, usePagination } from '../components/Pagination';
import { useConfirm, useToast } from '../components/feedback';
import { Icon } from '../components/icons';
import { VenueImageDialog } from '../components/VenueImageDialog';
import { Badge, FilterSummary, ListCount, Modal, PageHeader, QueryState, errorMessage } from '../components/ui';

const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = [...new Set([browserZone, 'UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [])])];
const venueStatuses = [['ACTIVE', 'Active'], ['RETIRED', 'Retired'], ['', 'All']] as const;
type VenueFilter = typeof venueStatuses[number][0];

function VenueStatusTabs({ value, onChange, label }: { value: VenueFilter; onChange: (status: VenueFilter) => void; label: string }) {
  return <div className="tabs" role="group" aria-label={label}>
    {venueStatuses.map(([status, title]) => <button key={title} aria-pressed={value === status} onClick={() => onChange(status)}>{title}</button>)}
  </div>;
}

export function Venues() {
  const [editingVenue, setEditingVenue] = useState<Venue | null>(null);
  const [viewingVenue, setViewingVenue] = useState<Venue | null>(null);
  const [photoVenue, setPhotoVenue] = useState<Venue | null>(null);
  const community = useCommunity();
  const { hasPermission, context } = useAdminContext();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<VenueFilter>('ACTIVE');
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId) });
  const q = search.trim().toLowerCase();
  const rows = (venues.data ?? []).filter((v) => !status || (v.status === status && (status !== 'ACTIVE' || v.availableForBooking !== false))).filter((v) => !q || [v.name, v.city, v.region, v.countryCode, v.details?.address, v.details?.locality, v.details?.venueType, v.details?.venueGroup, ...(v.details?.cuisines ?? [])].some((x) => x?.toLowerCase().includes(q)));
  const { pageRows, ...pager } = usePagination(rows);

  return (
    <>
      <PageHeader title="Venues"
        actions={hasPermission('VENUE_MANAGE') && <button className="btn btn-primary" onClick={() => setParams({ new: '1' })}><Icon name="plus" /> Add a venue</button>} />
      <section className="card">
        <div className="toolbar">
          <VenueStatusTabs value={status} onChange={(value) => { setStatus(value); pager.setPage(1); }} label="Filter venues by status" />
          <input type="search" aria-label="Search venues" placeholder="Search by name, location, type or cuisine" value={search} onChange={(e) => { setSearch(e.target.value); pager.setPage(1); }} />
          <ListCount count={venues.data ? rows.length : undefined} singular="venue" />
        </div>
        <FilterSummary labels={q ? [`Search: ${search.trim()}`] : []} onClear={() => { setSearch(''); pager.setPage(1); }} />
        <QueryState isLoading={venues.isLoading} error={venues.error} empty={venues.isSuccess && rows.length === 0}
          emptyText={q ? 'No venues match your search.' : status === 'ACTIVE' ? 'No active bookable venues.' : status === 'RETIRED' ? 'No retired venues.' : 'No venues yet.'} emptyIcon="venue" onRetry={() => void venues.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Venues" tabIndex={0}>
            <table>
              <thead><tr><th>Venue</th><th>Location</th><th>Time zone</th><th>Availability</th><th>Status</th>{(hasPermission('VENUE_MANAGE') || !mocksEnabled()) && <th scope="col" className="actions-column">Actions</th>}</tr></thead>
              <tbody>
                {pageRows.map((v) => (
                  <tr key={v.venueId}>
                    <td><button type="button" className="link-btn" onClick={() => setViewingVenue(v)}><strong>{v.name}</strong></button><span className="sub">{[v.details?.venueType, v.details?.cuisines?.join(', ')].filter(Boolean).join(' · ') || v.venueId}</span>{v.details?.venueGroup && <span className="sub">{v.details.venueGroup}</span>}</td>
                    <td>{[v.details?.locality, v.city, v.region].filter(Boolean).join(', ') || '—'}<span className="sub">{v.details?.address || v.countryCode}</span>{v.details?.address && <span className="sub">{v.countryCode}</span>}</td>
                    <td>{v.timezoneId}</td><td>{v.availableForBooking === false ? 'Existing events only' : v.availability === 'PLATFORM' ? 'Platform-wide' : 'Community-specific'}</td>
                    <td><Badge value={v.status} /></td>
                    {(hasPermission('VENUE_MANAGE') || !mocksEnabled()) && <td><div className="row-actions">
                      {!mocksEnabled() && <button type="button" className="btn btn-sm" aria-label={`Photo for ${v.name}`} onClick={() => setPhotoVenue(v)}>Photo</button>}
                      {hasPermission('VENUE_MANAGE') && (context.isPlatformAdmin || !v.ownerCommunityId || v.ownerCommunityId === community.communityId) && <button type="button" className="btn btn-sm" onClick={() => setEditingVenue(v)}>Edit venue</button>}
                    </div></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...pager} />
      </section>
      {hasPermission('VENUE_MANAGE') && <VenuePackages venues={venues.data ?? []} />}
      {hasPermission('VENUE_MANAGE') && params.get('new') === '1' && <VenueForm onClose={() => setParams({}, { replace: true })} />}
      {hasPermission('VENUE_MANAGE') && editingVenue && <VenueForm key={editingVenue.venueId} venue={editingVenue} onClose={() => setEditingVenue(null)} />}
      {viewingVenue && <VenueProfile venue={viewingVenue} close={() => setViewingVenue(null)} />}
      {photoVenue && <VenueImageDialog key={photoVenue.venueId} communityId={context.isPlatformAdmin ? photoVenue.ownerCommunityId ?? community.communityId : community.communityId} venue={photoVenue}
        manage={hasPermission('VENUE_MANAGE') && (context.isPlatformAdmin || !photoVenue.ownerCommunityId || photoVenue.ownerCommunityId === community.communityId)} close={() => setPhotoVenue(null)} />}
    </>
  );
}

function VenueProfile({ venue, close }: { venue: Venue; close: () => void }) {
  const details = venue.details;
  return <Modal title={venue.name} onClose={close} wide actions={<button type="button" className="btn btn-primary" onClick={close}>Done</button>}>
    {details?.description && <p>{details.description}</p>}
    <div className="detail-grid">
      <div><span>Venue type</span><strong>{details?.venueType || '—'}</strong></div>
      <div><span>Cuisines</span><strong>{details?.cuisines?.join(', ') || '—'}</strong></div>
      <div><span>Address</span><strong>{details?.address || '—'}</strong></div>
      <div><span>Location</span><strong>{[details?.locality, venue.city, venue.region, venue.countryCode].filter(Boolean).join(', ')}</strong></div>
      <div><span>Coordinates</span><strong>{details?.latitude != null && details?.longitude != null ? `${details.latitude}, ${details.longitude}` : '—'}</strong></div>
      <div><span>Venue group (internal)</span><strong>{details?.venueGroup || '—'}</strong></div>
      <div><span>Contact number (internal)</span><strong>{details?.contactPhone || '—'}</strong></div>
      <div><span>Time zone</span><strong>{venue.timezoneId}</strong></div>
      <div><span>Status</span><Badge value={venue.status} /></div>
      <div><span>Venue ID</span><code>{venue.venueId}</code></div>
    </div>
  </Modal>;
}

function packageDraft(value: VenuePackage) {
  return { venueId: value.venueId, name: value.name, description: value.description ?? '', price: (value.priceMinor / 100).toFixed(2), currency: value.currency, minGuests: String(value.minGuests), maxGuests: String(value.maxGuests) };
}
function VenuePackages({ venues }: { venues: Venue[] }) {
  const formId = useId();
  const community = useCommunity();
  const { context } = useAdminContext();
  const venueScope = (id: string) => context.isPlatformAdmin ? venues.find((v) => v.venueId === id)?.ownerCommunityId ?? community.communityId : community.communityId;
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const packages = useQuery({ queryKey: ['venue-packages', community.communityId], queryFn: () => getVenuePackages(community.communityId) });
  const [open, setOpen] = useState(false);
  const [packageConflict, setPackageConflict] = useState(false);
  const [editing, setEditing] = useState<VenuePackage | null>(null);
  const [status, setStatus] = useState<VenueFilter>('ACTIVE');
  const emptyForm = { venueId: '', name: '', description: '', price: '', currency: 'MYR', minGuests: '1', maxGuests: '20' };
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const createRequest = useRef({ fingerprint: '', key: crypto.randomUUID() });
  const statusRequest = useRef({ fingerprint: '', key: '' });
  const showForm = (value: VenuePackage | null) => {
    setEditing(value);
    setPackageConflict(false);
    setError(null);
    setForm(value ? { venueId: value.venueId, name: value.name, description: value.description ?? '', price: (value.priceMinor / 100).toFixed(2), currency: value.currency, minGuests: String(value.minGuests), maxGuests: String(value.maxGuests) } : emptyForm);
    createRequest.current = { fingerprint: '', key: crypto.randomUUID() };
    setOpen(true);
  };
  const refresh = () => qc.invalidateQueries({ queryKey: ['venue-packages'] });
  const create = useMutation({
    mutationFn: () => {
      const input = { venueId: form.venueId, name: form.name.trim(), description: form.description.trim() || null, priceMinor: Math.round(Number(form.price) * 100), currency: form.currency.trim().toUpperCase(), minGuests: Number(form.minGuests), maxGuests: Number(form.maxGuests) };
      if (!/^[A-Z]{3}$/.test(input.currency) || !Number.isInteger(input.priceMinor) || input.priceMinor < 0 || input.priceMinor > 2147483647 ||
          !Number.isInteger(input.minGuests) || !Number.isInteger(input.maxGuests) || input.minGuests < 1 || input.maxGuests > 32767 || input.maxGuests < input.minGuests) {
        throw new Error('Enter a valid price, three-letter currency, and guest range.');
      }
      const fingerprint = JSON.stringify({ input, version: editing?.etag });
      if (createRequest.current.fingerprint !== fingerprint) createRequest.current = { fingerprint, key: crypto.randomUUID() };
      return editing
        ? updateVenuePackage(venueScope(input.venueId), editing, input, createRequest.current.key)
        : createVenuePackage(venueScope(input.venueId), input, createRequest.current.key);
    },
    onSuccess: async () => { toast('success', editing ? 'Venue package updated' : 'Venue package added'); await refresh(); setOpen(false); },
    onError: (e) => { setError(errorMessage(e)); setPackageConflict(Boolean(editing) && isVersionConflict(e)); },
  });
  const changeStatus = useMutation({
    mutationFn: ({ value, status }: { value: VenuePackage; status: VenuePackage['status'] }) => {
      const fingerprint = JSON.stringify([community.communityId, value.venuePackageId, value.etag, status]);
      if (statusRequest.current.fingerprint !== fingerprint) statusRequest.current = { fingerprint, key: crypto.randomUUID() };
      return updateVenuePackage(venueScope(value.venueId), value, { ...value, status }, statusRequest.current.key);
    },
    onSuccess: async (_, { status }) => {
      toast('success', status === 'ACTIVE' ? 'Venue package reactivated' : 'Venue package retired');
      await refresh();
    },
    onError: (e) => toast('error', errorMessage(e)),
  });
  const requestStatusChange = async (value: VenuePackage) => {
    const retire = value.status === 'ACTIVE';
    const accepted = await confirm({
      title: `${retire ? 'Retire' : 'Reactivate'} ${value.name}?`,
      message: retire ? 'This package will no longer be selectable for new events. Review upcoming events that already use it.' : 'This package will be selectable again for events at this venue.',
      confirmLabel: retire ? 'Retire package' : 'Reactivate package',
      danger: retire,
    });
    if (accepted) changeStatus.mutate({ value, status: retire ? 'RETIRED' : 'ACTIVE' });
  };
  const canManageVenue = (id: string) => venues.some((venue) => venue.venueId === id && (context.isPlatformAdmin || !venue.ownerCommunityId || venue.ownerCommunityId === community.communityId));
  const venueName = (id: string) => venues.find((v) => v.venueId === id)?.name ?? id;
  const packageRows = (packages.data ?? []).filter((value) => !status || (value.status === status &&
    (status !== 'ACTIVE' || venues.some((venue) => venue.venueId === value.venueId && venue.status === 'ACTIVE' && venue.availableForBooking !== false))));
  return <>
    <section className="card">
      <PageHeader title="Venue packages" actions={<button className="btn btn-primary" disabled={!venues.some((v) => canManageVenue(v.venueId) && v.status === 'ACTIVE')} onClick={() => showForm(null)}><Icon name="plus" /> Add package</button>} />
      <div className="toolbar"><VenueStatusTabs value={status} onChange={setStatus} label="Filter venue packages by status" /><ListCount count={packages.data ? packageRows.length : undefined} singular="package" /></div>
      <QueryState isLoading={packages.isLoading} error={packages.error} empty={packages.isSuccess && packageRows.length === 0} emptyText={status === 'ACTIVE' ? 'No active bookable venue packages.' : status === 'RETIRED' ? 'No retired venue packages.' : 'No venue packages yet.'} emptyIcon="venue" onRetry={() => void packages.refetch()} />
      {!!packageRows.length && <div className="table-wrap"><table><thead><tr><th>Package</th><th>Venue</th><th>Commercial terms</th><th>Status</th><th scope="col" className="actions-column">Actions</th></tr></thead><tbody>
        {packageRows.map((p) => <tr key={p.venuePackageId}><td><strong>{p.name}</strong><span className="sub">{p.venuePackageId}</span></td><td>{venueName(p.venueId)}{!venues.some((venue) => venue.venueId === p.venueId && venue.status === 'ACTIVE' && venue.availableForBooking !== false) && <span className="sub">Venue unavailable for booking</span>}</td><td>{p.currency} {(p.priceMinor / 100).toFixed(2)}<span className="sub">{p.minGuests}–{p.maxGuests} guests</span></td><td><Badge value={p.status} /></td><td><div className="row-actions">
          {canManageVenue(p.venueId) && p.status === 'ACTIVE' && <button className="btn btn-sm" disabled={changeStatus.isPending} onClick={() => showForm(p)}>Edit</button>}
          <button className="btn btn-sm" disabled={!canManageVenue(p.venueId) || changeStatus.isPending || !venues.some((venue) => venue.venueId === p.venueId && venue.status === 'ACTIVE')} onClick={() => void requestStatusChange(p)}>{p.status === 'ACTIVE' ? 'Retire' : 'Reactivate'}</button>
        </div></td></tr>)}
      </tbody></table></div>}
    </section>
    {open && <Modal title={editing ? 'Edit venue package' : 'Add venue package'} onClose={() => setOpen(false)} closeDisabled={create.isPending} wide actions={<>
      {error && !packageConflict && <p className="form-error" role="alert">{error}</p>}
      {packageConflict && editing && <DraftRecovery baseline={packageDraft(editing)} draft={form}
        load={async () => { const latest = (await getVenuePackages(venueScope(editing.venueId))).find(x => x.venuePackageId === editing.venuePackageId); if (!latest) throw new Error('This package is no longer available. Your draft is kept here.'); return { record: latest, values: packageDraft(latest) }; }}
        onApply={(latest, values) => { setEditing(latest); setForm(values); setPackageConflict(false); setError(null); }} />}
      <button type="button" className="btn" disabled={create.isPending} onClick={() => setOpen(false)}>Cancel</button>
      <button type="submit" form={formId} className="btn btn-primary" disabled={create.isPending || packageConflict}>{create.isPending ? 'Saving…' : editing ? 'Save package' : 'Add package'}</button>
    </>}><form id={formId} onSubmit={(e) => { e.preventDefault(); if (create.isPending || packageConflict) return; setError(null); if (!form.venueId || !form.name.trim()) { setError('Venue and package name are required.'); return; } create.mutate(); }}>
      <fieldset className="form" disabled={create.isPending || packageConflict}>
      <label className="full">Venue<select disabled={!!editing} value={form.venueId} onChange={(e) => setForm((x) => ({ ...x, venueId: e.target.value }))}><option value="">Select a venue</option>{venues.filter((v) => canManageVenue(v.venueId) && (v.status === 'ACTIVE' || v.venueId === editing?.venueId)).map((v) => <option key={v.venueId} value={v.venueId}>{v.name}</option>)}</select></label>
      <label className="full">Package name<input maxLength={120} value={form.name} onChange={(e) => setForm((x) => ({ ...x, name: e.target.value }))} /></label>
      <label className="full">Description<textarea maxLength={500} value={form.description} onChange={(e) => setForm((x) => ({ ...x, description: e.target.value }))} /></label>
      <label>Price<input type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm((x) => ({ ...x, price: e.target.value }))} /></label>
      <label>Currency<input maxLength={3} value={form.currency} onChange={(e) => setForm((x) => ({ ...x, currency: e.target.value }))} /></label>
      <label>Minimum guests<input type="number" min="1" value={form.minGuests} onChange={(e) => setForm((x) => ({ ...x, minGuests: e.target.value }))} /></label>
      <label>Maximum guests<input type="number" min="1" value={form.maxGuests} onChange={(e) => setForm((x) => ({ ...x, maxGuests: e.target.value }))} /></label>
      </fieldset>
    </form></Modal>}
  </>;
}

function venueDraft(venue: Venue) {
  return {
    name: venue.name, city: venue.city ?? '', region: venue.region ?? '', countryCode: venue.countryCode, timezoneId: venue.timezoneId, status: venue.status,
    venueType: venue.details?.venueType ?? '', cuisines: venue.details?.cuisines?.join(', ') ?? '', description: venue.details?.description ?? '', venueGroup: venue.details?.venueGroup ?? '',
    locality: venue.details?.locality ?? '', address: venue.details?.address ?? '', latitude: venue.details?.latitude?.toString() ?? '', longitude: venue.details?.longitude?.toString() ?? '', contactPhone: venue.details?.contactPhone ?? '',
    availability: venue.availability ?? 'COMMUNITY' as VenueAvailability,
  };
}
/** Also opened from the event form, which passes onCreated to select the new venue. */
export function VenueForm({ onClose, onCreated, venue: initialVenue }: { onClose: () => void; onCreated?: (venue: Venue) => void; venue?: Venue }) {
  const formId = useId();
  const community = useCommunity();
  const qc = useQueryClient();
  const toast = useToast();
  const { context } = useAdminContext();
  const [venue, setVenue] = useState(initialVenue);
  const [venueConflict, setVenueConflict] = useState(false);
  const [availability, setAvailability] = useState<VenueAvailability>(venue?.availability ?? 'COMMUNITY');
  const [form, setForm] = useState({
    name: venue?.name ?? '', city: venue?.city ?? '', region: venue?.region ?? '',
    countryCode: venue?.countryCode ?? '', timezoneId: venue?.timezoneId ?? '', status: venue?.status ?? 'ACTIVE',
    venueType: venue?.details?.venueType ?? '', cuisines: venue?.details?.cuisines?.join(', ') ?? '',
    description: venue?.details?.description ?? '', venueGroup: venue?.details?.venueGroup ?? '',
    locality: venue?.details?.locality ?? '', address: venue?.details?.address ?? '',
    latitude: venue?.details?.latitude?.toString() ?? '', longitude: venue?.details?.longitude?.toString() ?? '',
    contactPhone: venue?.details?.contactPhone ?? '',
  });
  const [error, setError] = useState<string | null>(null);
  const createRequest = useRef({ fingerprint: '', key: crypto.randomUUID() });
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => {
      const input = {
      ...(context.isPlatformAdmin ? { availability } : {}),
      name: form.name.trim(), countryCode: form.countryCode.trim().toUpperCase(), timezoneId: form.timezoneId,
      city: form.city.trim() || null, region: form.region.trim() || null,
      details: {
        venueType: form.venueType.trim() || null, cuisines: form.cuisines.split(',').map((v) => v.trim()).filter(Boolean),
        description: form.description.trim() || null, venueGroup: form.venueGroup.trim() || null,
        locality: form.locality.trim() || null, address: form.address.trim() || null,
        latitude: form.latitude.trim() ? Number(form.latitude) : null, longitude: form.longitude.trim() ? Number(form.longitude) : null,
        contactPhone: form.contactPhone.trim() || null,
      },
      };
      const fingerprint = JSON.stringify({ input, status: form.status, version: venue?.etag });
      if (createRequest.current.fingerprint !== fingerprint) createRequest.current = { fingerprint, key: crypto.randomUUID() };
      return venue ? updateVenue(context.isPlatformAdmin ? venue.ownerCommunityId ?? community.communityId : community.communityId, venue, { ...input, status: form.status }, createRequest.current.key)
        : createVenue(community.communityId, input, createRequest.current.key);
    },
    onSuccess: async (v) => {
      toast('success', `${v.name} ${venue ? 'updated' : 'added'}`);
      await qc.invalidateQueries({ queryKey: ['venues'] });
      await qc.invalidateQueries({ queryKey: ['venue-packages'] });
      if (venue) await qc.invalidateQueries({ queryKey: ['events'] });
    },
    onError: (e) => { setError(errorMessage(e)); setVenueConflict(Boolean(venue) && isVersionConflict(e)); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending || venueConflict) return;
    setError(null);
    if (!form.name.trim()) { setError('Venue name is required.'); return; }
    if (!/^[a-z]{2}$/i.test(form.countryCode.trim())) { setError('Country must be a 2-letter code, e.g. MY or GB.'); return; }
    if (!form.timezoneId) { setError('Select the time zone for this venue.'); return; }
    if (((!venue || venue.details?.venueType) && !form.venueType.trim()) || ((!venue || venue.details?.address) && !form.address.trim())) { setError('Venue type and full address are required.'); return; }
    const latitude = form.latitude.trim() ? Number(form.latitude) : null;
    const longitude = form.longitude.trim() ? Number(form.longitude) : null;
    if ((latitude === null) !== (longitude === null) || (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) || (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180))) { setError('Enter valid latitude and longitude together.'); return; }
    if (form.cuisines.split(',').some((v) => v.trim().length > 80) || form.cuisines.split(',').filter((v) => v.trim()).length > 8) { setError('Enter up to eight cuisines, each 80 characters or fewer.'); return; }
    save.mutate(undefined, { onSuccess: (venue) => { onCreated?.(venue); onClose(); } });
  };

  return (
    <Modal title={venue ? 'Edit venue' : 'Add a venue'} subtitle={venue ? 'The time zone cannot change while an upcoming or live event uses this venue.' : 'Enter a venue name, type, full address, country and time zone. Events use the venue’s time zone.'} onClose={onClose} closeDisabled={save.isPending} wide actions={<>
      {error && !venueConflict && <p className="form-error" role="alert">{error}</p>}
      {venueConflict && venue && <DraftRecovery baseline={venueDraft(venue)} draft={{ ...form, availability }}
        load={async () => { const latest = (await getVenues(context.isPlatformAdmin ? venue.ownerCommunityId ?? community.communityId : community.communityId)).find(x => x.venueId === venue.venueId); if (!latest) throw new Error('This venue is no longer available. Your draft is kept here.'); return { record: latest, values: venueDraft(latest) }; }}
        onApply={(latest, values) => { const { availability: nextAvailability, ...nextForm } = values; setVenue(latest); setForm(nextForm); setAvailability(nextAvailability); setVenueConflict(false); setError(null); }} />}
      <button type="button" className="btn" disabled={save.isPending} onClick={onClose}>Cancel</button>
      <button type="submit" form={formId} className="btn btn-primary" disabled={save.isPending || venueConflict}>{save.isPending ? 'Saving…' : venue ? 'Save changes' : 'Add venue'}</button>
    </>}>
      <form id={formId} onSubmit={submit} noValidate>
        <fieldset className="form" disabled={save.isPending || venueConflict}>
        <label className="full">Venue name
          <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={200} required autoFocus placeholder="e.g. Nadodi" />
        </label>
        <label>Venue type<input value={form.venueType} onChange={(e) => set('venueType', e.target.value)} maxLength={80} required={!venue || Boolean(venue.details?.venueType)} placeholder="e.g. Restaurant, cocktail bar" /></label>
        <label>Cuisines <span className="hint">Separate with commas</span><input value={form.cuisines} onChange={(e) => set('cuisines', e.target.value)} maxLength={647} placeholder="e.g. Italian, Sri Lankan" /></label>
        <label className="full">Short description<textarea value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={500} /></label>
        <label className="full">Full address<input value={form.address} onChange={(e) => set('address', e.target.value)} maxLength={300} required={!venue || Boolean(venue.details?.address)} placeholder="Street, building, floor or unit" /></label>
        <label>Locality<input value={form.locality} onChange={(e) => set('locality', e.target.value)} maxLength={120} /></label>
        <label>City<input value={form.city} onChange={(e) => set('city', e.target.value)} maxLength={120} /></label>
        <label>Region / state<input value={form.region} onChange={(e) => set('region', e.target.value)} maxLength={120} /></label>
        <label>Country code <span className="hint">ISO 2-letter</span>
          <input value={form.countryCode} onChange={(e) => set('countryCode', e.target.value)} maxLength={2} required placeholder="e.g. MY" />
        </label>
        <label>Latitude<input type="number" min={-90} max={90} step="any" value={form.latitude} onChange={(e) => set('latitude', e.target.value)} /></label>
        <label>Longitude<input type="number" min={-180} max={180} step="any" value={form.longitude} onChange={(e) => set('longitude', e.target.value)} /></label>
        <label>Venue group <span className="hint">Internal</span><input value={form.venueGroup} onChange={(e) => set('venueGroup', e.target.value)} maxLength={120} /></label>
        <label>Venue contact number <span className="hint">Internal business number</span><input type="tel" value={form.contactPhone} onChange={(e) => set('contactPhone', e.target.value)} maxLength={32} /></label>
        <label>Time zone
          <select value={form.timezoneId} onChange={(e) => set('timezoneId', e.target.value)} required>
            <option value="">Select venue time zone</option>
            {[...new Set([form.timezoneId, ...zones])].filter(Boolean).map((z) => <option key={z}>{z}</option>)}
          </select>
        </label>
        {context.isPlatformAdmin && <label className="full">Availability
          <select value={availability} onChange={(e) => setAvailability(e.target.value as VenueAvailability)}>
            <option value="COMMUNITY">Community-specific ({context.communities.find((c) => c.communityId === (venue?.ownerCommunityId ?? community.communityId))?.name ?? community.name})</option>
            <option value="PLATFORM">Platform-wide</option>
          </select>
          <span className="hint">Platform-wide venues are available to all communities. Existing events keep their venue if availability changes.</span>
        </label>}
        {venue && <label>Status
          <select value={form.status} onChange={(e) => set('status', e.target.value)}>
            <option value="ACTIVE">Active</option><option value="RETIRED">Retired</option>
          </select>
        </label>}
        </fieldset>
      </form>
    </Modal>
  );
}
