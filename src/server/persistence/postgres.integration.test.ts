// @vitest-environment node

import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runner } from "node-pg-migrate";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  completeIdempotencyReservation,
  createChildProfile,
  createHousehold,
  createParentUser,
  createAppSession,
  finalizePinVerification,
  findActiveAppSessionByOpaqueId,
  findHouseholdById,
  findIdempotencyRecord,
  findPinRateLimit,
  getEligibleChildVideo,
  getReviewQueueItem,
  insertIdempotencyRecord,
  listEligibleChildVideos,
  releaseIdempotencyReservation,
  reserveIdempotencyRequest,
  reservePinVerification,
  revokeAppSession,
  revokeApprovedVideoReview,
  transitionPendingVideoReview,
  updateVideoMetadataIfVersionMatches,
  updateVideoReviewConditionally,
  upsertPendingVideoIntake,
} from "./repository";

const projectDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
const migrationConfigurationPath = path.join(
  projectDirectory,
  "node-pg-migrate.config.cjs",
);
const require = createRequire(import.meta.url);
const migrationConfiguration = require(migrationConfigurationPath) as {
  db: {
    "migration-file-language": string;
    "migrations-dir": string;
  };
};
const migrationsDirectory = path.resolve(
  projectDirectory,
  migrationConfiguration.db["migrations-dir"],
);
const migrationsTable = "pgmigrations";
const testDatabaseName = "my_youtube_test";

function getSafeIntegrationDatabaseUrl(): string | undefined {
  const value = process.env.TEST_DATABASE_URL;

  if (value === undefined) {
    return undefined;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const hasExactTarget =
    (url.protocol === "postgres:" || url.protocol === "postgresql:") &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
    url.port === "5433" &&
    url.pathname === `/${testDatabaseName}` &&
    url.search === "" &&
    url.hash === "" &&
    !value.includes("?") &&
    !value.includes("#");

  if (!hasExactTarget) {
    throw new Error(
      "TEST_DATABASE_URL must target postgres://localhost:5433/my_youtube_test without query or hash.",
    );
  }

  return value;
}

const integrationDatabaseUrl = getSafeIntegrationDatabaseUrl();
const describeIntegration = integrationDatabaseUrl ? describe : describe.skip;

let database: Pool | undefined;
let migrationsApplied = false;

function getDatabase(): Pool {
  if (!database) {
    throw new Error("Integration database has not been initialized.");
  }

  return database;
}

async function withTestTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getDatabase().connect();

  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function migrate(direction: "up" | "down"): Promise<void> {
  const client = await getDatabase().connect();

  try {
    await runner({
      dbClient: client,
      direction,
      dir: migrationsDirectory,
      migrationsTable,
      count: direction === "down" ? Number.POSITIVE_INFINITY : undefined,
      checkOrder: true,
      singleTransaction: true,
      log: () => undefined,
    });
  } finally {
    client.release();
  }
}

function nextYoutubeVideoId(): string {
  return randomUUID().replaceAll("-", "").slice(0, 11);
}

interface HouseholdFixture {
  householdId: string;
  parentUserId: string;
  childProfileId: string;
}

async function createHouseholdFixture(
  authSubject = `integration-subject-${randomUUID()}`,
): Promise<HouseholdFixture> {
  const household = await createHousehold(getDatabase(), {
    id: randomUUID(),
    label: `integration-${randomUUID()}`,
  });
  const parentUser = await createParentUser(getDatabase(), {
    id: randomUUID(),
    householdId: household.id,
    authSubject,
  });
  const childProfile = await createChildProfile(getDatabase(), {
    id: randomUUID(),
    householdId: household.id,
    profileKey: `child-${randomUUID()}`,
    pinVerifier: null,
  });

  return {
    householdId: household.id,
    parentUserId: parentUser.id,
    childProfileId: childProfile.id,
  };
}

async function createPendingIntake(
  fixture: HouseholdFixture,
  options: {
    embeddable?: boolean;
    playability?: "PLAYABLE" | "UNPLAYABLE";
  } = {},
) {
  const now = new Date();

  return upsertPendingVideoIntake(getDatabase(), {
    sourceId: randomUUID(),
    videoId: randomUUID(),
    sourceVideoId: randomUUID(),
    reviewId: randomUUID(),
    householdId: fixture.householdId,
    submittedByParentUserId: fixture.parentUserId,
    youtubeVideoId: nextYoutubeVideoId(),
    embeddable: options.embeddable ?? true,
    playability: options.playability ?? "PLAYABLE",
    metadataCheckedAt: now,
    metadataFreshUntil: new Date(now.getTime() + 60_000),
  });
}

async function approveIntake(
  fixture: HouseholdFixture,
  intake: Awaited<ReturnType<typeof createPendingIntake>>,
) {
  const pending = await getReviewQueueItem(
    getDatabase(),
    fixture.householdId,
    intake.sourceVideo.id,
  );

  if (!pending) {
    throw new Error("Expected pending video review to be persisted.");
  }

  const approved = await transitionPendingVideoReview(getDatabase(), {
    householdId: fixture.householdId,
    sourceVideoId: intake.sourceVideo.id,
    parentUserId: fixture.parentUserId,
    expectedVersion: pending.review.version,
    decision: "APPROVED",
  });

  if (!approved) {
    throw new Error("Expected pending video review to transition to approved.");
  }

  return approved;
}

describeIntegration("PostgreSQL persistence integration", () => {
  beforeAll(async () => {
    database = new Pool({
      connectionString: integrationDatabaseUrl,
      max: 1,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 5_000,
      query_timeout: 10_000,
      statement_timeout: 10_000,
    });

    await migrate("down");
    await migrate("up");
    migrationsApplied = true;
  });

  afterAll(async () => {
    try {
      if (migrationsApplied) {
        await migrate("down");
        await migrate("up");

        const result = await getDatabase().query<{ migration_count: string }>(
          `SELECT count(*)::text AS migration_count FROM ${migrationsTable}`,
        );
        if (result.rows[0]?.migration_count !== "3") {
          throw new Error("Migration round trip did not restore every migration.");
        }
      }
    } finally {
      await database?.end();
      database = undefined;
    }
  });

  it("uses the configured migrations directory and tracking table", async () => {
    const result = await getDatabase().query<{ migration_count: string }>(
      `
        SELECT count(*)::text AS migration_count
        FROM ${migrationsTable}
      `,
    );

    expect(migrationConfiguration.db).toMatchObject({
      "migration-file-language": "cjs",
      "migrations-dir": "migrations",
    });
    expect(migrationsDirectory).toBe(path.join(projectDirectory, "migrations"));
    expect(result.rows[0]?.migration_count).toBe("3");
  });

  it("enforces one child profile per household", async () => {
    const fixture = await createHouseholdFixture();

    await expect(
      createChildProfile(getDatabase(), {
        id: randomUUID(),
        householdId: fixture.householdId,
        profileKey: `second-child-${randomUUID()}`,
        pinVerifier: null,
      }),
    ).rejects.toMatchObject({
      constraint: "child_profiles_one_per_household",
    });
  });

  it("rejects cross-household composite foreign-key references", async () => {
    const first = await createHouseholdFixture();
    const second = await createHouseholdFixture();
    const videoId = randomUUID();
    const secondSourceId = randomUUID();
    const secondSourceVideoId = randomUUID();
    const secondUnlinkedSourceId = randomUUID();

    await getDatabase().query(
      `
        INSERT INTO videos (id, youtube_video_id)
        VALUES ($1, $2)
      `,
      [videoId, nextYoutubeVideoId()],
    );
    await getDatabase().query(
      `
        INSERT INTO sources (
          id,
          household_id,
          source_type,
          source_identifier,
          submitted_by_parent_user_id
        )
        VALUES ($1, $2, 'DIRECT_VIDEO', $3, $4)
      `,
      [
        secondSourceId,
        second.householdId,
        nextYoutubeVideoId(),
        second.parentUserId,
      ],
    );
    await getDatabase().query(
      `
        INSERT INTO source_videos (id, household_id, source_id, video_id)
        VALUES ($1, $2, $3, $4)
      `,
      [secondSourceVideoId, second.householdId, secondSourceId, videoId],
    );
    await getDatabase().query(
      `
        INSERT INTO sources (
          id,
          household_id,
          source_type,
          source_identifier,
          submitted_by_parent_user_id
        )
        VALUES ($1, $2, 'DIRECT_VIDEO', $3, $4)
      `,
      [
        secondUnlinkedSourceId,
        second.householdId,
        nextYoutubeVideoId(),
        second.parentUserId,
      ],
    );

    await expect(
      getDatabase().query(
        `
          INSERT INTO app_sessions (
            id,
            household_id,
            parent_user_id,
            child_profile_id,
            mode,
            expires_at
          )
          VALUES ($1, $2, $3, NULL, 'PARENT', CURRENT_TIMESTAMP + interval '1 hour')
        `,
        [randomUUID(), first.householdId, second.parentUserId],
      ),
    ).rejects.toMatchObject({
      constraint: "app_sessions_parent_household_fk",
    });

    await expect(
      getDatabase().query(
        `
          INSERT INTO sources (
            id,
            household_id,
            source_type,
            source_identifier,
            submitted_by_parent_user_id
          )
          VALUES ($1, $2, 'DIRECT_VIDEO', $3, $4)
        `,
        [
          randomUUID(),
          first.householdId,
          nextYoutubeVideoId(),
          second.parentUserId,
        ],
      ),
    ).rejects.toMatchObject({
      constraint: "sources_parent_household_fk",
    });

    await expect(
      getDatabase().query(
        `
          INSERT INTO source_videos (id, household_id, source_id, video_id)
          VALUES ($1, $2, $3, $4)
        `,
        [randomUUID(), first.householdId, secondUnlinkedSourceId, videoId],
      ),
    ).rejects.toMatchObject({
      constraint: "source_videos_source_household_fk",
    });

    await expect(
      getDatabase().query(
        `
          INSERT INTO video_reviews (
            id,
            household_id,
            source_video_id,
            review_status,
            risk_flags
          )
          VALUES ($1, $2, $3, 'PENDING', ARRAY[]::text[])
        `,
        [randomUUID(), first.householdId, secondSourceVideoId],
      ),
    ).rejects.toMatchObject({
      constraint: "video_reviews_source_video_household_fk",
    });
  });

  it("keeps parent auth subjects globally unique and immutable", async () => {
    const authSubject = `global-subject-${randomUUID()}`;
    const first = await createHouseholdFixture(authSubject);
    const second = await createHouseholdFixture();

    await expect(
      getDatabase().query(
        `
          INSERT INTO parent_users (id, household_id, auth_subject)
          VALUES ($1, $2, $3)
        `,
        [randomUUID(), second.householdId, authSubject],
      ),
    ).rejects.toMatchObject({ constraint: "parent_users_auth_subject_unique" });

    await expect(
      getDatabase().query(
        `
          UPDATE parent_users
          SET auth_subject = $1
          WHERE household_id = $2 AND id = $3
        `,
        [`changed-${randomUUID()}`, first.householdId, first.parentUserId],
      ),
    ).rejects.toThrow("parent_users.auth_subject is immutable");
  });

  it("enforces session mode consistency and resolves only active opaque sessions", async () => {
    const fixture = await createHouseholdFixture();
    const activeSessionId = randomUUID();

    await expect(
      getDatabase().query(
        `
          INSERT INTO app_sessions (
            id,
            household_id,
            parent_user_id,
            child_profile_id,
            mode,
            expires_at
          )
          VALUES ($1, $2, $3, $4, 'PARENT', CURRENT_TIMESTAMP + interval '1 hour')
        `,
        [
          randomUUID(),
          fixture.householdId,
          fixture.parentUserId,
          fixture.childProfileId,
        ],
      ),
    ).rejects.toMatchObject({ constraint: "app_sessions_mode_child_consistent" });

    await expect(
      getDatabase().query(
        `
          INSERT INTO app_sessions (
            id,
            household_id,
            parent_user_id,
            child_profile_id,
            mode,
            expires_at
          )
          VALUES ($1, $2, $3, NULL, 'CHILD', CURRENT_TIMESTAMP + interval '1 hour')
        `,
        [randomUUID(), fixture.householdId, fixture.parentUserId],
      ),
    ).rejects.toMatchObject({ constraint: "app_sessions_mode_child_consistent" });

    await createAppSession(getDatabase(), {
      id: activeSessionId,
      householdId: fixture.householdId,
      parentUserId: fixture.parentUserId,
      mode: "PARENT",
      expiresAt: new Date(Date.now() + 60_000),
    });
    await createAppSession(getDatabase(), {
      id: randomUUID(),
      householdId: fixture.householdId,
      parentUserId: fixture.parentUserId,
      childProfileId: fixture.childProfileId,
      mode: "CHILD",
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      findActiveAppSessionByOpaqueId(getDatabase(), activeSessionId),
    ).resolves.toMatchObject({
      id: activeSessionId,
      householdId: fixture.householdId,
      mode: "PARENT",
    });
    await expect(
      findActiveAppSessionByOpaqueId(getDatabase(), randomUUID()),
    ).resolves.toBeNull();

    const revoked = await revokeAppSession(
      getDatabase(),
      fixture.householdId,
      activeSessionId,
      0,
    );
    expect(revoked).toMatchObject({ id: activeSessionId, revokedAt: expect.any(Date) });
    await expect(
      findActiveAppSessionByOpaqueId(getDatabase(), activeSessionId),
    ).resolves.toBeNull();
  });

  it("executes the runtime conditional review update against PostgreSQL", async () => {
    const fixture = await createHouseholdFixture();
    const intake = await createPendingIntake(fixture);

    const approved = await updateVideoReviewConditionally(getDatabase(), {
      householdId: fixture.householdId,
      sourceVideoId: intake.sourceVideo.id,
      expectedVersion: intake.review.version,
      action: "APPROVE",
      reviewerParentUserId: fixture.parentUserId,
    });

    expect(approved?.review).toMatchObject({
      reviewStatus: "APPROVED",
      reviewedByParentUserId: fixture.parentUserId,
      version: intake.review.version + 1,
    });
  });

  it("rejects audit-event updates and deletes", async () => {
    const fixture = await createHouseholdFixture();
    const auditEventId = randomUUID();

    await getDatabase().query(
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
        VALUES ($1, $2, $3, 'VIDEO_ADDED', 'VIDEO', $4, $5, 'SUCCESS')
      `,
      [
        auditEventId,
        fixture.householdId,
        fixture.parentUserId,
        randomUUID(),
        randomUUID().replaceAll("-", ""),
      ],
    );

    await expect(
      getDatabase().query(
        "UPDATE audit_events SET action = 'VIDEO_CHANGED' WHERE id = $1",
        [auditEventId],
      ),
    ).rejects.toThrow("audit_events are append-only");
    await expect(
      getDatabase().query("DELETE FROM audit_events WHERE id = $1", [auditEventId]),
    ).rejects.toThrow("audit_events are append-only");
  });

  it("does not let older intake metadata overwrite a newer global result", async () => {
    const fixture = await createHouseholdFixture();
    const youtubeVideoId = nextYoutubeVideoId();
    const initialCheckedAt = new Date();
    const initial = await upsertPendingVideoIntake(getDatabase(), {
      householdId: fixture.householdId,
      submittedByParentUserId: fixture.parentUserId,
      youtubeVideoId,
      title: "Initial title",
      durationSeconds: 181,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: initialCheckedAt,
      metadataFreshUntil: new Date(initialCheckedAt.getTime() + 60_000),
    });
    const newerCheckedAt = new Date(initialCheckedAt.getTime() + 2_000);
    const newer = await upsertPendingVideoIntake(getDatabase(), {
      householdId: fixture.householdId,
      submittedByParentUserId: fixture.parentUserId,
      youtubeVideoId,
      title: "Newer title",
      durationSeconds: 180,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: newerCheckedAt,
      metadataFreshUntil: new Date(newerCheckedAt.getTime() + 60_000),
    });
    const staleCheckedAt = new Date(initialCheckedAt.getTime() + 1_000);
    const stale = await upsertPendingVideoIntake(getDatabase(), {
      householdId: fixture.householdId,
      submittedByParentUserId: fixture.parentUserId,
      youtubeVideoId,
      title: "Stale title",
      durationSeconds: 181,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: staleCheckedAt,
      metadataFreshUntil: new Date(staleCheckedAt.getTime() + 60_000),
    });

    expect(initial.intakeCreated).toBe(true);
    expect(newer.intakeCreated).toBe(false);
    expect(stale.intakeCreated).toBe(false);
    expect(newer.video.version).toBe(initial.video.version + 1);
    expect(stale.video).toMatchObject({
      title: "Newer title",
      durationSeconds: 180,
      metadataCheckedAt: newerCheckedAt,
      version: newer.video.version,
    });
    expect(stale.review).toMatchObject({
      riskFlags: ["SHORT_FORM_RISK"],
      version: newer.review.version,
    });
  });

  it("rejects a compare-and-swap metadata update older than the persisted check", async () => {
    const fixture = await createHouseholdFixture();
    const checkedAt = new Date();
    const intake = await upsertPendingVideoIntake(getDatabase(), {
      householdId: fixture.householdId,
      submittedByParentUserId: fixture.parentUserId,
      youtubeVideoId: nextYoutubeVideoId(),
      title: "Current title",
      durationSeconds: 181,
      embeddable: true,
      playability: "PLAYABLE",
      metadataCheckedAt: checkedAt,
      metadataFreshUntil: new Date(checkedAt.getTime() + 60_000),
    });

    await expect(
      updateVideoMetadataIfVersionMatches(getDatabase(), {
        videoId: intake.video.id,
        expectedVersion: intake.video.version,
        title: "Older title",
        channelId: null,
        channelTitle: null,
        thumbnailUrl: null,
        durationSeconds: 181,
        publishedAt: null,
        embeddable: true,
        playability: "PLAYABLE",
        metadataCheckedAt: new Date(checkedAt.getTime() - 1),
        metadataFreshUntil: new Date(checkedAt.getTime() + 59_999),
      }),
    ).resolves.toBeNull();
  });

  it("versions pending risk changes without overwriting completed review decisions", async () => {
    const fixture = await createHouseholdFixture();
    const youtubeVideoId = nextYoutubeVideoId();
    const checkedAt = new Date();
    const baseInput = {
      householdId: fixture.householdId,
      submittedByParentUserId: fixture.parentUserId,
      youtubeVideoId,
      embeddable: true,
      playability: "PLAYABLE" as const,
      durationSeconds: 181,
      metadataCheckedAt: checkedAt,
      metadataFreshUntil: new Date(checkedAt.getTime() + 60_000),
    };
    const initial = await upsertPendingVideoIntake(getDatabase(), baseInput);
    const riskRefreshed = await upsertPendingVideoIntake(getDatabase(), {
      ...baseInput,
      durationSeconds: 180,
      metadataCheckedAt: new Date(checkedAt.getTime() + 1_000),
      metadataFreshUntil: new Date(checkedAt.getTime() + 61_000),
    });

    expect(riskRefreshed.review).toMatchObject({
      reviewStatus: "PENDING",
      riskFlags: ["SHORT_FORM_RISK"],
      version: initial.review.version + 1,
    });

    const approved = await transitionPendingVideoReview(getDatabase(), {
      householdId: fixture.householdId,
      sourceVideoId: initial.sourceVideo.id,
      parentUserId: fixture.parentUserId,
      expectedVersion: riskRefreshed.review.version,
      decision: "APPROVED",
    });

    if (!approved) {
      throw new Error("Expected refreshed pending review to be approved.");
    }

    const duplicate = await upsertPendingVideoIntake(getDatabase(), {
      ...baseInput,
      durationSeconds: 181,
      metadataCheckedAt: new Date(checkedAt.getTime() + 2_000),
      metadataFreshUntil: new Date(checkedAt.getTime() + 62_000),
    });

    expect(duplicate.review).toMatchObject({
      reviewStatus: "APPROVED",
      riskFlags: ["SHORT_FORM_RISK"],
      version: approved.review.version,
    });
  });

  it("exposes only the canonical eligible child-video case", async () => {
    const first = await createHouseholdFixture();
    const second = await createHouseholdFixture();
    const eligible = await approveIntake(first, await createPendingIntake(first));
    const pending = await createPendingIntake(first);
    const rejected = await createPendingIntake(first);
    const revoked = await approveIntake(first, await createPendingIntake(first));
    const unplayable = await approveIntake(
      first,
      await createPendingIntake(first),
    );
    const notEmbeddable = await approveIntake(
      first,
      await createPendingIntake(first),
    );
    await getDatabase().query(
      "UPDATE videos SET playability = 'UNPLAYABLE' WHERE id = $1",
      [unplayable.video.id],
    );
    await getDatabase().query(
      "UPDATE videos SET embeddable = false WHERE id = $1",
      [notEmbeddable.video.id],
    );
    const crossHousehold = await approveIntake(
      second,
      await createPendingIntake(second),
    );

    const rejectedReview = await transitionPendingVideoReview(getDatabase(), {
      householdId: first.householdId,
      sourceVideoId: rejected.sourceVideo.id,
      parentUserId: first.parentUserId,
      expectedVersion: rejected.review.version,
      decision: "REJECTED",
    });
    expect(rejectedReview).not.toBeNull();

    const revokedReview = await revokeApprovedVideoReview(getDatabase(), {
      householdId: first.householdId,
      sourceVideoId: revoked.sourceVideo.id,
      parentUserId: first.parentUserId,
      expectedVersion: revoked.review.version,
      reason: "integration-revocation",
    });
    expect(revokedReview).not.toBeNull();

    await expect(
      listEligibleChildVideos(
        getDatabase(),
        first.householdId,
        first.childProfileId,
      ),
    ).resolves.toEqual([
      expect.objectContaining({ sourceVideoId: eligible.sourceVideo.id }),
    ]);

    await expect(
      getEligibleChildVideo(
        getDatabase(),
        first.householdId,
        first.childProfileId,
        eligible.sourceVideo.id,
      ),
    ).resolves.toMatchObject({ sourceVideoId: eligible.sourceVideo.id });

    for (const sourceVideoId of [
      pending.sourceVideo.id,
      rejected.sourceVideo.id,
      revoked.sourceVideo.id,
      unplayable.sourceVideo.id,
      notEmbeddable.sourceVideo.id,
      crossHousehold.sourceVideo.id,
    ]) {
      await expect(
        getEligibleChildVideo(
          getDatabase(),
          first.householdId,
          first.childProfileId,
          sourceVideoId,
        ),
      ).resolves.toBeNull();
    }
  });

  it("serializes expensive PIN verification with a recoverable household lease", async () => {
    const fixture = await createHouseholdFixture();
    const startedAt = new Date();
    const firstToken = randomUUID();
    const first = await withTestTransaction((client) =>
      reservePinVerification(client, {
        householdId: fixture.householdId,
        childProfileId: fixture.childProfileId,
        expectedVersion: null,
        reservationToken: firstToken,
        now: startedAt,
        leaseExpiresAt: new Date(startedAt.getTime() + 30_000),
      }),
    );

    if (!first) {
      throw new Error("Expected the first PIN verification lease to be acquired.");
    }

    await expect(
      withTestTransaction((client) =>
        reservePinVerification(client, {
          householdId: fixture.householdId,
          childProfileId: fixture.childProfileId,
          expectedVersion: first.version,
          reservationToken: randomUUID(),
          now: new Date(startedAt.getTime() + 1_000),
          leaseExpiresAt: new Date(startedAt.getTime() + 31_000),
        }),
      ),
    ).resolves.toBeNull();

    const secondToken = randomUUID();
    const second = await withTestTransaction((client) =>
      reservePinVerification(client, {
        householdId: fixture.householdId,
        childProfileId: fixture.childProfileId,
        expectedVersion: first.version,
        reservationToken: secondToken,
        now: new Date(startedAt.getTime() + 31_000),
        leaseExpiresAt: new Date(startedAt.getTime() + 61_000),
      }),
    );

    if (!second) {
      throw new Error("Expected an expired PIN verification lease to be recovered.");
    }

    await expect(
      withTestTransaction((client) =>
        finalizePinVerification(client, {
          householdId: fixture.householdId,
          childProfileId: fixture.childProfileId,
          expectedVersion: first.version,
          reservationToken: firstToken,
          failedAttempts: 1,
          windowStartedAt: startedAt,
          lockedUntil: null,
        }),
      ),
    ).resolves.toBeNull();

    const finalized = await withTestTransaction((client) =>
      finalizePinVerification(client, {
        householdId: fixture.householdId,
        childProfileId: fixture.childProfileId,
        expectedVersion: second.version,
        reservationToken: secondToken,
        failedAttempts: 1,
        windowStartedAt: startedAt,
        lockedUntil: null,
      }),
    );

    expect(first).toMatchObject({
      verificationToken: firstToken,
      verificationExpiresAt: new Date(startedAt.getTime() + 30_000),
    });
    expect(second).toMatchObject({
      verificationToken: secondToken,
      version: first.version + 1,
    });
    expect(finalized).toMatchObject({
      failedAttempts: 1,
      verificationToken: null,
      verificationExpiresAt: null,
      version: second.version + 1,
    });
    await expect(
      findPinRateLimit(getDatabase(), fixture.householdId),
    ).resolves.toMatchObject({
      failedAttempts: 1,
      verificationToken: null,
    });
  });

  it("leases idempotency keys before external work and recovers expired owners", async () => {
    const fixture = await createHouseholdFixture();
    const scope = {
      householdId: fixture.householdId,
      actorParentUserId: fixture.parentUserId,
      operation: "ADD_VIDEO" as const,
      idempotencyKey: `lease-${randomUUID()}`,
      requestFingerprint: "a".repeat(64),
    };
    const startedAt = new Date();
    const firstToken = randomUUID();
    const first = await withTestTransaction((client) =>
      reserveIdempotencyRequest(client, {
        ...scope,
        reservationToken: firstToken,
        now: startedAt,
        leaseExpiresAt: new Date(startedAt.getTime() + 30_000),
      }),
    );
    const duplicate = await withTestTransaction((client) =>
      reserveIdempotencyRequest(client, {
        ...scope,
        now: new Date(startedAt.getTime() + 1_000),
        leaseExpiresAt: new Date(startedAt.getTime() + 31_000),
      }),
    );
    const conflicting = await withTestTransaction((client) =>
      reserveIdempotencyRequest(client, {
        ...scope,
        requestFingerprint: "b".repeat(64),
        now: new Date(startedAt.getTime() + 1_000),
        leaseExpiresAt: new Date(startedAt.getTime() + 31_000),
      }),
    );

    expect(first).toEqual({ decision: "acquired", reservationToken: firstToken });
    expect(duplicate).toEqual({ decision: "in_progress" });
    expect(conflicting).toEqual({ decision: "conflict" });

    const secondToken = randomUUID();
    await expect(
      withTestTransaction((client) =>
        reserveIdempotencyRequest(client, {
          ...scope,
          reservationToken: secondToken,
          now: new Date(startedAt.getTime() + 31_000),
          leaseExpiresAt: new Date(startedAt.getTime() + 61_000),
        }),
      ),
    ).resolves.toEqual({ decision: "acquired", reservationToken: secondToken });
    await expect(
      withTestTransaction((client) =>
        releaseIdempotencyReservation(client, {
          ...scope,
          reservationToken: firstToken,
        }),
      ),
    ).resolves.toBe(false);

    const completed = await withTestTransaction((client) =>
      completeIdempotencyReservation(client, {
        ...scope,
        reservationToken: secondToken,
        responseStatus: 201,
        responseBody: { outcome: "PENDING" },
      }),
    );

    expect(completed).toMatchObject({
      requestFingerprint: scope.requestFingerprint,
      responseStatus: 201,
    });
    await expect(
      withTestTransaction((client) =>
        reserveIdempotencyRequest(client, {
          ...scope,
          now: new Date(startedAt.getTime() + 3_000),
          leaseExpiresAt: new Date(startedAt.getTime() + 33_000),
        }),
      ),
    ).resolves.toMatchObject({ decision: "completed" });
  });

  it("rolls back transactions and deduplicates idempotency records", async () => {
    const rollbackHouseholdId = randomUUID();
    const client: PoolClient = await getDatabase().connect();

    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO households (id, label) VALUES ($1, $2)",
        [rollbackHouseholdId, `rollback-${randomUUID()}`],
      );
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    await expect(
      findHouseholdById(getDatabase(), rollbackHouseholdId),
    ).resolves.toBeNull();

    const fixture = await createHouseholdFixture();
    const idempotencyKey = `key-${randomUUID()}`;
    const baseInput = {
      householdId: fixture.householdId,
      actorParentUserId: fixture.parentUserId,
      operation: "ADD_VIDEO" as const,
      idempotencyKey,
    };
    const firstInsert = await insertIdempotencyRecord(getDatabase(), {
      id: randomUUID(),
      ...baseInput,
      requestFingerprint: "a".repeat(64),
      responseStatus: 201,
      responseBody: { created: true },
    });
    const secondInsert = await insertIdempotencyRecord(getDatabase(), {
      id: randomUUID(),
      ...baseInput,
      requestFingerprint: "a".repeat(64),
      responseStatus: 201,
      responseBody: { created: true },
    });

    expect(firstInsert).toMatchObject({ idempotencyKey });
    expect(secondInsert).toBeNull();
    await expect(
      findIdempotencyRecord(getDatabase(), baseInput),
    ).resolves.toMatchObject({
      id: firstInsert?.id,
      idempotencyKey,
    });
  });
});
