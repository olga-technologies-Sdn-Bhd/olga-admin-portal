import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { endLiveSession, getEventCheckInQr, getLiveSessions, type AdminLiveSession } from '../api/admin';
import { mocksEnabled } from '../api/client';
import { useConfirm, useToast } from './feedback';
import { Modal, QueryState, errorMessage, fmtDate } from './ui';

export function EventLiveControls({ communityId, eventId, zone }: { communityId: string; eventId: string; zone: string }) {
  const [showCheckIn, setShowCheckIn] = useState(false);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const attempt = useRef<{ sessionId: string; key: string } | null>(null);
  const sessions = useQuery({
    queryKey: ['live-sessions', communityId, eventId],
    queryFn: () => getLiveSessions(communityId, eventId),
    refetchInterval: 15_000,
  });
  const end = useMutation({
    mutationFn: (row: AdminLiveSession) => {
      const value = attempt.current?.sessionId === row.sessionId ? attempt.current : { sessionId: row.sessionId, key: crypto.randomUUID() };
      attempt.current = value;
      return endLiveSession(communityId, eventId, row, value.key);
    },
    onSuccess: () => toast('success', 'Live session ended.'),
    onError: (error) => toast('error', errorMessage(error)),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['live-sessions', communityId, eventId] }),
        queryClient.invalidateQueries({ queryKey: ['attendees', communityId, eventId] }),
        queryClient.invalidateQueries({ queryKey: ['events', communityId] }),
        queryClient.invalidateQueries({ queryKey: ['audit-events', communityId] }),
      ]);
    },
  });
  return <section className="card">
    <div className="card-head">
      <h2>Live sessions</h2>
      <div className="row-actions">
        <button type="button" className="btn btn-sm" onClick={() => void sessions.refetch()} disabled={sessions.isFetching}>Refresh sessions</button>
        {!mocksEnabled() && <button type="button" className="btn btn-sm" onClick={() => setShowCheckIn(true)}>Check-in code</button>}
      </div>
    </div>
    <QueryState isLoading={sessions.isLoading} error={sessions.error} empty={sessions.isSuccess && !sessions.data.length}
      emptyText="No attendees are live right now." onRetry={() => void sessions.refetch()} />
    {!!sessions.data?.length && <div className="table-wrap" role="region" aria-label="Live sessions" tabIndex={0}>
      <table><thead><tr><th>Attendee</th><th>Live until</th><th scope="col" className="actions-column">Actions</th></tr></thead>
        <tbody>{sessions.data.map((row) => <tr key={row.sessionId}>
          <td>{row.displayName ?? row.memberId}</td><td>{fmtDate(row.activeUntil, zone)}</td>
          <td className="actions-column"><button type="button" className="btn btn-danger btn-sm" disabled={end.isPending} onClick={async () => {
            if (await confirm({ title: 'End Go Live?', message: `End the current session for ${row.displayName ?? row.memberId}.`, confirmLabel: 'End Go Live', danger: true }))
              end.mutate(row);
          }}>End Go Live</button></td>
        </tr>)}</tbody>
      </table>
    </div>}
    {showCheckIn && <CheckInCode communityId={communityId} eventId={eventId} zone={zone} close={() => setShowCheckIn(false)} />}
  </section>;
}

function CheckInCode({ communityId, eventId, zone, close }: { communityId: string; eventId: string; zone: string; close: () => void }) {
  const qr = useQuery({
    queryKey: ['check-in-qr', communityId, eventId],
    queryFn: () => getEventCheckInQr(communityId, eventId),
    gcTime: 0,
  });
  return <Modal title="Check-in code" subtitle="Share only at the venue during check-in." onClose={close} actions={<button type="button" className="btn btn-primary" onClick={close}>Done</button>}>
    <QueryState isLoading={qr.isLoading} error={qr.error} onRetry={() => void qr.refetch()} />
    {qr.data && <div className="form compact-form">
      <p className="form-note">{fmtDate(qr.data.opensAt, zone)} to {fmtDate(qr.data.closesAt, zone)} ({zone})</p>
      <img className="event-check-in-qr" src={`data:image/png;base64,${qr.data.pngBase64}`} alt="Scan this QR code in the OL-GA app to check in" />
    </div>}
  </Modal>;
}
