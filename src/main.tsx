import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ApiError } from './api/client';
import { AuthGate } from './auth/AuthGate';
import { initAuth, login } from './auth/msal';
import { config, loadConfig } from './config';
import { Layout } from './components/Layout';
import { AdminContextGate, CommunityBoundary, CommunityIndex, EntryRoute, PermissionBoundary, PlatformBoundary } from './admin/AdminContext';
import { ConfirmProvider, ErrorBoundary, ToastProvider } from './components/feedback';
import { applyTheme, storedTheme } from './components/ThemeToggle';
import { LoadingState } from './components/ui';
import './styles.css';

const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));

const Dashboard = page(() => import('./pages/Dashboard'), 'Dashboard');
const Members = page(() => import('./pages/Members'), 'Members');
const Events = page(() => import('./pages/Events'), 'Events');
const Venues = page(() => import('./pages/Venues'), 'Venues');
const Moderation = page(() => import('./pages/Moderation'), 'Moderation');
const Privacy = page(() => import('./pages/Privacy'), 'Privacy');
const Audit = page(() => import('./pages/Audit'), 'Audit');
const ErrorMonitor = page(() => import('./pages/ErrorMonitor'), 'ErrorMonitor');
const Settings = page(() => import('./pages/Settings'), 'Settings');
const SciGovernance = page(() => import('./pages/SciGovernance'), 'SciGovernance');
const ManageAdmins = page(() => import('./pages/ManageAdmins'), 'ManageAdmins');
const Communities = page(() => import('./pages/Communities'), 'Communities');
const NotFound = page(() => import('./pages/NotFound'), 'NotFound');
const EventDetails = page(() => import('./pages/RecordDetails'), 'EventDetails');
const MemberDetails = page(() => import('./pages/RecordDetails'), 'MemberDetails');
const ModerationDetails = page(() => import('./pages/RecordDetails'), 'ModerationDetails');
const PrivacyDetails = page(() => import('./pages/RecordDetails'), 'PrivacyDetails');
const SciChangeDetails = page(() => import('./pages/RecordDetails'), 'SciChangeDetails');

function createQueryClient() {
  const onAuthError = (e: unknown) => {
    if (e instanceof ApiError && e.status === 401 && config().auth.mode === 'entra') {
      void login().catch((error: unknown) => console.error('Microsoft sign-in could not start', error));
    }
  };
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: true,
        // Don't retry client errors; retry transient ones once.
        retry: (count, e) => count < 1 && !(e instanceof ApiError && (e.code === 'SIGN_IN_REQUIRED' || (e.status >= 400 && e.status < 500))),
      },
    },
    queryCache: new QueryCache({ onError: onAuthError }),
    mutationCache: new MutationCache({ onError: onAuthError }),
  });
}

applyTheme(storedTheme());

const root = createRoot(document.getElementById('root')!);
root.render(<div className="center-screen"><LoadingState label="Loading OL-GA Admin…" /></div>);

async function bootstrap() {
  try {
    await loadConfig();
    await initAuth();
  } catch (e) {
    root.render(
      <div className="center-screen">
        <div className="card auth-card">
          <h1>Ol-ga Admin couldn't start</h1>
          <pre className="error pre">{e instanceof Error ? e.message : String(e)}</pre>
        </div>
      </div>,
    );
    return;
  }

  const queryClient = createQueryClient();
  root.render(
    <StrictMode>
      <ErrorBoundary>
        <AuthGate>
          <QueryClientProvider client={queryClient}>
            <ToastProvider>
              <BrowserRouter>
                <AdminContextGate>
                  <Suspense fallback={<LoadingState />}>
                    <Routes>
                      <Route index element={<EntryRoute />} />
                      <Route path="communities/:communityId" element={<CommunityBoundary />}>
                        <Route element={<Layout />}>
                          <Route index element={<CommunityIndex />} />
                          <Route path="overview" element={<PermissionBoundary permission="STATS_READ"><Dashboard /></PermissionBoundary>} />
                          <Route path="members" element={<PermissionBoundary permission="MEMBER_READ"><Members /></PermissionBoundary>} />
                          <Route path="members/:id" element={<PermissionBoundary permission="MEMBER_READ"><MemberDetails /></PermissionBoundary>} />
                          <Route path="events" element={<PermissionBoundary permission="EVENT_READ"><Events /></PermissionBoundary>} />
                          <Route path="events/:id" element={<PermissionBoundary permission="EVENT_READ"><EventDetails /></PermissionBoundary>} />
                          <Route path="venues" element={<PermissionBoundary permission="VENUE_READ"><Venues /></PermissionBoundary>} />
                          <Route path="moderation" element={<PermissionBoundary permission="MODERATION_READ"><Moderation /></PermissionBoundary>} />
                          <Route path="moderation/:id" element={<PermissionBoundary permission="MODERATION_READ"><ModerationDetails /></PermissionBoundary>} />
                          <Route path="privacy" element={<PermissionBoundary permission="PRIVACY_READ"><Privacy /></PermissionBoundary>} />
                          <Route path="privacy/:id" element={<PermissionBoundary permission="PRIVACY_READ"><PrivacyDetails /></PermissionBoundary>} />
                          <Route path="audit" element={<PermissionBoundary permission="AUDIT_READ"><Audit /></PermissionBoundary>} />
                          <Route path="settings" element={<PermissionBoundary permission="COMMUNITY_READ"><Settings /></PermissionBoundary>} />
                          <Route path="*" element={<NotFound />} />
                        </Route>
                      </Route>
                      <Route element={<Layout />}>
                        <Route path="manage-admins" element={<PermissionBoundary permission="ADMIN_PROVISION">
                          <ConfirmProvider><ManageAdmins /></ConfirmProvider>
                        </PermissionBoundary>} />
                      </Route>
                      <Route element={<PlatformBoundary requireSci={false} />}>
                        <Route element={<Layout />}>
                          <Route path="platform/errors" element={<ErrorMonitor />} />
                        </Route>
                      </Route>
                      <Route path="platform" element={<PlatformBoundary />}>
                        <Route element={<Layout />}>
                          <Route index element={<Navigate replace to="sci" />} />
                          <Route path="communities" element={<Communities />} />
                          <Route path="sci" element={<SciGovernance />} />
                          <Route path="sci/:id" element={<SciChangeDetails />} />
                          <Route path="system" element={<Settings />} />
                          <Route path="*" element={<NotFound />} />
                        </Route>
                      </Route>
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                </AdminContextGate>
              </BrowserRouter>
            </ToastProvider>
          </QueryClientProvider>
        </AuthGate>
      </ErrorBoundary>
    </StrictMode>,
  );
}

void bootstrap();
