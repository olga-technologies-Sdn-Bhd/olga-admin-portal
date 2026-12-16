import type { IconName } from '../components/icons';

type NavItem = { to: string; label: string; icon: IconName; permission: string; end?: boolean };

export const companyItems: NavItem[] = [
  { to: 'overview', label: 'Overview', icon: 'dashboard', permission: 'STATS_READ', end: true },
  { to: 'events', label: 'Events', icon: 'calendar', permission: 'EVENT_READ' },
  { to: 'members', label: 'People', icon: 'users', permission: 'MEMBER_READ' },
  { to: 'venues', label: 'Venues', icon: 'venue', permission: 'VENUE_READ' },
  { to: 'moderation', label: 'Safety & moderation', icon: 'flag', permission: 'MODERATION_READ' },
  { to: 'privacy', label: 'Personal data requests', icon: 'lock', permission: 'PRIVACY_READ' },
  { to: 'audit', label: 'Audit log', icon: 'activity', permission: 'AUDIT_READ' },
  { to: 'settings', label: 'Company settings', icon: 'settings', permission: 'COMMUNITY_READ' },
];

export const companyLandingPage = (permissions: string[]) =>
  companyItems.find((item) => permissions.includes(item.permission))?.to ?? 'overview';
