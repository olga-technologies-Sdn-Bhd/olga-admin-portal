import { Component, createContext, useCallback, useContext, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { Modal } from './ui';

// ---------- Toasts ----------

type ToastKind = 'success' | 'error';
interface Toast { id: number; kind: ToastKind; message: string }
const ToastContext = createContext<(kind: ToastKind, message: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const push = useCallback((kind: ToastKind, message: string) => {
    const id = ++nextId.current;
    setToasts((t) => [...t, { id, kind, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 8000 : 4000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast toast-${t.kind}`}>{t.message}</div>)}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

// ---------- Confirm dialog ----------

interface ConfirmOptions { title: string; message: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean; details?: ReactNode; initialReason?: string }
type Pending = ConfirmOptions & { withReason?: boolean; resolve: (ok: boolean, reason: string) => void };
const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);
const ReasonConfirmContext = createContext<(o: ConfirmOptions) => Promise<string | null>>(async () => null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const pendingRef = useRef<Pending | null>(null);
  const confirm = useCallback((options: ConfirmOptions) => {
    if (pendingRef.current) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next = { ...options, resolve: (ok: boolean) => resolve(ok) };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);
  const confirmReason = useCallback((options: ConfirmOptions) => {
    if (pendingRef.current) return Promise.resolve(null);
    setReason(options.initialReason ?? '');
    return new Promise<string | null>((resolve) => {
      const next = { ...options, withReason: true, resolve: (ok: boolean, value: string) => resolve(ok ? value : null) };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  useEffect(() => () => {
    pendingRef.current?.resolve(false, '');
    pendingRef.current = null;
  }, []);

  const close = (ok: boolean) => {
    pendingRef.current?.resolve(ok, reason.trim());
    pendingRef.current = null;
    setPending(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      <ReasonConfirmContext.Provider value={confirmReason}>
      {children}
      {pending && (
        <Modal title={pending.title} subtitle={pending.message} onClose={() => close(false)} actions={<>
          <button type="button" className="btn" onClick={() => close(false)} autoFocus>{pending.cancelLabel ?? 'Cancel'}</button>
          <button type="button" className={`btn ${pending.danger ? 'btn-danger-solid' : 'btn-primary'}`} disabled={pending.withReason && !reason.trim()} onClick={() => close(true)}>
            {pending.confirmLabel ?? 'Confirm'}
          </button>
        </>}>
          {pending.details}
          {pending.withReason && <div className="form compact-form"><label>Reason
            <span className="hint">Add a short operational reason. Avoid including sensitive personal information.</span>
            <textarea value={reason} maxLength={500} required onChange={(event) => setReason(event.target.value)} />
          </label></div>}
        </Modal>
      )}
      </ReasonConfirmContext.Provider>
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);
export const useReasonConfirm = () => useContext(ReasonConfirmContext);

// ---------- Error boundary ----------

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Unhandled UI error', error, info.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card pad">
        <h2>Something went wrong</h2>
        <p className="muted">This page hit an unexpected error. Reload to try again.</p>
        <button className="btn" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
