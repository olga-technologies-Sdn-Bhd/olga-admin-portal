import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { cancelEvent, createEvent, getEvents, getVenues, publishEvent, updateEvent } from '../api/admin';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import { EVENT_STATUSES, type AdminEvent, type EventInput, type EventStatus } from '../api/types';
import { Pagination, usePagination } from '../components/Pagination';
import { useConfirm, useToast } from '../components/feedback';
import { Icon } from '../components/icons';
import { VenueForm } from './Venues';
import { ActionMenu, Badge, FilterSummary, ListCount, Modal, PageHeader, QueryState, SortableHeader, errorMessage, fmtDate, statusLabel } from '../components/ui';
import { eventTimeInput, eventTimeInstant, eventTimeZone } from '../components/eventTime';

export function Events() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<EventStatus | ''>('');
  const [sort, setSort] = useState<{ key: 'name' | 'startsAt' | 'attendeeCount' | 'status'; direction: 'asc' | 'desc' }>({ key: 'startsAt', direction: 'desc' });
  const [editing, setEditing] = useState<AdminEvent | null>(null);
  const creating = params.get('new') === '1';
  const events = useQuery({ queryKey: ['events', community.communityId], queryFn: () => getEvents(community.communityId) });
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId), enabled: hasPermission('VENUE_READ') });

  const refresh = () => { qc.invalidateQueries({ queryKey: ['events', community.communityId] }); qc.invalidateQueries({ queryKey: ['stats', community.communityId] }); };
  const transition = useMutation({
    mutationFn: ({ e, action }: { e: AdminEvent; action: 'publish' | 'cancel' }) => (action === 'publish' ? publishEvent : cancelEvent)(community.communityId, e.eventId, e.etag),
    onSuccess: (_, { e, action }) => { toast('success', `${e.name} ${action === 'publish' ? 'published' : 'cancelled'}`); refresh(); },
    onError: (err) => toast('error', `Update failed: ${errorMessage(err)}`),
  });

  const q = search.trim().toLowerCase();
  const rows = [...(events.data ?? [])]
    .filter((e) => (!status || e.status === status) && (!q || e.name.toLowerCase().includes(q) || (e.venue ?? '').toLowerCase().includes(q)))
    .sort((a, b) => {
      const left = sort.key === 'startsAt' ? Date.parse(a.startsAt) : a[sort.key];
      const right = sort.key === 'startsAt' ? Date.parse(b.startsAt) : b[sort.key];
      const result = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
      return sort.direction === 'asc' ? result : -result;
    });
  const { pageRows, ...pager } = usePagination(rows);
  const changeSort = (key: typeof sort.key) => setSort((current) => ({ key, direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc' }));

  const publish = async (e: AdminEvent) => {
    const zone = eventTimeZone(e.venueId, venues.data);
    const ok = await confirm({ title: `Publish ${e.name}?`, message: `${fmtDate(e.startsAt, zone)} to ${fmtDate(e.endsAt, zone)} (${zone}). Members will be able to see the event and register in the app.`, confirmLabel: 'Publish event' });
    if (ok) transition.mutate({ e, action: 'publish' });
  };
  const cancel = async (e: AdminEvent) => {
    const ok = await confirm({ title: `Cancel ${e.name}?`, message: 'This removes the event from the app and ends Go Live for its attendees. You can’t undo this.', confirmLabel: 'Cancel event', danger: true });
    if (ok) transition.mutate({ e, action: 'cancel' });
  };
  const closeForm = () => { setEditing(null); if (creating) setParams({}, { replace: true }); };

  return (
    <>
      <PageHeader title="Events"
        actions={hasPermission('EVENT_MANAGE') && <button className="btn btn-primary" onClick={() => setParams({ new: '1' })}><Icon name="plus" /> New event</button>} />
      <section className="card">
        <div className="toolbar">
          <input type="search" aria-label="Search events" placeholder="Search by name or venue" value={search} onChange={(e) => { setSearch(e.target.value); pager.setPage(1); }} />
          <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value as EventStatus | ''); pager.setPage(1); }}>
            <option value="">All statuses</option>
            {EVENT_STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
          <ListCount count={events.data ? rows.length : undefined} singular="event" />
        </div>
        <FilterSummary labels={[q && `Search: ${search.trim()}`, status && `Status: ${statusLabel(status)}`].filter(Boolean) as string[]}
          onClear={() => { setSearch(''); setStatus(''); pager.setPage(1); }} />
        <QueryState isLoading={events.isLoading} error={events.error} empty={events.isSuccess && rows.length === 0}
          emptyText={q || status ? 'No events match these filters.' : 'No events yet.'} emptyIcon="calendar" onRetry={() => void events.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap" role="region" aria-label="Events" tabIndex={0}>
            <table>
              <thead><tr>
                <SortableHeader label="Event" active={sort.key === 'name'} direction={sort.direction} onSort={() => changeSort('name')} />
                <SortableHeader label="When" active={sort.key === 'startsAt'} direction={sort.direction} onSort={() => changeSort('startsAt')} />
                <SortableHeader label="Attendees" active={sort.key === 'attendeeCount'} direction={sort.direction} onSort={() => changeSort('attendeeCount')} />
                <th>Live mode</th>
                <SortableHeader label="Status" active={sort.key === 'status'} direction={sort.direction} onSort={() => changeSort('status')} />
                <th><span className="sr-only">Actions</span></th>
              </tr></thead>
              <tbody>
                {pageRows.map((e) => {
                  const editable = e.status !== 'CANCELLED' && e.status !== 'COMPLETED';
                  const pending = transition.isPending && transition.variables?.e.eventId === e.eventId;
                  const zone = eventTimeZone(e.venueId, venues.data);
                  return (
                    <tr key={e.eventId}>
                      <td><Link className="record-link" to={communityUrl(community.communityId, `events/${encodeURIComponent(e.eventId)}`)}><strong>{e.name}</strong></Link><span className="sub">{e.venue ?? 'Venue to be confirmed'}</span></td>
                      <td>{fmtDate(e.startsAt, zone)}<span className="sub">Ends {fmtDate(e.endsAt, zone)} · {zone}</span></td>
                      <td>{e.attendeeCount}{e.liveCount > 0 && <span className="sub"><span className="live-dot" />{e.liveCount} live</span>}</td>
                      <td>{e.liveModeEnabled ? 'Enabled' : 'Off'}</td>
                      <td><Badge value={e.status} /></td>
                      <td>
                        <div className="row-actions">
                          {hasPermission('EVENT_MANAGE') && editable && <ActionMenu label={`Actions for ${e.name}`}>
                            {editable && <button className="btn btn-sm" onClick={() => setEditing(e)}><Icon name="edit" /> Edit</button>}
                            {e.status === 'DRAFT' && <button className="btn btn-sm" disabled={pending || (hasPermission('VENUE_READ') && !!e.venueId && venues.isPending)} onClick={() => void publish(e)}><Icon name="send" /> Publish event</button>}
                            {editable && <button className="btn btn-sm btn-danger" disabled={pending} onClick={() => void cancel(e)}><Icon name="ban" /> {pending ? 'Updating…' : 'Cancel'}</button>}
                          </ActionMenu>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...pager} />
      </section>
      {hasPermission('EVENT_MANAGE') && (creating || editing) && <EventForm event={editing} onClose={closeForm} onSaved={refresh} />}
    </>
  );
}
function EventForm({ event, onClose, onSaved }: { event: AdminEvent | null; onClose: () => void; onSaved: () => void }) {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const canReadVenues = hasPermission('VENUE_READ');
  const toast = useToast();
  const confirm = useConfirm();
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId), enabled: canReadVenues });
  const [defaultDate] = useState(() => new Date(Date.now() + 7 * 86_400_000).toISOString());
  const [addedVenue, setAddedVenue] = useState<{ venueId: string; timezoneId: string } | null>(null);
  const [form, setForm] = useState(() => ({
    name: event?.name ?? '',
    description: event?.description ?? '',
    startsAt: null as string | null,
    endsAt: null as string | null,
    venueId: event?.venueId ?? '',
    liveModeEnabled: event?.liveModeEnabled ?? true,
  }));
  const [error, setError] = useState<string | null>(null);
  const [addingVenue, setAddingVenue] = useState(false);
  const createRequest = useRef({ fingerprint: '', key: crypto.randomUUID() });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const zone = eventTimeZone(form.venueId, addedVenue ? [addedVenue, ...(venues.data ?? [])] : venues.data);
  const awaitingZone = canReadVenues && !!form.venueId && venues.isPending && addedVenue?.venueId !== form.venueId;
  const defaultDay = eventTimeInput(defaultDate, zone).slice(0, 10);
  const startsInput = form.startsAt ?? (event ? eventTimeInput(event.startsAt, zone) : `${defaultDay}T09:00`);
  const endsInput = form.endsAt ?? (event ? eventTimeInput(event.endsAt, zone) : `${defaultDay}T17:00`);

  const save = useMutation({
    mutationFn: ({ input, publish }: { input: EventInput; publish: boolean }) => {
      if (event) return updateEvent(community.communityId, event.eventId, input, event.etag);
      const fingerprint = JSON.stringify({ input, publish });
      if (createRequest.current.fingerprint !== fingerprint) createRequest.current = { fingerprint, key: crypto.randomUUID() };
      return createEvent(community.communityId, input, publish, createRequest.current.key);
    },
    onSuccess: (saved, { publish }) => {
      toast('success', event ? `${saved.name} updated` : `${saved.name} ${publish ? 'published' : 'saved as draft'}`);
      onSaved();
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = async (e: FormEvent, publish = false) => {
    e.preventDefault();
    if (save.isPending || awaitingZone) return;
    setError(null);
    if (!form.name.trim()) { setError('Event name is required.'); return; }
    const startsAt = eventTimeInstant(startsInput, zone, event?.startsAt);
    const endsAt = eventTimeInstant(endsInput, zone, event?.endsAt);
    if (!startsAt || !endsAt) {
      setError(`Enter a valid start and end time in ${zone}. If the clocks change that day, choose a time outside the skipped or repeated hour.`);
      return;
    }
    if (endsAt <= startsAt) { setError('End time must be after the start time.'); return; }
    if (publish && !await confirm({
      title: `Publish ${form.name.trim()}?`,
      message: `${fmtDate(startsAt.toISOString(), zone)} to ${fmtDate(endsAt.toISOString(), zone)} (${zone}). Members will be able to see the event and register in the app.`,
      confirmLabel: 'Publish event',
    })) return;
    save.mutate({
      publish,
      input: {
        name: form.name.trim(), description: form.description.trim() || null,
        startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
        venueId: form.venueId || null, liveModeEnabled: form.liveModeEnabled,
      },
    }, { onSuccess: onClose });
  };

  return (
    <Modal title={event ? 'Edit event' : 'New event'} onClose={onClose} wide>
      <form className="form" onSubmit={(e) => void submit(e)} noValidate>
        <label className="full">Event name
          <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={250} required autoFocus placeholder="e.g. Pune Founders Mixer" />
        </label>
        <label className="full">Description <span className="hint">Optional, up to 2000 characters</span>
          <textarea value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} />
        </label>
        <p id="event-time-zone" className="full muted form-note">{awaitingZone ? 'Loading the venue time zone…' : `Times shown in ${zone}. ${form.venueId && !venues.data?.some((venue) => venue.venueId === form.venueId) && addedVenue?.venueId !== form.venueId ? 'Venue time zone unavailable. Confirm the UTC times before saving.' : 'If you change the venue, check the times before saving.'}`}</p>
        <label>Start time
          <input aria-describedby="event-time-zone" type="datetime-local" value={startsInput} disabled={awaitingZone} onChange={(e) => set('startsAt', e.target.value)} required />
        </label>
        <label>End time
          <input aria-describedby="event-time-zone" type="datetime-local" value={endsInput} disabled={awaitingZone} onChange={(e) => set('endsAt', e.target.value)} required />
        </label>
        {canReadVenues && <label className="full">Venue {hasPermission('VENUE_MANAGE') && <span className="hint">Missing one? <button type="button" className="link-btn" style={{ padding: 0 }} onClick={() => setAddingVenue(true)}>Add a venue</button></span>}
          <select value={form.venueId} onChange={(e) => set('venueId', e.target.value)}>
            <option value="">Venue to be confirmed</option>
            {form.venueId && !venues.data?.some((v) => v.venueId === form.venueId && v.status === 'ACTIVE') &&
              <option value={form.venueId}>{event?.venue ?? form.venueId}</option>}
            {(venues.data ?? []).filter((v) => v.status === 'ACTIVE').map((v) => (
              <option key={v.venueId} value={v.venueId}>{v.name}{v.city ? `, ${v.city}` : ''}</option>
            ))}
          </select>
        </label>}
        <label className="full check">
          <input type="checkbox" checked={form.liveModeEnabled} onChange={(e) => set('liveModeEnabled', e.target.checked)} />
          Let members go live and find matches at this event
        </label>
        {error && <p className="form-error full" role="alert">{error}</p>}
        <div className="dialog-actions full">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          {event ? (
            <button type="submit" className="btn btn-primary" disabled={save.isPending || awaitingZone}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
          ) : <>
            <button type="submit" className="btn" disabled={save.isPending || awaitingZone}>Save draft</button>
            <button type="button" className="btn btn-primary" disabled={save.isPending || awaitingZone} onClick={(e) => void submit(e, true)}><Icon name="send" /> Review and publish</button>
          </>}
        </div>
      </form>
      {addingVenue && canReadVenues && hasPermission('VENUE_MANAGE') && <VenueForm onClose={() => setAddingVenue(false)} onCreated={(v) => { setAddedVenue(v); set('venueId', v.venueId); }} />}
    </Modal>
  );
}
