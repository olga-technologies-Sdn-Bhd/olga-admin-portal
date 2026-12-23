import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAdminContext } from '../admin/adminContextState';
import { mocksEnabled, request } from '../api/client';
import { PageHeader, QueryState, StatCard } from '../components/ui';
import './ErrorMonitor.css';

const services: Record<string, string> = {
  'core-api': 'Core API', 'core-worker': 'Core worker', 'nlp-api': 'NLP API', 'nlp-worker': 'NLP worker',
};
type Group = {
  service: string; severity: 'Critical' | 'Error'; issue: string; component: string;
  count: number; firstSeen: string; lastSeen: string; correlationId?: string;
};
type Snapshot = {
  environment: string; from: string; to: string; groups: Group[]; lastActivity: Record<string, string>;
};
const utc = (value: string) => new Date(value).toISOString().slice(0, 19).replace('T', ' ');
const total = (groups: Group[]) => groups.reduce((sum, group) => sum + group.count, 0);

function Diagnostics({ group, snapshot }: { group: Group; snapshot: Snapshot }) {
  const [status, setStatus] = useState('');
  const text = [
    'OLGA ' + snapshot.environment.toUpperCase() + ' • ' + services[group.service],
    group.severity + ' • ' + group.issue + ' • ' + group.count + ' occurrences',
    'Component: ' + (group.component || 'Unknown'),
    'Window (UTC): ' + utc(snapshot.from) + ' to ' + utc(snapshot.to),
    'First seen (UTC): ' + utc(group.firstSeen),
    'Last seen (UTC): ' + utc(group.lastSeen),
    'Latest correlation ID: ' + (group.correlationId || 'Unavailable'),
  ].join('\n');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Copied');
    } catch { setStatus('Select the details above to copy manually.'); }
  }
  return <details>
    <summary>{group.issue}</summary>
    <pre>{text}</pre>
    <button type="button" className="btn btn-sm" onClick={copy}>Copy diagnostics</button>
    <span role="status" className="sub">{status}</span>
  </details>;
}

export function ErrorMonitor() {
  const { context } = useAdminContext();
  const [range, setRange] = useState('30');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [custom, setCustom] = useState('');
  const [service, setService] = useState('');
  const [severity, setSeverity] = useState('');
  const [sort, setSort] = useState('priority');
  const params = range === 'custom' ? custom : 'minutes=' + range;
  const mock = mocksEnabled();
  const query = useQuery({
    queryKey: ['error-monitor', context.actorId, params],
    queryFn: () => request<Snapshot>('GET', '/v1/platform-admin/errors?' + params),
    enabled: context.isPlatformAdmin && !!params && !mock,
    retry: false, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const data = !query.error && !query.isFetching && params ? query.data : undefined;
  const selected = service ? [service] : Object.keys(services);
  const missing = selected.filter(key => !data?.lastActivity[key]);
  const hasLogs = missing.length < selected.length;
  const rows = (data?.groups ?? []).filter(g => (!service || g.service === service) && (!severity || g.severity === severity))
    .sort((a, b) => (sort === 'priority' ? Number(b.severity === 'Critical') - Number(a.severity === 'Critical') :
      sort === 'volume' ? b.count - a.count : 0) || Date.parse(b.lastSeen) - Date.parse(a.lastSeen));
  const start = Date.parse(from + 'Z');
  const end = Date.parse(to + 'Z');
  const valid = start < end && end - start <= 7 * 86400000;
  return <div className="monitor">
    <PageHeader title="Error Monitor" subtitle="Container errors and critical failures · All times UTC · Logs may arrive late"
      actions={<button type="button" className="btn btn-primary" disabled={mock || !params || query.isFetching}
        onClick={() => void query.refetch()}>{query.isFetching ? 'Refreshing…' : 'Refresh'}</button>} />
    {mock ? <p className="card pad">Azure logs are unavailable in mock mode.</p> : <>
      <div className="card">
        <div className="toolbar">
          <select aria-label="Time range" value={range} onChange={e => { setRange(e.target.value); setCustom(''); }}>
            <option value="30">Last 30 minutes</option><option value="60">Last hour</option>
            <option value="360">Last 6 hours</option><option value="1440">Last 24 hours</option>
            <option value="10080">Last 7 days</option><option value="custom">Custom range</option>
          </select>
          <select aria-label="Service" value={service} onChange={e => setService(e.target.value)}>
            <option value="">All services</option>
            {Object.entries(services).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <select aria-label="Severity" value={severity} onChange={e => setSeverity(e.target.value)}>
            <option value="">All severities</option><option>Critical</option><option>Error</option>
          </select>
        </div>
        {range === 'custom' && <form className="toolbar" onSubmit={e => {
          e.preventDefault();
          if (valid) setCustom(new URLSearchParams({ from: new Date(start).toISOString(), to: new Date(end).toISOString() }).toString());
        }}>
          <label>From (UTC) <input type="datetime-local" required value={from} onChange={e => { setFrom(e.target.value); setCustom(''); }} /></label>
          <label>To (UTC) <input type="datetime-local" required value={to} onChange={e => { setTo(e.target.value); setCustom(''); }} /></label>
          <button className="btn" disabled={!valid}>Apply</button>
          <span className="sub">Choose up to 7 days within the past 30 days.</span>
        </form>}
        <QueryState isLoading={query.isFetching} error={query.error} />
        {data && <div className="pad">
          <strong>{data.environment.toUpperCase()}</strong> · {utc(data.from)} – {utc(data.to)} UTC
          <div className="monitor-activity">{selected.map(key =>
            <div key={key}><strong>{services[key]}</strong><span className="sub">{data.lastActivity[key]
              ? 'Last log ' + utc(data.lastActivity[key]) : 'No logs in window'}</span></div>)}</div>
          {!hasLogs ? <p role="status">No logs received for this selection. Service health is unknown.</p> :
            missing.length > 0 && <p role="status"><strong>Partial coverage.</strong> Totals exclude services with no logs in this window.</p>}
        </div>}
      </div>
      {data && hasLogs && <>
        <div className="stats-grid">
          <StatCard label="Occurrences" value={total(rows)} icon="activity" />
          <StatCard label="Critical occurrences" value={total(rows.filter(g => g.severity === 'Critical'))} icon="flag" tone="bad" />
          <StatCard label="Error groups" value={rows.length} icon="dashboard" tone="info" />
          <StatCard label="Affected services" value={new Set(rows.map(g => g.service)).size} icon="settings" tone="warn" />
        </div>
        <section className="card">
          <div className="card-head"><h2>Grouped failures</h2>
            <select aria-label="Sort failures" value={sort} onChange={e => setSort(e.target.value)}>
              <option value="priority">Critical first</option><option value="latest">Most recent</option>
              <option value="volume">Most frequent</option>
            </select>
          </div>
          {!rows.length ? <p className="pad">No matching failures in the available logs.</p> :
            <div className="table-wrap" tabIndex={0} role="region" aria-label="Failure details">
              <table><thead><tr><th>Severity</th><th>Service</th><th>Issue and diagnostics</th><th>Count</th><th>Last seen</th><th>First seen</th></tr></thead>
                <tbody>{rows.map(g => <tr key={[g.service, g.severity, g.issue, g.component].join('|')}>
                  <td><span className={'badge badge-' + (g.severity === 'Critical' ? 'bad' : 'warn')}>{g.severity}</span></td>
                  <td>{services[g.service]}</td>
                  <td><Diagnostics group={g} snapshot={data} /><span className="sub">{g.component}</span></td>
                  <td><strong>{g.count.toLocaleString()}</strong></td><td>{utc(g.lastSeen)}</td><td>{utc(g.firstSeen)}</td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>
      </>}
    </>}
  </div>;
}
