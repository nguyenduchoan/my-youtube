import "server-only";

export type SessionMode = "PARENT" | "CHILD";
export type VideoSourceType = "DIRECT_VIDEO";
export type VideoPlayability = "UNKNOWN" | "PLAYABLE" | "UNPLAYABLE";
export type ReviewStatus = "PENDING" | "APPROVED" | "REJECTED";
export type ReviewDecision = Exclude<ReviewStatus, "PENDING">;
export type IdempotencyOperation =
  | "ADD_VIDEO"
  | "REVIEW_VIDEO"
  | "REVOKE_VIDEO";
export type AuditOutcome = "SUCCESS" | "CONFLICT" | "DENIED";
export type JsonPrimitive = boolean | number | string | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export interface Household {
  id: string;
  label: string;
  createdAt: Date;
}

export interface ParentUser {
  id: string;
  householdId: string;
  authSubject: string;
  createdAt: Date;
}

export interface ChildProfile {
  id: string;
  householdId: string;
  profileKey: string;
  pinVerifier: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PinRateLimit {
  householdId: string;
  childProfileId: string;
  failedAttempts: number;
  windowStartedAt: Date | null;
  lockedUntil: Date | null;
  verificationToken: string | null;
  verificationExpiresAt: Date | null;
  version: number;
  updatedAt: Date;
}

export interface AppSession {
  id: string;
  householdId: string;
  parentUserId: string;
  childProfileId: string | null;
  mode: SessionMode;
  version: number;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Source {
  id: string;
  householdId: string;
  sourceType: VideoSourceType;
  sourceIdentifier: string;
  submittedByParentUserId: string;
  createdAt: Date;
}

export interface Video {
  id: string;
  youtubeVideoId: string;
  title: string | null;
  channelId: string | null;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  publishedAt: Date | null;
  embeddable: boolean;
  playability: VideoPlayability;
  metadataCheckedAt: Date | null;
  metadataFreshUntil: Date | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SourceVideo {
  id: string;
  householdId: string;
  sourceId: string;
  videoId: string;
  createdAt: Date;
}

export interface VideoReview {
  id: string;
  householdId: string;
  sourceVideoId: string;
  reviewStatus: ReviewStatus;
  riskFlags: string[];
  reviewedByParentUserId: string | null;
  reviewedAt: Date | null;
  revokedAt: Date | null;
  revokedByParentUserId: string | null;
  revokeReason: string | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewQueueItem {
  source: Source;
  video: Video;
  sourceVideo: SourceVideo;
  review: VideoReview;
}

export interface EligibleChildVideo {
  sourceVideoId: string;
  videoId: string;
  youtubeVideoId: string;
  title: string | null;
  channelId: string | null;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  publishedAt: Date | null;
  version: number;
  metadataFreshUntil: Date | null;
}

export interface IdempotencyRecord {
  id: string;
  householdId: string;
  actorParentUserId: string;
  operation: IdempotencyOperation;
  idempotencyKey: string;
  requestFingerprint: string;
  responseStatus: number;
  responseBody: JsonObject;
  createdAt: Date;
}

export interface IdempotencyReservation {
  id: string;
  householdId: string;
  actorParentUserId: string;
  operation: IdempotencyOperation;
  idempotencyKey: string;
  requestFingerprint: string;
  reservationToken: string;
  leaseExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuditEvent {
  id: string;
  householdId: string;
  actorParentUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId: string | null;
  outcome: AuditOutcome;
  createdAt: Date;
}

export interface HouseholdRow {
  id: string;
  label: string;
  created_at: Date;
}

export interface ParentUserRow {
  id: string;
  household_id: string;
  auth_subject: string;
  created_at: Date;
}

export interface ChildProfileRow {
  id: string;
  household_id: string;
  profile_key: string;
  pin_verifier: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export interface PinRateLimitRow {
  household_id: string;
  child_profile_id: string;
  failed_attempts: number;
  window_started_at: Date | null;
  locked_until: Date | null;
  verification_token: string | null;
  verification_expires_at: Date | null;
  version: number;
  updated_at: Date;
}

export interface AppSessionRow {
  id: string;
  household_id: string;
  parent_user_id: string;
  child_profile_id: string | null;
  mode: SessionMode;
  version: number;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface SourceRow {
  source_id: string;
  source_household_id: string;
  source_type: VideoSourceType;
  source_identifier: string;
  submitted_by_parent_user_id: string;
  source_created_at: Date;
}

export interface VideoRow {
  video_id: string;
  youtube_video_id: string;
  title: string | null;
  channel_id: string | null;
  channel_title: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  published_at: Date | null;
  embeddable: boolean;
  playability: VideoPlayability;
  metadata_checked_at: Date | null;
  metadata_fresh_until: Date | null;
  video_version: number;
  video_created_at: Date;
  video_updated_at: Date;
}

export interface SourceVideoRow {
  source_video_id: string;
  source_video_household_id: string;
  source_id: string;
  linked_video_id: string;
  source_video_created_at: Date;
}

export interface VideoReviewRow {
  review_id: string;
  review_household_id: string;
  review_source_video_id: string;
  review_status: ReviewStatus;
  risk_flags: string[];
  reviewed_by_parent_user_id: string | null;
  reviewed_at: Date | null;
  revoked_at: Date | null;
  revoked_by_parent_user_id: string | null;
  revoke_reason: string | null;
  review_version: number;
  review_created_at: Date;
  review_updated_at: Date;
}

export interface EligibleChildVideoRow {
  source_video_id: string;
  video_id: string;
  youtube_video_id: string;
  title: string | null;
  channel_id: string | null;
  channel_title: string | null;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  published_at: Date | null;
  video_version: number;
  metadata_fresh_until: Date | null;
}

export interface IdempotencyRecordRow {
  id: string;
  household_id: string;
  actor_parent_user_id: string;
  operation: IdempotencyOperation;
  idempotency_key: string;
  request_fingerprint: string;
  response_status: number;
  response_body: JsonObject;
  created_at: Date;
}

export interface IdempotencyReservationRow {
  id: string;
  household_id: string;
  actor_parent_user_id: string;
  operation: IdempotencyOperation;
  idempotency_key: string;
  request_fingerprint: string;
  reservation_token: string;
  lease_expires_at: Date;
  created_at: Date;
  updated_at: Date;
}

export interface AuditEventRow {
  id: string;
  household_id: string;
  actor_parent_user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string;
  request_id: string | null;
  outcome: AuditOutcome;
  created_at: Date;
}

export function mapHouseholdRow(row: HouseholdRow): Household {
  return { id: row.id, label: row.label, createdAt: row.created_at };
}

export function mapParentUserRow(row: ParentUserRow): ParentUser {
  return {
    id: row.id,
    householdId: row.household_id,
    authSubject: row.auth_subject,
    createdAt: row.created_at,
  };
}

export function mapChildProfileRow(row: ChildProfileRow): ChildProfile {
  return {
    id: row.id,
    householdId: row.household_id,
    profileKey: row.profile_key,
    pinVerifier: row.pin_verifier,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapPinRateLimitRow(row: PinRateLimitRow): PinRateLimit {
  return {
    householdId: row.household_id,
    childProfileId: row.child_profile_id,
    failedAttempts: row.failed_attempts,
    windowStartedAt: row.window_started_at,
    lockedUntil: row.locked_until,
    verificationToken: row.verification_token,
    verificationExpiresAt: row.verification_expires_at,
    version: row.version,
    updatedAt: row.updated_at,
  };
}

export function mapAppSessionRow(row: AppSessionRow): AppSession {
  return {
    id: row.id,
    householdId: row.household_id,
    parentUserId: row.parent_user_id,
    childProfileId: row.child_profile_id,
    mode: row.mode,
    version: row.version,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapVideoRow(row: VideoRow): Video {
  return {
    id: row.video_id,
    youtubeVideoId: row.youtube_video_id,
    title: row.title,
    channelId: row.channel_id,
    channelTitle: row.channel_title,
    thumbnailUrl: row.thumbnail_url,
    durationSeconds: row.duration_seconds,
    publishedAt: row.published_at,
    embeddable: row.embeddable,
    playability: row.playability,
    metadataCheckedAt: row.metadata_checked_at,
    metadataFreshUntil: row.metadata_fresh_until,
    version: row.video_version,
    createdAt: row.video_created_at,
    updatedAt: row.video_updated_at,
  };
}

export function mapReviewQueueItemRow(
  row: SourceRow & VideoRow & SourceVideoRow & VideoReviewRow,
): ReviewQueueItem {
  return {
    source: {
      id: row.source_id,
      householdId: row.source_household_id,
      sourceType: row.source_type,
      sourceIdentifier: row.source_identifier,
      submittedByParentUserId: row.submitted_by_parent_user_id,
      createdAt: row.source_created_at,
    },
    video: mapVideoRow(row),
    sourceVideo: {
      id: row.source_video_id,
      householdId: row.source_video_household_id,
      sourceId: row.source_id,
      videoId: row.linked_video_id,
      createdAt: row.source_video_created_at,
    },
    review: mapVideoReviewRow(row),
  };
}

export function mapVideoReviewRow(row: VideoReviewRow): VideoReview {
  return {
    id: row.review_id,
    householdId: row.review_household_id,
    sourceVideoId: row.review_source_video_id,
    reviewStatus: row.review_status,
    riskFlags: row.risk_flags,
    reviewedByParentUserId: row.reviewed_by_parent_user_id,
    reviewedAt: row.reviewed_at,
    revokedAt: row.revoked_at,
    revokedByParentUserId: row.revoked_by_parent_user_id,
    revokeReason: row.revoke_reason,
    version: row.review_version,
    createdAt: row.review_created_at,
    updatedAt: row.review_updated_at,
  };
}

export function mapEligibleChildVideoRow(
  row: EligibleChildVideoRow,
): EligibleChildVideo {
  return {
    sourceVideoId: row.source_video_id,
    videoId: row.video_id,
    youtubeVideoId: row.youtube_video_id,
    title: row.title,
    channelId: row.channel_id,
    channelTitle: row.channel_title,
    thumbnailUrl: row.thumbnail_url,
    durationSeconds: row.duration_seconds,
    publishedAt: row.published_at,
    version: row.video_version,
    metadataFreshUntil: row.metadata_fresh_until,
  };
}

export function mapIdempotencyRecordRow(
  row: IdempotencyRecordRow,
): IdempotencyRecord {
  return {
    id: row.id,
    householdId: row.household_id,
    actorParentUserId: row.actor_parent_user_id,
    operation: row.operation,
    idempotencyKey: row.idempotency_key,
    requestFingerprint: row.request_fingerprint,
    responseStatus: row.response_status,
    responseBody: row.response_body,
    createdAt: row.created_at,
  };
}

export function mapIdempotencyReservationRow(
  row: IdempotencyReservationRow,
): IdempotencyReservation {
  return {
    id: row.id,
    householdId: row.household_id,
    actorParentUserId: row.actor_parent_user_id,
    operation: row.operation,
    idempotencyKey: row.idempotency_key,
    requestFingerprint: row.request_fingerprint,
    reservationToken: row.reservation_token,
    leaseExpiresAt: row.lease_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapAuditEventRow(row: AuditEventRow): AuditEvent {
  return {
    id: row.id,
    householdId: row.household_id,
    actorParentUserId: row.actor_parent_user_id,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    requestId: row.request_id,
    outcome: row.outcome,
    createdAt: row.created_at,
  };
}

export function isReviewDecision(
  reviewStatus: ReviewStatus,
): reviewStatus is ReviewDecision {
  return reviewStatus === "APPROVED" || reviewStatus === "REJECTED";
}

export function requirePageLimit(limit: number | undefined): number {
  if (limit === undefined) {
    return 50;
  }

  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Page limit must be an integer between 1 and 100.");
  }

  return limit;
}
