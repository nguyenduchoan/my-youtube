# Sprint 1 Ready Backlog — Local Direct-Video MVP

- **Trạng thái:** Ready cho implementation local credentialless theo thứ tự bên dưới; **không** release-ready.
- **Baseline:** [ADR-0002](../adr/0002-sprint-1-setup-baseline.md) và [ADR-0003](../adr/0003-local-credentialless-mvp-dependencies.md).
- **Gate:** [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md) mở local implementation; live/release vẫn `CONDITIONAL`.
- **Mục tiêu:** Chứng minh local vertical slice: parent local thêm trực tiếp video ID/URL, review/approve/reject có kiểm soát; child local chỉ xem được direct video đủ điều kiện trong household của mình.

## 1. Supersession và scope hiện hành

Backlog bảy nhóm ngày 2026-08-27 được **Superseded by rebaseline 2026-08-28** về scope và thứ tự thực hiện. Những quyết định an toàn còn phù hợp — server-side household authorization, `PENDING` trước `APPROVED`, idempotency, optimistic concurrency, audit, migration rollback và fail-closed player — vẫn giữ nguyên. Rebaseline này không xóa hay phủ nhận các decision record trước đó.

MVP hiện hành chỉ gồm foundation → persistence → identity/session/PIN → direct intake → review → Child Home/Watch → verification. Tất cả work item dưới đây dùng scope local credentialless:

- Không Google OAuth/Auth.js package/config/credential, không YouTube Data API credential/call, không metadata lookup live, không external cloud resource hoặc deployment.
- Local Postgres qua Docker Compose; `pg`, `node-pg-migrate`, `Zod` và `Vitest` là các dependency đã được user phê duyệt trong ADR-0003.
- Dev auth guard là server-side, deny-by-default local boundary; không được mô tả như authentication production.
- Direct intake chỉ normalize/validate URL hoặc video ID và tạo state local. Metadata availability/embeddability local chỉ là controlled test state, không phải observation từ YouTube.
- Player chỉ được khởi tạo sau server authorization và không có overlay/modification. Việc app có local player path không chứng minh player/device policy live.

### Later — đã dời khỏi Sprint 1 local

Channel source/sync/scheduler/checkpoint/quota; child search; playlists và autoplay; watch history; PWA/kiosk/TV/remote; Google OAuth; live YouTube API/metadata refresh; production deployment/pilot/release là later scope. Mỗi capability cần gate và evidence riêng; không được kéo vào story local như tiện ích phụ.

## 2. Exact child eligibility contract

Server chỉ có thể trả display metadata hoặc khởi tạo player khi **mọi** điều kiện sau đúng:

1. Child local session/context hợp lệ.
2. Child profile và video có cùng `household_id`.
3. `source_type = DIRECT_VIDEO`.
4. `approval_status = APPROVED`.
5. `availability = PLAYABLE`.
6. `embeddable = true`.
7. Record không ở trạng thái `REVOKED`.

Bất kỳ condition nào sai phải `401`, `403` hoặc `404` theo anti-enumeration policy, không lộ title, thumbnail, video ID hay tạo player. Client-side cache, route guard, query parameter hoặc data từ Home không được dùng thay server predicate.

## 3. Thứ tự phụ thuộc

| Thứ tự | Story | Phụ thuộc | Điểm |
| ---: | --- | --- | ---: |
| 1 | S1-L01 Foundation local | ADR-0003 | 2 |
| 2 | S1-L02 Persistence và migration | S1-L01 | 5 |
| 3 | S1-L03 Identity/session dev guard | S1-L02 | 4 |
| 4 | S1-L04 PIN exit gate | S1-L03 | 3 |
| 5 | S1-L05 Direct intake credentialless | S1-L03 | 4 |
| 6 | S1-L06 Review và approval | S1-L02, S1-L03, S1-L05 | 5 |
| 7 | S1-L07 Child Home/Watch | S1-L03, S1-L06 | 5 |
| 8 | S1-L08 Verification local | S1-L01 đến S1-L07 | 5 |

**Tổng:** 33 điểm định hướng. Không chạy story chưa thỏa dependency; không parallelize để né authorization, persistence hoặc review boundary.

## 4. Stories

### S1-L01 — Foundation local

- **Phạm vi:** Khởi tạo foundation Next.js/TypeScript và `pnpm` theo baseline; module boundary hẹp cho `identity`, `household-authorization`, `pin`, `direct-intake`, `review`, `child-library/watch`, `audit`; Docker Compose PostgreSQL local; Zod server-config contract; script typecheck/lint/test có thể lặp lại.
- **Không bao gồm:** OAuth, credentials, live API, deploy, queue/scheduler hoặc analytics vendor.
- **Acceptance:** Server-only config không vào client bundle; thiếu config local fail closed không in giá trị; Compose chỉ khởi động local database; module không đọc role/household trực tiếp từ browser input.
- **Evidence:** Dependency/lockfile review, module map, redacted config contract, output typecheck/lint/focused test.
- **Stop:** Dừng nếu secret có thể vào source/client/log hoặc foundation kéo in-scope dependency chưa được phê duyệt.

### S1-L02 — Persistence và migration

- **Phạm vi:** Dùng `pg` và `node-pg-migrate` tạo household, parent local principal, một child profile, direct video candidate, approval state/version, idempotency record và audit record. Tạo index/constraint theo household lookup và direct-video uniqueness; migration forward và rollback tương ứng.
- **Acceptance:** Một household chỉ có một child profile; resource lookup bắt đầu từ household; duplicate direct candidate không tạo record thứ hai; stale conditional update trả conflict; migration round-trip được chạy trong isolated local DB.
- **Evidence:** Reviewed forward/rollback migrations, constraint/index inventory, integration tests cho one-child, cross-household, duplicate và optimistic conflict.
- **Stop:** Dừng nếu migration rollback chưa review/chạy, query unscoped hoặc error có thể làm state/audit mâu thuẫn.

### S1-L03 — Identity và session bằng dev auth guard

- **Phạm vi:** Cài server-side dev parent/child local contexts, active household resolution và authorization service cho mọi local route. Parent mutation cần parent context; child context chỉ dùng child reads/watch eligibility. Session hết hạn/malformed/role mismatch fail closed.
- **Không bao gồm:** Google OAuth callback, account linking, provider token, production cookie/session strategy hoặc multi-household switching.
- **Acceptance:** Client supplied role/household/profile không cấp capability; child không gọi admin data/mutation; parent household A không read/mutate B; expired/forged context không đổi state.
- **Evidence:** Integration/API negative tests child-to-admin, cross-household direct ID và role tampering; security review dev-only boundary.
- **Stop:** Dừng nếu guard không deny by default hoặc browser can influence parent/household authorization.

### S1-L04 — PIN exit gate

- **Phạm vi:** Xây mã PIN sáu chữ số chỉ để yêu cầu rời Child mode. Lưu verifier hash; rate limit/cooldown sai PIN; audit event không chứa PIN/PIN hash.
- **Không bao gồm:** PIN như login quản trị, password recovery, OAuth fallback hoặc parent account creation.
- **Acceptance:** PIN đúng chỉ chuyển qua parent route khi parent dev session hợp lệ; PIN không tạo admin session; attempts sai bị rate-limit/cooldown; raw PIN không có ở client/log/audit.
- **Evidence:** Focused tests đúng/sai/cooldown/expired parent session và log-redaction assertion.
- **Stop:** Dừng nếu PIN tự cấp capability quản trị hoặc secret material lộ ra.

### S1-L05 — Direct intake credentialless

- **Phạm vi:** Parent local submit YouTube URL/video ID; server Zod-normalize/validate permitted hostname/path/ID trước mọi I/O, tạo hoặc resolve local direct candidate `PENDING`, và return safe review state. Không gọi YouTube Data API, không dùng API key, không claim duration/availability/embeddability live.
- **Không bao gồm:** Fetch URL tùy ý, metadata API, channel intake, broad search, automatic short-form classification, automatic approval hoặc refresh job.
- **Acceptance:** Valid URL/ID only yields local `PENDING`; malformed/non-YouTube/redirect/SSRF-shaped input không trigger outbound fetch; duplicate submit idempotent/unique; no source becomes child-visible at intake.
- **Evidence:** Parser unit tests and API integration tests for validation, no-outbound-fetch, duplicate, child denial and no-secret client boundary.
- **Stop:** Dừng nếu parser có thể reach arbitrary host, candidate tự thành `APPROVED`, hoặc story thêm credential/live API scope.

### S1-L06 — Review và approval state

- **Phạm vi:** Parent local queue/list của direct candidates; `approve`/`reject` với idempotency key, same-key/different-payload refusal, optimistic version/conditional update và durable audit trong một DB transaction.
- **Không bao gồm:** Batch review, playlist assignment, channel candidates, background availability refresh hoặc undo ngoài explicit state policy.
- **Acceptance:** `PENDING → APPROVED` hoặc `PENDING → REJECTED` đúng household tạo một outcome/audit; retry cùng key/payload trả outcome cũ; stale version conflict không overwrite; child/cross-household/CSRF-invalid mutation không đổi state.
- **Evidence:** API/integration tests happy path, replay, altered payload, stale state, database failure/recovery and authorization denial; audit redaction review.
- **Stop:** Dừng nếu mutation không idempotent, external work xuất hiện trong transaction, audit bị tách outcome, hoặc transition leak child visibility.

### S1-L07 — Child Home và Watch

- **Phạm vi:** Child Home finite list và direct Watch route/page cho video local; recheck exact eligibility contract trước response/player initialization. Support loading, empty, unavailable, denied and expired-session safe states; official player has no app overlay/modification and no autoplay/next-content behavior.
- **Không bao gồm:** Search, playlists, autoplay, history, PWA/TV, recommendation source, zero-exit claim or live device/policy validation.
- **Acceptance:** Parent adds → candidate remains invisible → approve → only child in same household can see/watch; rejected/revoked/local-unavailable/non-embeddable/cross-household/direct-ID all deny with no metadata/player. Home cannot make a stale cached authorization valid.
- **Evidence:** API/E2E local flow and negative paths; inspect browser/network that denied route has no player initialization or secret; accessibility-focused review for Home/Watch.
- **Stop:** Dừng và disable narrow child route if any denied video yields metadata/player, cache bypasses reauthorization, or app covers player controls.

### S1-L08 — Verification local

- **Phạm vi:** Chạy và trace unit/integration/API/E2E evidence for the seven stories; secret/dependency scan, migration round-trip, local performance sample, log/metric assertions and rollback/stop review for local slice.
- **Acceptance:** Critical paths have deterministic tests: parser/no outbound fetch, child/admin isolation, cross-household, direct IDs, full eligibility predicate, PIN, replay, stale version, audit and migration rollback. Failures/skips are explicit and block local-ready claim.
- **Evidence:** Reproducible commands and redacted results; acceptance-to-test matrix; current limitations recorded: fixture exists/not run, no credential rotation, no live Data API/player/tablet result, no deploy/release.
- **Stop:** Do not call the slice release-ready. Any unauthorized exposure, secret disclosure, audit integrity failure, migration rollback failure or unbounded external behavior blocks progression.

## 5. Local exit and live/release boundary

The local MVP is ready for **local test only** when S1-L01 through S1-L08 meet their evidence and no stop condition is active. It may claim only a local, credentialless vertical slice; it may not claim policy compliance, live player behavior, secure external credentials, production authentication, deployment readiness or release readiness.

Live integration/release remains `CONDITIONAL` until the credential rotation confirmation and executed tablet/API/player spike evidence are reviewed, then OAuth/YouTube/deployment decisions and their own tests are approved. The fixture’s existence is not execution evidence.
