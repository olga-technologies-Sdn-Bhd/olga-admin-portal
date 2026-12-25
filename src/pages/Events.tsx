import { useId, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { createEvent, getEvent, getVenueOverlap, getVenuePackages, getVenues, pageEvents, publishEvent, updateEvent } from '../api/admin';
import { DraftRecovery, isVersionConflict } from '../components/DraftRecovery';
import { EventCancellationDialog } from '../components/EventCancellationDialog';
import { communityUrl, useAdminContext, useCommunity } from '../admin/adminContextState';
import type { AdminEvent, EventInput } from '../api/types';
import { LoadMoreRecords } from '../components/Pagination';
import { useConfirm, useToast } from '../components/feedback';
import { Icon } from '../components/icons';
import { VenueForm } from './Venues';
import { ActionMenu, Badge, FilterSummary, ListCount, Modal, PageHeader, QueryState, SortableHeader, errorMessage, fmtDate } from '../components/ui';
import { eventTimeInput, eventTimeInstant, eventTimeZone } from '../components/eventTime';
import { effectiveEventStatus, useEventStatusNow } from '../components/eventStatus';

const eventTabs = [['UPCOMING', 'Upcoming'], ['LIVE', 'Live'], ['DRAFT', 'Drafts'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled'], ['', 'All']] as const;
type EventView = typeof eventTabs[number][0];
type EventSort = { key: 'name' | 'startsAt' | 'attendeeCount' | 'status'; direction: 'asc' | 'desc' };

export function Events() {
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const view = params.get('view');
  const status: EventView = view === 'ALL' ? '' : eventTabs.find(([value]) => value === view)?.[0] ?? 'UPCOMING';
  const [cancelling, setCancelling] = useState<AdminEvent | null>(null);
  const [sort, setSort] = useState<EventSort | null>(null);
  const editingId = params.get('edit');
  const duplicateId = editingId ? null : params.get('duplicate');
  const detailId = editingId || duplicateId;
  const creating = !detailId && params.get('new') === '1';
  const events = useInfiniteQuery({
    queryKey: ['events', community.communityId, 'page', status, search.trim()],
    queryFn: ({ pageParam }) => pageEvents(community.communityId, status, search.trim(), pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: status === 'UPCOMING' || status === 'LIVE' ? 30_000 : false,
  });
  const editQuery = useQuery({
    queryKey: ['events', community.communityId, 'record', detailId],
    queryFn: () => getEvent(community.communityId, detailId ?? ''),
    enabled: Boolean(detailId) && hasPermission('EVENT_MANAGE'),
  });
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId), enabled: hasPermission('VENUE_READ') });
  const loadedEvents = events.data?.pages.flatMap((page) => page.items) ?? [];
  const requestedEvent = editQuery.data;
  const now = useEventStatusNow(requestedEvent ? [...loadedEvents, requestedEvent] : loadedEvents);
  const editStatus = requestedEvent && effectiveEventStatus(requestedEvent, now);
  const editing = editingId && requestedEvent && editStatus !== 'CANCELLED' && editStatus !== 'COMPLETED' ? requestedEvent : null;
  const duplicate = duplicateId && requestedEvent && (editStatus === 'CANCELLED' || editStatus === 'COMPLETED') ? requestedEvent : null;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['events', community.communityId] });
    void qc.invalidateQueries({ queryKey: ['live-sessions', community.communityId] });
    void qc.invalidateQueries({ queryKey: ['stats', community.communityId] });
    void qc.invalidateQueries({ queryKey: ['audit-events', community.communityId] });
  };
  const transitionRequest = useRef({ fingerprint: '', key: '' });
  const transition = useMutation({
    mutationFn: (e: AdminEvent) => {
      const fingerprint = JSON.stringify([community.communityId, e.eventId, e.etag]);
      if (transitionRequest.current.fingerprint !== fingerprint) transitionRequest.current = { fingerprint, key: crypto.randomUUID() };
      return publishEvent(community.communityId, e.eventId, e.etag, transitionRequest.current.key);
    },
    onSuccess: (_, e) => { toast('success', `${e.name} published`); refresh(); },
    onError: (err) => toast('error', `Update failed: ${errorMessage(err)}`),
  });

  const q = search.trim().toLowerCase();
  const rows = loadedEvents.filter((e) => {
    const effective = effectiveEventStatus(e, now);
    const matches = !status || (status === 'UPCOMING' ? (effective === 'PUBLISHED' || effective === 'ACTIVE') && Date.parse(e.startsAt) > now
      : status === 'LIVE' ? (effective === 'PUBLISHED' || effective === 'ACTIVE') && Date.parse(e.startsAt) <= now && Date.parse(e.endsAt) > now
      : effective === status);
    return matches && (!q || e.name.toLowerCase().includes(q) || (e.venue ?? '').toLowerCase().includes(q));
  });
  if (!sort) rows.sort((a, b) => {
    const timestamp = (e: AdminEvent) => Date.parse(status === 'COMPLETED' ? e.endsAt : status === 'CANCELLED' ? e.updatedAt : status === 'DRAFT' ? e.createdAt : e.startsAt);
    return status === 'UPCOMING' ? timestamp(a) - timestamp(b) : timestamp(b) - timestamp(a);
  });
  if (sort) rows.sort((a, b) => {
      const left = sort.key === 'startsAt' ? Date.parse(a.startsAt) : sort.key === 'status' ? effectiveEventStatus(a, now) : a[sort.key];
      const right = sort.key === 'startsAt' ? Date.parse(b.startsAt) : sort.key === 'status' ? effectiveEventStatus(b, now) : b[sort.key];
      const result = typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right));
      return sort.direction === 'asc' ? result : -result;
    });
  const changeSort = (key: EventSort['key']) => setSort((current) => ({ key, direction: current?.key === key && current.direction === 'asc' ? 'desc' : 'asc' }));
  const activeSort: EventSort = sort ?? { key: 'startsAt', direction: status === 'UPCOMING' ? 'asc' : 'desc' };
  const scheduleSorted = sort !== null || status === 'UPCOMING' || status === 'LIVE' || status === '';

  const publish = async (e: AdminEvent) => {
    const zone = eventTimeZone(e.venueId, venues.data);
    const overlap = e.venueId && hasPermission('VENUE_READ')
      ? await getVenueOverlap(community.communityId, e.venueId, e.startsAt, e.endsAt, e.eventId).catch(() => null)
      : null;
    const warning = overlap?.hasOverlap ? ' Another event overlaps this time at the selected venue. You can still publish.' : '';
    const ok = await confirm({ title: `Publish ${e.name}?`, message: `${fmtDate(e.startsAt, zone)} to ${fmtDate(e.endsAt, zone)} (${zone}). Members will be able to see the event and register in the app.${warning}`, confirmLabel: 'Publish event' });
    if (ok) transition.mutate(e);
  };
  const selectView = (value: EventView) => {
    setSort(null);
    setParams({ view: value || 'ALL' }, { replace: true });
  };
  const closeForm = () => setParams({ view: status || 'ALL' }, { replace: true });
  const savedEvent = (saved: AdminEvent) => {
    refresh();
    if (editing) { closeForm(); return; }
    setSearch('');
    selectView(saved.status === 'DRAFT' ? 'DRAFT' : Date.parse(saved.startsAt) <= Date.now() ? 'LIVE' : 'UPCOMING');
  };

  return (
    <>
      <PageHeader title="Events"
        actions={hasPermission('EVENT_MANAGE') && <button className="btn btn-primary" onClick={() => setParams({ view: status || 'ALL', new: '1' })}><Icon name="plus" /> New event</button>} />
      <section className="card">
        <div className="toolbar">
          <input type="search" aria-label="Search events" placeholder="Search by name or venue" value={search} onChange={(e) => { setSearch(e.target.value); }} />
          <div className="tabs" role="group" aria-label="Event lifecycle">
            {eventTabs.map(([value, label]) => <button key={label} aria-pressed={status === value} onClick={() => selectView(value)}>{label}</button>)}
          </div>
          <ListCount count={events.data ? rows.length : undefined} singular="event" />
        </div>
        <FilterSummary labels={[q && `Search: ${search.trim()}`, status && `Status: ${eventTabs.find(([value]) => value === status)?.[1]}`].filter(Boolean) as string[]}
          onClear={() => { setSearch(''); selectView(''); }} />
        <QueryState isLoading={events.isLoading} error={events.error} empty={events.isSuccess && rows.length === 0}
          emptyText={q || status ? 'No events match these filters.' : 'No events yet.'} emptyIcon="calendar" onRetry={() => void events.refetch()} />
        {rows.length > 0 && (
          <div className="table-wrap events-table-wrap" role="region" aria-label="Events" tabIndex={0}>
            <table className="events-table">
              <thead><tr>
                <SortableHeader label="Event" active={activeSort.key === 'name'} direction={activeSort.direction} onSort={() => changeSort('name')} />
                <SortableHeader label="When" active={scheduleSorted && activeSort.key === 'startsAt'} direction={activeSort.direction} onSort={() => changeSort('startsAt')} />
                <SortableHeader label="Participation" active={activeSort.key === 'attendeeCount'} direction={activeSort.direction} onSort={() => changeSort('attendeeCount')} />
                <SortableHeader label="Status" active={activeSort.key === 'status'} direction={activeSort.direction} onSort={() => changeSort('status')} />
                <th scope="col" className="actions-column">Actions</th>
              </tr></thead>
              <tbody>
                {rows.map((e) => {
                  const displayedStatus = effectiveEventStatus(e, now);
                  const editable = displayedStatus !== 'CANCELLED' && displayedStatus !== 'COMPLETED';
                  const pending = transition.isPending && transition.variables?.eventId === e.eventId;
                  const zone = eventTimeZone(e.venueId, venues.data);
                  return (
                    <tr key={e.eventId}>
                      <td><Link className="record-link" to={`${communityUrl(community.communityId, `events/${encodeURIComponent(e.eventId)}`)}?view=${status || 'ALL'}`}><strong>{e.name}</strong></Link><span className="sub">{e.venue ?? 'Venue to be confirmed'}{e.origin === 'MEMBER' ? ` · Member hosted${e.hostMemberId ? ` by ${e.hostMemberId}` : ''}` : ''}</span></td>
                      <td>{fmtDate(e.startsAt, zone)}<span className="sub">Ends {fmtDate(e.endsAt, zone)} · {zone}</span>
                        {displayedStatus === 'CANCELLED' && <span className="sub">Cancelled {fmtDate(e.updatedAt, zone)}</span>}
                        {displayedStatus === 'DRAFT' && <span className="sub">Created {fmtDate(e.createdAt, zone)}</span>}
                      </td>
                      <td>{e.attendeeCount} registered<span className="sub">{!editable ? (displayedStatus === 'CANCELLED' ? 'Cancelled' : 'Event ended') : e.liveCount > 0 ? <><span className="live-dot" />{e.liveCount} live now</> : e.liveModeEnabled ? 'Go Live enabled' : 'Go Live off'}</span></td>
                      <td><Badge value={displayedStatus} toneOverride={displayedStatus === 'COMPLETED' ? 'ok' : undefined} /></td>
                      <td>
                        <div className="row-actions">
                          {hasPermission('EVENT_MANAGE') && editable && <ActionMenu label={`Actions for ${e.name}`}>
                            {editable && <button className="btn btn-sm" onClick={() => setParams({ view: status || 'ALL', edit: e.eventId })}><Icon name="edit" /> Edit dates &amp; details</button>}
                            {e.status === 'DRAFT' && <button className="btn btn-sm" disabled={pending || (hasPermission('VENUE_READ') && !!e.venueId && venues.isPending)} onClick={() => void publish(e)}><Icon name="send" /> Publish event</button>}
                            <button className="btn btn-sm btn-danger" disabled={pending} onClick={() => setCancelling(e)}><Icon name="ban" /> Cancel event</button>
                          </ActionMenu>}
                          {hasPermission('EVENT_MANAGE') && !editable && <button className="btn btn-sm" onClick={() => setParams({ view: status || 'ALL', duplicate: e.eventId })}>Duplicate</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {events.hasNextPage && <LoadMoreRecords pending={events.isFetching} load={() => void events.fetchNextPage()} />}
      </section>
      {hasPermission('EVENT_MANAGE') && (creating || editing || duplicate) && <EventForm key={editing?.eventId ?? duplicate?.eventId ?? 'new'} event={editing || null} duplicate={duplicate || null} onClose={closeForm} onSaved={savedEvent} />}
      {hasPermission('EVENT_MANAGE') && cancelling && <EventCancellationDialog event={cancelling} onClose={() => setCancelling(null)} />}
      {hasPermission('EVENT_MANAGE') && detailId && !editing && !duplicate && (editQuery.isSuccess || editQuery.isError) && <Modal title={duplicateId ? "Event unavailable for duplication" : "Event unavailable for editing"} onClose={closeForm}>
        <p>{editQuery.error ? errorMessage(editQuery.error) : duplicateId ? 'Only completed or cancelled events can be duplicated here.' : 'Completed and cancelled events can be viewed in event history.'}</p>
        <div className="dialog-actions"><button type="button" className="btn" onClick={closeForm}>Back to events</button></div>
      </Modal>}
    </>
  );
}
function eventDraft(event: AdminEvent, zone: string) {
  return {
    name: event.name, description: event.description ?? '',
    startsAt: eventTimeInput(event.startsAt, zone), endsAt: eventTimeInput(event.endsAt, zone),
    venueId: event.venueId ?? '', liveModeEnabled: event.liveModeEnabled, hostMemberId: event.hostMemberId ?? '',
    capacity: event.capacity?.toString() ?? '', minAttendees: event.minAttendees?.toString() ?? '',
    theme: event.theme ?? '', venuePackageId: event.venuePackageId ?? '', customVenueText: event.customVenueText ?? '',
  };
}
function EventForm({ event: initialEvent, duplicate, onClose, onSaved }: { event: AdminEvent | null; duplicate: AdminEvent | null; onClose: () => void; onSaved: (saved: AdminEvent) => void }) {
  // Keep the ETag paired with the values the operator opened, even if the list refetches.
  const [event, setEvent] = useState(initialEvent);
  const [conflict, setConflict] = useState(false);
  const source = event ?? duplicate;
  const community = useCommunity();
  const { hasPermission } = useAdminContext();
  const canReadVenues = hasPermission('VENUE_READ');
  const toast = useToast();
  const confirm = useConfirm();
  const venues = useQuery({ queryKey: ['venues', community.communityId], queryFn: () => getVenues(community.communityId), enabled: canReadVenues });
  const [defaultDate] = useState(() => new Date(Date.now() + 7 * 86_400_000).toISOString());
  const [addedVenue, setAddedVenue] = useState<{ venueId: string; timezoneId: string } | null>(null);
  const [form, setForm] = useState(() => ({
    name: source?.name ?? '',
    description: source?.description ?? '',
    startsAt: null as string | null,
    endsAt: null as string | null,
    venueId: event?.venueId ?? '',
    liveModeEnabled: source?.liveModeEnabled ?? true,
    hostMemberId: event?.hostMemberId ?? '',
    capacity: source?.capacity?.toString() ?? '',
    minAttendees: source?.minAttendees?.toString() ?? '',
    theme: source?.theme ?? '',
    venuePackageId: event?.venuePackageId ?? '',
    customVenueText: source?.customVenueText ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  const [addingVenue, setAddingVenue] = useState(false);
  const formId = useId();
  const createRequest = useRef({ fingerprint: '', key: crypto.randomUUID() });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const zone = eventTimeZone(form.venueId, addedVenue ? [addedVenue, ...(venues.data ?? [])] : venues.data);
  const packages = useQuery({ queryKey: ['venue-packages', community.communityId, form.venueId], queryFn: () => getVenuePackages(community.communityId, form.venueId), enabled: canReadVenues && !!form.venueId });
  const awaitingZone = canReadVenues && !!form.venueId && venues.isPending && addedVenue?.venueId !== form.venueId;
  const defaultDay = eventTimeInput(defaultDate, zone).slice(0, 10);
  const startsInput = form.startsAt ?? (event ? eventTimeInput(event.startsAt, zone) : `${defaultDay}T09:00`);
  const endsInput = form.endsAt ?? (event ? eventTimeInput(event.endsAt, zone) : `${defaultDay}T17:00`);

  const overlapStart = eventTimeInstant(startsInput, zone, event?.startsAt);
  const overlapEnd = eventTimeInstant(endsInput, zone, event?.endsAt);
  const overlap = useQuery({
    queryKey: ['venue-overlap', community.communityId, form.venueId, overlapStart?.toISOString(), overlapEnd?.toISOString(), event?.eventId],
    queryFn: () => getVenueOverlap(community.communityId, form.venueId, overlapStart!.toISOString(), overlapEnd!.toISOString(), event?.eventId),
    enabled: canReadVenues && !awaitingZone && !!form.venueId && !!overlapStart && !!overlapEnd && overlapEnd > overlapStart,
  });

  const save = useMutation({
    mutationFn: ({ input, publish }: { input: EventInput; publish: boolean }) => {
      const fingerprint = JSON.stringify({ input, publish, version: event?.etag });
      if (createRequest.current.fingerprint !== fingerprint) createRequest.current = { fingerprint, key: crypto.randomUUID() };
      if (event) return updateEvent(community.communityId, event.eventId, input, event.etag, createRequest.current.key);
      return createEvent(community.communityId, input, publish, createRequest.current.key);
    },
    onSuccess: (saved, { publish }) => {
      toast('success', event ? `${saved.name} updated` : `${saved.name} ${publish ? 'published' : 'saved as draft'}`);
      onSaved(saved);
    },
    onError: (e) => { setError(errorMessage(e)); setConflict(Boolean(event) && isVersionConflict(e)); },
  });

  const submit = async (e: FormEvent, publish = false) => {
    e.preventDefault();
    if (save.isPending || awaitingZone || conflict) return;
    setError(null);
    if (!form.name.trim()) { setError('Event name is required.'); return; }
    const capacity = form.capacity ? Number(form.capacity) : null;
    const minimum = form.minAttendees ? Number(form.minAttendees) : null;
    const validLimit = (value: number) => Number.isInteger(value) && value >= 1 && value <= 32767;
    if ((capacity !== null && !validLimit(capacity)) || (minimum !== null && (!validLimit(minimum) || capacity === null || minimum > capacity))) {
      setError('Enter a valid capacity and a minimum no higher than capacity.');
      return;
    }
    const selectedPackage = packages.data?.find((value) => value.venuePackageId === form.venuePackageId);
    const packageUnchanged = form.venuePackageId === event?.venuePackageId && capacity === event?.capacity;
    if (selectedPackage && !packageUnchanged && (capacity === null || capacity < selectedPackage.minGuests || capacity > selectedPackage.maxGuests)) {
      setError(`Capacity must be between ${selectedPackage.minGuests} and ${selectedPackage.maxGuests} for this package.`);
      return;
    }
    const startsAt = eventTimeInstant(startsInput, zone, event?.startsAt);
    const endsAt = eventTimeInstant(endsInput, zone, event?.endsAt);
    if (!startsAt || !endsAt) {
      setError(`Enter a valid start and end time in ${zone}. If the clocks change that day, choose a time outside the skipped or repeated hour.`);
      return;
    }
    if (endsAt <= startsAt) { setError('End time must be after the start time.'); return; }
    if (event && event.attendeeCount > 0) {
      const scheduleChanged = startsAt.getTime() !== Date.parse(event.startsAt) || endsAt.getTime() !== Date.parse(event.endsAt);
      const placeChanged = (form.venueId || null) !== event.venueId;
      if (scheduleChanged || placeChanged) {
        const count = event.attendeeCount;
        const impact = count === 1 ? '1 attendee is registered' : `${count} attendees are registered`;
        if (!await confirm({
          title: 'Change details for a booked event?',
          message: `${impact}. Review the new schedule and venue before you save. Core will queue an in-app notice for registered attendees.`,
          confirmLabel: 'Save changes',
        })) return;
      }
    }
    if (event?.liveModeEnabled && !form.liveModeEnabled && !await confirm({
      title: 'Turn off Event Live?',
      message: 'This ends all current live sessions for this event. Members will need to go live again if you turn it back on.',
      confirmLabel: 'Turn off Event Live',
    })) return;
    const overlapWarning = publish && form.venueId && canReadVenues
      ? await getVenueOverlap(community.communityId, form.venueId, startsAt.toISOString(), endsAt.toISOString(), event?.eventId).catch(() => null)
      : null;
    const warning = overlapWarning?.hasOverlap ? ' Another event overlaps this time at the selected venue. You can still publish.' : '';
    if (publish && !await confirm({
      title: `Publish ${form.name.trim()}?`,
      message: `${fmtDate(startsAt.toISOString(), zone)} to ${fmtDate(endsAt.toISOString(), zone)} (${zone}). Members will be able to see the event and register in the app.${warning}`,
      confirmLabel: 'Publish event',
    })) return;
    if (event && effectiveEventStatus(event, Date.now()) === 'COMPLETED') {
      setError('The event has ended. Its details are available in event history.');
      return;
    }
    save.mutate({
      publish,
      input: {
        name: form.name.trim(), description: form.description.trim() || null,
        startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
        venueId: form.venueId || null, liveModeEnabled: form.liveModeEnabled,
        ...(!event ? { hostMemberId: form.hostMemberId.trim() || null } : {}),
        capacity,
        minAttendees: minimum,
        theme: form.theme.trim() || null,
        venuePackageId: form.venuePackageId || null,
        customVenueText: form.customVenueText.trim() || null,
      },
    });
  };

  return (
    <Modal title={event ? 'Edit event' : duplicate ? 'Duplicate event' : 'New event'} onClose={onClose} closeDisabled={save.isPending} wide actions={<>
      {error && !conflict && <p className="form-error" role="alert">{error}</p>}
      {conflict && event && <DraftRecovery
        baseline={eventDraft(event, eventTimeZone(event.venueId, venues.data))}
        draft={{ ...form, startsAt: startsInput, endsAt: endsInput }}
        load={async () => { const latest = await getEvent(community.communityId, event.eventId); return { record: latest, values: eventDraft(latest, eventTimeZone(latest.venueId, venues.data)) }; }}
        onApply={(latest, values) => { setEvent(latest); setForm(values); setConflict(false); setError(null); }} />}
      <button type="button" className="btn" disabled={save.isPending} onClick={onClose}>Cancel</button>
      {event ? (
        <button type="submit" form={formId} className="btn btn-primary" disabled={save.isPending || awaitingZone || conflict}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
      ) : <>
        <button type="submit" form={formId} className="btn" disabled={save.isPending || awaitingZone || conflict}>{save.isPending && !save.variables?.publish ? 'Saving draft…' : 'Save draft'}</button>
        <button type="button" className="btn btn-primary" disabled={save.isPending || awaitingZone || conflict} onClick={(e) => void submit(e, true)}><Icon name="send" /> {save.isPending && save.variables?.publish ? 'Publishing…' : 'Review and publish'}</button>
      </>}
    </>}>
      <form id={formId} onSubmit={(e) => void submit(e)} noValidate>
        <fieldset className="form" disabled={save.isPending || conflict}>
        <label className="full">Event name
          <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={250} required autoFocus placeholder="e.g. Pune Founders Mixer" />
        </label>
        {duplicate && <p className="full form-note">Choose a new schedule, venue and package for this event. Registrations and host assignments are excluded from the copy.</p>}
        <label className="full">Description <span className="hint">Optional, up to 2000 characters</span>
          <textarea value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={2000} />
        </label>
        {!event && <label>Host member ID <span className="hint">Optional for admin events</span>
          <input value={form.hostMemberId} onChange={(e) => set('hostMemberId', e.target.value)} maxLength={64} />
        </label>}
        <label>Theme<input value={form.theme} onChange={(e) => set('theme', e.target.value)} maxLength={120} /></label>
        <label>Capacity<input type="number" min="1" max="32767" value={form.capacity} onChange={(e) => set('capacity', e.target.value)} /></label>
        <label>Minimum attendees<input type="number" min="1" max={form.capacity || 32767} value={form.minAttendees} onChange={(e) => set('minAttendees', e.target.value)} /></label>
        <p id="event-time-zone" className="full muted form-note">{awaitingZone ? 'Loading the venue’s time zone…' : `Times shown in ${zone}. ${form.venueId && !venues.data?.some((venue) => venue.venueId === form.venueId) && addedVenue?.venueId !== form.venueId ? 'Venue time zone unavailable. Confirm the UTC times before saving.' : 'If you change the venue, check the times before saving.'}`}</p>
        <label>Start time
          <input aria-describedby="event-time-zone" type="datetime-local" value={startsInput} disabled={awaitingZone} onChange={(e) => set('startsAt', e.target.value)} required />
        </label>
        <label>End time
          <input aria-describedby="event-time-zone" type="datetime-local" value={endsInput} disabled={awaitingZone} onChange={(e) => set('endsAt', e.target.value)} required />
        </label>
        {canReadVenues && <label className="full">Venue {hasPermission('VENUE_MANAGE') && <span className="hint">Missing one? <button type="button" className="link-btn" style={{ padding: 0 }} onClick={() => setAddingVenue(true)}>Add a venue</button></span>}
          <select value={form.venueId} onChange={(e) => { set('venueId', e.target.value); set('venuePackageId', ''); }}>
            <option value="">Venue to be confirmed</option>
            {form.venueId && !venues.data?.some((v) => v.venueId === form.venueId && v.status === 'ACTIVE' && v.availableForBooking !== false) &&
              <option value={form.venueId}>{event?.venue ?? form.venueId}</option>}
            {(venues.data ?? []).filter((v) => v.status === 'ACTIVE' && v.availableForBooking !== false).map((v) => (
              <option key={v.venueId} value={v.venueId}>{[v.name, v.details?.locality, v.city].filter(Boolean).join(', ')}</option>
            ))}
          </select>
        </label>}
        {overlap.data?.hasOverlap && <p className="full form-note venue-overlap-warning" role="status">Another event overlaps this time at the selected venue. You can still schedule your event.</p>}
        {canReadVenues && !!form.venueId && <label className="full">Venue package
          <select value={form.venuePackageId} onChange={(e) => { const id = e.target.value; const selected = packages.data?.find((p) => p.venuePackageId === id); setForm((value) => ({ ...value, venuePackageId: id, capacity: selected && !value.capacity ? selected.maxGuests.toString() : value.capacity })); }}>
            <option value="">No package</option>
            {form.venuePackageId && !packages.data?.some((p) => p.venuePackageId === form.venuePackageId && p.status === 'ACTIVE') &&
              <option value={form.venuePackageId}>{event?.venuePackage ?? form.venuePackageId}</option>}
            {(packages.data ?? []).filter((p) => p.status === 'ACTIVE').map((p) => <option key={p.venuePackageId} value={p.venuePackageId}>{p.name} · {p.currency} {(p.priceMinor / 100).toFixed(2)} · {p.minGuests}–{p.maxGuests} guests</option>)}
          </select>
        </label>}
        <label className="full">Custom venue details <span className="hint">Used when arrangements are not covered by a package</span>
          <textarea value={form.customVenueText} onChange={(e) => set('customVenueText', e.target.value)} maxLength={300} />
        </label>
        <label className="full check">
          <input type="checkbox" checked={form.liveModeEnabled} onChange={(e) => set('liveModeEnabled', e.target.checked)} />
          Let members Go Live and find matches at this event
        </label>
        </fieldset>
      </form>
      {addingVenue && canReadVenues && hasPermission('VENUE_MANAGE') && <VenueForm onClose={() => setAddingVenue(false)} onCreated={(v) => { setAddedVenue(v); setForm((value) => ({ ...value, venueId: v.venueId, venuePackageId: '' })); }} />}
    </Modal>
  );
}
