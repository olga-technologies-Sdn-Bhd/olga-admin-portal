import { useState, type FormEvent } from 'react';
import { config } from '../config';
import { ThemeToggle } from '../components/ThemeToggle';
import { basicLogin, type BasicSession } from './basic';

type Props =
  | { mode: 'basic'; onBasicLogin: (s: BasicSession) => void }
  | { mode: 'entra'; onEntraLogin: () => Promise<void> };

export function LoginPage(props: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (props.mode !== 'basic') return;
    setBusy(true);
    setError(null);
    const result = await basicLogin(username, password).catch(() => null);
    setBusy(false);
    if (!result) { setError('Sign-in could not start. Please try again.'); return; }
    if (result.ok) { props.onBasicLogin(result.session); return; }
    setPassword('');
    setError(result.reason === 'locked'
      ? `Too many failed attempts. Try again in ${Math.ceil((result.retryInMs ?? 0) / 1000)} seconds.`
      : 'Incorrect username or password.');
  };

  const signInWithMicrosoft = async () => {
    if (props.mode !== 'entra') return;
    setBusy(true);
    setError(null);
    try {
      await props.onEntraLogin();
    } catch {
      setError('Microsoft sign-in could not start. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <aside className="login-hero">
        <div className="brand"><span className="logo" aria-hidden /> Ol-ga Admin</div>
        <div>
          <h2>Manage your Ol-ga workspace</h2>
          <p>Run events, manage people and venues, and review safety cases and personal data requests.</p>
        </div>
      </aside>
      <div className="login-side">
      <div className="login-theme"><ThemeToggle /></div>
      <div className="login-panel">
        <div className="login-brand">
          <span className="logo" aria-hidden />
          <h1>Sign in to Ol-ga Admin</h1>
        </div>

        {props.mode === 'entra' ? (
          <>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-block" disabled={busy} onClick={() => void signInWithMicrosoft()}>{busy ? 'Opening sign-in…' : 'Sign in with work email'}</button>
          </>
        ) : (
          <form className="login-form" onSubmit={submit} noValidate>
            <label htmlFor="username">Username</label>
            <input id="username" autoComplete="username" autoFocus required value={username}
              onChange={(e) => setUsername(e.target.value)} disabled={busy} />

            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required
                value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
              <button type="button" className="link-btn" onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>

            {error && <p className="form-error" role="alert">{error}</p>}

            <button type="submit" className="btn btn-primary btn-block" disabled={busy || !username || !password}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}

        <p className="login-foot muted">{config().environment.toUpperCase()} environment</p>
      </div>
      </div>
    </div>
  );
}
