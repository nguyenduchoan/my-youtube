# Sprint 0 — Definition of Ready

- **Gate:** Discovery Ready / Design Ready trước Sprint 1
- **Trạng thái local implementation:** **OPEN** — chỉ cho MVP local credentialless theo §1.1.
- **Trạng thái live/release:** **CONDITIONAL** — không phải release-ready.
- **Ngày đánh giá gốc:** 2026-08-27
- **Cập nhật gate:** 2026-08-28
- **Gate owner:** Product Owner — đại diện phụ huynh của household
- **Gate reviewers:** Product & Quality Reviewer; Security & Privacy Reviewer; Technical Lead — Full-stack
- **Decision basis:** Explicit product decisions được user chấp thuận ngày 2026-08-27; current repository evidence được kiểm tra cùng ngày.

## 1. Kết luận điều hành

Sprint 0 đã có baseline sản phẩm, architecture safety, threat model, owner/reviewer role, estimate định hướng và acceptance evidence được traceable. Đánh giá trước đó nói một gate **không PASS** vì hai evidence bên ngoài repository chưa được thực hiện/xác nhận. Đánh giá đó được **Superseded by §1.1 và §1.2** cho hai gate tách biệt: implementation cục bộ đã được mở theo scope hẹp; live/release vẫn không PASS.

### 1.1 Local implementation gate — **OPEN**

User đã chấp thuận MVP direct-video local credentialless và baseline implementation trong [ADR-0003](../adr/0003-local-credentialless-mvp-dependencies.md). Có thể triển khai tuần tự các capability local: foundation, PostgreSQL/migration, dev auth guard, một household/một child profile, intake URL/ID không gọi live metadata, review approval và Child Home/Watch với server authorization. Scope này **cấm** Google OAuth, YouTube Data API credential/call, channel sync, scheduler, deployment và claim evidence live/release.

Để một video được Child nhận, server phải xác nhận đồng thời: session child local hợp lệ; profile và video cùng `household_id`; `source_type = DIRECT_VIDEO`; `approval_status = APPROVED`; `availability = PLAYABLE`; `embeddable = true`; và không `REVOKED`. State availability/embeddable trong local MVP là dữ liệu controlled/local phục vụ test; không được trình bày là YouTube observation. Mọi condition không đạt phải `401`/`403`/`404` theo anti-enumeration policy và không tạo player.

### 1.2 Live integration / release gate — **CONDITIONAL**

Live Google OAuth, YouTube Data API, official player/device evidence, deployment, pilot và mọi release vẫn bị chặn bởi evidence external dưới đây. Việc local test pass không đóng các blocker đó, không xác nhận credential security/rotation, không biến fixture thành run, và không chứng minh compliance của player trên tablet thật.

Hai evidence external chưa được thực hiện/xác nhận:

1. **Credential rotation confirmation:** Credential YouTube/Google hoặc gateway từng có khả năng bị hard-code phải được credential owner revoke/rotate ngoài repository; cần xác nhận vòng đời credential mới và rằng token cũ không còn hoạt động. Sanitize file hoặc viết tài liệu không tự làm credential cũ mất hiệu lực.
2. **Tablet/API/player evidence:** Cần chạy manual spike trên tablet thật với official IFrame Player và YouTube API behavior hiện hành; record các điều kiện `origin`/Referer, player visibility/size/controls, `autoplay=0`, không overlay, player error, `rel=0` limitation và user-driven exit path. Fixture cục bộ không thay thế evidence này.

Không có source app, dependency, package manifest, database, migration, test harness hoặc credential mới được tạo bởi Sprint 0. `pnpm` chỉ là lựa chọn package manager đã chốt **khi** Sprint 1 được phê duyệt riêng.

## 2. Quy tắc trạng thái

| Trạng thái | Ý nghĩa tại gate này |
| --- | --- |
| **PASS** | Quyết định/evidence đã có, đúng owner/reviewer và có thể dùng để mở planning/implementation scope tương ứng. |
| **CONDITIONAL** | Artifact thiết kế đã đủ, nhưng external/manual evidence hoặc approval boundary cụ thể còn pending; không được diễn giải là sẵn sàng bắt đầu Sprint 1. |
| **FAIL** | Quyết định, owner, testability hoặc evidence bắt buộc còn thiếu/mâu thuẫn. |

`CONDITIONAL` không được nâng thành `PASS` bằng happy-path fixture, document review hoặc lời khẳng định không có evidence. Product Owner ra quyết định gate sau khi reviewer xác thực các artifact và evidence closure.

## 3. Traceability từ PLAN.md §13

| PLAN.md item | Quyết định / artifact | Required evidence | Owner | Reviewer | Status | Rationale |
| --- | --- | --- | --- | --- | --- | --- |
| 391 — Xác nhận “không phát video ngắn” hay “chỉ phát video ngắn đã chọn”. | PD-S0-02 trong [Product decisions](../product/sprint-0-product-decisions.md); risk treatment trong [Threat model TM-03/TM-19](../security/sprint-0-threat-model.md). | Rule `duration <=180` → `SHORT_FORM_RISK`; explicit parent approval; negative child direct-watch tests được yêu cầu cho Sprint 1. | Product Owner | Product & Quality Reviewer | **PASS** | User đã chọn: video ngắn vẫn có thể phát sau explicit parent approval; duration không phải classifier Shorts. |
| 392 — Chọn Mức A hoặc Mức B và chấp nhận trade-off. | [ADR-0001](../adr/0001-playback-protection-level.md); PD-S0-01; [Threat model TM-12](../security/sprint-0-threat-model.md). | Product acceptance Level A residual exit; player/policy evidence trên tablet thật. | Product Owner | Security & Privacy Reviewer | **CONDITIONAL** | Level A đã accepted, nhưng policy/device behavior thực tế còn cần manual evidence. |
| 393 — Chọn thiết bị ưu tiên và cách trẻ mở app. | PD-S0-03; state contract cho Child Home/Watch trong [Product decisions](../product/sprint-0-product-decisions.md). | Tablet-first layout/state contract, 44×44 target requirement và real-tablet visual/interaction evidence. | UX Lead | Product & Quality Reviewer | **CONDITIONAL** | Tablet-first đã accepted; actual tablet validation là cùng external blocker với player/API spike. |
| 394 — Chốt auth của cha mẹ, PIN và số hồ sơ trẻ. | PD-S0-04, PD-S0-05, PD-S0-06; [Threat model TM-02/TM-05/TM-06](../security/sprint-0-threat-model.md). | Google OAuth parent; one child profile; PIN six digits as exit gate only; design tests for role, session, cooldown and recovery. | Technical Lead — Full-stack | Security & Privacy Reviewer | **PASS** | Decisions đã rõ và không giao PIN vai trò admin credential. Implementation evidence là Sprint 1 gate, không làm thay đổi phạm vi quyết định Sprint 0. |
| 395 — Chốt autoplay mặc định và việc lưu lịch sử. | PD-S0-07, PD-S0-08; [ADR-0001](../adr/0001-playback-protection-level.md); [Threat model TM-04/TM-13](../security/sprint-0-threat-model.md). | `autoplay=0`; next item restricted/re-authorized nếu feature được bật sau này; history default off, opt-in and erase test specification. | Product Owner | Security & Privacy Reviewer | **PASS** | Default và privacy rule đã accepted; player observation sẽ được chứng minh trong external spike. |
| 396 — Wireframe cùng loading/empty/error/permission states được duyệt. | Tablet-first state contract cho Child Home, Watch, Parent Review, Add Source trong [Product decisions](../product/sprint-0-product-decisions.md). | Mỗi surface có loading, empty, success, invalid, offline/timeout, stale/unavailable, permission denied và expired-session behavior; parent/child boundary/touch requirement recorded. | UX Lead | Product & Quality Reviewer | **PASS** | Scope yêu cầu chỉ tạo bốn safety artifacts; state contract trong product decision là reviewable wireframe baseline và bao phủ state bắt buộc. Visual implementation evidence vẫn thuộc tablet external check ở item 393. |
| 397 — Acceptance criteria kiểm thử được và dependency YouTube đã spike. | AC-S0-01..06 trong [Product decisions](../product/sprint-0-product-decisions.md); ADR acceptance evidence; test matrix trong [Threat model](../security/sprint-0-threat-model.md). | Manual tablet/API/policy spike: IFrame event/error, player size, origin/Referer, controls, no-overlay, autoplay off, `rel=0`, direct player exit; Data API duration/embeddability and quota observations. | Technical Lead — Full-stack | Security & Privacy Reviewer | **CONDITIONAL** | Testable AC và fixture/reference exist, nhưng live YouTube/device evidence chưa tồn tại. |
| 398 — Security/privacy impact, NFR và cách đo metric đã rõ. | [Threat model](../security/sprint-0-threat-model.md) §§1, 5, 6, 7; [Product decisions](../product/sprint-0-product-decisions.md) §6. | Security/privacy requirements, residual risks, timeout/retry/idempotency/checkpoint requirements, metric/alert list và evidence handling fields. | Security & Privacy Reviewer | Technical Lead — Full-stack | **PASS** | Risks and measurable observability requirements are explicit; operational execution must be verified before release. |
| 399 — Estimate và owner/reviewer cho từng story. | Capacity/evidence table in [Product decisions](../product/sprint-0-product-decisions.md) §6. | Directional estimates, owner role, reviewer role and evidence each capability must provide. | Product Owner | Product & Quality Reviewer | **PASS** | Roles are named by responsibility, not placeholder, and estimate range is explicitly non-release-commitment. |

## 4. External evidence closure plan

| Pending evidence | Precise completion condition | Evidence artifact content | Execution owner | Reviewer | Deadline policy | Closure result |
| --- | --- | --- | --- | --- | --- | --- |
| Credential rotation confirmation | Credential owner confirms exposed/previous credential revoked or rotated at provider/gateway, new secret remains solely in approved secret storage, and no token value appears in repo/log/fixture evidence. | Rotation ticket/record ID, provider/gateway timestamp, credential scope description, secret-scan result containing only path/line if any finding. Never include secret material. | Platform Engineer | Security & Privacy Reviewer | Must close before Sprint 1 bootstrap or any live external API operation. | On pass, TM-10 external blocker closes. |
| Tablet player and API spike | Run official player fixture and approved API checks on target tablet/browser over valid HTTP(S); observe player load/error, valid identity/origin behavior, size/controls, `autoplay=0`, no overlay, `rel=0` limitation and player exit path. | Device model, OS/browser versions, test date, non-sensitive video fixture ID, result per scenario, screenshot/video only after privacy review, policy deviations and residual-risk confirmation. | UX Lead | Security & Privacy Reviewer | Must close before Sprint 1 bootstrap because it validates the selected playback dependency and tablet-first target. | On pass, items 392, 393 and 397 can be reassessed. |

If either condition fails, the **live/release gate** becomes **FAIL** until the narrow cause is corrected or Product Owner explicitly changes the product/architecture decision. An attempted external action without evidence remains `CONDITIONAL`, not `PASS`; it does not close the live/release gate.

## 5. Required implementation evidence for the opened local MVP

The following are the acceptance evidence that the selected **local credentialless** Sprint 1 scope must produce before its vertical slice is called ready for local test. They neither require live credential/device activity nor close the live/release blockers in §4.

| Capability | Must prove | Owner | Reviewer |
| --- | --- | --- | --- |
| Household authorization | Child cannot access admin, pending/rejected/revoked or cross-household resource via UI or direct API/ID. | Backend Engineer | Security & Privacy Reviewer |
| Approval state | Direct-video candidate starts `PENDING`; approve/reject is idempotent, optimistic-concurrency-safe and auditable; illegal transitions and duplicates fail safely. | Backend Engineer | Product & Quality Reviewer |
| Dev auth guard and PIN | Dev parent/child sessions are explicit local guards; PIN verifier is hashed, rate-limited, cooled down and never grants admin capability alone. Google OAuth is excluded. | Backend Engineer | Security & Privacy Reviewer |
| Child Home/Watch eligibility | Child response/player initialization occurs only after the full §1.1 predicate; local unavailable/revoked state fails closed; no app overlay and no autoplay/recommendation path. | Frontend Engineer | Security & Privacy Reviewer |
| Input/render safety | Strict YouTube URL/ID parsing prevents arbitrary fetch; no live metadata request is attempted; locally supplied display metadata is escaped; CSRF protects parent mutation where cookie sessions are used. | Full-stack Engineer | Security & Privacy Reviewer |
| Persistence and migration safety | Forward/rollback migration evidence, household-scoped queries, one-child constraint and optimistic state conflict are tested. | Backend Engineer | Data/Architecture Reviewer |
| Operational safety | No secrets in client/log/evidence; local logs/metrics cover denied watch, approval conflict and test-controlled availability. Quota, sync age and shutdown evidence are later scope. | Platform Engineer | Security & Privacy Reviewer |

## 6. Stop conditions and re-entry criteria

**Local implementation is permitted** only within [ADR-0003](../adr/0003-local-credentialless-mvp-dependencies.md): approved dependencies, local PostgreSQL/Compose, dev auth guards, direct-video local state and test-controlled player eligibility. Stop the local slice if its server authorization or household predicate is not demonstrably fail closed, migration rollback is missing, a secret enters source/log/client output, or scope drifts to a live external operation.

Do **not** use Google OAuth credentials, YouTube Data API credentials/calls, create external cloud resources, deploy, pilot, or describe any result as release-ready while the live/release gate remains `CONDITIONAL`.

The **live/release gate** may be re-evaluated only when both external evidence rows in §4 are complete and reviewers verify:

1. Level A residual player exit remains explicitly accepted by Product Owner after real-tablet observation.
2. No security/privacy issue was discovered that changes the authenticated parent/child/household boundary.
3. The policy/API observations are consistent with ADR-0001; material divergence creates an ADR update/review rather than silent implementation drift.
4. Credential rotation closure and secret scan show no secret material in repository artifacts.
5. Live OAuth/YouTube configuration, deployment provider and release scope have their own reviewed approval before use; local dependency approval is not a substitute.

## 7. Engineering loop evidence

| Field | Record |
| --- | --- |
| Active gate | Local implementation (open) and live/release (conditional) |
| Current-state evidence | Repository contains `PLAN.md`, scoped product artifacts and `docs/spikes/fixtures/youtube-player-spike.html`; the fixture exists but has not been run. No live Google credential operation, YouTube Data API call or real-tablet player run is claimed. |
| Changed scope | The 2026-08-28 rebaseline opens only local credentialless direct-video implementation. Dependency decisions trace to ADR-0003; live/release evidence remains external. |
| Verification required for artifacts | Verify internal links, accepted/superseded wording, exact child-eligibility predicate, later-scope boundaries and Mermaid-only diagrams in changed Markdown. |
| Gate result | **OPEN for local implementation; CONDITIONAL for live/release.** |
| Failed or skipped checks | Credential rotation confirmation and tablet/API/player spike are still Pending; they were not executed or inferred from the fixture. |
| Next action / stop reason | Implement/review the local vertical slice in backlog order; independently, credential owner and UX Lead produce the two evidence bundles before a live/release reassessment. |
| Residual risk | Level A permits user-driven exit inside official YouTube player; accepted only as stated in ADR-0001. No local result upgrades this residual-risk decision to release-ready. |
