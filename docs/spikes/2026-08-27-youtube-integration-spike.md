# YouTube integration spike protocol — 2026-08-27

**Trạng thái:** Protocol chưa thực thi. Fixture cục bộ tại `docs/spikes/fixtures/youtube-player-spike.html` **đã tồn tại nhưng chưa được chạy**. Không có kết quả quan sát, screenshot, network capture, quota capture, hay kết luận Pass/Fail nào được tạo trong task này; mọi evidence execution vẫn **Pending**.
**Phạm vi:** xác minh ràng buộc official YouTube IFrame Player API và YouTube Data API v3 cần cho MVP My YouTube khi live integration/release gate được mở riêng.
**Ngoài phạm vi:** không tạo, sửa, chạy hoặc coi fixture là app evidence; không phát triển UI sản phẩm; không tải/proxy video; không che hoặc sửa official player.

## 1. Quyết định mà spike phải làm rõ

| Quyết định / giả thuyết | Tiêu chí bằng chứng | Gate nếu chưa có evidence |
| --- | --- | --- |
| Mức bảo vệ A khả thi | Official player có thể nhúng ở kích thước và control hợp lệ, với path xử lý error/autoplay rõ ràng. | **Conditional** — không được tuyên bố ngăn tuyệt đối trẻ thoát sang YouTube. |
| Child Watch fail closed | Video không còn authorized/playable không khởi tạo hoặc tiếp tục được coi là playable. | **Pending** — cần fixture/manual observation và API/E2E negative test. |
| Cờ nguy cơ video ngắn đúng nghĩa | Duration lấy từ API, được parse ISO 8601; không có claim `isShort`; `<= 180s` chỉ là risk flag để parent review. | **Conditional** — cần xác nhận request/response adapter khi implement. |
| Channel sync deterministic | Lấy uploads playlist từ channel rồi phân trang playlist items; video mới vào `PENDING`. | **Conditional** — cần capture request/page/checkpoint trên môi trường có credential. |
| Quota có thể dự toán | Từng call path ghi quota unit/bucket và không dùng search như default sync path. | **Pending** — cần quota/account evidence trước release. |
| Tablet-first player policy | Kích thước, control, no-overlay và behavior trên target browser/tablet có evidence. | **Pending** — không fabricate device test result. |

## 2. Official findings được spike dùng làm baseline

Các finding dưới đây được đối chiếu với trang chính thức vào ngày lập protocol. Version/update date là một phần của evidence; trước release phải xác minh lại vì YouTube có thể thay đổi tài liệu hoặc behavior.

### 2.1 IFrame Player API

Nguồn: [YouTube IFrame Player API Reference](https://developers.google.com/youtube/iframe_api_reference), trang ghi **Last updated 2026-04-28 UTC**.

| Finding | Contract cho My YouTube |
| --- | --- |
| Player tối thiểu 200 × 200 px. | Không render player nhỏ hơn 200 × 200 px. |
| Layout 16:9 được khuyến nghị ít nhất 480 × 270 px. | Watch tablet-first lấy 480 × 270 px làm baseline 16:9 khi viewport cho phép; kiểm thử landscape và portrait. |
| Error `2` | Parameter không hợp lệ, ví dụ video ID sai format. Không retry mù quáng; đưa UI về state an toàn. |
| Error `5` | Không phát được HTML5 player hoặc lỗi HTML5 liên quan. Hiện recoverable unavailable/technical state; quan sát metric. |
| Error `100` | Video bị xóa hoặc private. Mark/refetch availability; không còn đề xuất cho child. |
| Error `101`, `150` | Chủ video không cho embedded playback; `150` cùng nghĩa `101`. Không khởi tạo lại bằng cách khác và không che player. |
| Error `153` | Request thiếu HTTP `Referer` hoặc equivalent API client identification. Đây là vấn đề deployment/integration để điều tra; không phải lỗi trẻ có thể tự sửa. |
| `onAutoplayBlocked` | Event xảy ra khi browser chặn autoplay hoặc scripted playback, gồm autoplay parameter, `loadPlaylist`, `loadVideoById`, `loadVideoByUrl`, và `playVideo`. Event không có property `data`. |

### 2.2 Videos resource

Nguồn: [YouTube Data API — Videos](https://developers.google.com/youtube/v3/docs/videos), trang ghi **Last updated 2026-07-08 UTC**.

| Finding | Contract cho My YouTube |
| --- | --- |
| `contentDetails.duration` là duration ISO 8601. | Adapter parse duration phía server trước khi UI dùng; raw string không tự chứng minh Shorts/child safety. |
| `status.embeddable` là boolean cho biết video có thể embed ở website khác hay không. | Đây là tín hiệu eligibility cần hiển thị/review; player event vẫn là runtime evidence bổ sung. |
| Không có field `isShort` trong video resource. | Không tạo, suy diễn hoặc hiển thị field chính thức `isShort`. `duration <= 180s` chỉ sinh `SHORT_FORM_RISK` và parent quyết định cuối. |
| `videos.list` cost 1 quota unit/request. | Batch metadata refresh và dedupe request để kiểm soát quota; không đổi state approval bằng client inference. |

### 2.3 Channel uploads playlist và pagination

Nguồn: [Channels: list](https://developers.google.com/youtube/v3/docs/channels/list) và [PlaylistItems: list](https://developers.google.com/youtube/v3/docs/playlistItems/list), cả hai trang hiện ghi **Last updated 2026-06-01 UTC**.

| Finding | Contract cho My YouTube |
| --- | --- |
| `channels.list` với `contentDetails` cung cấp uploads playlist của channel qua `contentDetails.relatedPlaylists.uploads`. | Khi parent thêm channel, lưu channel ID và uploads playlist ID đã validate; không suy ra nguồn upload bằng search result. |
| `playlistItems.list` trả tối đa 50 item mỗi response. | Dùng `maxResults=50` phù hợp và theo `nextPageToken` cho đến checkpoint/giới hạn sync. |
| `channels.list` và `playlistItems.list` mỗi request cost 1 quota unit. | Quota estimate tính từng page playlist; checkpoint giúp rerun không quét lại không cần thiết. |

### 2.4 Quota và lựa chọn deterministic source

Nguồn: [YouTube Data API — Quota costs](https://developers.google.com/youtube/v3/determine_quota_cost), trang hiện ghi **Last updated 2026-06-01 UTC**.

| API call | Official quota | Protocol decision |
| --- | --- | --- |
| `videos.list` | 1 unit/request | Dùng cho metadata/embeddable validation của các video được xác định trước. |
| `channels.list` | 1 unit/request | Dùng để xác thực channel và đọc uploads playlist. |
| `playlistItems.list` | 1 unit/request | Dùng để lấy video của uploads playlist, phân trang tối đa 50 item/page. |
| `search.list` | 1 unit/request; có daily bucket riêng 100 calls/day cho search queries, tách với combined quota còn lại. | Không dùng cho channel sync mặc định. Chỉ cân nhắc khi product cần một use case search được duyệt riêng và quota/UX đã được owner chấp nhận. |

Uploads playlist vẫn là đường ưu tiên vì **determinism**: source gắn rõ với một channel đã được parent thêm, có cursor/page token để checkpoint, dữ liệu không bị phụ thuộc relevance/ranking và không tạo feed/search discovery ngoài allowlist. Search quota 1 unit không biến `search.list` thành source sync phù hợp.

## 3. Existing fixture path — not executed

Fixture cục bộ hiện có tại:

`docs/spikes/fixtures/youtube-player-spike.html`

**Sự tồn tại của fixture không phải evidence execution.** Tài liệu này không chạy hoặc đánh giá output/source của fixture, cũng không ghi nhận output giả. Fixture vẫn phải được review theo scope được phê duyệt trước khi dùng cho manual observation; cho đến lúc đó, mọi result và evidence trong protocol này là `Pending`.

### 3.1 Capability contract khi fixture được chạy

Fixture chỉ phục vụ manual policy/behavior observation, tách khỏi product app và không mang child/parent data thật. Khi được phê duyệt và chạy, nó cần cho người chạy chọn test input đã được phép, ghi timestamp/browser/viewport, và quan sát các event sau:

| Khả năng quan sát | Kết quả cần ghi vào evidence | Không được làm |
| --- | --- | --- |
| Player geometry | Kích thước CSS đo được; kết quả với 200 × 200 và 480 × 270; overflow/crop. | Không dùng CSS/UI overlay để che player hoặc capture click của player. |
| Ready/state transitions | `onReady`, state change, ended, thao tác play/pause/caption/volume/fullscreen của official player. | Không thay thế hoặc giả mạo controls official. |
| Error event | Code chính xác trong `2/5/100/101/150/153`, input/precondition, timestamp, browser và HTTP context an toàn. | Không suy luận code từ UI copy; không log token, full URL nhạy cảm, cookie hoặc referrer chứa PII. |
| Autoplay | Cách scripted playback được gọi, browser policy/context, có/không `onAutoplayBlocked`, và action tiếp theo. | Không giả định event có `data`; không retry loop để ép playback. |
| No-overlay policy | Screenshot/video chứng minh app chrome nằm ngoài player rectangle. | Không đặt transparent, intercepting hoặc visual layer trên player. |
| Escape-path observation | Nêu thành phần/links chuẩn của player nếu xuất hiện và giới hạn bảo vệ A. | Không chặn, che, sửa hoặc hứa loại bỏ các thành phần chuẩn đó. |

Fixture phải có data/test-video ownership phù hợp và được chạy trong môi trường mà team được quyền test. Không hardcode API key, OAuth credential, private ID, child data, hoặc production secret vào fixture hay evidence.

## 4. Protocol thực thi player manual

### 4.1 Preflight

1. Ghi exact URL môi trường, thời điểm UTC, browser + version, OS, device/viewport, network condition và referrer policy hiện hành. Không ghi cookie, authorization header, API key hoặc identifier của trẻ.
2. Dùng video IDs/testing conditions được team được phép dùng. Mỗi case phải có `precondition` và người chịu trách nhiệm; không tự nhận một video public sẽ ổn định cho mọi error code.
3. Đo player rectangle. Với case baseline 16:9, ghi width/height và xác nhận không dưới 480 × 270 khi viewport cho phép. Chạy separately case 200 × 200 để kiểm tra đúng minimum documented.
4. Chụp evidence vị trí Back/app chrome nằm ngoài player rectangle, controls official nhìn thấy/hoạt động, và không có element intercepting.
5. Xác định sink observability không chứa sensitive data: event name/code, selected test case ID, timestamp, browser category và correlation ID đã pseudonymize nếu cần.

### 4.2 Event-flow cần quan sát

```mermaid
sequenceDiagram
    participant Tester as Tester / browser policy
    participant Fixture as Expected fixture
    participant Player as Official IFrame Player
    participant App as App state contract
    participant Obs as Safe telemetry

    Tester->>Fixture: Chọn documented test case
    Fixture->>Player: Khởi tạo player với input hợp lệ/controlled condition
    Player-->>Fixture: onReady hoặc onError
    alt Playback được phép
        Tester->>Player: Tương tác bằng controls official
        Player-->>Fixture: state change / ended
        Fixture->>App: Render trạng thái không có overlay
        App->>Obs: Ghi event kỹ thuật tối thiểu
    else Browser chặn scripted autoplay
        Player-->>Fixture: onAutoplayBlocked (không có data)
        Fixture->>App: Giữ paused; yêu cầu thao tác Play của người dùng
        App->>Obs: Ghi autoplay-blocked
    else Lỗi player
        Player-->>Fixture: onError (2/5/100/101/150/153)
        Fixture->>App: Fail closed đến unavailable/recovery state
        App->>Obs: Ghi error code tối thiểu
    end
```

### 4.3 Case matrix

| Case ID | Precondition / setup (không fabricate) | Action | Expected observation | Product interpretation |
| --- | --- | --- | --- | --- |
| P-01 geometry-minimum | Viewport/case được cấu hình player đúng 200 × 200. | Load valid authorized test video. | Player remains visible/usable at documented minimum; capture measured size. | Minimum constraint, không phải tablet layout target. |
| P-02 geometry-recommended | Tablet landscape/portrait viewport có đủ space cho 16:9 480 × 270. | Load valid authorized test video. | No crop/overlay; official controls usable. | Baseline Watch layout khi viewport cho phép. |
| P-03 normal lifecycle | Valid, embeddable test video. | Observe ready, manual play/pause, ended, caption/volume/fullscreen where provided. | Event order and user-visible state captured. | Official player remains source of playback controls. |
| P-04 invalid parameter | Controlled input known to produce incorrectly formatted video ID/parameter. | Load controlled input once. | `onError` code `2` captured. | UI does not retry; normalize/validate upstream and fail safely. |
| P-05 HTML5 failure | Controlled setup that reliably produces an official HTML5-related failure; owner documents source. | Run once in named browser/environment. | `onError` code `5` if produced; otherwise mark Inconclusive, not Pass. | Technical unavailable/retry affordance; metric. |
| P-06 removed/private | Controlled test asset that is removed/private and team is allowed to test. | Load once. | `onError` code `100` if produced; otherwise Inconclusive. | Server refresh/review removes child availability. |
| P-07 embed disabled | Controlled video where owner disallows embeds. | Load once. | `onError` code `101` or `150` captured exactly. | Not embeddable; no workaround, no player overlay. |
| P-08 client identification | Controlled deployment context intentionally missing required `Referer` or equivalent API client identification; security owner approves test. | Load once. | `onError` code `153` captured exactly. | Deployment defect; investigate headers/client identity, do not expose technical remediation to child. |
| P-09 autoplay allowed | Parent-authorized playlist context with a server-authorized next item. | Invoke one scripted next-item playback after ended. | Playback behavior and state captured. | Never use player-related/recommended item as next source. |
| P-10 autoplay blocked | Browser policy/context that blocks scripted playback. | Invoke one permitted scripted playback path. | `onAutoplayBlocked` observed; no `data` expected. | Remain paused and ask for deliberate play; do not loop/retry. |
| P-11 stale/revoked while open | Backend/API test capability makes approved/playable resource unavailable or unauthorizes it after route loaded. | Reauthorize/refresh then attempt state transition. | UI stops treating item as playable; no metadata leak beyond allowed child copy. | Fail closed; invalidate presentation cache and show Parent-facing reason elsewhere. |

Cases P-05 through P-08 can depend on YouTube-side conditions that are hard to reproduce. A missing controllable input is **Inconclusive**, never an implicit success. The test owner must add or cite a permitted controlled asset/environment before executing that row.

### 4.4 Acceptance rules for player spike

| Rule | Pass evidence | Fail / stop condition |
| --- | --- | --- |
| Sizing | Captures show documented 200 × 200 minimum behavior and 480 × 270 16:9 baseline on target tablet viewport where space allows. | Player is rendered below documented min, clipped, or test lacks measurements. |
| No overlay | DOM/visual evidence shows all product UI outside player rectangle; official controls can be used. | Any app layer covers/intercepts player, even transparent. |
| Error mapping | Each reproducible case logs exact error code and transitions to documented safe UI state. | Code guessed from message, retries bypass embedding policy, or child gets internal detail. |
| Autoplay | Allowed/block cases show behavior; `onAutoplayBlocked` yields paused, user-initiated recovery. | Retry loop, misleading “unavailable” classification, or next content outside approved playlist. |
| Policy boundaries | Evidence and product copy explicitly retain escape-path limitation of Mức A. | Any claim that embed-level UI completely prevents external navigation. |

## 5. Data API protocol

### 5.1 Direct video validation path

```mermaid
flowchart TD
    Parent[Parent submits URL or ID] --> Server[Server normalizes + validates schema/hostname]
    Server --> VideoList[videos.list for identified video]
    VideoList --> Metadata{Resource returned?}
    Metadata -->|No| Invalid[Invalid/unavailable response; no source created as success]
    Metadata -->|Yes| Fields[Read duration ISO 8601 + status.embeddable]
    Fields --> Risk{Duration <= 180 seconds?}
    Risk -->|Yes| Flag[Add SHORT_FORM_RISK only]
    Risk -->|No| Pending[Create/retain PENDING review item]
    Flag --> Pending
    Pending --> ParentReview[Parent explicit approve/reject]
    ParentReview -->|Approve + playable/authorized| Child[Child library eligibility]
    ParentReview -->|Otherwise| NotChild[Not visible to child]
```

**Request/response evidence required before implementation gate:**

| Field / behavior | Evidence to collect | Expected use |
| --- | --- | --- |
| `contentDetails.duration` | Sanitized API response or adapter contract showing ISO 8601 value and parser test cases. | Convert accurately to seconds for display/risk rule. |
| `status.embeddable` | Sanitized response with boolean and adapter behavior. | Parent Review eligibility signal; not a child-safe-content verdict. |
| No `isShort` | Schema/docs version or sanitized field inventory. | Assert no code/UI reads an invented `isShort`; preserve manual review semantics. |
| `videos.list` cost | Quota console/API usage capture with request count. | Budget/alert projection and bulk refresh design. |
| Unknown/deleted/private behavior | API result and/or player event linked to availability transition. | Fail closed; do not leak metadata to child direct route. |

### 5.2 Channel sync path

```mermaid
flowchart TD
    Submit[Parent submits channel URL/ID] --> Normalize[Server validates + resolves channel]
    Normalize --> ChannelList[channels.list: contentDetails]
    ChannelList --> Uploads[Read relatedPlaylists.uploads]
    Uploads --> Save[Persist source + uploads playlist + checkpoint]
    Save --> Page[playlistItems.list: maxResults up to 50]
    Page --> Upsert[Idempotent upsert by source + YouTube video ID]
    Upsert --> Pending[Create or retain PENDING approval]
    Pending --> More{nextPageToken?}
    More -->|Yes, within bounded sync| Page
    More -->|No| Checkpoint[Persist checkpoint + sync outcome]
    Checkpoint --> Review[Parent Review Queue]
```

| Check | Evidence / assertion |
| --- | --- |
| Channel source | `channels.list` is called with `contentDetails`; uploads playlist is read from `relatedPlaylists.uploads`. |
| Bounded pagination | `playlistItems.list` uses up to 50 results/page, tracks `nextPageToken`, persists cursor/checkpoint before shutdown, and honors rate/quota bounds. |
| Determinism | Sync uses the stored uploads playlist, never relevance search, to discover items for an existing channel source. |
| Idempotency | Re-running the same page cannot duplicate review records; test verifies `(source_id, youtube_video_id)` uniqueness/upsert behavior. |
| Approval | All discovered channel videos enter/stay `PENDING`; none are added to child library by sync. |
| Metadata | Video metadata validation may run after discovery; unavailable/not-embeddable state must not be conflated with approval. |
| Failure | Timeouts/4xx/5xx/quota exhaustion respect bounded retry policy and preserve checkpoint/diagnostic evidence without secret/PII. |

### 5.3 Quota ledger template

Điền bằng evidence thật khi execution diễn ra; không thay các ô bằng estimate trình bày như measured result.

| Run ID | UTC window | Endpoint | Request count | Expected unit/call | Search Queries bucket impact | Combined quota impact | Reason / cursor | Evidence link | Result |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | --- | --- |
| Pending | Pending | `channels.list` | Pending | 1 | 0 | Pending | Validate channel/uploads playlist | Pending | Not run |
| Pending | Pending | `playlistItems.list` | Pending | 1 | 0 | Pending | Paginated uploads playlist, max 50/page | Pending | Not run |
| Pending | Pending | `videos.list` | Pending | 1 | 0 | Pending | Metadata/embeddable refresh | Pending | Not run |
| Pending | Pending | `search.list` | 0 by default | 1 | 0 by default | 0 by default | Not used for deterministic channel sync | Pending | Not run |

## 6. Evidence, observability và privacy

### 6.1 Minimal evidence pack

| Artefact | Required content | Status |
| --- | --- | --- |
| Environment record | Browser/version, OS, tablet/viewport, network condition, referrer policy, fixture commit/version when it exists. | Pending |
| Player captures | Geometry, visible official controls, no-overlay evidence, each observed error/autoplay state. | Pending |
| Event log | Timestamp, case ID, event/error code, state transition, pseudonymized correlation value if needed. | Pending |
| API captures | Redacted request intent and sanitized response fields/durations/embeddable/uploads playlist pagination. | Pending |
| Quota snapshot | Starting/ending usage, endpoint counts and relevant bucket behavior. | Pending |
| Server/API negative tests | Child direct-route denial for pending/rejected/cross-household/stale item; parent authorization behavior. | Pending |
| Decision record | Owner accepts Mức A limitation or escalates to Mức B; exceptions and residual risk. | Pending |

### 6.2 Telemetry requirements

- Log structured event names and safe codes: `player_ready`, `player_error`, `autoplay_blocked`, `availability_changed`, `channel_sync_page`, `channel_sync_checkpoint`, `youtube_quota_observed`.
- Include only necessary technical context: code, source/video identifier pseudonym or internal resource ID where access-controlled, timestamp, browser category, endpoint, attempt count and bounded retry outcome.
- Never log API key, OAuth access/refresh token, cookie, PIN/PIN hash, raw `Referer` if it can carry PII, full child watch history, or raw untrusted metadata as trusted HTML.
- Metrics must separate product/integration errors from expected provider availability: player errors grouped by code; unavailable/private/deleted; embedding disabled; autoplay blocked; quota consumption; sync freshness/queue age; retry/checkpoint outcomes.

## 7. Exit criteria và residual risks

### 7.1 Spike exit checklist

- [ ] Official docs version/update dates rechecked immediately before running and before release.
- [ ] Existing fixture is reviewed in its own approved scope and then executed in a permitted environment; this protocol task neither modifies nor executes it. Existence alone does not satisfy this item.
- [ ] Target tablet browser/device case evidence captured for geometry, control accessibility and no-overlay policy.
- [ ] Exact player error cases observed where a controlled permitted test asset/environment exists; unavailable cases lacking control are marked Inconclusive.
- [ ] `onAutoplayBlocked` observation proves user-initiated recovery and no retry loop.
- [ ] Direct video path proves ISO 8601 parsing, `status.embeddable` handling, absence of `isShort`, risk-flag semantics and child fail-closed response.
- [ ] Channel path proves `contentDetails.relatedPlaylists.uploads`, max-50 pagination, checkpoint/idempotency, `PENDING` default and no `search.list` default sync.
- [ ] Quota ledger has measured observations and Search Queries bucket behavior is recorded.
- [ ] Product/security owner has accepted the Mức A escape-path limitation or chosen Mức B.

### 7.2 Known residual risks after a successful spike

1. `status.embeddable` and a successful current player test do not guarantee future playback; video owner status, deletion, privacy, region and browser policy can change. Metadata refresh plus player error handling remains required.
2. No official `isShort` field exists. Duration threshold is only a review signal and cannot prove content format or suitability.
3. Official embedded player can retain standard branding/links/related behavior. Under Mức A, the app controls its own allowlist but cannot promise to eliminate all external escape paths.
4. Player behavior, browser autoplay policy and `Referer`/equivalent identification can vary by environment. Test results must identify the environment and be rechecked as deployment changes.
5. Quota units alone do not protect against quota exhaustion; operational limits, batching, cache, bounded retries, checkpointing, alerting and daily usage monitoring remain release requirements.

## 8. Current gate statement

**Spike gate: Pending.** This document records the protocol and official baseline only. The fixture exists but has not been run; it provides no fabricated tablet/device evidence, player/error outcome, API/quota capture or live/release conclusion.
