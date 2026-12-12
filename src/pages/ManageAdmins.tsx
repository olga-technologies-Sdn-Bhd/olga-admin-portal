import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, request } from '../api/client';
import type { AdminCommunity } from '../api/types';
import { PageHeader, QueryState, errorMessage } from '../components/ui';

interface DirectoryAccount { objectId: string; displayName: string; workEmail: string }
const path = '/v1/admin/provisioning';

function provisioningError(error: unknown) {
  if (!(error instanceof ApiError)) return errorMessage(error);
  const messages: Record<string, string> = {
    ADMIN_DIRECTORY_ACCOUNT_NOT_FOUND: 'No Entra account matches that work email.',
    ADMIN_DIRECTORY_ACCOUNT_AMBIGUOUS: 'More than one Entra account matches. Use the account’s sign-in address.',
    ADMIN_TARGET_COMMUNITY_ROLE_REQUIRED: 'Assign Olga.CommunityAdmin to this account in Entra before granting company access.',
    ADMIN_TARGET_PRINCIPAL_INACTIVE: 'This admin account is inactive. Ask an administrator to review it.',
    ADMIN_DIRECTORY_ACCOUNT_CHANGED: 'The account changed. Cancel and look it up again.',
    ADMIN_DIRECTORY_UNAVAILABLE: 'The Entra directory is unavailable. Try again or contact support.',
  };
  const message = messages[error.code];
  return message ? `${message}${error.correlationId ? ` (ref ${error.correlationId})` : ''}` : errorMessage(error);
}

export function ManageAdmins() {
  const [workEmail, setWorkEmail] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [confirmation, setConfirmation] = useState<{ account: DirectoryAccount; key: string } | null>(null);
  const communities = useQuery({ queryKey: ['admin-provisioning-communities'], queryFn: () => request<AdminCommunity[]>('GET', `${path}/communities`) });
  const companies = communities.data?.filter((company) => company.status === 'ACTIVE') ?? [];
  const selectedCompany = companies.find((company) => company.communityId === communityId);
  const lookup = useMutation({
    mutationFn: (email: string) => request<DirectoryAccount>('POST', `${path}/lookup`, { workEmail: email }),
    onSuccess: (account) => setConfirmation({ account, key: crypto.randomUUID() }),
  });
  const grant = useMutation({
    mutationFn: ({ account, company, key }: { account: DirectoryAccount; company: string; key: string }) =>
      request<void>('POST', `${path}/grants`, { workEmail: account.workEmail, objectId: account.objectId, communityId: company }, { idempotencyKey: key }),
    onSuccess: () => setConfirmation(null),
  });
  const busy = lookup.isPending || grant.isPending;

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || confirmation || !selectedCompany || !workEmail.trim()) return;
    grant.reset();
    lookup.mutate(workEmail.trim());
  }

  return <>
    <PageHeader title="Manage admins" />
    <QueryState isLoading={communities.isLoading} error={communities.error} />
    {communities.isSuccess && <form className="card pad form-panel form compact-form" onSubmit={review}>
      <label>Work email
        <input id="admin-work-email" type="email" required value={workEmail} disabled={busy || !!confirmation} onChange={(event) => { setWorkEmail(event.target.value); grant.reset(); lookup.reset(); }} />
      </label>
      <label>Company<select id="admin-company" required value={communityId} disabled={busy || !!confirmation} onChange={(event) => { setCommunityId(event.target.value); grant.reset(); }}>
        <option value="">Select a company</option>
        {companies.map((company) => <option key={company.communityId} value={company.communityId}>{company.name}</option>)}
      </select></label>
      {lookup.error && <p role="alert" className="form-error">{provisioningError(lookup.error)}</p>}
      {grant.error && <p role="alert" className="form-error">{provisioningError(grant.error)}</p>}
      {grant.isSuccess && <p className="form-result" role="status">Community admin access granted.</p>}
      {confirmation ? <>
        {selectedCompany ? <p className="form-note">Grant community admin access for {selectedCompany.name} to {confirmation.account.displayName} ({confirmation.account.workEmail})?</p>
          : <p className="form-note" role="alert">The selected company is no longer available.</p>}
        <div className="actions">
          <button type="button" className="btn" disabled={busy} onClick={() => { setConfirmation(null); grant.reset(); }}>Cancel</button>
          {selectedCompany && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => grant.mutate({ ...confirmation, company: selectedCompany.communityId })}>{grant.isPending ? 'Granting access…' : 'Grant access'}</button>}
        </div>
      </> : <div className="actions"><button type="submit" className="btn btn-primary" disabled={busy || !selectedCompany}>{lookup.isPending ? 'Finding account…' : 'Review access'}</button></div>}
    </form>}
  </>;
}
