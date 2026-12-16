import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getVenueImage, getVenueImageStatus, removeVenueImage, uploadVenueImage } from '../api/admin';
import type { Venue } from '../api/types';
import { useConfirm } from './feedback';
import { Modal, QueryState, errorMessage } from './ui';

export function VenueImageDialog({ communityId, venue, manage, close }: { communityId: string; venue: Venue; manage: boolean; close: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [validation, setValidation] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLImageElement>(null);
  const attempt = useRef<{ file: File | null; etag: string; key: string } | null>(null);
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const statusKey = ['venue-image-status', communityId, venue.venueId];
  const status = useQuery({
    queryKey: statusKey,
    queryFn: () => getVenueImageStatus(communityId, venue.venueId),
    refetchInterval: (query) => query.state.data?.status === 'PENDING' ? 5000 : false,
  });
  const image = useQuery({
    queryKey: ['venue-image', communityId, venue.venueId, status.data?.etag, status.data?.status],
    queryFn: () => getVenueImage(communityId, venue.venueId),
    enabled: Boolean(status.data?.hasApprovedImage),
    gcTime: 0,
  });
  useEffect(() => {
    const element = preview.current;
    if (!element || !image.data) return;
    const url = URL.createObjectURL(image.data);
    element.src = url;
    return () => { element.removeAttribute('src'); URL.revokeObjectURL(url); };
  }, [image.data]);
  const save = useMutation({
    mutationFn: ({ file, etag }: { file: File | null; etag: string }) => {
      const prior = attempt.current;
      const write = prior && prior.file === file && prior.etag === etag ? prior : { file, etag, key: crypto.randomUUID() };
      attempt.current = write;
      return file
        ? uploadVenueImage(communityId, venue.venueId, file, etag, write.key)
        : removeVenueImage(communityId, venue.venueId, etag, write.key);
    },
    onSuccess: (value) => {
      queryClient.setQueryData(statusKey, value);
      void queryClient.invalidateQueries({ queryKey: ['venues', communityId] });
      void queryClient.invalidateQueries({ queryKey: ['audit-events', communityId] });
      setFile(null);
      if (input.current) input.current.value = '';
    },
  });
  const info = status.data;
  return <Modal title="Venue photo" subtitle={venue.name} onClose={() => { if (!save.isPending) close(); }}>
    <div className="form compact-form">
      <QueryState isLoading={status.isLoading} error={status.error} onRetry={() => void status.refetch()} />
      {info?.hasApprovedImage && <>
        <QueryState isLoading={image.isLoading} error={image.error} onRetry={() => void image.refetch()} />
        {image.data && <img ref={preview} className="venue-photo" alt={`${venue.name} venue`} />}
      </>}
      {info?.status === 'PENDING' && <p role="status" className="form-note">Photo uploaded. Security checks are in progress.</p>}
      {(info?.status === 'REJECTED' || info?.status === 'FAILED') && <p role="status" className="form-note">The latest photo did not pass processing. Choose another image.</p>}
      {info && !info.hasApprovedImage && (!info.status || info.status === 'REMOVED') && <p className="muted form-note">No approved photo.</p>}
      {manage && info && <>
        <label>Upload photo <span className="hint">JPEG, PNG, or WebP. Up to 5 MB.</span>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={save.isPending}
            onChange={(event) => {
              const chosen = event.target.files?.[0] ?? null;
              const invalid = chosen && (chosen.size === 0 || chosen.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(chosen.type));
              setFile(invalid ? null : chosen);
              setValidation(invalid ? 'Choose a JPEG, PNG, or WebP file up to 5 MB.' : '');
            }} />
        </label>
        {(validation || save.error) && <p className="form-error" role="alert">{validation || errorMessage(save.error)}</p>}
        <div className="dialog-actions">
          {(info.hasApprovedImage || info.status === 'PENDING') && <button type="button" className="btn btn-danger" disabled={save.isPending} onClick={async () => {
            if (await confirm({ title: 'Remove venue photo?', message: 'The approved photo will be hidden and pending uploads will be cancelled.', confirmLabel: 'Remove photo', danger: true }))
              save.mutate({ file: null, etag: info.etag });
          }}>Remove photo</button>}
          <button type="button" className="btn btn-primary" disabled={!file || save.isPending} onClick={() => {
            if (file) save.mutate({ file, etag: info.etag });
          }}>{save.isPending ? 'Saving…' : 'Upload for review'}</button>
        </div>
      </>}
    </div>
  </Modal>;
}
