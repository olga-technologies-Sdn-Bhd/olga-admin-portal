// Mirrors Olga.Core.Contracts admin records (camelCased by the API client).
// Status values match the database check constraints.

export type ProfileStatus = 'DRAFT' | 'PENDING_REVIEW' | 'ACTIVE' | 'HIDDEN';
export const PROFILE_STATUSES: ProfileStatus[] = ['ACTIVE', 'DRAFT', 'PENDING_REVIEW', 'HIDDEN'];

export interface Versioned {
  /** Strong HTTP entity tag derived from the database row_version. */
  etag: string;
}

export interface AdminCommunity {
  etag?: string;
  communityId: string;
  name: string;
  status: 'ACTIVE' | string;
  defaultLocale: string;
}

export interface AdminContext {
  actorId: string;
  displayName: string;
  isPlatformAdmin: boolean;
  roles: string[];
  permissions: string[];
  communities: AdminCommunity[];
}

export interface AuditEvent {
  correlationId?: string | null;
  auditEventId: number;
  action: string;
  actorId: string | null;
  resourceType: string | null;
  resourceId: string | null;
  occurredAt: string;
}

export interface AdminMember extends Versioned {
  memberId: string;
  displayName: string;
  headline: string | null;
  roleCategory: string | null;
  profileStatus: ProfileStatus;
  visibility: string;
  completenessScore: number;
  organization?: string | null;
  industry?: string | null;
  city?: string | null;
  offeringCount?: number | null;
  matchingReady?: boolean | null;
  emailVerified?: boolean | null;
  phoneVerified?: boolean | null;
  createdAt: string;
  updatedAt: string;
}

export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export const EVENT_STATUSES: EventStatus[] = ['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'CANCELLED'];

export interface AdminEvent extends Versioned {
  cancellationReason?: string | null;
  eventId: string;
  communityId: string;
  name: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  status: EventStatus;
  liveModeEnabled: boolean;
  checkInRequired: boolean;
  venueId: string | null;
  venue: string | null;
  attendeeCount: number;
  liveCount: number;
  createdAt: string;
  updatedAt: string;
  hostMemberId?: string | null;
  origin?: 'ADMIN' | 'MEMBER';
  capacity?: number | null;
  minAttendees?: number | null;
  theme?: string | null;
  venuePackageId?: string | null;
  venuePackage?: string | null;
  customVenueText?: string | null;
}

export interface EventInput {
  name: string;
  description: string | null;
  startsAt: string;
  endsAt: string;
  venueId: string | null;
  liveModeEnabled: boolean;
  hostMemberId?: string | null;
  capacity?: number | null;
  minAttendees?: number | null;
  theme?: string | null;
  venuePackageId?: string | null;
  customVenueText?: string | null;
}

export interface EventReportSummary {
  registrations: number;
  checkIns: number;
  noShows: number;
  connectionsMade: number;
  matches: number | null;
}

export interface Attendee {
  memberId: string;
  displayName: string;
  headline: string | null;
  status: string;
  registeredAt: string;
  checkedInAt: string | null;
  isLive: boolean;
}

export interface VenueDetails {
  venueType: string | null;
  cuisines: string[];
  description: string | null;
  venueGroup: string | null;
  locality: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  contactPhone: string | null;
}

export type VenueAvailability = 'COMMUNITY' | 'PLATFORM';

export interface Venue extends Versioned {
  venueId: string;
  availability?: VenueAvailability;
  ownerCommunityId?: string;
  availableForBooking?: boolean;
  name: string;
  countryCode: string;
  region: string | null;
  city: string | null;
  timezoneId: string;
  status: string;
  createdAt: string;
  details?: VenueDetails;
}

export interface VenueInput {
  availability?: VenueAvailability;
  name: string;
  countryCode: string;
  timezoneId: string;
  city: string | null;
  region: string | null;
  details?: VenueDetails;
}

export interface VenuePackage extends Versioned {
  venuePackageId: string;
  venueId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  minGuests: number;
  maxGuests: number;
  status: 'ACTIVE' | 'RETIRED';
}

export interface VenuePackageInput {
  venueId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  minGuests: number;
  maxGuests: number;
  status?: 'ACTIVE' | 'RETIRED';
}

export type ReportStatus = 'OPEN' | 'TRIAGED' | 'ACTIONED' | 'CLOSED';

export interface ModerationReport extends Versioned {
  assignedAdminPrincipalId?: string | null;
  assignedAdminName?: string | null;
  escalatedAt?: string | null;
  reportId: string;
  sourceType: string;
  subjectMemberId: string | null;
  subjectDisplayName: string | null;
  resourceType: string | null;
  resourceId: string | null;
  priority: string;
  status: ReportStatus;
  createdAt: string;
  closedAt: string | null;
}

export type PrivacyStatus = 'OPEN' | 'VERIFIED' | 'PROCESSING' | 'COMPLETED' | 'REJECTED';

export interface PrivacyRequest extends Versioned {
  needsAttention?: boolean;
  attentionRequiredAt?: string | null;
  displayStatus?: string | null;
  tasks?: { domainCode: string; actionType: string; status: string; attemptCount: number;
    evidenceCode: string | null; lastErrorCode: string | null; completedAt: string | null; nextAttemptAt: string | null }[];
  canComplete?: boolean;
  exportGeneratedAt?: string | null;
  privacyRequestId: string;
  memberId: string;
  memberDisplayName?: string | null;
  requestType: string;
  status: PrivacyStatus;
  createdAt: string;
  dueAt: string | null;
  verifiedAt: string | null;
  completedAt: string | null;
}

export interface DashboardStats {
  totalMembers: number;
  activeMembers: number;
  upcomingEvents: number;
  openReports: number;
  pendingPrivacyRequests: number;
  connectionsLast7Days: number;
}

export interface SciAdminOverview {
  memberStateCount: number;
  readyCount: number;
  recalculatingCount: number;
  totalSciCount: number;
  pendingApprovalCount: number;
  failedScoringJobCount: number;
  pendingScoringJobCount?: number;
  awaitingPublicationCount?: number;
  skippedCandidateCount?: number;
  stalledProjectionCount?: number;
  estimatedContributionCount?: number;
  confirmedContributionCount?: number;
  estimatedMembershipMismatchCount?: number;
  membershipMismatchCount?: number;
  asOf: string;
}

export interface SciAdminConfiguration extends Versioned {
  scoringConfigId: string;
  scorerVersion: string;
  status: string;
  semanticWeight: number;
  complementarityWeight: number;
  recencyWeight: number;
  estimatedScoreCap: number;
  waitlistThreshold: number;
  networkThreshold: number;
  recencyFullDays: number;
  recencyDecayDays: number;
  estimatedRecency: number;
  productConfigId: string;
  initialGoalValue: number;
  nextGoalIncrement: number | null;
  relationshipInactivityDays: number;
  outcomeValidityDays: number;
  reachOutDefaultThreshold: number;
  productStatus: string;
}

export type SciChangeType = 'CORE_RULE' | 'OPERATIONAL_SETTING' | 'SCORING_CALIBRATION' | 'FULL_RESCORE' | 'OUTCOME_CORRECTION';
export interface SciChangeProposal {
  changeType: SciChangeType;
  resourceType: string;
  resourceId: string;
  payload: Record<string, unknown>;
}

export interface SciChangeApproval extends Versioned {
  changeApprovalId: string;
  changeType: SciChangeType;
  resourceType: string;
  resourceId: string;
  payload: Record<string, unknown>;
  payloadHash: string;
  requestedBy: string;
  requestedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  status: string;
  appliedAt: string | null;
  allowedActions: ('APPROVE' | 'REJECT' | 'APPLY')[];
}

export interface SciChangeApprovalPage {
  items: SciChangeApproval[];
  nextCursor: string | null;
}
