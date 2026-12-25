import { Suspense, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { communityUrl, useAdminContext } from '../admin/adminContextState';
import { companyItems } from '../admin/navigation';
import { useAuth } from '../auth/AuthGate';
import { config } from '../config';
import { ErrorBoundary } from './feedback';
import { Icon } from './icons';
import { ThemeToggle } from './ThemeToggle';
import { LoadingState } from './ui';

const envLabel = { local: 'Local', dev: 'Development', staging: 'Staging', production: 'Production' } as const;

export function Layout() {
  const { environment, useMocks } = config();
  const { user, logout } = useAuth();
  const { context, community, hasPermission, switchCommunity } = useAdminContext();
  const { pathname } = useLocation();
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const proxied = environment === 'local' && !useMocks && __API_TARGET__.name !== 'local' ? __API_TARGET__.name : null;
  const activeCompanies = context.communities.filter((value) => value.status === 'ACTIVE');
  const showSelector = activeCompanies.length > 1 || (!community && activeCompanies.length > 0);
  const accessLabel = context.isPlatformAdmin ? 'Platform administrator' : 'Company administrator';
  const target = proxied ?? environment;

  return <div className="shell">
    <a href="#main" className="skip-link">Skip to content</a>
    <aside className="sidebar">
      <div className="sidebar-head">
        <div className="brand"><span className="logo" aria-hidden /> Ol-ga Admin</div>
        <button type="button" className="sidebar-toggle btn btn-sm" aria-expanded={menuOpen} aria-controls="portal-navigation"
          onClick={() => setMenuPath(menuOpen ? null : pathname)}>{menuOpen ? 'Close menu' : 'Menu'}</button>
      </div>
      <div className="company-context">
        <div className="workspace-meta"><span className="nav-label">Workspace</span>
          <span className={`env env-${target}`}>{proxied ? `Local → ${envLabel[target]}` : envLabel[target]}</span>
        </div>
        {!community && <strong>Ol-ga platform</strong>}
        {showSelector ? <select aria-label="Company" value={community?.communityId ?? ''} onChange={(event) => void switchCommunity(event.target.value)}>
          {!community && <option value="">Switch to a company</option>}
          {activeCompanies.map((value) => <option key={value.communityId} value={value.communityId}>{value.name}</option>)}
        </select> : community && <strong>{community.name}</strong>}
      </div>
      <nav id="portal-navigation" className={menuOpen ? 'is-open' : undefined} aria-label="Main">
        {community && <>
          <div className="nav-label">Company</div>
          {companyItems.filter((item) => hasPermission(item.permission)).map((item) =>
            <NavLink key={item.to} to={communityUrl(community.communityId, item.to)} end={item.end} onClick={() => setMenuPath(null)} className={({ isActive }) => isActive ? 'active' : undefined}>
              <Icon name={item.icon} /> {item.label}
            </NavLink>)}
        </>}
        {hasPermission('ADMIN_PROVISION') && <NavLink to="/manage-admins" onClick={() => setMenuPath(null)} className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="shield" /> Manage admins</NavLink>}
        {context.isPlatformAdmin && <>
          <div className="nav-label">Ol-ga platform</div>
          <NavLink to="/platform/errors" onClick={() => setMenuPath(null)} className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="activity" /> Error Monitor</NavLink>
        </>}
        {context.isPlatformAdmin && hasPermission('SCI_ADMIN') && <>
          <NavLink to="/platform/communities" onClick={() => setMenuPath(null)} className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="users" /> Communities</NavLink>
          <NavLink to="/platform/sci" onClick={() => setMenuPath(null)} className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="activity" /> SCI governance</NavLink>
          <NavLink to="/platform/system" onClick={() => setMenuPath(null)} className={({ isActive }) => isActive ? 'active' : undefined}><Icon name="settings" /> System</NavLink>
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
    <main className="content" id="main" tabIndex={-1}>
      {target === 'production' && !useMocks && <div className="prod-banner">
        <Icon name="flag" />
        <span>Production workspace. Changes affect live data.</span>
      </div>}
      <ErrorBoundary><Suspense fallback={<LoadingState />}><Outlet /></Suspense></ErrorBoundary>
    </main>
  </div>;
}
