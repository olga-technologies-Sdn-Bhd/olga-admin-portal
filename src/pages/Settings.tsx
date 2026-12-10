import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthGate';
import { useAdminContext } from '../admin/adminContextState';
import { config } from '../config';
import { Badge, PageHeader } from '../components/ui';

export function Settings() {
  const { environment, apiBaseUrl, useMocks, auth } = config();
  const { user } = useAuth();
  const { context, community } = useAdminContext();
  const health = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await fetch(`${apiBaseUrl}/ready`, { signal: AbortSignal.timeout(5000) })).ok,
    retry: false,
    enabled: !community && context.isPlatformAdmin,
  });

  if (community) return <>
    <PageHeader title="Company settings" />
    <section className="card">
      <div className="field"><label>Company</label><strong>{community.name}</strong></div>
      <div className="field"><label>Company ID</label><code>{community.communityId}</code></div>
      <div className="field"><label>Status</label><span><Badge value={community.status} /></span></div>
      <div className="field"><label>Default locale</label><span>{community.defaultLocale}</span></div>
    </section>
  </>;

  return (
    <>
      <PageHeader title="System" subtitle="Portal version, data source and service health" />
      <section className="card">
        <div className="card-head"><h2>System information</h2></div>
        <div className="field"><label>Environment</label><span>{environment}</span></div>
        <div className="field"><label>Core API URL</label><code>{apiBaseUrl || `${__API_TARGET__.url} (${__API_TARGET__.name}, via dev proxy)`}</code></div>
        <div className="field"><label>Data source</label><span>{useMocks ? 'Mock data' : 'Live API'}</span></div>
        <div className="field">
          <label>Core API readiness</label>
          <div className="actions">
            <span role="status" className={health.isError || health.data === false ? 'error' : undefined}>
              {health.isFetching ? 'Checking…' : health.isError ? 'Unreachable' : health.data ? 'Ready' : 'Not ready'}
            </span>
            <button type="button" className="btn btn-sm" disabled={health.isFetching} onClick={() => void health.refetch()}>Check again</button>
          </div>
        </div>
        <div className="field">
          <label>Authentication</label>
          <span>{{ none: 'Disabled (local/dev only)', basic: 'Fixed username/password (local/dev only)', entra: 'Microsoft Entra ID' }[auth.mode]}{user && `, signed in as ${user.username}`}</span>
        </div>
        <div className="field"><label>App version</label><code>{__APP_VERSION__}</code></div>
      </section>
    </>
  );
}
