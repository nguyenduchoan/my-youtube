import "server-only";

import { randomUUID } from "node:crypto";

import type { Pool, QueryResultRow } from "pg";

import {
  mapAppSessionRow,
  mapAuditEventRow,
  mapChildProfileRow,
  mapEligibleChildVideoRow,
  mapHouseholdRow,
  mapIdempotencyRecordRow,
  mapIdempotencyReservationRow,
  mapParentUserRow,
  mapPinRateLimitRow,
  mapReviewQueueItemRow,
  mapVideoRow,
  requirePageLimit,
  type AppSession,
  type AppSessionRow,
  type AuditEvent,
  type AuditEventRow,
  type AuditOutcome,
  type ChildProfile,
  type ChildProfileRow,
  type EligibleChildVideo,
  type EligibleChildVideoRow,
  type Household,
  type HouseholdRow,
  type IdempotencyOperation,
  type IdempotencyRecord,
  type IdempotencyRecordRow,
  type IdempotencyReservation,
  type IdempotencyReservationRow,
  type JsonObject,
  type ParentUser,
  type ParentUserRow,
  type PinRateLimit,
  type PinRateLimitRow,
  type ReviewDecision,
  type ReviewQueueItem,
  type ReviewStatus,
  type SessionMode,
  type SourceRow,
  type SourceVideoRow,
  type Video,
  type VideoPlayability,
  type VideoReviewRow,
  type VideoRow,
} from "@/server/persistence/types";

export type DatabaseExecutor = Pick<Pool, "query">;

type ReviewQueueRow = SourceRow & VideoRow & SourceVideoRow & VideoReviewRow;

const householdColumns = `
  id,
  label,
  created_at
`;

const parentUserColumns = `
  id,
  household_id,
  auth_subject,
  created_at
`;

const childProfileColumns = `
  id,
  household_id,
  profile_key,
  pin_verifier,
  version,
  created_at,
  updated_at
`;

const pinRateLimitColumns = `
  household_id,
  child_profile_id,
  failed_attempts,
  window_started_at,
  locked_until,
  verification_token,
  verification_expires_at,
  version,
  updated_at
`;

const appSessionColumns = `
  id,
  household_id,
  parent_user_id,
  child_profile_id,
  mode,
  version,
  expires_at,
  revoked_at,
  created_at,
  updated_at
`;

const idempotencyColumns = `
  id,
  household_id,
  actor_parent_user_id,
  operation,
  idempotency_key,
  request_fingerprint,
  response_status,
  response_body,
  created_at
`;

const idempotencyReservationColumns = `
  id,
  household_id,
  actor_parent_user_id,
  operation,
  idempotency_key,
  request_fingerprint,
  reservation_token,
  lease_expires_at,
  created_at,
  updated_at
`;

const auditEventColumns = `
  id,
  household_id,
  actor_parent_user_id,
  action,
  resource_type,
  resource_id,
  request_id,
  outcome,
  created_at
`;

const videoColumns = `
  id AS video_id,
  youtube_video_id,
  title,
  channel_id,
  channel_title,
  thumbnail_url,
  duration_seconds,
  published_at,
  embeddable,
  playability,
  metadata_checked_at,
  metadata_fresh_until,
  version AS video_version,
  created_at AS video_created_at,
  updated_at AS video_updated_at
`;

const reviewQueueColumns = `
  s.id AS source_id,
  s.household_id AS source_household_id,
  s.source_type,
  s.source_identifier,
  s.submitted_by_parent_user_id,
  s.created_at AS source_created_at,
  v.id AS video_id,
  v.youtube_video_id,
  v.title,
  v.channel_id,
  v.channel_title,
  v.thumbnail_url,
  v.duration_seconds,
  v.published_at,
  v.embeddable,
  v.playability,
  v.metadata_checked_at,
  v.metadata_fresh_until,
  v.version AS video_version,
  v.created_at AS video_created_at,
  v.updated_at AS video_updated_at,
  sv.id AS source_video_id,
  sv.household_id AS source_video_household_id,
  sv.source_id,
  sv.video_id AS linked_video_id,
  sv.created_at AS source_video_created_at,
  r.id AS review_id,
  r.household_id AS review_household_id,
  r.source_video_id AS review_source_video_id,
  r.review_status,
  r.risk_flags,
  r.reviewed_by_parent_user_id,
  r.reviewed_at,
  r.revoked_at,
  r.revoked_by_parent_user_id,
  r.revoke_reason,
  r.version AS review_version,
  r.created_at AS review_created_at,
  r.updated_at AS review_updated_at
`;

async function findOne<Row extends QueryResultRow>(
  executor: DatabaseExecutor,
  text: string,
  values: readonly unknown[],
): Promise<Row | null> {
  const result = await executor.query<Row>(text, values as unknown[]);
  return result.rows[0] ?? null;
}

export interface CreateHouseholdInput {
  id?: string;
  label: string;
}

export async function createHousehold(
  executor: DatabaseExecutor,
  input: CreateHouseholdInput,
): Promise<Household> {
  const row = await findOne<HouseholdRow>(
    executor,
    `
      INSERT INTO households (id, label)
      VALUES ($1, $2)
      RETURNING ${householdColumns}
    `,
    [input.id ?? randomUUID(), input.label],
  );

  if (!row) {
    throw new Error("Household creation returned no row.");
  }

  return mapHouseholdRow(row);
}

export async function findHouseholdById(
  executor: DatabaseExecutor,
  householdId: string,
): Promise<Household | null> {
  const row = await findOne<HouseholdRow>(
    executor,
    `
      SELECT ${householdColumns}
      FROM households
      WHERE id = $1
    `,
    [householdId],
  );

  return row ? mapHouseholdRow(row) : null;
}

export interface CreateParentUserInput {
  id?: string;
  householdId: string;
  authSubject: string;
}

export async function createParentUser(
  executor: DatabaseExecutor,
  input: CreateParentUserInput,
): Promise<ParentUser> {
  const row = await findOne<ParentUserRow>(
    executor,
    `
      INSERT INTO parent_users (id, household_id, auth_subject)
      VALUES ($1, $2, $3)
      RETURNING ${parentUserColumns}
    `,
    [input.id ?? randomUUID(), input.householdId, input.authSubject],
  );

  if (!row) {
    throw new Error("Parent user creation returned no row.");
  }

  return mapParentUserRow(row);
}

export async function findParentUserById(
  executor: DatabaseExecutor,
  householdId: string,
  parentUserId: string,
): Promise<ParentUser | null> {
  const row = await findOne<ParentUserRow>(
    executor,
    `
      SELECT ${parentUserColumns}
      FROM parent_users
      WHERE household_id = $1 AND id = $2
    `,
    [householdId, parentUserId],
  );

  return row ? mapParentUserRow(row) : null;
}

export async function findParentUserByAuthSubject(
  executor: DatabaseExecutor,
  authSubject: string,
): Promise<ParentUser | null> {
  const row = await findOne<ParentUserRow>(
    executor,
    `
      SELECT ${parentUserColumns}
      FROM parent_users
      WHERE auth_subject = $1
    `,
    [authSubject],
  );

  return row ? mapParentUserRow(row) : null;
}

export interface CreateChildProfileInput {
  id?: string;
  householdId: string;
  profileKey: string;
  pinVerifier: string | null;
}

export async function createChildProfile(
  executor: DatabaseExecutor,
  input: CreateChildProfileInput,
): Promise<ChildProfile> {
  const row = await findOne<ChildProfileRow>(
    executor,
    `
      INSERT INTO child_profiles (id, household_id, profile_key, pin_verifier)
      VALUES ($1, $2, $3, $4)
      RETURNING ${childProfileColumns}
    `,
    [
      input.id ?? randomUUID(),
      input.householdId,
      input.profileKey,
      input.pinVerifier,
    ],
  );

  if (!row) {
    throw new Error("Child profile creation returned no row.");
  }

  return mapChildProfileRow(row);
}

export async function findChildProfileById(
  executor: DatabaseExecutor,
  householdId: string,
  childProfileId: string,
): Promise<ChildProfile | null> {
  const row = await findOne<ChildProfileRow>(
    executor,
    `
      SELECT ${childProfileColumns}
      FROM child_profiles
      WHERE household_id = $1 AND id = $2
    `,
    [householdId, childProfileId],
  );

  return row ? mapChildProfileRow(row) : null;
}

export async function findChildProfileForHousehold(
  executor: DatabaseExecutor,
  householdId: string,
): Promise<ChildProfile | null> {
  const row = await findOne<ChildProfileRow>(
    executor,
    `
      SELECT ${childProfileColumns}
      FROM child_profiles
      WHERE household_id = $1
    `,
    [householdId],
  );

  return row ? mapChildProfileRow(row) : null;
}

export interface UpdateChildPinVerifierInput {
  householdId: string;
  childProfileId: string;
  expectedVersion: number;
  pinVerifier: string | null;
}

export async function updateChildPinVerifier(
  executor: DatabaseExecutor,
  input: UpdateChildPinVerifierInput,
): Promise<ChildProfile | null> {
  const row = await findOne<ChildProfileRow>(
    executor,
    `
      UPDATE child_profiles
      SET
        pin_verifier = $4,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE household_id = $1 AND id = $2 AND version = $3
      RETURNING ${childProfileColumns}
    `,
    [
      input.householdId,
      input.childProfileId,
      input.expectedVersion,
      input.pinVerifier,
    ],
  );

  return row ? mapChildProfileRow(row) : null;
}

export async function findPinRateLimit(
  executor: DatabaseExecutor,
  householdId: string,
): Promise<PinRateLimit | null> {
  const row = await findOne<PinRateLimitRow>(
    executor,
    `
      SELECT ${pinRateLimitColumns}
      FROM pin_rate_limits
      WHERE household_id = $1
    `,
    [householdId],
  );

  return row ? mapPinRateLimitRow(row) : null;
}

export interface UpsertPinRateLimitInput {
  householdId: string;
  childProfileId: string;
  expectedVersion: number | null;
  failedAttempts: number;
  windowStartedAt: Date | null;
  lockedUntil: Date | null;
}

export async function upsertPinRateLimit(
  executor: DatabaseExecutor,
  input: UpsertPinRateLimitInput,
): Promise<PinRateLimit | null> {
  const row = await findOne<PinRateLimitRow>(
    executor,
    `
      INSERT INTO pin_rate_limits (
        household_id,
        child_profile_id,
        failed_attempts,
        window_started_at,
        locked_until,
        verification_token,
        verification_expires_at
      )
      VALUES ($1, $2, $3, $4, $5, NULL, NULL)
      ON CONFLICT (household_id) DO UPDATE
      SET
        child_profile_id = EXCLUDED.child_profile_id,
        failed_attempts = EXCLUDED.failed_attempts,
        window_started_at = EXCLUDED.window_started_at,
        locked_until = EXCLUDED.locked_until,
        verification_token = NULL,
        verification_expires_at = NULL,
        version = pin_rate_limits.version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE pin_rate_limits.version = $6
      RETURNING ${pinRateLimitColumns}
    `,
    [
      input.householdId,
      input.childProfileId,
      input.failedAttempts,
      input.windowStartedAt,
      input.lockedUntil,
      input.expectedVersion,
    ],
  );

  return row ? mapPinRateLimitRow(row) : null;
}

export interface ReservePinVerificationInput {
  householdId: string;
  childProfileId: string;
  expectedVersion: number | null;
  reservationToken?: string;
  now: Date;
  leaseExpiresAt: Date;
}

export async function reservePinVerification(
  executor: DatabaseExecutor,
  input: ReservePinVerificationInput,
): Promise<PinRateLimit | null> {
  const reservationToken = input.reservationToken ?? randomUUID();
  const row = await findOne<PinRateLimitRow>(
    executor,
    `
      INSERT INTO pin_rate_limits (
        household_id,
        child_profile_id,
        verification_token,
        verification_expires_at
      )
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (household_id) DO UPDATE
      SET
        child_profile_id = EXCLUDED.child_profile_id,
        verification_token = EXCLUDED.verification_token,
        verification_expires_at = EXCLUDED.verification_expires_at,
        version = pin_rate_limits.version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE pin_rate_limits.version = $5
        AND (
          pin_rate_limits.verification_token IS NULL
          OR pin_rate_limits.verification_expires_at <= $6
        )
      RETURNING ${pinRateLimitColumns}
    `,
    [
      input.householdId,
      input.childProfileId,
      reservationToken,
      input.leaseExpiresAt,
      input.expectedVersion,
      input.now,
    ],
  );

  return row ? mapPinRateLimitRow(row) : null;
}

export interface FinalizePinVerificationInput {
  householdId: string;
  childProfileId: string;
  expectedVersion: number;
  reservationToken: string;
  failedAttempts: number;
  windowStartedAt: Date | null;
  lockedUntil: Date | null;
}

export async function finalizePinVerification(
  executor: DatabaseExecutor,
  input: FinalizePinVerificationInput,
): Promise<PinRateLimit | null> {
  const row = await findOne<PinRateLimitRow>(
    executor,
    `
      UPDATE pin_rate_limits
      SET
        failed_attempts = $5,
        window_started_at = $6,
        locked_until = $7,
        verification_token = NULL,
        verification_expires_at = NULL,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE household_id = $1
        AND child_profile_id = $2
        AND version = $3
        AND verification_token = $4
      RETURNING ${pinRateLimitColumns}
    `,
    [
      input.householdId,
      input.childProfileId,
      input.expectedVersion,
      input.reservationToken,
      input.failedAttempts,
      input.windowStartedAt,
      input.lockedUntil,
    ],
  );

  return row ? mapPinRateLimitRow(row) : null;
}

export async function releasePinVerification(
  executor: DatabaseExecutor,
  input: Pick<
    FinalizePinVerificationInput,
    "householdId" | "childProfileId" | "expectedVersion" | "reservationToken"
  >,
): Promise<PinRateLimit | null> {
  const row = await findOne<PinRateLimitRow>(
    executor,
    `
      UPDATE pin_rate_limits
      SET
        verification_token = NULL,
        verification_expires_at = NULL,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE household_id = $1
        AND child_profile_id = $2
        AND version = $3
        AND verification_token = $4
      RETURNING ${pinRateLimitColumns}
    `,
    [
      input.householdId,
      input.childProfileId,
      input.expectedVersion,
      input.reservationToken,
    ],
  );

  return row ? mapPinRateLimitRow(row) : null;
}

export interface CreateAppSessionInput {
  id?: string;
  householdId: string;
  parentUserId: string;
  mode: SessionMode;
  childProfileId?: string;
  expiresAt: Date;
}

export async function createAppSession(
  executor: DatabaseExecutor,
  input: CreateAppSessionInput,
): Promise<AppSession> {
  const childProfileId = input.mode === "CHILD" ? input.childProfileId ?? null : null;
  const row = await findOne<AppSessionRow>(
    executor,
    `
      INSERT INTO app_sessions (
        id,
        household_id,
        parent_user_id,
        child_profile_id,
        mode,
        expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING ${appSessionColumns}
    `,
    [
      input.id ?? randomUUID(),
      input.householdId,
      input.parentUserId,
      childProfileId,
      input.mode,
      input.expiresAt,
    ],
  );

  if (!row) {
    throw new Error("App session creation returned no row.");
  }

  return mapAppSessionRow(row);
}

export async function findActiveAppSessionByOpaqueId(
  executor: DatabaseExecutor,
  sessionId: string,
): Promise<AppSession | null> {
  const row = await findOne<AppSessionRow>(
    executor,
    `
      SELECT ${appSessionColumns}
      FROM app_sessions
      WHERE id = $1
        AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
    `,
    [sessionId],
  );

  return row ? mapAppSessionRow(row) : null;
}

export async function findActiveAppSessionById(
  executor: DatabaseExecutor,
  householdId: string,
  sessionId: string,
): Promise<AppSession | null> {
  const row = await findOne<AppSessionRow>(
    executor,
    `
      SELECT ${appSessionColumns}
      FROM app_sessions
      WHERE household_id = $1
        AND id = $2
        AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
    `,
    [householdId, sessionId],
  );

  return row ? mapAppSessionRow(row) : null;
}

export interface UpdateAppSessionModeInput {
  householdId: string;
  sessionId: string;
  expectedVersion: number;
  mode: SessionMode;
  childProfileId?: string;
}

export async function updateAppSessionMode(
  executor: DatabaseExecutor,
  input: UpdateAppSessionModeInput,
): Promise<AppSession | null> {
  const childProfileId = input.mode === "CHILD" ? input.childProfileId ?? null : null;
  const row = await findOne<AppSessionRow>(
    executor,
    `
      UPDATE app_sessions
      SET
        child_profile_id = $4,
        mode = $5,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE household_id = $1
        AND id = $2
        AND version = $3
        AND revoked_at IS NULL
        AND expires_at > CURRENT_TIMESTAMP
      RETURNING ${appSessionColumns}
    `,
    [
      input.householdId,
      input.sessionId,
      input.expectedVersion,
      childProfileId,
      input.mode,
    ],
  );

  return row ? mapAppSessionRow(row) : null;
}

export async function revokeAppSession(
  executor: DatabaseExecutor,
  householdId: string,
  sessionId: string,
  expectedVersion: number,
): Promise<AppSession | null> {
  const row = await findOne<AppSessionRow>(
    executor,
    `
      UPDATE app_sessions
      SET
        revoked_at = CURRENT_TIMESTAMP,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE household_id = $1
        AND id = $2
        AND version = $3
        AND revoked_at IS NULL
      RETURNING ${appSessionColumns}
    `,
    [householdId, sessionId, expectedVersion],
  );

  return row ? mapAppSessionRow(row) : null;
}

export interface UpsertPendingVideoIntakeInput {
  sourceId?: string;
  videoId?: string;
  sourceVideoId?: string;
  reviewId?: string;
  householdId: string;
  submittedByParentUserId: string;
  youtubeVideoId: string;
  title?: string | null;
  channelId?: string | null;
  channelTitle?: string | null;
  thumbnailUrl?: string | null;
  durationSeconds?: number | null;
  publishedAt?: Date | null;
  embeddable?: boolean;
  playability?: VideoPlayability;
  metadataCheckedAt?: Date | null;
  metadataFreshUntil?: Date | null;
}

export type VideoIntakeUpsertResult = ReviewQueueItem & {
  intakeCreated: boolean;
};

export async function upsertPendingVideoIntake(
  executor: DatabaseExecutor,
  input: UpsertPendingVideoIntakeInput,
): Promise<VideoIntakeUpsertResult> {
  const sourceId = input.sourceId ?? randomUUID();
  const row = await findOne<ReviewQueueRow>(
    executor,
    `
      WITH upserted_video AS (
        INSERT INTO videos (
          id,
          youtube_video_id,
          title,
          channel_id,
          channel_title,
          thumbnail_url,
          duration_seconds,
          published_at,
          embeddable,
          playability,
          metadata_checked_at,
          metadata_fresh_until
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (youtube_video_id) DO UPDATE
        SET
          title = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.title
            ELSE videos.title
          END,
          channel_id = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.channel_id
            ELSE videos.channel_id
          END,
          channel_title = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.channel_title
            ELSE videos.channel_title
          END,
          thumbnail_url = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.thumbnail_url
            ELSE videos.thumbnail_url
          END,
          duration_seconds = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.duration_seconds
            ELSE videos.duration_seconds
          END,
          published_at = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.published_at
            ELSE videos.published_at
          END,
          embeddable = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.embeddable
            ELSE videos.embeddable
          END,
          playability = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.playability
            ELSE videos.playability
          END,
          metadata_checked_at = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.metadata_checked_at
            ELSE videos.metadata_checked_at
          END,
          metadata_fresh_until = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN EXCLUDED.metadata_fresh_until
            ELSE videos.metadata_fresh_until
          END,
          version = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN videos.version + 1
            ELSE videos.version
          END,
          updated_at = CASE
            WHEN EXCLUDED.metadata_checked_at IS NOT NULL
              AND (
                videos.metadata_checked_at IS NULL
                OR EXCLUDED.metadata_checked_at > videos.metadata_checked_at
              )
              THEN CURRENT_TIMESTAMP
            ELSE videos.updated_at
          END
        RETURNING *
      ),
      upserted_source AS (
        INSERT INTO sources (
          id,
          household_id,
          source_type,
          source_identifier,
          submitted_by_parent_user_id
        )
        VALUES ($13, $14, 'DIRECT_VIDEO', $2, $15)
        ON CONFLICT (household_id, source_identifier) DO UPDATE
        SET source_identifier = EXCLUDED.source_identifier
        RETURNING *
      ),
      upserted_source_video AS (
        INSERT INTO source_videos (id, household_id, source_id, video_id)
        SELECT $16, $14, s.id, v.id
        FROM upserted_source s
        CROSS JOIN upserted_video v
        ON CONFLICT (household_id, video_id) DO UPDATE
        SET source_id = EXCLUDED.source_id
        RETURNING *
      ),
      upserted_review AS (
        INSERT INTO video_reviews (id, household_id, source_video_id, risk_flags)
        SELECT
          $17,
          $14,
          sv.id,
          CASE
            WHEN v.duration_seconds IS NOT NULL AND v.duration_seconds <= 180
              THEN ARRAY['SHORT_FORM_RISK']::text[]
            ELSE ARRAY[]::text[]
          END
        FROM upserted_source_video sv
        CROSS JOIN upserted_video v
        ON CONFLICT (household_id, source_video_id) DO UPDATE
        SET
          source_video_id = EXCLUDED.source_video_id,
          risk_flags = CASE
            WHEN video_reviews.review_status = 'PENDING'
              THEN EXCLUDED.risk_flags
            ELSE video_reviews.risk_flags
          END,
          version = CASE
            WHEN video_reviews.review_status = 'PENDING'
              AND video_reviews.risk_flags IS DISTINCT FROM EXCLUDED.risk_flags
              THEN video_reviews.version + 1
            ELSE video_reviews.version
          END,
          updated_at = CASE
            WHEN video_reviews.review_status = 'PENDING'
              AND video_reviews.risk_flags IS DISTINCT FROM EXCLUDED.risk_flags
              THEN CURRENT_TIMESTAMP
            ELSE video_reviews.updated_at
          END
        RETURNING *
      )
      SELECT ${reviewQueueColumns}
      FROM upserted_review r
      CROSS JOIN upserted_source_video sv
      CROSS JOIN upserted_source s
      CROSS JOIN upserted_video v
    `,
    [
      input.videoId ?? randomUUID(),
      input.youtubeVideoId,
      input.title ?? null,
      input.channelId ?? null,
      input.channelTitle ?? null,
      input.thumbnailUrl ?? null,
      input.durationSeconds ?? null,
      input.publishedAt ?? null,
      input.embeddable ?? false,
      input.playability ?? "UNKNOWN",
      input.metadataCheckedAt ?? null,
      input.metadataFreshUntil ?? null,
      sourceId,
      input.householdId,
      input.submittedByParentUserId,
      input.sourceVideoId ?? randomUUID(),
      input.reviewId ?? randomUUID(),
    ],
  );

  if (!row) {
    throw new Error("Video intake upsert returned no row.");
  }

  return {
    ...mapReviewQueueItemRow(row),
    intakeCreated: row.source_id === sourceId,
  };
}

export async function listPendingReviewQueue(
  executor: DatabaseExecutor,
  householdId: string,
  limit?: number,
): Promise<ReviewQueueItem[]> {
  const result = await executor.query<ReviewQueueRow>(
    `
      SELECT ${reviewQueueColumns}
      FROM video_reviews r
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
      WHERE r.household_id = $1
        AND s.source_type = 'DIRECT_VIDEO'
        AND r.review_status = 'PENDING'
        AND r.revoked_at IS NULL
      ORDER BY r.created_at ASC, r.id ASC
      LIMIT $2
    `,
    [householdId, requirePageLimit(limit)],
  );

  return result.rows.map(mapReviewQueueItemRow);
}

export async function listParentLibraryItems(
  executor: DatabaseExecutor,
  householdId: string,
  limit?: number,
): Promise<ReviewQueueItem[]> {
  const result = await executor.query<ReviewQueueRow>(
    `
      SELECT ${reviewQueueColumns}
      FROM video_reviews r
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
      WHERE r.household_id = $1
        AND s.source_type = 'DIRECT_VIDEO'
        AND r.review_status = 'APPROVED'
      ORDER BY r.reviewed_at DESC NULLS LAST, sv.id ASC
      LIMIT $2
    `,
    [householdId, requirePageLimit(limit)],
  );

  return result.rows.map(mapReviewQueueItemRow);
}

export async function getReviewQueueItem(
  executor: DatabaseExecutor,
  householdId: string,
  sourceVideoId: string,
): Promise<ReviewQueueItem | null> {
  const row = await findOne<ReviewQueueRow>(
    executor,
    `
      SELECT ${reviewQueueColumns}
      FROM video_reviews r
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
      WHERE r.household_id = $1
        AND r.source_video_id = $2
        AND s.source_type = 'DIRECT_VIDEO'
    `,
    [householdId, sourceVideoId],
  );

  return row ? mapReviewQueueItemRow(row) : null;
}

export interface TransitionVideoReviewInput {
  householdId: string;
  sourceVideoId: string;
  parentUserId: string;
  expectedVersion: number;
  decision: ReviewDecision;
}

export async function transitionPendingVideoReview(
  executor: DatabaseExecutor,
  input: TransitionVideoReviewInput,
): Promise<ReviewQueueItem | null> {
  const row = await findOne<ReviewQueueRow>(
    executor,
    `
      WITH updated_review AS (
        UPDATE video_reviews
        SET
          review_status = $5,
          reviewed_by_parent_user_id = $3,
          reviewed_at = CURRENT_TIMESTAMP,
          version = version + 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE household_id = $1
          AND source_video_id = $2
          AND version = $4
          AND review_status = 'PENDING'
          AND revoked_at IS NULL
          AND (
            $5 = 'REJECTED'
            OR EXISTS (
              SELECT 1
              FROM source_videos sv
              INNER JOIN videos v ON v.id = sv.video_id
              WHERE sv.household_id = video_reviews.household_id
                AND sv.id = video_reviews.source_video_id
                AND v.playability = 'PLAYABLE'
                AND v.embeddable = true
            )
          )
        RETURNING *
      )
      SELECT ${reviewQueueColumns}
      FROM updated_review r
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
    `,
    [
      input.householdId,
      input.sourceVideoId,
      input.parentUserId,
      input.expectedVersion,
      input.decision,
    ],
  );

  return row ? mapReviewQueueItemRow(row) : null;
}

export interface RevokeVideoReviewInput {
  householdId: string;
  sourceVideoId: string;
  parentUserId: string;
  expectedVersion: number;
  reason: string;
}

export async function revokeApprovedVideoReview(
  executor: DatabaseExecutor,
  input: RevokeVideoReviewInput,
): Promise<ReviewQueueItem | null> {
  const row = await findOne<ReviewQueueRow>(
    executor,
    `
      WITH updated_review AS (
        UPDATE video_reviews
        SET
          revoked_at = CURRENT_TIMESTAMP,
          revoked_by_parent_user_id = $3,
          revoke_reason = $5,
          version = version + 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE household_id = $1
          AND source_video_id = $2
          AND version = $4
          AND review_status = 'APPROVED'
          AND revoked_at IS NULL
        RETURNING *
      )
      SELECT ${reviewQueueColumns}
      FROM updated_review r
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
    `,
    [
      input.householdId,
      input.sourceVideoId,
      input.parentUserId,
      input.expectedVersion,
      input.reason,
    ],
  );

  return row ? mapReviewQueueItemRow(row) : null;
}

export type ConditionalReviewUpdateAction = "APPROVE" | "REJECT" | "REVOKE";

export interface ConditionalReviewUpdateInput {
  householdId: string;
  sourceVideoId: string;
  expectedVersion: number;
  action: ConditionalReviewUpdateAction;
  reviewerParentUserId?: string;
  revokerParentUserId?: string;
  revokeReason?: string;
}

export async function updateVideoReviewConditionally(
  executor: DatabaseExecutor,
  input: ConditionalReviewUpdateInput,
): Promise<ReviewQueueItem | null> {
  const row = await findOne<ReviewQueueRow>(
    executor,
    `
      WITH updated_review AS (
        UPDATE video_reviews r
        SET
          review_status = CASE
            WHEN $6::text = 'APPROVE' THEN 'APPROVED'
            WHEN $6::text = 'REJECT' THEN 'REJECTED'
            ELSE r.review_status
          END,
          reviewed_by_parent_user_id = CASE
            WHEN $6::text IN ('APPROVE', 'REJECT') THEN $3::uuid
            ELSE r.reviewed_by_parent_user_id
          END,
          reviewed_at = CASE
            WHEN $6::text IN ('APPROVE', 'REJECT') THEN CURRENT_TIMESTAMP
            ELSE r.reviewed_at
          END,
          revoked_at = CASE
            WHEN $6::text = 'REVOKE' THEN CURRENT_TIMESTAMP
            ELSE r.revoked_at
          END,
          revoked_by_parent_user_id = CASE
            WHEN $6::text = 'REVOKE' THEN $4::uuid
            ELSE r.revoked_by_parent_user_id
          END,
          revoke_reason = CASE
            WHEN $6::text = 'REVOKE' THEN $7::text
            ELSE r.revoke_reason
          END,
          version = r.version + 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE r.household_id = $1
          AND r.source_video_id = $2
          AND r.version = $5
          AND (
            (
              $6::text = 'APPROVE'
              AND $3::uuid IS NOT NULL
              AND r.review_status = 'PENDING'
              AND r.revoked_at IS NULL
              AND EXISTS (
                SELECT 1
                FROM source_videos sv
                INNER JOIN videos v ON v.id = sv.video_id
                WHERE sv.household_id = r.household_id
                  AND sv.id = r.source_video_id
                  AND v.playability = 'PLAYABLE'
                  AND v.embeddable = true
              )
            )
            OR (
              $6::text = 'REJECT'
              AND r.review_status = 'PENDING'
              AND r.revoked_at IS NULL
              AND $3::uuid IS NOT NULL
            )
            OR (
              $6::text = 'REVOKE'
              AND r.review_status = 'APPROVED'
              AND r.revoked_at IS NULL
              AND $4::uuid IS NOT NULL
              AND $7::text IS NOT NULL
            )
          )
        RETURNING *
      )
      SELECT ${reviewQueueColumns}
      FROM updated_review r
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
    `,
    [
      input.householdId,
      input.sourceVideoId,
      input.reviewerParentUserId ?? null,
      input.revokerParentUserId ?? null,
      input.expectedVersion,
      input.action,
      input.revokeReason ?? null,
    ],
  );

  return row ? mapReviewQueueItemRow(row) : null;
}

const eligibleChildVideoColumns = `
  sv.id AS source_video_id,
  v.id AS video_id,
  v.youtube_video_id,
  v.title,
  v.channel_id,
  v.channel_title,
  v.thumbnail_url,
  v.duration_seconds,
  v.published_at,
  v.version AS video_version,
  v.metadata_fresh_until
`;

export interface UpdateVideoMetadataIfVersionMatchesInput {
  videoId: string;
  expectedVersion: number;
  title: string | null;
  channelId: string | null;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  publishedAt: Date | null;
  embeddable: boolean;
  playability: VideoPlayability;
  metadataCheckedAt: Date;
  metadataFreshUntil: Date;
}

export async function updateVideoMetadataIfVersionMatches(
  executor: DatabaseExecutor,
  input: UpdateVideoMetadataIfVersionMatchesInput,
): Promise<Video | null> {
  const row = await findOne<VideoRow>(
    executor,
    `
      UPDATE videos
      SET
        title = $3,
        channel_id = $4,
        channel_title = $5,
        thumbnail_url = $6,
        duration_seconds = $7,
        published_at = $8,
        embeddable = $9,
        playability = $10,
        metadata_checked_at = $11,
        metadata_fresh_until = $12,
        version = version + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $1
        AND version = $2
        AND (
          metadata_checked_at IS NULL
          OR metadata_checked_at < $11
        )
      RETURNING ${videoColumns}
    `,
    [
      input.videoId,
      input.expectedVersion,
      input.title,
      input.channelId,
      input.channelTitle,
      input.thumbnailUrl,
      input.durationSeconds,
      input.publishedAt,
      input.embeddable,
      input.playability,
      input.metadataCheckedAt,
      input.metadataFreshUntil,
    ],
  );

  return row ? mapVideoRow(row) : null;
}

export async function listEligibleChildVideos(
  executor: DatabaseExecutor,
  householdId: string,
  childProfileId: string,
  limit?: number,
): Promise<EligibleChildVideo[]> {
  const result = await executor.query<EligibleChildVideoRow>(
    `
      SELECT ${eligibleChildVideoColumns}
      FROM child_profiles c
      INNER JOIN video_reviews r ON r.household_id = c.household_id
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
      WHERE c.household_id = $1
        AND c.id = $2
        AND s.source_type = 'DIRECT_VIDEO'
        AND r.review_status = 'APPROVED'
        AND r.revoked_at IS NULL
        AND v.playability = 'PLAYABLE'
        AND v.embeddable = true
      ORDER BY r.reviewed_at DESC, sv.id ASC
      LIMIT $3
    `,
    [householdId, childProfileId, requirePageLimit(limit)],
  );

  return result.rows.map(mapEligibleChildVideoRow);
}

export async function getEligibleChildVideo(
  executor: DatabaseExecutor,
  householdId: string,
  childProfileId: string,
  sourceVideoId: string,
): Promise<EligibleChildVideo | null> {
  const row = await findOne<EligibleChildVideoRow>(
    executor,
    `
      SELECT ${eligibleChildVideoColumns}
      FROM child_profiles c
      INNER JOIN video_reviews r ON r.household_id = c.household_id
      INNER JOIN source_videos sv
        ON sv.household_id = r.household_id AND sv.id = r.source_video_id
      INNER JOIN sources s
        ON s.household_id = sv.household_id AND s.id = sv.source_id
      INNER JOIN videos v ON v.id = sv.video_id
      WHERE c.household_id = $1
        AND c.id = $2
        AND sv.id = $3
        AND s.source_type = 'DIRECT_VIDEO'
        AND r.review_status = 'APPROVED'
        AND r.revoked_at IS NULL
        AND v.playability = 'PLAYABLE'
        AND v.embeddable = true
    `,
    [householdId, childProfileId, sourceVideoId],
  );

  return row ? mapEligibleChildVideoRow(row) : null;
}

export interface FindIdempotencyRecordInput {
  householdId: string;
  actorParentUserId: string;
  operation: IdempotencyOperation;
  idempotencyKey: string;
}

export async function lockIdempotencyRecord(
  executor: DatabaseExecutor,
  input: FindIdempotencyRecordInput,
): Promise<void> {
  await executor.query(
    `
      SELECT pg_advisory_xact_lock(
        hashtextextended(
          concat_ws(':', $1::text, $2::text, $3::text, $4::text),
          0
        )
      )
    `,
    [
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
    ],
  );
}

export interface ReserveIdempotencyInput extends FindIdempotencyRecordInput {
  requestFingerprint: string;
  now: Date;
  leaseExpiresAt: Date;
  reservationToken?: string;
}

export type IdempotencyReservationResult =
  | { decision: "acquired"; reservationToken: string }
  | { decision: "in_progress" }
  | { decision: "completed"; record: IdempotencyRecord }
  | { decision: "conflict" };

async function findIdempotencyReservation(
  executor: DatabaseExecutor,
  input: FindIdempotencyRecordInput,
): Promise<IdempotencyReservation | null> {
  const row = await findOne<IdempotencyReservationRow>(
    executor,
    `
      SELECT ${idempotencyReservationColumns}
      FROM idempotency_reservations
      WHERE household_id = $1
        AND actor_parent_user_id = $2
        AND operation = $3
        AND idempotency_key = $4
    `,
    [
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
    ],
  );

  return row ? mapIdempotencyReservationRow(row) : null;
}

export async function reserveIdempotencyRequest(
  executor: DatabaseExecutor,
  input: ReserveIdempotencyInput,
): Promise<IdempotencyReservationResult> {
  if (
    !Number.isFinite(input.now.getTime()) ||
    !Number.isFinite(input.leaseExpiresAt.getTime()) ||
    input.leaseExpiresAt.getTime() <= input.now.getTime()
  ) {
    throw new Error("Idempotency reservation requires a future finite lease.");
  }

  await lockIdempotencyRecord(executor, input);

  const completed = await findIdempotencyRecord(executor, input);

  if (completed) {
    return completed.requestFingerprint === input.requestFingerprint
      ? { decision: "completed", record: completed }
      : { decision: "conflict" };
  }

  const existing = await findIdempotencyReservation(executor, input);

  if (existing) {
    if (existing.requestFingerprint !== input.requestFingerprint) {
      return { decision: "conflict" };
    }

    if (existing.leaseExpiresAt.getTime() > input.now.getTime()) {
      return { decision: "in_progress" };
    }

    const reservationToken = input.reservationToken ?? randomUUID();
    const renewed = await findOne<IdempotencyReservationRow>(
      executor,
      `
        UPDATE idempotency_reservations
        SET
          reservation_token = $5,
          lease_expires_at = $6,
          updated_at = CURRENT_TIMESTAMP
        WHERE household_id = $1
          AND actor_parent_user_id = $2
          AND operation = $3
          AND idempotency_key = $4
        RETURNING ${idempotencyReservationColumns}
      `,
      [
        input.householdId,
        input.actorParentUserId,
        input.operation,
        input.idempotencyKey,
        reservationToken,
        input.leaseExpiresAt,
      ],
    );

    if (!renewed) {
      throw new Error("Idempotency reservation renewal returned no row.");
    }

    return { decision: "acquired", reservationToken };
  }

  const reservationToken = input.reservationToken ?? randomUUID();
  const inserted = await findOne<IdempotencyReservationRow>(
    executor,
    `
      INSERT INTO idempotency_reservations (
        id,
        household_id,
        actor_parent_user_id,
        operation,
        idempotency_key,
        request_fingerprint,
        reservation_token,
        lease_expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING ${idempotencyReservationColumns}
    `,
    [
      randomUUID(),
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
      input.requestFingerprint,
      reservationToken,
      input.leaseExpiresAt,
    ],
  );

  if (!inserted) {
    throw new Error("Idempotency reservation insertion returned no row.");
  }

  return { decision: "acquired", reservationToken };
}

export interface OwnedIdempotencyReservationInput
  extends FindIdempotencyRecordInput {
  requestFingerprint: string;
  reservationToken: string;
}

export async function ownsIdempotencyReservation(
  executor: DatabaseExecutor,
  input: OwnedIdempotencyReservationInput,
): Promise<boolean> {
  await lockIdempotencyRecord(executor, input);

  const reservation = await findIdempotencyReservation(executor, input);

  return (
    reservation?.requestFingerprint === input.requestFingerprint &&
    reservation.reservationToken === input.reservationToken
  );
}

export async function releaseIdempotencyReservation(
  executor: DatabaseExecutor,
  input: OwnedIdempotencyReservationInput,
): Promise<boolean> {
  await lockIdempotencyRecord(executor, input);

  const result = await executor.query(
    `
      DELETE FROM idempotency_reservations
      WHERE household_id = $1
        AND actor_parent_user_id = $2
        AND operation = $3
        AND idempotency_key = $4
        AND request_fingerprint = $5
        AND reservation_token = $6
    `,
    [
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
      input.requestFingerprint,
      input.reservationToken,
    ],
  );

  return (result.rowCount ?? 0) === 1;
}

export interface CompleteIdempotencyReservationInput
  extends OwnedIdempotencyReservationInput {
  responseStatus: number;
  responseBody: JsonObject;
}

export async function completeIdempotencyReservation(
  executor: DatabaseExecutor,
  input: CompleteIdempotencyReservationInput,
): Promise<IdempotencyRecord | null> {
  await lockIdempotencyRecord(executor, input);

  const reservation = await findIdempotencyReservation(executor, input);

  if (
    reservation?.requestFingerprint !== input.requestFingerprint ||
    reservation.reservationToken !== input.reservationToken
  ) {
    return null;
  }

  const record = await insertIdempotencyRecord(executor, {
    householdId: input.householdId,
    actorParentUserId: input.actorParentUserId,
    operation: input.operation,
    idempotencyKey: input.idempotencyKey,
    requestFingerprint: input.requestFingerprint,
    responseStatus: input.responseStatus,
    responseBody: input.responseBody,
  });

  if (!record) {
    return null;
  }

  const deleted = await executor.query(
    `
      DELETE FROM idempotency_reservations
      WHERE household_id = $1
        AND actor_parent_user_id = $2
        AND operation = $3
        AND idempotency_key = $4
        AND request_fingerprint = $5
        AND reservation_token = $6
    `,
    [
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
      input.requestFingerprint,
      input.reservationToken,
    ],
  );

  if ((deleted.rowCount ?? 0) !== 1) {
    throw new Error("Completed idempotency reservation was not deleted.");
  }

  return record;
}

export async function findIdempotencyRecord(
  executor: DatabaseExecutor,
  input: FindIdempotencyRecordInput,
): Promise<IdempotencyRecord | null> {
  const row = await findOne<IdempotencyRecordRow>(
    executor,
    `
      SELECT ${idempotencyColumns}
      FROM idempotency_records
      WHERE household_id = $1
        AND actor_parent_user_id = $2
        AND operation = $3
        AND idempotency_key = $4
    `,
    [
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
    ],
  );

  return row ? mapIdempotencyRecordRow(row) : null;
}

export interface InsertIdempotencyRecordInput extends FindIdempotencyRecordInput {
  id?: string;
  requestFingerprint: string;
  responseStatus: number;
  responseBody: JsonObject;
}

export async function insertIdempotencyRecord(
  executor: DatabaseExecutor,
  input: InsertIdempotencyRecordInput,
): Promise<IdempotencyRecord | null> {
  const row = await findOne<IdempotencyRecordRow>(
    executor,
    `
      INSERT INTO idempotency_records (
        id,
        household_id,
        actor_parent_user_id,
        operation,
        idempotency_key,
        request_fingerprint,
        response_status,
        response_body
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (
        household_id,
        actor_parent_user_id,
        operation,
        idempotency_key
      ) DO NOTHING
      RETURNING ${idempotencyColumns}
    `,
    [
      input.id ?? randomUUID(),
      input.householdId,
      input.actorParentUserId,
      input.operation,
      input.idempotencyKey,
      input.requestFingerprint,
      input.responseStatus,
      input.responseBody,
    ],
  );

  return row ? mapIdempotencyRecordRow(row) : null;
}

export interface InsertAuditEventInput {
  id?: string;
  householdId: string;
  actorParentUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  requestId: string | null;
  outcome: AuditOutcome;
}

export async function insertAuditEvent(
  executor: DatabaseExecutor,
  input: InsertAuditEventInput,
): Promise<AuditEvent> {
  const row = await findOne<AuditEventRow>(
    executor,
    `
      INSERT INTO audit_events (
        id,
        household_id,
        actor_parent_user_id,
        action,
        resource_type,
        resource_id,
        request_id,
        outcome
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING ${auditEventColumns}
    `,
    [
      input.id ?? randomUUID(),
      input.householdId,
      input.actorParentUserId,
      input.action,
      input.resourceType,
      input.resourceId,
      input.requestId,
      input.outcome,
    ],
  );

  if (!row) {
    throw new Error("Audit event insertion returned no row.");
  }

  return mapAuditEventRow(row);
}

export function isExpectedReviewStatus(
  status: ReviewStatus,
): status is ReviewDecision {
  return status === "APPROVED" || status === "REJECTED";
}
