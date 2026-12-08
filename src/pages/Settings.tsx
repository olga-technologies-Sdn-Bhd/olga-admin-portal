import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthGate';
import { useAdminContext } from '../admin/adminContextState';
import { config } from '../config';
import { PageHeader } from '../components/ui';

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
    <PageHeader title="Company settings" subtitle="Company information" />
    <section className="card">
      <div className="field"><label>Company</label><strong>{community.name}</strong></div>
      <div className="field"><label>Company ID</label><code>{community.communityId}</code></div>
      <div className="field"><label>Status</label><span>{community.status}</span></div>
      <div className="field"><label>Default locale</label><span>{community.defaultLocale}</span></div>
    </section>
  </>;

  return (
    <>
      <PageHeader title="System" subtitle="OL-GA platform configuration and portal information" />
      <section className="card">
        <div className="card-head"><h2>System information</h2></div>
        <div className="field"><label>Environment</label><span>{environment}</span></div>
        <div className="field"><label>Core API URL</label><code>{apiBaseUrl || `${__API_TARGET__.url} (${__API_TARGET__.name}, via dev proxy)`}</code></div>
        <div className="field"><label>Data source</label><span>{useMocks ? 'Mock data' : 'Live API'}</span></div>
        <div className="field">
          <label>Core API readiness</label>
          <span className={health.data ? undefined : 'error'}>
            {health.isLoading ? 'Checking…' : health.data ? 'Ready' : 'Unreachable'}
          </span>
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
