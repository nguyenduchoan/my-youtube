# Sprint 0 — Wireframe và State Contract UX

**Trạng thái:** Accepted baseline cho MVP local credentialless; không phải bằng chứng test trên tablet thật, player live hoặc release readiness.
**Quyết định scope:** Tablet-first; bốn surface hiện hành là Child Home, Watch, Parent Review và Direct Intake.
**Traceability:** [Product decisions](../product/sprint-0-product-decisions.md), [ADR-0001](../adr/0001-playback-protection-level.md), [ADR-0003](../adr/0003-local-credentialless-mvp-dependencies.md), [DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md) và [backlog](../backlog/sprint-1-ready-backlog.md).

## 1. Quyết định và scope đã chấp thuận

Các quyết định trước đây đã được Product Owner chấp thuận, nên không còn là open decisions trong tài liệu UX này:

- Protection Level A: player YouTube official không bị che/sửa; app không hứa zero-exit.
- Một private single-household, một parent local principal và một child profile cho MVP.
- Tablet-first; desktop là regression surface. TV/remote không thuộc MVP local.
- PIN sáu chữ số chỉ là exit gate, không tạo parent capability; autoplay off.
- Child history off và không thuộc MVP local.
- Video có duration `<=180` giây, khi live metadata tồn tại, chỉ là `SHORT_FORM_RISK`; không được kết luận là Shorts.

### MVP local credentialless hiện tại

Parent local dùng Direct Intake để nhập URL/video ID hợp lệ. Server normalize/validate rồi tạo candidate `PENDING` local; Parent Review có thể approve/reject. Child Home và Watch chỉ render state được server authorize. Không có Google OAuth, YouTube Data API call/credential, channel sync, child search, playlist/autoplay, history, PWA, TV/remote, deployment hoặc release trong scope này.

`availability` và `embeddable` ở local MVP là state controlled phục vụ test. UX không gọi chúng là evidence từ YouTube live; live metadata/player behavior vẫn Pending theo [spike](../spikes/2026-08-27-youtube-integration-spike.md).

## 2. Invariants UX và authorization

| Quy tắc | Contract UX |
| --- | --- |
| Allowlist | Child UI chỉ render response server đã lọc. Client filter, cache hay hidden UI không phải security control. |
| Exact eligibility | Child metadata/player chỉ có khi child session local hợp lệ, `household_id` profile/video trùng, `source_type = DIRECT_VIDEO`, `approval_status = APPROVED`, `availability = PLAYABLE`, `embeddable = true` và record không `REVOKED`. |
| Fail closed | Một predicate sai trả generic unavailable/access-denied phù hợp; không title, thumbnail, video ID hay player. |
| Player | Official embedded player chỉ sau server authorization, không overlay/transparent layer/intercept control; Back nằm ngoài player. |
| No-engagement | Không search, recommendation, feed vô hạn, trending, comments, like/view count, carousel hoặc autoplay trong local MVP. |
| Interaction | Control chạm/click/focus tối thiểu 44 × 44 CSS px, focus keyboard rõ, WCAG AA contrast và `prefers-reduced-motion`. |

```mermaid
flowchart TD
    Entry[Safe entry] --> Parent[Parent local session]
    Entry --> Child[Child local session]
    Parent --> Intake[Direct Intake]
    Parent --> Review[Parent Review]
    Intake --> Pending[Local candidate: PENDING]
    Pending --> Review
    Review -->|Approve| Approved[APPROVED]
    Review -->|Reject| Rejected[REJECTED]
    Child --> Home[Child Home]
    Home --> Watch[Watch request]
    Watch --> Check{Server eligibility predicate}
    Check -->|All conditions true| Player[Official player]
    Check -->|Any condition false| Unavailable[Generic unavailable; no player]
    Home --> Pin[PIN exit gate]
    Pin -->|Parent session valid + PIN valid| Review
    Pin -->|Otherwise| Home
```

## 3. Tablet-first foundation

| Vùng | Landscape tablet | Portrait tablet | Ràng buộc |
| --- | --- | --- | --- |
| App shell | Header mode label, một cột content rộng | Header rút gọn, một cột | Không body scroll ngang; safe area không che control. |
| Child Home | 3 media card nếu đủ rộng | 2 media card nếu đủ rộng | Danh sách hữu hạn; không “xem thêm” dẫn sang search/library mới. |
| Parent Review | List/row có title local, state và action | Row xếp state trước action | Action không chỉ phụ thuộc hover; không batch review. |
| Watch | Player 16:9 đầu trang, action dưới player | Player full available width | Không layer UI app nào phủ player. |
| Direct Intake | Form + validation summary | Form trước summary | Submit touch/keyboard được; không browser fetch URL. |

Đây là design baseline, không phải tablet evidence. Tablet/device/player evidence vẫn Pending; local implementation không được đánh dấu release ready khi chưa có evidence đó.

## 4. Wireframe contracts

### 4.1 Child Home

**Goal:** trẻ chọn một direct video đã được server cho phép.

```mermaid
flowchart TB
    subgraph Home[Child Home — tablet]
        H[Header: product name · Child mode]
        S[Danh sách video approved hữu hạn]
        E[Empty: Chưa có video sẵn sàng]
        U[Unavailable: Video này hiện chưa sẵn sàng]
        P[Parent area control: cần PIN]
    end
    H --> S
    H --> P
    S --> Watch[Watch request]
    E --> P
    U --> S
```

| Thành phần | Contract |
| --- | --- |
| List | Chỉ server response thỏa full eligibility predicate; finite result shape, không search/pagination/infinite scroll. |
| Media card | Title/thumbnail local đã escape, accessible name và action Watch. Cache display data không tự authorize Watch. |
| Empty | “Chưa có video sẵn sàng”; chỉ Parent area là action có PIN, không giới thiệu content ngoài allowlist. |
| Parent area | Mở PIN exit gate tách player; không dựa vào việc ẩn admin route. |

### 4.2 Watch

**Goal:** xem một direct video đủ điều kiện, có thể quay lại Home mà không nhận cue xem thêm.

```mermaid
flowchart TB
    subgraph WatchScreen[Watch — tablet]
        Back[Back: Child Home]
        Mode[Label: Child mode]
        Auth[Server re-authorizes eligibility]
        Player[Official embedded player — no overlay]
        State[State: playing / paused / ended / unavailable]
    end
    Back --> Auth
    Mode --> Auth
    Auth -->|Authorized| Player --> State
    Auth -->|Denied| State
```

| Vùng | Contract |
| --- | --- |
| Authorization | Recheck all seven eligibility conditions before player initialization. Data from Child Home is insufficient. |
| Player | At least 200 × 200 px; 480 × 270 16:9 when viewport allows. Official controls remain usable; app Back is outside rectangle. |
| Denied/unavailable | No player and generic child copy. Parent-facing diagnostic belongs in Review, not child UI. |
| Ended | Stop. No autoplay, next playlist item, related-video selection, search or recommendation behavior. |
| Escape path | Parent documentation retains Level A limitation; UX neither hides standard player links/branding nor promises containment. |

### 4.3 Parent Review

**Goal:** parent understands local candidate state before allowing child visibility.

```mermaid
flowchart TB
    subgraph Review[Parent Review — tablet]
        PH[Header: Parent mode · session]
        Q[Finite local candidate list]
        D[Item detail: normalized ID/URL, local state, audit summary]
        A[Approve or Reject]
        C[Confirm consequence]
        O[Persist idempotent outcome]
    end
    PH --> Q --> D --> A --> C --> O
```

| Thành phần | Contract |
| --- | --- |
| Queue | Direct-video local candidates only; no channel source, sync freshness, quota or batch-review UI. |
| Approve | Explain consequence: candidate can become child-visible only when the full server predicate holds. Request is idempotent and final UI state comes from server response. |
| Reject | Explain non-visibility; request is idempotent/audited and no optimistic success is shown before outcome. |
| Conflict/error | Stale version, duplicate/replay or authorization failure refetches/retains safe state; do not overwrite or claim success. |
| Metadata language | Do not call locally supplied state live YouTube metadata. `SHORT_FORM_RISK` is absent until a future trusted metadata capability is added. |

### 4.4 Direct Intake

**Goal:** parent creates a local direct-video candidate safely.

```mermaid
flowchart TB
    subgraph Intake[Direct Intake — tablet]
        H[Header: Parent mode · Back to Review]
        I[Paste permitted YouTube URL or video ID]
        V[Server normalize and validate]
        D[Duplicate or candidate summary]
        S[Create local PENDING candidate]
        R[Review result]
    end
    H --> I --> V --> D --> S --> R
```

| Bước | Contract |
| --- | --- |
| Input | Only permitted hostname/path/ID schema. Browser never fetches pasted URL. |
| Validation | Server validates before mutation or any outbound I/O; this MVP performs no YouTube Data API call. |
| Duplicate | State existing local candidate/source safely; link/action stays in household scope. |
| Submit | Copy says “Thêm để review”, never “publish”, “live validated” or “available on YouTube”. New candidate is `PENDING`. |
| Error | Invalid/duplicate/expired/denied state has field-level or safe generic feedback; no secret/upstream internals. |

## 5. Shared state contract

```mermaid
stateDiagram-v2
    [*] --> Pending: valid local direct intake
    Pending --> Approved: parent approve, version current
    Pending --> Rejected: parent reject, version current
    Approved --> Revoked: explicit local revoke

    state "Local playback state" as Playback {
        [*] --> Playable
        Playable --> Unavailable: test-controlled state
        Unavailable --> Playable: test-controlled revalidation
    }
```

`approval_status`, `availability`, `embeddable`, revocation and household membership remain separate conditions. The server checks their conjunction at every Child Home/Watch response and before player initialization.

| State | Child Home | Watch | Parent Review | Direct Intake |
| --- | --- | --- | --- | --- |
| Loading | Static skeleton; no restricted metadata. | Reserved region; no player pre-authorization. | Skeleton rows/actions disabled. | Preserve input; prevent duplicate submit. |
| Empty | No eligible video, Parent area only. | Generic unavailable if no authorized item. | No local candidates. | Empty form guidance. |
| Success | Finite approved list. | Authorized official player. | Local state and action outcome. | `PENDING` candidate/duplicate summary. |
| Invalid | Safe generic route state. | No player. | Refetch stale action state. | Field error; no mutation. |
| Unavailable/revoked | Remove from list. | No/init-stop player; generic message. | Explain local test state to parent. | Not a success signal. |
| Permission/session/PIN | Safe entry or PIN; no admin data. | No player. | Deny/refetch; no replay. | Deny/retain safe draft policy. |

## 6. Handoff acceptance criteria

1. Child Home never renders metadata for a record that fails any exact eligibility condition.
2. Watch does not initialize player until server authorization succeeds; any denial creates no title, thumbnail, video ID or player.
3. Direct Intake performs strict server validation and creates only local `PENDING`; no credential, live API call or arbitrary fetch occurs.
4. Review transitions are parent/household-scoped, idempotent, version-conflict-aware and auditable.
5. PIN never grants admin capability without valid parent local session.
6. The four screens define loading, empty, success, invalid, unavailable and permission/session/PIN paths with 44 × 44 touch and keyboard/reduced-motion requirements.
7. No acceptance statement implies fixture execution, real-tablet validation, live YouTube behavior, deployment or release readiness.

## 7. Evidence boundary

The local UX handoff is implementation-ready under the local gate, but player/device evidence remains Pending. The fixture at `docs/spikes/fixtures/youtube-player-spike.html` exists and has **not** been run. Before live/release claims, the team must complete the external evidence in the DoR: credential rotation confirmation and executed tablet/API/player spike with reviewed results. This document neither fabricates those results nor closes that gate.
