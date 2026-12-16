import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminContext } from '../admin/adminContextState';
import { ApiError, request } from '../api/client';
import type { AdminCommunity } from '../api/types';
import { useConfirm, useToast } from '../components/feedback';
import { PageHeader, QueryState, errorMessage, fmtDate } from '../components/ui';

interface DirectoryAccount { objectId: string; displayName: string; workEmail: string }
interface CompanyGrant { adminPrincipalId: string; displayName: string; grantedAt: string; expiresAt: string | null; etag: string }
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
  const queryClient = useQueryClient();
  const { context } = useAdminContext();
  const confirm = useConfirm();
  const toast = useToast();
  const revokeAttempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const [workEmail, setWorkEmail] = useState('');
  const [communityId, setCommunityId] = useState('');
  const [confirmation, setConfirmation] = useState<{ account: DirectoryAccount; key: string } | null>(null);
  const communities = useQuery({ queryKey: ['admin-provisioning-communities'], queryFn: () => request<AdminCommunity[]>('GET', `${path}/communities`) });
  const companies = communities.data?.filter((company) => company.status === 'ACTIVE') ?? [];
  const selectedCompany = companies.find((company) => company.communityId === communityId);
  const grants = useQuery({
    queryKey: ['admin-grants', communityId],
    queryFn: () => request<CompanyGrant[]>('GET', `${path}/communities/${encodeURIComponent(communityId)}/grants`),
    enabled: Boolean(selectedCompany),
  });
  const revoke = useMutation({
    mutationFn: ({ company, row }: { company: string; row: CompanyGrant }) => {
      const fingerprint = JSON.stringify([company, row.adminPrincipalId, row.etag]);
      const attempt = revokeAttempt.current?.fingerprint === fingerprint
        ? revokeAttempt.current : { fingerprint, key: crypto.randomUUID() };
      revokeAttempt.current = attempt;
      return request<CompanyGrant>('DELETE', `${path}/communities/${encodeURIComponent(company)}/grants/${encodeURIComponent(row.adminPrincipalId)}`,
        undefined, { ifMatch: row.etag, idempotencyKey: attempt.key });
    },
    onSuccess: async (_, { company }) => {
      toast('success', 'Community access revoked.');
      await queryClient.invalidateQueries({ queryKey: ['admin-grants', company] });
    },
    onError: (error) => toast('error', provisioningError(error)),
  });
  const lookup = useMutation({
    mutationFn: (email: string) => request<DirectoryAccount>('POST', `${path}/lookup`, { workEmail: email }),
    onSuccess: (account) => setConfirmation({ account, key: crypto.randomUUID() }),
  });
  const grant = useMutation({
    mutationFn: ({ account, company, key }: { account: DirectoryAccount; company: string; key: string }) =>
      request<void>('POST', `${path}/grants`, { workEmail: account.workEmail, objectId: account.objectId, communityId: company }, { idempotencyKey: key }),
    onSuccess: (_, { company }) => {
      setConfirmation(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-grants', company] });
    },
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
    {selectedCompany && <section className="card">
      <div className="card-head"><h2>Administrators for {selectedCompany.name}</h2></div>
      <QueryState isLoading={grants.isLoading} error={grants.error} empty={grants.isSuccess && !grants.data.length}
        emptyText="No active community grants." onRetry={() => void grants.refetch()} />
      {!!grants.data?.length && <div className="table-wrap" role="region" aria-label="Company administrators" tabIndex={0}>
        <table><thead><tr><th>Administrator</th><th>Granted</th><th>Expires</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{grants.data.map((row) => <tr key={row.adminPrincipalId}>
            <td><strong>{row.displayName}</strong><span className="sub">{row.adminPrincipalId}</span></td>
            <td>{fmtDate(row.grantedAt)}</td><td>{row.expiresAt ? fmtDate(row.expiresAt) : 'No expiry'}</td>
            <td>{row.adminPrincipalId === context.actorId ? <span className="muted">Your access</span>
              : <button type="button" className="btn btn-danger btn-sm" disabled={revoke.isPending} onClick={async () => {
                if (await confirm({ title: `Revoke access for ${row.displayName}?`,
                  message: `This removes their community admin grant for ${selectedCompany.name}.`, confirmLabel: 'Revoke access', danger: true }))
                  revoke.mutate({ company: selectedCompany.communityId, row });
              }}>Revoke access</button>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </section>}
  </>;
}
