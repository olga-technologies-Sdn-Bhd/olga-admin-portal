import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import { Icon, type IconName } from './icons';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
}

const tone: Record<string, string> = {
  ACTIVE: 'ok', PUBLISHED: 'ok', ACTIONED: 'ok', APPROVED: 'ok', COMPLETED: 'neutral', CLOSED: 'neutral', REGISTERED: 'primary', CHECKED_IN: 'ok',
  DRAFT: 'neutral', PENDING: 'warn', PENDING_REVIEW: 'warn', OPEN: 'warn', TRIAGED: 'info', VERIFIED: 'info', PROCESSING: 'info', FIRST_APPROVED: 'info',
  HIDDEN: 'bad', CANCELLED: 'bad', REJECTED: 'bad', FAILED: 'bad', RETIRED: 'neutral', HIGH: 'bad', URGENT: 'bad', NORMAL: 'neutral', LOW: 'neutral',
};

export function Badge({ value, toneOverride }: { value: string; toneOverride?: string }) {
  return <span className={`badge badge-${toneOverride ?? tone[value] ?? 'neutral'}`}>{statusLabel(value)}</span>;
}

export function statusLabel(value: string) {
  if (value === 'HIDDEN') return 'Suspended';
  if (value === 'TRIAGED') return 'Reviewed';
  if (value === 'ACTIONED') return 'Closed: action recorded';
  const words = value.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function ListCount({ count, singular, plural = `${singular}s` }: { count?: number; singular: string; plural?: string }) {
  return count === undefined ? null : <span className="list-count muted" role="status">{count.toLocaleString()} {count === 1 ? singular : plural}</span>;
}

export function StatCard({ label, value, icon, tone: t = 'primary' }: { label: string; value: number | string; icon: IconName; tone?: string }) {
  return (
    <div className="card stat">
      <span className={`stat-icon tone-${t}`}><Icon name={icon} /></span>
      <div className="stat-body"><span>{label}</span><strong>{value}</strong></div>
    </div>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return <div className="loading-state" role="status">
    <span className="logo loading-mark" aria-hidden="true" />
    <span>{label}</span>
  </div>;
}

export function QueryState({ isLoading, error, empty, emptyText = 'No results.', emptyIcon = 'check', onRetry }:
  { isLoading: boolean; error: unknown; empty?: boolean; emptyText?: string; emptyIcon?: IconName; onRetry?: () => void }) {
  if (isLoading) return <LoadingState />;
  if (error) return <div className="query-error pad"><p className="error" role="alert">Couldn’t load this information. {errorMessage(error)}</p>{onRetry && <button type="button" className="btn btn-sm" onClick={onRetry}>Try again</button>}</div>;
  if (empty) {
    return (
      <div className="empty">
        <span className="stat-icon tone-primary"><Icon name={emptyIcon} /></span>
        <p className="muted">{emptyText}</p>
      </div>
    );
  }
  return null;
}

export function SortableHeader({ label, active, direction, onSort }: {
  label: string; active: boolean; direction: 'asc' | 'desc'; onSort: () => void;
}) {
  return (
    <th aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button className="sort-button" onClick={onSort}>
        {label}<span aria-hidden>{active ? (direction === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  );
}

export function FilterSummary({ labels, onClear }: { labels: string[]; onClear: () => void }) {
  if (!labels.length) return null;
  return (
    <div className="filter-summary" aria-label="Active filters">
      <span className="muted">Filtered by</span>
      {labels.map((label) => <span className="filter-chip" key={label}>{label}</span>)}
      <button className="link-btn" onClick={onClear}>Clear filters</button>
    </div>
  );
}

export function ActionMenu({ label = 'More actions', children }: { label?: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const actions = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const menu = actions.current;
    const button = trigger.current;
    if (!menu || !button) return;
    let open = false;
    const dismiss = (event: Event) => {
      if (event.target === menu || (event.target instanceof Node && menu.contains(event.target))) return;
      if (open && menu.matches(':popover-open')) menu.hidePopover();
    };
    const position = () => {
      open = menu.matches(':popover-open');
      if (!open) {
        window.removeEventListener('resize', dismiss);
        document.removeEventListener('scroll', dismiss, true);
        delete menu.dataset.positioned;
        return;
      }
      const anchor = button.getBoundingClientRect();
      const gap = 6;
      const edge = 8;
      const below = window.innerHeight - anchor.bottom - gap - edge;
      const above = anchor.top - gap - edge;
      const opensAbove = menu.scrollHeight > below && above > below;
      menu.style.maxHeight = `${Math.max(0, opensAbove ? above : below)}px`;
      const left = Math.max(edge, Math.min(anchor.right - menu.offsetWidth, window.innerWidth - menu.offsetWidth - edge));
      menu.style.left = `${left}px`;
      menu.style.top = `${opensAbove ? anchor.top - gap - menu.offsetHeight : anchor.bottom + gap}px`;
      menu.dataset.positioned = 'true';
      menu.querySelector<HTMLElement>('button:not(:disabled), a[href]')?.focus({ preventScroll: true });
      window.addEventListener('resize', dismiss);
      document.addEventListener('scroll', dismiss, true);
    };
    menu.addEventListener('toggle', position);
    return () => {
      menu.removeEventListener('toggle', position);
      window.removeEventListener('resize', dismiss);
      document.removeEventListener('scroll', dismiss, true);
    };
  }, []);

  return (
    <>
      <button ref={trigger} type="button" className="btn btn-sm" popoverTarget={id} aria-label={label} title={label}><Icon name="more" /></button>
      <div ref={actions} id={id} popover="auto" className="action-menu-popover" role="group" aria-label={label} onClick={(event) => {
        if (!(event.target instanceof Element) || !event.target.closest('button:not(:disabled), a[href]')) return;
        actions.current?.hidePopover();
        trigger.current?.focus({ preventScroll: true });
      }}>{children}</div>
    </>
  );
}

const adminErrorCopy: Record<string, string> = {
  ERROR_MONITOR_RANGE_INVALID: 'Choose a past interval of up to seven days within the last 30 days.',
  ERROR_MONITOR_NOT_CONFIGURED: 'Log access has not been configured for this environment.',
  ERROR_MONITOR_INCOMPLETE: 'Azure returned incomplete logs. Try a shorter time range.',
  ERROR_MONITOR_UNAVAILABLE: 'Azure logs are unavailable. Retry or check the Core API workspace permissions.',
  PRIVACY_COMPLETION_EVIDENCE_REQUIRED: 'Complete the required work and record its evidence before closing this request.',
  RESOURCE_VERSION_CONFLICT: 'Someone updated this record. Load the latest version and review your changes before saving.',
  IF_MATCH_REQUIRED: 'Load the latest version before saving.',
  REPORT_WORKFLOW_CONFLICT: 'This case has changed. Refresh it before assigning or escalating it.',
  REPORT_ASSIGNED_TO_ANOTHER_ADMIN: 'This case is assigned to another administrator. Ask them to release it or use the escalation workflow.',
  ADMIN_REASON_REQUIRED: 'Enter a reason before saving this decision.',
  ADMIN_SELF_REVOCATION_NOT_ALLOWED: 'Ask another authorized administrator to revoke your access.',
  EVENT_HAS_ATTENDANCE_HISTORY: 'This event has registration or live-session history. Create a new event to reschedule it.',
  EVENT_ALREADY_ENDED: 'This event has ended. Refresh to see the latest status.',
  LIVE_SESSION_CHANGED: 'The attendee has a different live session now. Refresh before ending it.',
  VENUE_IN_USE: 'Move or close the upcoming and live events at this venue before retiring it.',
  VENUE_TIMEZONE_IN_USE: 'The time zone cannot change while an upcoming or live event uses this venue.',
  VENUE_DETAILS_REQUIRED: 'Enter the venue type and full address.',
  VENUE_DETAILS_INVALID: 'Review the venue details and field lengths.',
  VENUE_COORDINATES_INVALID: 'Enter valid latitude and longitude together.',
  VENUE_IMAGE_SIZE_INVALID: 'Choose a file no larger than 5 MB.',
  VENUE_IMAGE_TYPE_INVALID: 'Choose a JPEG, PNG, or WebP image.',
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const message = adminErrorCopy[error.code] ?? (error.status === 401 ? 'Your session has expired. Sign in again.'
      : error.status === 403 ? 'You do not have permission for this action.'
      : error.status === 404 ? 'This record is unavailable.'
          : error.status === 409 ? 'This change is no longer available. Refresh the page and try again.'
            : error.status === 412 ? 'Someone updated this record. Refresh it and review the latest version.'
              : `Try again. Error code: ${error.code}.`);
    return `${message}${error.correlationId ? ` (ref ${error.correlationId})` : ''}`;
  }
  return error instanceof Error ? error.message : String(error);
}

export const fmtDate = (iso: string | null, timeZone?: string) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone }) : '—';

export function personalDataRequestLabel(type: string) {
  const labels: Record<string, string> = {
    ACCESS: 'Access personal data', CORRECT: 'Correct personal data', DELETE: 'Delete account data',
    EXPORT: 'Download a copy of personal data', CONSENT_SUPPORT: 'Help with consent',
  };
  return labels[type] ?? statusLabel(type);
}

/** Refresh time-based statuses while a screen remains open. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 30_000);
    const visible = () => { if (document.visibilityState === 'visible') update(); };
    document.addEventListener('visibilitychange', visible);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); };
  }, []);
  return now;
}

/** Native <dialog> modal with a title bar. Rendered only while open. */
export function Modal({ title, subtitle, onClose, closeDisabled = false, wide, actions, children }: { title: string; subtitle?: string; onClose: () => void; closeDisabled?: boolean; wide?: boolean; actions?: ReactNode; children?: ReactNode }) {
  const titleId = useId();
  const descriptionId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    return () => { if (dialog?.open) dialog.close?.(); };
  }, []);
  return (
    <dialog ref={ref} className={`dialog${wide ? ' wide' : ''}`} onCancel={(e) => { e.preventDefault(); if (!closeDisabled) onClose(); }}
      aria-labelledby={titleId} aria-describedby={subtitle ? descriptionId : undefined}>
      <div className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-btn" onClick={onClose} disabled={closeDisabled} aria-label="Close"><Icon name="x" /></button>
      </div>
      {(subtitle || children) && <div className="dialog-body">
        {subtitle && <p id={descriptionId} className="dialog-description">{subtitle}</p>}
        {children}
      </div>}
      {actions && <div className="dialog-actions dialog-footer">{actions}</div>}
    </dialog>
  );
}
