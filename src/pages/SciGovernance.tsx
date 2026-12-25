import { useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  applySciApproval, createSciApproval, decideSciApproval, getSciApprovals,
  getSciConfiguration, getSciOverview,
} from '../api/admin';
import type { SciChangeApproval, SciChangeProposal, SciChangeType } from '../api/types';
import { ApiError } from '../api/client';
import { useConfirm, useToast } from '../components/feedback';
import { Badge, ListCount, PageHeader, QueryState, StatCard, errorMessage, fmtDate } from '../components/ui';
import { sciChangeLabel } from '../components/sciLabels';

type Field = { key: string; label: string; kind: 'number' | 'list' | 'status' | 'text'; initial: string };
const changeTypes: Record<SciChangeType, { resource: string; id: string; fields: Field[] }> = {
  CORE_RULE: { resource: 'SCI_PRODUCT_CONFIG', id: 'SCI_PRODUCT_V1', fields: [
    { key: 'layer_sizes', label: 'Layer sizes (five whole numbers, separated by commas)', kind: 'list', initial: '5, 15, 50, 150, 1500' },
  ] },
  OPERATIONAL_SETTING: { resource: 'SCI_PRODUCT_CONFIG', id: 'SCI_PRODUCT_V1', fields: [
    { key: 'reach_out_default_threshold', label: 'Default reach-out score threshold', kind: 'number', initial: '70' },
  ] },
  SCORING_CALIBRATION: { resource: 'SCI_SCORING_CONFIG', id: 'SCI_GLOBAL_V2', fields: [
    { key: 'cosine_floor', label: 'Similarity floor', kind: 'number', initial: '0.2' },
    { key: 'cosine_span', label: 'Similarity span', kind: 'number', initial: '0.6' },
  ] },
  FULL_RESCORE: { resource: 'SCI_SCORING_SCOPE', id: 'GLOBAL', fields: [] },
  OUTCOME_CORRECTION: { resource: 'RELATIONSHIP_OUTCOME', id: '', fields: [
    { key: 'corrected_status', label: 'Corrected status', kind: 'status', initial: 'WITHDRAWN' },
    { key: 'reason', label: 'Reason for the correction', kind: 'text', initial: '' },
  ] },
};

const initialValues = (type: SciChangeType) =>
  Object.fromEntries(changeTypes[type].fields.map((field) => [field.key, field.initial]));

function guidedPayload(type: SciChangeType, values: Record<string, string>) {
  const result: Record<string, unknown> = {};
  for (const field of changeTypes[type].fields) {
    const value = values[field.key]?.trim();
    if (!value) throw new Error(`Complete the field “${field.label}”.`);
    if (field.kind === 'number') {
      const number = Number(value);
      if (!Number.isFinite(number)) throw new Error(`Enter a number for “${field.label}”.`);
      result[field.key] = number;
    } else if (field.kind === 'list') {
      const items = value.split(',').map((item) => item.trim());
      if (items.length !== 5 || !items.every((item) => /^\d+$/.test(item) && Number(item) <= 2147483647)) {
        throw new Error('Enter five whole numbers separated by commas.');
      }
      result[field.key] = items.map(Number);
    } else {
      result[field.key] = value;
    }
  }
  return result;
}

function readPayload(raw: string): Record<string, unknown> {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('Enter valid JSON in Change details.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Change details must be a JSON object.');
  return value as Record<string, unknown>;
}

export function SciGovernance() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const overview = useQuery({ queryKey: ['sci-overview'], queryFn: getSciOverview, refetchInterval: 30000 });
  const configuration = useQuery({ queryKey: ['sci-configuration'], queryFn: getSciConfiguration });
  const approvals = useInfiniteQuery({
    queryKey: ['sci-approvals'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => getSciApprovals(pageParam),
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
  const [pendingOnly, setPendingOnly] = useState(true);
  const loaded = approvals.data?.pages.flatMap((page) => page.items) ?? [];
  const items = loaded.filter((item) => !pendingOnly || ['PENDING', 'FIRST_APPROVED', 'APPROVED'].includes(item.status));
  const [changeType, setChangeType] = useState<SciChangeType>('OPERATIONAL_SETTING');
  const [resourceType, setResourceType] = useState(changeTypes.OPERATIONAL_SETTING.resource);
  const [resourceId, setResourceId] = useState(changeTypes.OPERATIONAL_SETTING.id);
  const [values, setValues] = useState(() => initialValues('OPERATIONAL_SETTING'));
  const [advanced, setAdvanced] = useState(false);
  const [raw, setRaw] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const refresh = async (value: SciChangeApproval) => {
    qc.setQueryData(['sci-approval', value.changeApprovalId], value);
    await Promise.all(['sci-overview', 'sci-configuration', 'sci-approvals'].map((key) => qc.invalidateQueries({ queryKey: [key] })));
  };
  const create = useMutation({
    mutationFn: createSciApproval,
    onSuccess: (value) => {
      toast('success', value.status === 'APPROVED' ? 'Change approved and ready to apply.' : value.status === 'PENDING' ? 'Change is waiting for approval.' : 'Change saved. Check its status in Change approvals.');
      return refresh(value);
    },
    onError: (error) => setFormError(error instanceof ApiError && error.code === 'SCI_CHANGE_PAYLOAD_INVALID'
      ? 'Check that the fields and values are valid for this change type.'
      : errorMessage(error)),
  });
  const decide = useMutation({
    mutationFn: ({ item, approve }: { item: SciChangeApproval; approve: boolean }) => decideSciApproval(item, approve),
    onSuccess: (value, { approve }) => { toast('success', approve ? 'Change approved.' : 'Change rejected.'); return refresh(value); },
    onError: (e) => toast('error', errorMessage(e)),
  });
  const apply = useMutation({ mutationFn: applySciApproval, onSuccess: (value) => { toast('success', 'Change applied.'); return refresh(value); }, onError: (e) => toast('error', errorMessage(e)) });
  const selectType = (value: SciChangeType) => {
    setChangeType(value);
    setResourceType(changeTypes[value].resource);
    setResourceId(changeTypes[value].id);
    setValues(initialValues(value));
    setRaw(null);
    setFormError(null);
  };

  const review = async (title: string, message: string, label: string, change: SciChangeProposal, danger = false) => confirm({
    title, message, confirmLabel: label, danger,
    details: <><p><strong>{sciChangeLabel(change.changeType)}</strong> · {change.resourceType} / {change.resourceId}</p>
      {Object.keys(change.payload).length > 0 && <pre className="payload-preview">{JSON.stringify(change.payload, null, 2)}</pre>}</>,
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (create.isPending) return;
    let payload: Record<string, unknown>;
    try { payload = advanced ? readPayload(raw ?? '{}') : guidedPayload(changeType, values); }
    catch (error) { setFormError(errorMessage(error)); return; }
    const type = advanced ? resourceType.trim() : changeTypes[changeType].resource;
    if (!resourceId.trim() || !type) { setFormError('Enter the record type and ID.'); return; }
    const proposal = { changeType, resourceType: type, resourceId: resourceId.trim(), payload };
    if (await review('Create this change?', 'Check the record and values below. This saves the change without applying it.', 'Create change', proposal)) create.mutate(proposal);
  };
  const decideChange = async (item: SciChangeApproval, approve: boolean) => {
    if (await review(approve ? 'Approve this change?' : 'Reject this change?', approve ? 'Approving makes this change eligible to apply.' : 'This closes the request without applying any changes.',
      approve ? 'Approve change' : 'Reject change', item, !approve)) decide.mutate({ item, approve });
  };
  const applyChange = async (item: SciChangeApproval) => {
    if (await review('Apply this change?', item.changeType === 'FULL_RESCORE' ? 'This starts a full rescore for the scope shown below.' : 'This applies the approved change to the record shown below.', 'Apply change', item, true)) apply.mutate(item);
  };
  const toggleEditor = () => {
    if (!advanced && raw === null) {
      try { setRaw(JSON.stringify(guidedPayload(changeType, values), null, 2)); }
      catch { setRaw('{}'); }
    }
    setFormError(null);
    setAdvanced(!advanced);
  };
  const config = configuration.data;

  return <>
    <PageHeader title="SCI governance" subtitle="Review scoring changes before they take effect." />
    <section className="card dashboard-queue">
      <div className="card-head"><h2>Change approvals</h2></div>
      <div className="toolbar">
        <div className="tabs" role="group" aria-label="Filter changes">
          <button aria-pressed={pendingOnly} onClick={() => setPendingOnly(true)}>In progress</button>
          <button aria-pressed={!pendingOnly} onClick={() => setPendingOnly(false)}>All changes</button>
        </div>
        <ListCount count={approvals.data ? items.length : undefined} singular="loaded change" />
      </div>
      <QueryState isLoading={approvals.isLoading} error={approvals.error} empty={approvals.isSuccess && items.length === 0}
        emptyText={pendingOnly ? 'No changes in progress in the loaded results.' : 'No changes yet.'} onRetry={() => void approvals.refetch()} />
      {items.length > 0 && <div className="table-wrap" role="region" aria-label="SCI change approvals" tabIndex={0}><table><thead><tr><th>Change</th><th>Record</th><th>Requested</th><th>Status</th><th scope="col" className="actions-column">Actions</th></tr></thead><tbody>
        {items.map((item) => {
          const pending = (decide.isPending && decide.variables?.item.changeApprovalId === item.changeApprovalId)
            || (apply.isPending && apply.variables?.changeApprovalId === item.changeApprovalId);
          return <tr key={item.changeApprovalId}>
            <td><Link className="record-link" to={`/platform/sci/${encodeURIComponent(item.changeApprovalId)}`}>{sciChangeLabel(item.changeType)}</Link></td>
            <td><code>{item.resourceId}</code></td><td>{fmtDate(item.requestedAt)}<span className="sub">{item.requestedBy}</span></td><td><Badge value={item.status} /></td>
            <td><div className="row-actions">
              {item.allowedActions.includes('APPROVE') && <button className="btn btn-sm" disabled={pending} onClick={() => void decideChange(item, true)}>Approve</button>}
              {item.allowedActions.includes('REJECT') && <button className="btn btn-sm btn-danger" disabled={pending} onClick={() => void decideChange(item, false)}>Reject</button>}
              {item.allowedActions.includes('APPLY') && <button className="btn btn-sm" disabled={pending} onClick={() => void applyChange(item)}>Review and apply</button>}
            </div></td>
          </tr>;
        })}
      </tbody></table></div>}
      {approvals.hasNextPage && <div className="pad"><button type="button" className="btn" disabled={approvals.isFetching}
        onClick={() => void approvals.fetchNextPage()}>{approvals.isFetchingNextPage ? 'Loading…' : 'Load more changes'}</button></div>}
    </section>
    <QueryState isLoading={overview.isLoading || configuration.isLoading} error={overview.error ?? configuration.error} />
    {overview.data && <div className="stats-grid">
      <StatCard label="SCI members" value={overview.data.memberStateCount} icon="users" />
      <StatCard label="Ready" value={overview.data.readyCount} icon="check" tone="ok" />
      <StatCard label="Recalculating" value={overview.data.recalculatingCount} icon="activity" tone="info" />
      <StatCard label="SCI from estimated matches" value={overview.data.estimatedContributionCount ?? '—'} icon="users" />
      <StatCard label="SCI from confirmed matches" value={overview.data.confirmedContributionCount ?? '—'} icon="users" />
      <StatCard label="Membership mismatches" value={overview.data.membershipMismatchCount ?? '—'} icon="flag" tone={overview.data.membershipMismatchCount ? 'bad' : 'neutral'} />
      <StatCard label="Queued or running" value={overview.data.pendingScoringJobCount ?? '—'} icon="activity" />
      <StatCard label="Awaiting publication" value={overview.data.awaitingPublicationCount ?? '—'} icon="activity" />
      <StatCard label="Skipped candidates (24h)" value={overview.data.skippedCandidateCount ?? '—'} icon="flag" />
      <StatCard label="Recalculating over 10 min" value={overview.data.stalledProjectionCount ?? '—'} icon="flag" tone={overview.data.stalledProjectionCount ? 'bad' : 'neutral'} />
      <StatCard label="Failed scoring jobs" value={overview.data.failedScoringJobCount} icon="flag" tone={overview.data.failedScoringJobCount ? 'bad' : 'neutral'} />
    </div>}
    {config && <section className="card pad detail-page"><h2>Current scoring settings</h2>
      <div className="detail-grid">
        <div><span>Configuration</span><code>{config.scoringConfigId}</code></div><div><span>Status</span><Badge value={config.status} /></div>
        <div><span>Scorer version</span><strong>{config.scorerVersion}</strong></div><div><span>Estimated score cap</span><strong>{config.estimatedScoreCap}</strong></div>
        <div><span>Similarity / complementarity / recency weights</span><strong>{config.semanticWeight} / {config.complementarityWeight} / {config.recencyWeight}</strong></div>
        <div><span>Waitlist / network thresholds</span><strong>{config.waitlistThreshold} / {config.networkThreshold}</strong></div>
        <div><span>Starting goal</span><strong>{config.initialGoalValue.toLocaleString()}</strong></div><div><span>Default reach-out threshold</span><strong>{config.reachOutDefaultThreshold}</strong></div>
        <div><span>Relationship inactivity</span><strong>{config.relationshipInactivityDays} days</strong></div><div><span>Outcome validity</span><strong>{config.outcomeValidityDays} days</strong></div>
      </div>
    </section>}
    <section className="card pad form-panel form-panel-wide"><h2>Propose a scoring change</h2>
      <form onSubmit={(event) => void submit(event)} className="form">
        <label>Change type<select value={changeType} onChange={(e) => selectType(e.target.value as SciChangeType)}>
          {(Object.keys(changeTypes) as SciChangeType[]).map((type) => <option key={type} value={type}>{sciChangeLabel(type)}</option>)}
        </select></label>
        <label>Record ID<input required maxLength={64} value={resourceId} onChange={(e) => setResourceId(e.target.value)} /></label>
        {advanced ? <>
          <label>Record type<input required maxLength={64} value={resourceType} onChange={(e) => setResourceType(e.target.value)} /></label>
          <label className="full">Change details (JSON)<span className="hint">Advanced edits are separate from the guided fields.</span><textarea rows={6} value={raw ?? '{}'} onChange={(e) => setRaw(e.target.value)} /></label>
        </> : changeTypes[changeType].fields.map((field) => <label key={field.key}>{field.label}
          {field.kind === 'status' ? <select value={values[field.key]} onChange={(e) => setValues({ ...values, [field.key]: e.target.value })}>
            <option value="WITHDRAWN">Withdrawn</option><option value="VERIFIED">Verified</option>
          </select> : <input required type={field.kind === 'number' ? 'number' : 'text'} step={field.kind === 'number' ? 'any' : undefined}
            maxLength={field.key === 'reason' ? 1000 : undefined} value={values[field.key]} onChange={(e) => setValues({ ...values, [field.key]: e.target.value })} />}
        </label>)}
        {formError && <p className="form-error full" role="alert">{formError}</p>}
        <div className="actions full">
          <button type="button" className="btn" onClick={toggleEditor}>{advanced ? 'Use guided fields' : 'Edit advanced JSON'}</button>
          <button className="btn btn-primary" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Review change'}</button>
        </div>
      </form>
    </section>
  </>;
}
