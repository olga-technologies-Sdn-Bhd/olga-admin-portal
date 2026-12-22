import { useId, useState } from 'react';
import { ApiError } from '../api/client';
import { errorMessage } from './ui';

export function isVersionConflict(error: unknown) {
  return error instanceof ApiError && (error.status === 412 || error.code === 'RESOURCE_VERSION_CONFLICT' || error.code === 'IF_MATCH_REQUIRED');
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function mergeDraft<T extends object>(baseline: T, draft: T, latest: T) {
  const merged = { ...latest };
  const conflicts: (keyof T)[] = [];
  for (const key of Object.keys(draft) as (keyof T)[]) {
    if (same(draft[key], baseline[key])) continue;
    merged[key] = draft[key];
    if (!same(latest[key], baseline[key]) && !same(latest[key], draft[key])) conflicts.push(key);
  }
  return { merged, conflicts };
}
const fieldName = (key: PropertyKey) => String(key).replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());
const valueLabel = (value: unknown) => typeof value === 'boolean' ? value ? 'Yes' : 'No' : value == null || value === '' ? 'Empty' : String(value);

export function DraftRecovery<T extends object, R>({ baseline, draft, load, onApply }: {
  baseline: T; draft: T; load: () => Promise<{ record: R; values: T }>;
  onApply: (record: R, values: T) => void;
}) {
  const id = useId();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [proposal, setProposal] = useState<{ record: R; latest: T; merged: T; conflicts: (keyof T)[] } | null>(null);
  const [choices, setChoices] = useState<Record<string, 'mine' | 'latest'>>({});
  async function reload() {
    setLoading(true); setError('');
    try {
      const { record, values } = await load();
      setProposal({ record, latest: values, ...mergeDraft(baseline, draft, values) });
      setChoices({});
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }
  const ready = proposal && proposal.conflicts.every(key => choices[String(key)]);
  return <section className="conflict-recovery" aria-label="Recover unsaved edits">
    <p role="alert">This record changed. Your unsaved edits are kept here. Load the latest version before trying to save again.</p>
    {!proposal ? <button type="button" className="btn" disabled={loading} onClick={() => void reload()}>{loading ? 'Loading latest…' : 'Load latest and keep my edits'}</button> : <>
      <p>Unchanged fields use the latest values. Choose what to keep where both versions changed the same field. Nothing has been saved.</p>
      {proposal.conflicts.map(key => <fieldset key={String(key)}>
        <legend>{fieldName(key)}</legend>
        <label><input type="radio" name={id + String(key)} checked={choices[String(key)] === 'mine'} onChange={() => setChoices(x => ({ ...x, [String(key)]: 'mine' }))} />Keep my edit: <span className="conflict-value">{valueLabel(draft[key])}</span></label>
        <label><input type="radio" name={id + String(key)} checked={choices[String(key)] === 'latest'} onChange={() => setChoices(x => ({ ...x, [String(key)]: 'latest' }))} />Use latest: <span className="conflict-value">{valueLabel(proposal.latest[key])}</span></label>
      </fieldset>)}
      <button type="button" className="btn btn-primary" disabled={!ready} onClick={() => {
        const values = { ...proposal.merged };
        for (const key of proposal.conflicts) if (choices[String(key)] === 'latest') values[key] = proposal.latest[key];
        onApply(proposal.record, values);
      }}>Review recovered form</button>
      <p className="muted">Review the form, including dates, venue and limits, then choose Save. It will still check for newer changes.</p>
    </>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>;
}
