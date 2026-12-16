import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCommunity } from '../admin/adminContextState';
import { cancelEvent } from '../api/admin';
import type { AdminEvent } from '../api/types';
import { useToast } from './feedback';
import { Modal, errorMessage } from './ui';

export function EventCancellationDialog({ event, onClose }: { event: AdminEvent; onClose: () => void }) {
  const { communityId } = useCommunity();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const request = useRef<{ reason: string; key: string } | null>(null);
  const cancel = useMutation({
    mutationFn: (value: string) => {
      const attempt = request.current?.reason === value ? request.current : { reason: value, key: crypto.randomUUID() };
      request.current = attempt;
      return cancelEvent(communityId, event.eventId, event.etag, value, attempt.key);
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['events', communityId, event.eventId], updated);
      void queryClient.invalidateQueries({ queryKey: ['events', communityId] });
      void queryClient.invalidateQueries({ queryKey: ['stats', communityId] });
      void queryClient.invalidateQueries({ queryKey: ['audit-events', communityId] });
      toast('success', 'Event cancelled.');
      onClose();
    },
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!cancel.isPending && reason.trim()) cancel.mutate(reason.trim());
  }

  return <Modal title={`Cancel ${event.name}?`} onClose={() => { if (!cancel.isPending) onClose(); }}
    subtitle={event.attendeeCount > 0
      ? `Cancellation ends Go Live and queues in-app notices for ${event.attendeeCount} registered attendees.`
      : 'Cancellation is permanent and the event will remain in your history.'}>
    <form className="form compact-form" onSubmit={submit}>
      <label>Cancellation reason
        <span className="hint">Use a short explanation suitable for attendees. Do not include private information.</span>
        <textarea value={reason} maxLength={500} required disabled={cancel.isPending} onChange={(e) => setReason(e.target.value)} />
      </label>
      {cancel.error && <p role="alert" className="form-error">{errorMessage(cancel.error)}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn" autoFocus disabled={cancel.isPending} onClick={onClose}>Keep event</button>
        <button type="submit" className="btn btn-danger-solid" disabled={cancel.isPending || !reason.trim()}>
          {cancel.isPending ? 'Cancelling…' : 'Cancel event'}
        </button>
      </div>
    </form>
  </Modal>;
}
