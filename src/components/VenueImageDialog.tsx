import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getVenueImage, getVenueImageStatus, removeVenueImage, uploadVenueImage } from '../api/admin';
import { ApiError } from '../api/client';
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
    onSuccess: async (value) => {
      await queryClient.cancelQueries({ queryKey: statusKey });
      queryClient.setQueryData(statusKey, value);
      void queryClient.invalidateQueries({ queryKey: ['venues', communityId] });
      void queryClient.invalidateQueries({ queryKey: ['audit-events', communityId] });
      setFile(null);
      if (input.current) input.current.value = '';
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'RESOURCE_VERSION_CONFLICT') {
        void queryClient.invalidateQueries({ queryKey: statusKey });
      }
    },
  });
  const info = status.data;
  const verifying = info?.status === 'PENDING';
  const approved = info?.status === 'APPROVED' && info.hasApprovedImage;
  const complete = approved || info?.status === 'REMOVED';
  const uploading = save.isPending && Boolean(save.variables?.file);
  const canUpload = manage && !!info && !verifying;
  return <Modal title="Venue photo" subtitle={venue.name} onClose={close} closeDisabled={save.isPending} actions={<>
    {manage && info && (info.hasApprovedImage || verifying) && <button type="button" className="btn btn-danger" disabled={save.isPending} onClick={async () => {
      const cancelOnly = verifying && !info.hasApprovedImage;
      if (await confirm({ title: cancelOnly ? 'Cancel photo upload?' : 'Remove venue photo?', message: cancelOnly ? 'This stops verification of the pending upload.' : 'The approved photo will be hidden and any pending upload will be cancelled.', confirmLabel: cancelOnly ? 'Cancel upload' : 'Remove photo', cancelLabel: cancelOnly ? 'Keep upload' : 'Keep photo', danger: true }))
        save.mutate({ file: null, etag: info.etag });
    }}>{verifying && !info.hasApprovedImage ? 'Cancel upload' : 'Remove photo'}</button>}
    <button type="button" className={`btn${file && canUpload ? '' : ' btn-primary'}`} disabled={save.isPending} onClick={close}>{file && canUpload ? 'Cancel' : complete ? 'Done' : 'Close'}</button>
    {canUpload && info && (file || !approved) && <button type="button" className={`btn${file ? ' btn-primary' : ''}`} disabled={!file || save.isPending} onClick={() => {
      if (file) save.mutate({ file, etag: info.etag });
    }}>{uploading ? 'Uploading…' : 'Upload for review'}</button>}
  </>}>
    <div className="form compact-form">
      <QueryState isLoading={status.isLoading} error={status.error} onRetry={() => void status.refetch()} />
      <div role="status" aria-live="polite">
        {save.isPending ? <p className="form-note">{uploading ? 'Uploading photo…' : 'Removing photo…'}</p>
          : verifying ? <p className="form-note"><strong>Photo uploaded.</strong> Verification is in progress. You can close this window while checks continue.</p>
          : approved ? <p className="form-result"><strong>Photo approved.</strong> Verification is complete and the photo is saved.</p>
          : info?.status === 'REJECTED' ? <p className="form-note"><strong>Photo rejected.</strong>{manage && ' Choose a different image and upload again.'}</p>
          : info?.status === 'FAILED' ? <p className="form-note"><strong>Processing failed.</strong>{manage && ' Try uploading the photo again.'}</p>
          : info?.status === 'REMOVED' ? <p className="form-note"><strong>Photo removed.</strong>{manage && ' You can upload a new image.'}</p>
          : info && !info.hasApprovedImage ? <p className="muted form-note">No venue photo has been uploaded yet.</p> : null}
      </div>
      {info?.hasApprovedImage && <>
        <p className="form-note"><strong>{approved ? 'Approved photo' : 'Current approved photo'}</strong>{verifying && ' · Remains in place during verification'}</p>
        <QueryState isLoading={image.isLoading} error={image.error} onRetry={() => void image.refetch()} />
        {image.data && <img ref={preview} className="venue-photo" alt={`${venue.name} venue`} />}
      </>}
      {canUpload && <>
        <label>{info?.hasApprovedImage ? 'Choose a replacement photo' : 'Choose a photo'} <span className="hint">JPEG, PNG, or WebP. Up to 5 MB.</span>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={save.isPending}
            onChange={(event) => {
              const chosen = event.target.files?.[0] ?? null;
              const invalid = chosen && (chosen.size === 0 || chosen.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(chosen.type));
              save.reset();
              setFile(invalid ? null : chosen);
              setValidation(invalid ? 'Choose a JPEG, PNG, or WebP file up to 5 MB.' : '');
            }} />
        </label>
      </>}
      {(validation || save.error) && <p className="form-error" role="alert">{validation || errorMessage(save.error)}</p>}
    </div>
  </Modal>;
}
