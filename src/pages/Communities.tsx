import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAdminContext } from '../admin/adminContextState';
import { DraftRecovery, isVersionConflict } from '../components/DraftRecovery';
import { getAdminContext } from '../api/admin';
import { ApiError, request } from '../api/client';
import type { AdminCommunity } from '../api/types';
import { Modal, PageHeader, errorMessage } from '../components/ui';
import { useToast } from '../components/feedback';

type CommunityInput = Pick<AdminCommunity, 'communityId' | 'name' | 'defaultLocale'>;

export function Communities() {
  const { context, hasPermission } = useAdminContext();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [defaultLocale, setDefaultLocale] = useState('en');
  const [editing, setEditing] = useState<AdminCommunity | null>(null);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const create = useMutation({
    mutationFn: ({ input, key }: { input: CommunityInput; key: string }) =>
      request<AdminCommunity>('POST', '/v1/platform-admin/communities', input, { idempotencyKey: key }),
    onSuccess: () => {
      attempt.current = null;
      setName('');
      setCommunityId('');
      setDefaultLocale('en');
      void queryClient.invalidateQueries({ queryKey: ['admin-context'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-provisioning-communities'] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const input = { name: name.trim(), communityId, defaultLocale };
    if (!input.name) return;
    const payload = JSON.stringify(input);
    const previous = attempt.current;
    const key = previous?.payload === payload ? previous.key : crypto.randomUUID();
    attempt.current = { payload, key };
    create.mutate({ input, key });
  }

  return <>
    <PageHeader title="Companies" />
    <div className="community-workspace">
      <form className="card pad form-panel" onSubmit={submit}>
        <h2>Create company</h2>
        <fieldset disabled={create.isPending} className="form compact-form">
          <label>Display name<input id="community-name" required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label>
          <div className="form-field-group">
            <label>Company ID
              <input id="community-id" required maxLength={64} pattern="[a-z0-9]+(?:(?:_|-)[a-z0-9]+)*"
                aria-describedby="community-id-help" value={communityId} onChange={(event) => setCommunityId(event.target.value)} />
            </label>
            <small id="community-id-help" className="muted">Use lowercase letters, digits, hyphens, or underscores. Example: gs_centriq.</small>
          </div>
          <label className="locale-field">Default locale
            <input id="community-locale" required maxLength={16} pattern="[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*"
              value={defaultLocale} onChange={(event) => setDefaultLocale(event.target.value)} />
          </label>
          <div className="actions"><button type="submit" className="btn btn-primary" disabled={!name.trim()}>{create.isPending ? 'Creating…' : 'Create company'}</button></div>
        </fieldset>
        {create.error && <p role="alert" className="form-error">
          {create.error instanceof ApiError && create.error.code === 'COMMUNITY_ID_ALREADY_EXISTS'
            ? 'That company ID is already in use.' : errorMessage(create.error)}
        </p>}
        {create.data && <p className="form-result" role="status">{create.data.name} was created. {hasPermission('ADMIN_PROVISION') && <Link to="/manage-admins">Grant its first admin access</Link>}</p>}
      </form>
      <section className="card">
        <div className="card-head"><h2>Active companies</h2></div>
        {context.communities.length === 0 ? <p className="muted pad">No active companies.</p> : <ul className="community-list">
          {context.communities.map((community) => <li key={community.communityId}>
            <strong>{community.name}</strong><code className="muted">{community.communityId}</code>
            {context.isPlatformAdmin && community.etag && <div><button type="button" className="btn btn-sm" onClick={() => setEditing(community)}>Edit company</button></div>}
          </li>)}
        </ul>}
      </section>
    </div>
    {editing && <CompanyEdit key={editing.communityId} company={editing} close={() => setEditing(null)} />}
  </>;
}

function CompanyEdit({ company: initialCompany, close }: { company: AdminCommunity; close: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [company, setCompany] = useState(initialCompany);
  const [conflict, setConflict] = useState(false);
  const [name, setName] = useState(company.name);
  const [locale, setLocale] = useState(company.defaultLocale);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const input = { name: name.trim(), defaultLocale: locale.trim() };
      const fingerprint = JSON.stringify({ input, version: company.etag });
      const write = attempt.current?.fingerprint === fingerprint ? attempt.current : { fingerprint, key: crypto.randomUUID() };
      attempt.current = write;
      return request<AdminCommunity>('PUT', `/v1/platform-admin/communities/${encodeURIComponent(company.communityId)}`, input,
        { ifMatch: company.etag, idempotencyKey: write.key });
    },
    onSuccess: async () => {
      await Promise.all(['admin-context', 'admin-provisioning-communities'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
      toast('success', 'Company details updated.');
      close();
    },
    onError: (error) => setConflict(isVersionConflict(error)),
  });
  return <Modal title="Edit company" subtitle={company.communityId} onClose={close} closeDisabled={save.isPending}>
    <form className="form compact-form" onSubmit={(event) => { event.preventDefault(); if (!save.isPending && !conflict && name.trim()) save.mutate(); }}>
      <label>Display name<input required maxLength={200} value={name} disabled={save.isPending || conflict} onChange={(event) => setName(event.target.value)} /></label>
      <label>Default locale<input required maxLength={16} pattern="[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*" value={locale} disabled={save.isPending || conflict} onChange={(event) => setLocale(event.target.value)} /></label>
      {save.error && !conflict && <p className="form-error" role="alert">{errorMessage(save.error)}</p>}
      {conflict && <DraftRecovery baseline={{ name: company.name, defaultLocale: company.defaultLocale }} draft={{ name, defaultLocale: locale }}
        load={async () => { const latest = (await getAdminContext()).communities.find(x => x.communityId === company.communityId); if (!latest) throw new Error('This company is no longer available. Your draft is kept here.'); return { record: latest, values: { name: latest.name, defaultLocale: latest.defaultLocale } }; }}
        onApply={(latest, values) => { setCompany(latest); setName(values.name); setLocale(values.defaultLocale); setConflict(false); save.reset(); }} />}
      <div className="dialog-actions">
        <button type="button" className="btn" disabled={save.isPending} onClick={close}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending || conflict || !name.trim()}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
      </div>
    </form>
  </Modal>;
}
