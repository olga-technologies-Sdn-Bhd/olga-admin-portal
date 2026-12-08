import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { communityUrl, useAdminContext } from '../admin/adminContextState';
import { companyItems } from '../admin/navigation';
import { useAuth } from '../auth/AuthGate';
import { config } from '../config';
import { ErrorBoundary } from './feedback';
import { Icon } from './icons';
import { ThemeToggle } from './ThemeToggle';

const envLabel = { local: 'Local', dev: 'Dev', staging: 'Staging', production: 'Prod' } as const;

export function Layout() {
  const { environment, useMocks } = config();
  const { user, logout } = useAuth();
  const { context, community, hasPermission, switchCommunity } = useAdminContext();
  const proxied = environment === 'local' && !useMocks && __API_TARGET__.name !== 'local' ? __API_TARGET__.name : null;
  const activeCompanies = context.communities.filter((value) => value.status === 'ACTIVE');
  const showSelector = activeCompanies.length > 1 || (!community && activeCompanies.length > 0);
  const accessLabel = context.isPlatformAdmin ? 'OL-GA platform administrator' : 'Company administrator';

  return <div className="shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <aside className="sidebar">
      <div className="brand"><span className="logo">O</span> OL-GA Admin
        <span className={`env env-${proxied ?? environment}`}>{proxied ? `Local → ${envLabel[proxied]}` : envLabel[environment]}</span>
      </div>
      {activeCompanies.length > 0 && <div className="company-context">
        <span className="nav-label">Company</span>
        {showSelector ? <select aria-label="Company" value={community?.communityId ?? ''} onChange={(event) => void switchCommunity(event.target.value)}>
          {!community && <option value="">Select company</option>}
          {activeCompanies.map((value) => <option key={value.communityId} value={value.communityId}>{value.name}</option>)}
        </select> : <strong>{community?.name}</strong>}
      </div>}
      <nav aria-label="Main">
        {community && <>
          <div className="nav-label">Company</div>
          {companyItems.filter((item) => hasPermission(item.permission)).map((item) =>
            <NavLink key={item.to} to={communityUrl(community.communityId, item.to)} end={item.end} className={({ isActive }) => isActive ? 'active' : undefined}>
              <Icon name={item.icon} /> {item.label}
            </NavLink>)}
        </>}
        {context.isPlatformAdmin && hasPermission('SCI_ADMIN') && <>
          <div className="nav-label">OL-GA platform</div>
          <NavLink to="/platform/sci" className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="activity" /> SCI governance</NavLink>
          <NavLink to="/platform/system" className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="settings" /> System</NavLink>
        </>}
      </nav>
      <div className="sidebar-foot">
        {useMocks && <div className="mock-flag">Mock data</div>}
        <div className="user"><span className="avatar" aria-hidden>{context.displayName.slice(0, 1).toUpperCase()}</span>
          <span className="user-name" title={user?.username}>{context.displayName}<span className="sub">{accessLabel}</span></span>
          <ThemeToggle />{user && <button className="icon-btn" onClick={logout} aria-label="Sign out" title="Sign out"><Icon name="logout" /></button>}
        </div>
      </div>
    </aside>
    <main className="content" id="main">
      <div className="context-strip"><strong>{community?.name ?? 'OL-GA Platform'}</strong><span>{accessLabel}</span><span>{envLabel[proxied ?? environment]}</span></div>
      {proxied === 'production' && <div className="prod-banner" role="alert">You are connected to the PRODUCTION API. Changes affect live data.</div>}
      <ErrorBoundary><Suspense fallback={<p className="muted pad">Loading…</p>}><Outlet /></Suspense></ErrorBoundary>
    </main>
  </div>;
}
