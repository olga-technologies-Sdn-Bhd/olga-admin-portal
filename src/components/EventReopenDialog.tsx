import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { reopenEvent } from '../api/admin';
import type { AdminEvent } from '../api/types';
import { eventTimeInstant } from './eventTime';
import { useToast } from './feedback';
import { Modal, errorMessage } from './ui';

export function EventReopenDialog({ communityId, event, zone, close }: { communityId: string; event: AdminEvent; zone: string; close: () => void }) {
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [validation, setValidation] = useState('');
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const queryClient = useQueryClient();
  const toast = useToast();
  const reopen = useMutation({
    mutationFn: (input: { startsAt: string; endsAt: string; reason: string }) => {
      const fingerprint = JSON.stringify(input);
      const write = attempt.current?.fingerprint === fingerprint ? attempt.current : { fingerprint, key: crypto.randomUUID() };
      attempt.current = write;
      return reopenEvent(communityId, event, input, write.key);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['events', communityId, event.eventId], updated);
      void queryClient.invalidateQueries({ queryKey: ['events', communityId] });
      void queryClient.invalidateQueries({ queryKey: ['stats', communityId] });
      void queryClient.invalidateQueries({ queryKey: ['audit-events', communityId] });
      toast('success', 'Event reopened as a draft.');
      close();
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (reopen.isPending) return;
    const startsAt = eventTimeInstant(start, zone);
    const endsAt = eventTimeInstant(end, zone);
    if (!startsAt || !endsAt || startsAt.getTime() <= Date.now() || endsAt <= startsAt) {
      setValidation(`Enter a future start and a later end in ${zone}. Avoid a skipped or repeated hour.`);
      return;
    }
    setValidation('');
    if (reason.trim()) reopen.mutate({ startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), reason: reason.trim() });
  }
  return <Modal title="Reopen event as a draft" onClose={close} closeDisabled={reopen.isPending}
    subtitle={`Only events without registration or live-session history can be reopened. New times use ${zone}.`}>
    <form className="form compact-form" onSubmit={submit}>
      <label>New start<input type="datetime-local" value={start} required disabled={reopen.isPending} onChange={(e) => setStart(e.target.value)} /></label>
      <label>New end<input type="datetime-local" value={end} required disabled={reopen.isPending} onChange={(e) => setEnd(e.target.value)} /></label>
      <label>Reason for reopening<textarea value={reason} required maxLength={500} disabled={reopen.isPending} onChange={(e) => setReason(e.target.value)} /></label>
      {(validation || reopen.error) && <p className="form-error" role="alert">{validation || errorMessage(reopen.error)}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={reopen.isPending} onClick={close}>Keep closed</button>
        <button type="submit" className="btn btn-primary" disabled={reopen.isPending || !reason.trim()}>{reopen.isPending ? 'Reopening…' : 'Reopen as draft'}</button>
      </div>
    </form>
  </Modal>;
}
