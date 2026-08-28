# ADR-0003 — Local Credentialless MVP Dependencies

- **Status:** Accepted
- **Date:** 2026-08-28
- **Decision owner:** User / Product Owner
- **Technical owner:** Technical Lead — Full-stack
- **Scope:** Local direct-video vertical slice only; supersedes the unselected local dependency gates in [ADR-0002](0002-sprint-1-setup-baseline.md), not the future/live architecture decisions.
- **Related gate:** [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md) §1.1 is **OPEN** for this scope; its live/release gate remains **CONDITIONAL**.

## Context

ADR-0002 recorded a technology baseline while holding data access, migration and test tooling behind future decision gates. The user has now directly approved a narrow, credentialless local MVP so the team can implement and verify the direct-video safety vertical slice without waiting for Google OAuth, YouTube Data API credentials, channel sync or a deployment provider.

The decision must preserve the existing server-side household authorization and approval invariants. It must also make the boundary explicit: a local dependency decision and local test result are not live YouTube/player evidence, credential-rotation evidence, deployment approval or release readiness.

## Decision

The following dependencies and local controls are approved for this MVP:

| Concern | Accepted decision | Required boundary |
| --- | --- | --- |
| Package manager | `pnpm` | One manifest/lockfile and one set of reproducible scripts; do not introduce a second package manager. |
| PostgreSQL access | `pg` | All user-owned lookup/mutation starts from authenticated local household context. Parameterized SQL, transaction boundaries limited to database work, unique constraints and conditional updates remain mandatory. |
| Migration | `node-pg-migrate` | Every schema change has reviewed forward and rollback migration paths. A rollback must preserve ownership/audit integrity; destructive schema changes remain out of scope without separate approval. |
| Validation | `Zod` | Validate runtime config and direct YouTube URL/video ID at the server boundary. Never fetch an arbitrary URL and never derive role or household from browser-controlled input. |
| Tests | `Vitest` | Use unit/integration tests for parser, authorization, household isolation, eligibility, approval idempotency and optimistic-concurrency negative paths. A green local suite does not pass the live/release gate. |
| Local database runtime | Docker Compose | Local PostgreSQL only. Compose is not a deployment provider, production topology, secret store or release environment. |
| Development authentication | Server-side dev auth guards for explicit parent/child local contexts | Deny by default; parent mutation requires parent guard; child guard cannot call admin routes. The six-digit PIN remains an exit gate only, is hashed/rate-limited/cooldown-protected, and never creates parent capability. |

### Local direct-video contract

The opened vertical slice permits: foundation; local PostgreSQL and migrations; dev parent/child guards; exactly one household and one child profile; direct YouTube URL/video-ID normalization and local candidate creation; parent review/approve/reject; and Child Home/Watch authorization.

A child may receive video display metadata or initialize playback only when the server has established every condition below:

1. The child local session/context is valid.
2. The child profile and video record have the same `household_id`.
3. `source_type = DIRECT_VIDEO`.
4. `approval_status = APPROVED`.
5. `availability = PLAYABLE`.
6. `embeddable = true`.
7. The record is not `REVOKED`.

If any condition fails, the route must fail closed with the policy-appropriate `401`, `403` or `404`, without title, thumbnail, video ID or player initialization. In this local MVP, `availability` and `embeddable` can be controlled local state for deterministic tests; they are not evidence that a live YouTube resource is currently playable or embeddable.

### Explicit exclusions

This decision does **not** approve Google OAuth/Auth.js packages or credentials, YouTube Data API credentials/calls, channel sources/sync/scheduler, metadata refresh jobs, child search, playlists/autoplay, watch history, PWA/TV, external cloud resources, deployment, pilot or release. An official IFrame Player may only be integrated behind the local authorization predicate and without overlay/modification; any local use does not replace the unrun fixture protocol or generate live policy/device evidence.

## Consequences

### Positive

- The direct-video safety path can be implemented in the required order without silently selecting packages.
- PostgreSQL constraints, migrations and integration tests can prove local household isolation, approval and concurrent mutation behavior.
- Dev auth guards make parent/child boundary tests possible without fabricating OAuth or credential evidence.

### Boundaries and costs

- The local identity guard deliberately is not an authentication solution for a real household or release environment.
- Manually supplied local metadata cannot establish actual YouTube duration, availability, embeddability, quota or player-policy behavior.
- Local Compose and a green Vitest run do not supply backup/restore, secret rotation, observability, deployment or release evidence.
- Future introduction of an ORM, OAuth provider package, YouTube client, scheduler, PWA, deployment provider or changed credential shape requires a scoped decision/review before it is added.

## Verification and stop conditions

Before calling this local vertical slice ready for local test, provide evidence that:

- migrations apply and execute their reviewed rollback path in an isolated local database;
- direct URL/ID validation rejects malformed, non-permitted and SSRF-shaped input without outbound fetch;
- child/admin, direct-ID, pending/rejected/revoked/unavailable and cross-household negative requests fail closed without metadata or player initialization;
- approval/rejection is idempotent, rejects same-key/different-payload reuse, and returns a conflict instead of silently overwriting a stale version;
- no secret, PIN material or unnecessary personal data appears in source, client output, test fixture or logs.

Stop the local implementation and correct the narrow cause if an authorization bypass, missing migration rollback, secret exposure, unbounded external behavior, or scope drift into a credentialed/live/release operation is found. Do not compensate by weakening tests or moving authorization to the client.

The following evidence remains Pending outside this ADR: credential rotation confirmation; executed fixture/device/player/API observations; live OAuth/YouTube configuration review; deployment/provider decision; pilot; and release acceptance. See the [DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md) and [YouTube integration spike](../spikes/2026-08-27-youtube-integration-spike.md).

## Supersession and traceability

- **Supersedes in scope:** ADR-0002’s unselected local data-access, migration and test-tool decision gates.
- **Does not supersede:** ADR-0001 Protection Level A, ADR-0002’s future/live baseline, or any external/live/release gate.
- **Backlog execution order:** [Sprint 1 ready backlog](../backlog/sprint-1-ready-backlog.md).
- **Product scope and eligibility:** [PLAN.md](../../PLAN.md) and [Sprint 0 UX state contract](../ux/sprint-0-wireframes-and-state-contracts.md).
