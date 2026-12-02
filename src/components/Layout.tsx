import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { communityUrl, useAdminContext } from '../admin/adminContextState';
import { useAuth } from '../auth/AuthGate';
import { config } from '../config';
import { ErrorBoundary } from './feedback';
import { Icon, type IconName } from './icons';
import { ThemeToggle } from './ThemeToggle';

type NavItem = { to: string; label: string; icon: IconName; permission: string; end?: boolean };
const companyItems: NavItem[] = [
  { to: 'overview', label: 'Overview', icon: 'dashboard', permission: 'STATS_READ', end: true },
  { to: 'events', label: 'Events', icon: 'calendar', permission: 'EVENT_READ' },
  { to: 'members', label: 'People', icon: 'users', permission: 'MEMBER_READ' },
  { to: 'venues', label: 'Venues', icon: 'pin', permission: 'VENUE_READ' },
  { to: 'moderation', label: 'Moderation', icon: 'shield', permission: 'MODERATION_READ' },
  { to: 'privacy', label: 'Privacy requests', icon: 'lock', permission: 'PRIVACY_READ' },
  { to: 'audit', label: 'Audit', icon: 'activity', permission: 'AUDIT_READ' },
  { to: 'settings', label: 'Company settings', icon: 'settings', permission: 'COMMUNITY_READ' },
];
const envLabel = { local: 'Local', dev: 'Dev', staging: 'Staging', production: 'Prod' } as const;

export function Layout() {
  const { environment, useMocks } = config();
  const { user, logout } = useAuth();
  const { context, community, hasPermission, switchCommunity } = useAdminContext();
  const proxied = environment === 'local' && !useMocks && __API_TARGET__.name !== 'local' ? __API_TARGET__.name : null;
  const selected = community ?? context.communities[0] ?? null;
  const showSelector = context.isPlatformAdmin || context.communities.length > 1;
  const accessLabel = context.isPlatformAdmin ? 'OL-GA platform administrator' : 'Company administrator';

  return <div className="shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <aside className="sidebar">
      <div className="brand"><span className="logo">O</span> OL-GA Admin
        <span className={`env env-${proxied ?? environment}`}>{proxied ? `Local → ${envLabel[proxied]}` : envLabel[environment]}</span>
      </div>
      <div className="company-context">
        <span className="nav-label">Company</span>
        {showSelector ? <select aria-label="Company" value={community?.communityId ?? ''} onChange={(event) => void switchCommunity(event.target.value)}>
          {!community && <option value="">Select company</option>}
          {context.communities.filter((value) => value.status === 'ACTIVE').map((value) => <option key={value.communityId} value={value.communityId}>{value.name}</option>)}
        </select> : <strong>{selected?.name}</strong>}
      </div>
      <nav aria-label="Main">
        {selected && <>
          <div className="nav-label">Company</div>
          {companyItems.filter((item) => hasPermission(item.permission)).map((item) =>
            <NavLink key={item.to} to={communityUrl(selected.communityId, item.to)} end={item.end} className={({ isActive }) => isActive ? 'active' : undefined}>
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
