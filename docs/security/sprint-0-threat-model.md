# Sprint 0 — Threat model cho My YouTube

- **Trạng thái:** Baseline accepted; implementation evidence chưa tồn tại
- **Ngày:** 2026-08-27
- **Security owner:** Security & Privacy Reviewer
- **Technical owner:** Technical Lead — Full-stack
- **Quality reviewer:** Product & Quality Reviewer
- **Phạm vi lane:** Security, privacy, YouTube player, authorization, async reliability và release gate
- **Related artifacts:** [Product decisions](../product/sprint-0-product-decisions.md), [ADR-0001](../adr/0001-playback-protection-level.md), [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md)

## 1. Scope, security goals và assumptions

Threat model này là design baseline cho modular monolith được lên kế hoạch sau Sprint 0; repository hiện chưa có application source hoặc runtime. Vì vậy các mitigation dưới đây là **implementation requirements và evidence requirements**, không phải tuyên bố rằng control đã chạy.

### Security goals

1. Không để child thấy hoặc phát nội dung chưa `APPROVED`, revoked, unavailable hay thuộc household khác, kể cả qua direct ID/API/cache/autoplay.
2. Parent và child capability là server-enforced boundary; PIN sáu chữ số chỉ là exit gate và không cấp admin capability.
3. Giảm thiểu, bảo vệ và xóa được dữ liệu child; không làm lộ credential, PIN material, token hoặc history.
4. Tích hợp YouTube không thay đổi/che player, không proxy media, không tạo claim zero-exit sai sự thật và không làm cạn quota qua retry/concurrency không giới hạn.
5. Channel sync/metadata refresh không auto-approve, không duplicate tác dụng phụ và không mất batch âm thầm lúc shutdown.

### Assumptions và non-goals

- MVP private single-household, một parent identity bằng Google OAuth và một child profile; API/data vẫn household-scoped để bảo vệ direct/cross-household access.
- Level A embed được chấp thuận. User-driven navigation bên trong YouTube player là residual risk được nêu rõ, không được gọi là blocked.
- Time controls thuộc Phase 2; không thu thập hidden viewing duration để làm surrogate cho time control.
- Không có public signup, global YouTube search, comments, recommendation feed, video download, media proxy hoặc custom playback layer trong Sprint 1.
- Credential rotation và real tablet/API evidence là external actions đang pending. Không có secret value nào được đưa vào tài liệu, test fixture, log hay screenshot.

## 2. Assets cần bảo vệ

| Asset | Bảo mật cần đạt | Chủ sở hữu dữ liệu | Không được xuất hiện ở |
| --- | --- | --- | --- |
| Approval state, risk flags, revoked/unavailable state và playlist membership | Integrity và tenant isolation | Household | Child response ngoài điều kiện authorized; cache stale |
| Parent OAuth session, CSRF state/nonce và authorization claims | Confidentiality, integrity và replay resistance | Parent | Browser storage không cần thiết, logs, error response |
| Child profile và child mode capability | Least privilege và data minimization | Household | Admin API, cross-household response, analytics định danh |
| PIN verifier và cooldown state | One-way protection, rate-limit integrity | Household | Client bundle, audit payload, logs, backup plaintext |
| YouTube API credential/client identity | Confidentiality, scope và rotation | Platform | Client code, repository, logs, screenshots, error output |
| Watch history và progress | Opt-in, erasable, minimal retention | Child profile | Default telemetry, product analytics, logs sau erase |
| Source URL, normalized video/channel ID và fetched metadata | Input integrity và safe rendering | Household / public provider data | Arbitrary server fetch, trusted HTML render |
| Sync cursor, checkpoint, idempotency key và lock state | Completeness, ordering và recovery | Platform / household | Fire-and-forget local memory only |
| Audit records và operational telemetry | Integrity, accountability và minimization | Household / platform | Secrets, full token, PIN, unnecessary child-video linkage |
| Player authorization decision và availability result | Freshness và fail-closed behavior | Household / external provider | Client-only cache or recommendation-driven next item |
| Quota budget, retry budget và worker capacity | Availability và predictable cost | Platform | Unbounded user-triggered requests/retries |

## 3. Actors và entry points

| Actor | Capability / motivation | Trust level |
| --- | --- | --- |
| Child using child mode | Browse/play permitted content; may tap direct links or attempt to leave mode | Untrusted for authorization |
| Authenticated parent | Curate, approve/reject, change history setting, exit child mode | Privileged only within own household |
| Cross-household parent or unauthenticated browser | Guess resource IDs, replay URLs, submit forged requests | Malicious or unauthorized |
| Automated attacker | Brute-force PIN, CSRF, enumerate IDs, exhaust quota, inject URL/metadata payloads | Malicious |
| YouTube IFrame Player and Data API | Render playback, return metadata/error/status under Google policy | Trusted external dependency with independent UI/data behavior |
| Google OAuth provider | Issues identity assertion/callback | Trusted external identity boundary |
| Scheduler/worker/deployment platform | Runs sync, retries, shutdown and resume | Trusted runtime that can fail or be interrupted |
| Developer/operator | Configures credentials, logs, metrics and deployment | Privileged; accidental leakage is in scope |

| Entry point | Expected validation / boundary |
| --- | --- |
| Parent OAuth callback, session cookie, refresh/expiry | Provider validation; secure HttpOnly cookie; server role/household lookup; CSRF and replay protection |
| Child library/search/watch/direct video ID | Server derives household/profile from session; no trust in client ID, state or cache |
| Parent source intake for video/channel URL or ID | Strict permitted host/path/ID parser; no arbitrary outbound fetch |
| Parent approve/reject/history mutation/PIN verification | Parent authorization, CSRF protection, idempotency/concurrency handling and audit without secret values |
| YouTube player events/errors and Data API metadata | Treat as untrusted external input; validate/escape/classify; bounded timeout and error mapping |
| Scheduler invocation, webhook-equivalent trigger, deploy/SIGTERM | Authenticated internal trigger; lock/concurrency cap/checkpoint and graceful shutdown |
| Logs, metrics, error reporting, fixture/screenshot | Redaction/data classification and least-privilege access |

## 4. Trust boundaries và data flow

```mermaid
flowchart LR
    subgraph B1[Untrusted browser and network boundary]
        Child[Child browser / tablet]
        Parent[Parent browser]
        Attacker[Unauthenticated or cross-household actor]
    end

    subgraph B2[Application trust boundary]
        Web[Child and parent web routes]
        Auth[Session and household authorization]
        Approval[Approval and playlist policy]
        Intake[Source parser and metadata adapter]
        Sync[Channel sync and metadata refresh worker]
        Audit[Audit and privacy-safe telemetry]
    end

    subgraph B3[Durable data boundary]
        DB[(Household-scoped database)]
        Checkpoint[(Cursor, idempotency and checkpoint state)]
    end

    subgraph B4[External provider boundary]
        Google[Google OAuth]
        Data[YouTube Data API]
        Player[YouTube IFrame Player]
    end

    Parent -->|OAuth callback, CSRF-protected mutation| Web
    Child -->|library, direct watch, PIN exit attempt| Web
    Attacker -. forged request, guessed ID, malformed input .-> Web
    Web --> Auth
    Auth --> Approval
    Approval --> DB
    Web --> Intake
    Intake -->|bounded metadata request| Data
    Web -->|authorized video ID only| Player
    Web --> Audit
    Sync -->|lock, timeout, retry cap| Data
    Sync --> Checkpoint
    Sync --> DB
    Parent --> Google
    Google --> Auth
    Player -. user-driven external link remains possible .-> Child

    classDef untrusted fill:#fce8e6,stroke:#c5221f,color:#5f1111
    classDef app fill:#e8f0fe,stroke:#1a73e8,color:#172b4d
    classDef data fill:#e6f4ea,stroke:#137333,color:#173b24
    classDef external fill:#fef7e0,stroke:#b06000,color:#4d2e00
    class Child,Parent,Attacker untrusted
    class Web,Auth,Approval,Intake,Sync,Audit app
    class DB,Checkpoint data
    class Google,Data,Player external
```

Boundary decisions:

- **B1 → B2:** client supplied role, household, approval state, player event, URL and resource ID are never authority. Server re-derives authorization for every sensitive operation.
- **B2 → B3:** every user-owned row/query has an explicit `household_id`; approval transition, audit record and write concurrency are durable operations, not optimistic client state.
- **B2 → B4:** OAuth/Data API/player can fail, return stale content or display external navigation. Calls have timeouts; their output is parsed/escaped; no secret is sent to client.
- **Player boundary:** official player UI is retained and unmodified. The app can deny initialization but cannot claim to block all user actions inside the iframe.

## 5. Threat register

Severity is the potential outcome if the threat succeeds. Residual risk is the risk after the specified controls are implemented and evidence has been reviewed; it is not a statement that those controls already exist.

| ID | Asset | Actor / entry point | Impact | Mitigation required | Evidence required | Owner / Reviewer | Residual risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| TM-01 — IDOR/cross-household read | Approval, video metadata, playlists, history | Other parent, child or unauthenticated actor guesses direct ID on library/watch/admin route | High: disclose private curation/history or play another household’s content | Derive household and role from session; scope every query and mutation by household; use 403/404 without metadata; do not accept client household ID. | API/integration tests for every read/mutation with cross-household ID; query review; telemetry proves deny without title leakage. | Backend Engineer / Security & Privacy Reviewer | Low after systematic route/query coverage; new routes can reintroduce exposure. |
| TM-02 — child-to-admin escalation | Parent settings, source, approval, audit | Child session calls `/api/admin/*`, manipulates hidden UI/client state | High: approve content, alter settings or expose audit | Parent role checked server-side per request; child capability cannot satisfy admin policy; short parent session and explicit re-auth for sensitive action. | Role-mismatch API suite and direct HTTP attempts; code review shows no UI-only guard. | Backend Engineer / Security & Privacy Reviewer | Low; session/route regressions require regression tests. |
| TM-03 — direct pending/rejected watch | Candidate metadata and player authorization | Child or attacker opens known `PENDING`, `REJECTED`, revoked or unavailable video ID | High: bypass parent review and expose unapproved content | Watch authorization requires household + `APPROVED` + current availability + non-revoked state; initialize iframe only after allow result; hide metadata in denial. | Given/When/Then direct-watch test for all blocked states; browser assertion no iframe/player request on deny. | Backend Engineer / Product & Quality Reviewer | Low; stale cache/revocation handled separately in TM-04. |
| TM-04 — stale authorization, revoke race and unsafe autoplay | Authorization cache, approval/revocation state | Already-open Watch route, cache lag, concurrent approve/revoke, end-of-playlist transition | High: video remains playable or next item starts after permission changes | Version/invalidate authorization cache on state change; re-check server authorization at player init and before autoplay; fail closed on stale/unknown response; serialize/optimistically protect transition. | Concurrency and revoke-during-watch tests; cache invalidation test; end-of-playlist test verifies next ID from authorized playlist only. | Backend Engineer / Security & Privacy Reviewer | Medium: an already loaded third-party iframe cannot be retroactively controlled perfectly; app must stop future authorization/next-item flow and state the limitation. |
| TM-05 — OAuth/session fixation or callback replay | Parent identity and session | Forged/replayed OAuth callback, stolen session cookie, session changes between modes | High: attacker obtains parent capability | Validate provider issuer/audience/state/nonce/PKCE where supported; rotate session on login; Secure/HttpOnly/SameSite cookie; expiry and server-side claim lookup; revoke/logout behavior. | Auth integration tests for invalid/replayed callback and expired session; cookie-attribute inspection; security review. | Backend Engineer / Security & Privacy Reviewer | Low to Medium depending on identity-provider and browser behavior; monitor auth failures without tokens. |
| TM-06 — PIN brute-force or misuse as admin credential | PIN verifier/cooldown, child exit gate | Child or attacker guesses six digits, replays PIN request | High: exits child mode; worse if implementation mistakes PIN for parent auth | Hash PIN with memory-hard password hashing; scoped rate limit, attempt counter and cooldown; generic error; PIN only unlocks transition to verified parent session, never issues admin token itself. | Unit/API tests for wrong PIN, cooldown, reset/recovery, replay; storage/log scan confirms no cleartext/hash in client or logs. | Backend Engineer / Security & Privacy Reviewer | Medium: six digits have limited entropy; rate limit and parent-session requirement reduce rather than eliminate risk. |
| TM-07 — CSRF on parent mutations | Approval, sources, history setting, PIN/security action | Browser with valid parent cookie receives forged approve/reject/add/delete request | High: unwanted content/state changes | CSRF token/origin validation for cookie-authenticated mutations; SameSite cookies; confirm high-consequence batch action; audit actor/action/resource. | Browser/API CSRF negative tests for each mutation family; review cookie and origin policy. | Backend Engineer / Security & Privacy Reviewer | Low; browser behavior and new endpoints must remain covered. |
| TM-08 — SSRF-style source input | Network boundary, credential environment, metadata records | Parent or attacker submits `localhost`, private IP, redirect chain or malformed YouTube URL | High: internal network access or credential-service probing | Parse only permitted YouTube host/path and canonical IDs; metadata adapter calls fixed Google endpoint for ID; no generic URL fetch, redirect follow or arbitrary hostname. | Parser property/negative tests for loopback/private IP/userinfo/redirect-like input; egress allowlist review. | Backend Engineer / Security & Privacy Reviewer | Low after fixed endpoint architecture; parser changes require review. |
| TM-09 — metadata XSS/content injection | Child/parent browser, session context | Malicious title/channel/thumbnail/description from external metadata renders as HTML/unsafe URL | High: steal session, trick child/parent, alter UI | Render metadata as escaped text; never trust description HTML; validate image/link schemes and Content Security Policy; no dangerous HTML rendering. | Stored/reflected XSS tests using metadata fixtures; client rendering review; CSP verification. | Frontend Engineer / Security & Privacy Reviewer | Low; third-party data changes continually, so encoding remains mandatory. |
| TM-10 — credential, token or PIN material leakage | YouTube credential, OAuth tokens, PIN verifier | Developer/operator, client bundle, repo, log/metric/error/screenshot fixture | Critical: external API abuse, parent account compromise or child privacy loss | Server-only secret manager with least scope; environment injection; secret scan; structured log allowlist/redaction; no credential in docs/test fixtures; external revoke/rotate process. | Secret scan reports path/line only; bundle/log/fixture review; credential rotation confirmation from credential owner. | Platform Engineer / Security & Privacy Reviewer | **Conditional** until external rotation is confirmed; future operational leakage remains possible without continuous controls. |
| TM-11 — quota exhaustion and cost denial of service | YouTube quota and worker capacity | Automated caller, duplicate source intake, retry storm, concurrent sync | High: metadata/sync unavailable, quota/cost exhausted | Parent-only intake; dedupe; uploads-playlist incremental cursor; per-call/total timeout, retry classification/backoff/cap, concurrency limit, quota budget/alert, circuit break on sustained failure. | Load/negative tests for duplicate and retryable/non-retryable errors; quota dashboard and alert test; manual Google quota evidence. | Platform Engineer / Product & Quality Reviewer | Medium: provider quota is finite; degradation must preserve child deny/fail-closed behavior. |
| TM-12 — player escape, obscuring or policy violation | Child safety, YouTube policy, playback integrity | Child taps player UI/link; implementation adds overlay/intercept/hidden controls | High: exit from app, account/policy risk, false parental assurance | Use official IFrame Player; no overlay/frame/interception, no altered branding/ads/controls, min player size; explicitly disclose residual exit; app allowlist controls only app routes. | Real-tablet policy check of player size/visibility/controls, origin/Referer, related/end behavior and exit path; ADR review. | Frontend Engineer / Security & Privacy Reviewer | **Accepted Medium** for Level A: user-driven player exit cannot be eliminated by app allowlisting. |
| TM-13 — history privacy breach or incomplete erasure | Watch history/progress, privacy notice | Parent/child using history off/erase; internal analytics/logging query | High: unnecessary child behavior tracking or retained data after erase | Default off; explicit opt-in; per-profile erasure propagates database/cache/read models; minimize aggregate telemetry; prohibit raw history in logs; retention/deletion policy. | Setting, erase and post-erase read tests; cache/analytics/log audit; parent-facing deletion evidence. | Backend Engineer / Security & Privacy Reviewer | Low to Medium: third-party player may process its own data; notice/consent must explain boundary. |
| TM-14 — third-party privacy/identity context failure | Parent/child privacy and YouTube integration | Player loads without valid client identity/Referer; privacy notice omitted; excessive identifiable data sent | Medium to High: playback failure, policy violation or inappropriate data handling | Supply documented `origin` with IFrame API; do not suppress valid client identification; data minimization; clear notice that YouTube player may process data; do not attach child PII to player/URLs. | Fixture/browser inspection on real tablet; privacy review of URL/query parameters; official policy check at release. | Frontend Engineer / Security & Privacy Reviewer | Medium until real device/policy evidence is captured. |
| TM-15 — async shutdown silently loses sync work | Cursor, checkpoint, review queue completeness | Deploy/SIGTERM/context close during page fetch/upsert | High: videos skipped, stale metadata, inconsistent queue and hidden security drift | No fire-and-forget; await batch within grace period or persist checkpoint before exit; idempotent upsert keyed by source/video; resumable cursor; drain/cancel semantics and alert. | Integration test interrupts each pagination phase then reruns; deploy/SIGTERM test; checkpoint and queue-age metric evidence. | Platform Engineer / Product & Quality Reviewer | Medium until runtime shutdown path has been tested in deployed environment. |
| TM-16 — duplicate/concurrent sync causes auto-approval or inconsistent state | Approval state, source cursor, audit | Scheduler overlap, duplicate delivery, concurrent parent review | High: duplicate work, lost review, accidental visibility | Distributed lock or lease per source; unique idempotency key `(source_id, youtube_video_id)`; explicit state machine; optimistic version/conditional transition; all newly discovered video defaults `PENDING`. | Duplicate delivery, lock contention, concurrent approve/revoke and rerun tests; audit sequence review. | Backend Engineer / Security & Privacy Reviewer | Low to Medium; lock expiry and provider duplication need observability. |
| TM-17 — timeout/retry/backpressure failure | Worker/DB capacity, availability, data integrity | Slow/hung YouTube API, 429/5xx, DB saturation | High: retry storm, pool exhaustion, stale state, shutdown delay | Bounded external call and batch deadlines; retry only classified transient errors with backoff/cap and `Retry-After`; concurrency/backpressure cap; no HTTP/IO inside long DB transaction; alert timeouts and saturation. | Fault-injection tests for timeout, 429, 4xx, 5xx and saturation; metric/alert verification. | Platform Engineer / Product & Quality Reviewer | Medium: external availability remains outside control; safe degraded behavior is required. |
| TM-18 — unsafe logging/audit visibility | Tokens, child data, history, audit integrity | Error path, debug log, support export, analytics pipeline | High: privacy breach or unusable accountability | Structured field allowlist; pseudonymous household correlation; never log token/cookie/PIN/raw sensitive URL/history; audit sensitive mutations with actor/action/resource/time but minimal content. | Log schema review, negative error test, snapshot scan and least-privilege dashboard review. | Platform Engineer / Security & Privacy Reviewer | Low after review; incident/debug tooling can regress without schema enforcement. |
| TM-19 — availability/metadata drift misleads child | Playback availability, approved library integrity | Video becomes private/deleted/region-restricted/non-embeddable after approval | Medium: confusing failure; potentially stale curation decision | Scheduled metadata refresh; classify expected player/API errors; mark unavailable/revoked, remove from child suggestions and notify parent; never retry terminal statuses blindly. | Metadata-refresh and player-error tests for 100/101/150; manual unavailable-video evidence; availability metric. | Backend Engineer / Product & Quality Reviewer | Medium: provider status can change between refresh and play; Watch must fail closed. |

## 6. Required security and privacy test matrix

| Layer | Minimum cases | Pass condition |
| --- | --- | --- |
| Unit | ID/URL parser, duration/risk flag, state machine, permission predicate, PIN cooldown, retry classification | Invalid IDs/hosts and illegal transitions fail deterministically without external call. |
| Integration/API | Parent/child role mismatch, cross-household ID, `PENDING`/`REJECTED` direct watch, stale/revoked access, CSRF, duplicate mutation, history erase | Response codes and body do not disclose protected metadata; durable state/audit are consistent. |
| Async | Timeout, `429`, terminal `4xx`, transient `5xx`, partial page failure, duplicate delivery, lock overlap, SIGTERM/checkpoint/resume | Retry bounded; no auto-approval; rerun idempotent; no silent batch loss. |
| UI | Loading/empty/error/offline/unavailable/permission/expired session states, tablet touch/accessibility, XSS metadata, PIN cooldown | Parent/child mode unambiguous; no player overlay; useful error with no sensitive detail. |
| Manual policy/device | IFrame size/visibility/controls, no overlay/interception, `origin`/Referer, `autoplay=0`, `rel=0` limitation, player error/exit path | Evidence records actual tablet/browser/version/date and accepts Level A residual exit explicitly. |
| Operational | Secret scan, credential ownership/rotation, log field audit, quota dashboard/alert, job shutdown telemetry | No secret/child data leak; credential rotation confirmed; alert and resume path proven. |

## 7. Observability and evidence handling

Required structured fields are `request_id`, pseudonymous `household_id`, route/action, resource type, result/error class, source ID and trace ID where available. These fields must not contain OAuth tokens, cookies, PIN/PIN hash, full child identity, raw history, full external URL or full metadata text.

Minimum metrics: denied-watch count by state, cross-household deny count, auth/PIN failure and cooldown count, player error class, metadata availability class, quota used/remaining, retry count/cap hit, active sync count, sync age, checkpoint/resume count, shutdown outcome and history erase completion. Alert on sustained sync failure, quota remaining below 15%, queue age above 24 hours, repeated unauthorized mutation attempts and required-job shutdown loss.

Evidence bundle names/links may contain test run IDs and dates, but never secrets, raw child history or private URLs. Security & Privacy Reviewer verifies redaction before evidence is shared outside the household team.

## 8. Residual-risk acceptance and Sprint 0 gate

- **Accepted residual:** Level A cannot prevent every child-initiated exit through permitted YouTube player UI. Product Owner accepts this only for the private single-household MVP described by ADR-0001.
- **Not accepted as mere documentation:** IDOR, child-to-admin access, direct unapproved watch, credential leakage, CSRF, XSS, SSRF-style egress, auto-approval, async batch loss and unbounded quota exhaustion. These require implementation tests/evidence before release.
- **Current gate:** `CONDITIONAL`. The two external blockers are credential rotation confirmation and real tablet/API evidence. The exact closure evidence is governed by the [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md).
- **Reassessment:** Security & Privacy Reviewer repeats this model before any public/multi-household scope, added identity provider, time controls, media-delivery change, YouTube policy change or material async architecture change.
