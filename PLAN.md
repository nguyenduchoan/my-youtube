# Kế hoạch sản phẩm: My YouTube cho gia đình

## 1. Tóm tắt quyết định

Xây một `web app` (ứng dụng web) có trải nghiệm xem video quen thuộc như YouTube, nhưng thư viện nội dung được kiểm soát hoàn toàn bởi cha mẹ.

Quyết định an toàn cốt lõi cho `MVP` (phiên bản tối thiểu có giá trị):

- Trẻ chỉ xem được video có trạng thái `APPROVED` (đã duyệt).
- Cha mẹ có thể thêm từng video hoặc theo dõi một kênh.
- Thêm kênh không đồng nghĩa tự động cho phép mọi video. Video mới của kênh đi vào `review queue` (hàng chờ duyệt).
- Video có thời lượng không quá 3 phút mặc định bị giữ lại để cha mẹ duyệt thủ công; không dùng thời lượng như bằng chứng tuyệt đối rằng đó là `Shorts` (video ngắn dạng cuộn).
- Không có tìm kiếm toàn YouTube, tab Shorts, bình luận, đề xuất ngoài danh sách, hoặc cuộn vô hạn.
- `Autoplay` (tự động phát) mặc định tắt; nếu bật thì chỉ chạy trong một playlist đã duyệt.

> Giả định cần xác nhận: câu “không muốn các bé xem video ngắn” nghĩa là phải loại bỏ trải nghiệm và nội dung Shorts. Nếu ý định là vẫn muốn phát video ngắn do cha mẹ tự chọn, rule duyệt thủ công đã hỗ trợ trường hợp này.

### Cập nhật triển khai — 2026-08-28

**MVP local credentialless cho luồng video thêm trực tiếp được mở để implementation.** Đây là một vertical slice cục bộ: không dùng Google OAuth, YouTube Data API credential, channel sync hoặc môi trường release. Nó không phải bằng chứng player/API live, không mở production, và không thay đổi việc **live/release vẫn `CONDITIONAL`** cho đến khi evidence external trong [Sprint 0 DoR](docs/plans/2026-08-27-sprint-0-definition-of-ready.md) được đóng.

Child chỉ đủ điều kiện nhận metadata hoặc khởi tạo player cho một video khi toàn bộ predicate sau đúng ở server: child session local còn hợp lệ; `child.household_id = video.household_id`; nguồn là `DIRECT_VIDEO`; `approval_status = APPROVED`; `availability = PLAYABLE`; `embeddable = true`; và video chưa bị revoke. Bất kỳ điều kiện nào sai phải fail closed, không lộ title, thumbnail hoặc video ID. Với MVP credentialless, các trường availability/embeddable là state local phục vụ implementation/test; chúng **không** là xác nhận live từ YouTube Data API.

Các artifact hiện hành và traceability: [DoR](docs/plans/2026-08-27-sprint-0-definition-of-ready.md), [ADR-0002](docs/adr/0002-sprint-1-setup-baseline.md), [ADR-0003](docs/adr/0003-local-credentialless-mvp-dependencies.md), [backlog rebaseline](docs/backlog/sprint-1-ready-backlog.md), [UX state contract](docs/ux/sprint-0-wireframes-and-state-contracts.md), và [YouTube spike protocol](docs/spikes/2026-08-27-youtube-integration-spike.md).

**Áp dụng trong toàn bộ PLAN:** mô tả capability channel, search, playlist/autoplay, history, PWA/TV, Google OAuth, YouTube Data API, scheduler và release trong các section lịch sử bên dưới được **Superseded by scope tại §3** cho implementation hiện tại. Chúng được giữ lại làm product/architecture trace, không phải ủy quyền implementation hoặc bằng chứng live/release.

## 2. Mục tiêu và thước đo

### Mục tiêu sản phẩm

Tạo một không gian xem video đơn giản, ít gây nghiện và có phạm vi nội dung do cha mẹ quyết định, phù hợp cho trẻ dùng trên TV, tablet hoặc máy tính.

### Người dùng

- `Parent` (cha mẹ/người giám hộ): quản lý nguồn nội dung, duyệt video, tạo playlist và xem lịch sử cơ bản.
- `Child` (trẻ): chọn và xem nội dung đã duyệt, không có quyền thay đổi thư viện hoặc mở tìm kiếm toàn nền tảng.

### Success metrics (chỉ số thành công)

- 100% video xuất hiện trong giao diện trẻ có bản ghi `APPROVED`.
- 0 API quản trị được phép gọi từ phiên trẻ.
- Cha mẹ thêm một video và đưa vào thư viện trong dưới 60 giây.
- Video mới của kênh được đồng bộ vào hàng chờ trong tối đa 6 giờ.
- Tỷ lệ phát video thành công đạt từ 99% trở lên, không tính video bị chủ kênh xóa, giới hạn vùng hoặc tắt quyền nhúng.

### Guardrail metrics (chỉ số bảo vệ)

- Số lần trẻ cố mở liên kết ngoài hoặc nội dung chưa duyệt.
- Số video bị từ chối vì ngắn, không nhúng được, riêng tư hoặc đã bị xóa.
- `API quota` (hạn mức gọi API) YouTube sử dụng mỗi ngày.
- Tỷ lệ lỗi đồng bộ kênh và độ trễ hàng chờ.

## 3. Phạm vi

### MVP local credentialless hiện tại — video thêm trực tiếp

1. Foundation local, PostgreSQL/migration, dev auth guard, một household và một child profile.
2. Parent local session, mã `PIN` sáu chữ số chỉ để rời Child mode, và server-side authorization fail closed.
3. Parent thêm trực tiếp URL/video ID YouTube; server chỉ chuẩn hóa/validate URL hoặc ID và tạo candidate local `PENDING`. Không gọi YouTube Data API hoặc sử dụng credential trong MVP này.
4. Parent review/approve/reject có audit, idempotency và concurrency control.
5. Child Home và Watch tối thiểu chỉ cho video thỏa predicate eligibility đã nêu ở §1; player chỉ được khởi tạo sau authorization server-side.
6. Verification cho local vertical slice, gồm direct-ID, parent/child và cross-household negative paths. Không gọi kết quả này là live validation hoặc release readiness.

### Later — không thuộc MVP local credentialless

- Channel URL/ID, uploads-playlist discovery, channel sync, scheduler, checkpoint, quota và review queue từ channel.
- Tìm kiếm trong thư viện trẻ.
- Playlist, thứ tự playlist và autoplay.
- Watch history, opt-in/erase và analytics liên quan.
- `PWA` (ứng dụng web có thể cài đặt), kiosk và chế độ TV/remote.
- Google OAuth/Auth.js, YouTube Data API credential, metadata refresh chạy thật, deployment, pilot hoặc release.
- Nhiều hồ sơ trẻ, lịch xem theo ngày, giới hạn thời gian, block theo từ khóa/ngôn ngữ/độ tuổi/chủ đề, thông báo video kênh mới và nhiều phụ huynh.

**Lịch sử quyết định:** phạm vi MVP rộng hơn ghi trước cập nhật này được **Superseded by MVP local credentialless 2026-08-28** cho thứ tự thực thi hiện tại. Các invariant an toàn (allowlist server-side, approval rõ ràng, `SHORT_FORM_RISK` khi có metadata đáng tin cậy, và không che/sửa player) vẫn còn hiệu lực; các capability bị dời không bị hủy quyết định sản phẩm.

### Non-goals (ngoài phạm vi)

- Sao chép toàn bộ YouTube hoặc cố làm giao diện khiến người dùng nhầm đây là YouTube.
- Tải video YouTube về máy chủ, tách âm thanh, chặn quảng cáo hoặc sửa trình phát.
- Bình luận, like, subscribe, upload hoặc tìm kiếm toàn YouTube.
- Tự động khẳng định một video là an toàn cho trẻ chỉ dựa trên metadata.
- Cam kết khóa tuyệt đối mọi đường thoát khỏi YouTube khi vẫn dùng trình phát nhúng của YouTube.

## 4. Business rules (quy tắc nghiệp vụ)

| ID | Rule | Kết quả |
| --- | --- | --- |
| BR-01 | Phiên trẻ chỉ truy cập video `APPROVED` thuộc đúng household | Server trả `404` hoặc `403` cho mọi nội dung khác |
| BR-02 | Video thêm trực tiếp vẫn phải qua kiểm tra metadata và quyền nhúng | Không phát URL chưa xác thực |
| BR-03 | Video đồng bộ từ kênh mặc định là `PENDING` | Không tự xuất hiện ở giao diện trẻ |
| BR-04 | Video dài tối đa 3 phút mặc định gắn cờ `SHORT_FORM_RISK` | Cần cha mẹ duyệt thủ công |
| BR-05 | Không suy luận `isShort` chỉ từ duration | UI nói “nguy cơ video ngắn”, không nói chắc chắn là Shorts |
| BR-06 | Video private, deleted, age-restricted hoặc embedding disabled không được phát | Hiện lý do và cho phép gỡ khỏi thư viện |
| BR-07 | Autoplay chỉ chuyển sang video kế tiếp trong playlist đã duyệt | Không nhận next video từ recommendation bên ngoài |
| BR-08 | Mọi thay đổi quyền xem có audit log | Ghi actor, action, resource, timestamp; không ghi token/secret |
| BR-09 | Thoát chế độ trẻ hoặc vào admin cần PIN/đăng nhập lại | Không dựa vào việc ẩn nút ở client |
| BR-10 | Metadata phải được làm mới định kỳ | Gỡ quyền xem nếu video trở nên unavailable |

## 5. Luồng người dùng

### Luồng cha mẹ thêm video

1. Đăng nhập khu vực cha mẹ.
2. Dán URL YouTube.
3. Hệ thống chuẩn hóa và kiểm tra video ID phía server.
4. Hệ thống hiển thị title, thumbnail, channel, duration và cờ rủi ro.
5. Cha mẹ chọn Duyệt, Từ chối hoặc Thêm vào playlist.
6. Chỉ sau khi Duyệt, video mới xuất hiện ở giao diện trẻ.

### Luồng cha mẹ thêm kênh

1. Dán URL kênh hoặc channel ID.
2. Hệ thống xác thực kênh và lưu uploads playlist.
3. `Scheduler` (tác vụ chạy theo lịch) lấy video mới bằng playlist của kênh, không dùng tìm kiếm đắt quota.
4. Video mới vào hàng chờ, được gắn cờ theo duration và trạng thái phát.
5. Cha mẹ duyệt theo từng video hoặc theo batch có xác nhận.

### Luồng trẻ xem

1. Mở chế độ trẻ bằng shortcut/PWA.
2. Chọn video từ Trang chủ hoặc playlist.
3. Màn hình xem chỉ cung cấp Play/Pause, âm lượng, caption, fullscreen và quay lại thư viện.
4. Khi hết video, dừng hoặc chuyển sang video kế tiếp đã duyệt nếu playlist bật autoplay.
5. Muốn vào khu vực cha mẹ phải nhập PIN.

## 6. UX/UI (trải nghiệm và giao diện người dùng)

### Visual thesis (định hướng thị giác)

“Một rạp chiếu gia đình sáng, bình tĩnh và dễ chạm: quen thuộc như thư viện video, nhưng không có feed vô tận hay tín hiệu gây nghiện.”

### Information architecture (kiến trúc thông tin)

```mermaid
flowchart TB
    Child[Child mode] --> Home[Home]
    Home --> Watch[Watch]
    Parent[Parent mode] --> Intake[Direct video intake]
    Parent --> Review[Review]
    Parent --> Audit[Audit log]
```

Phạm vi navigation này phản ánh MVP local credentialless. Playlists, search, channels, history, PWA và TV/remote được dời sang later theo §3.

### Screen specification (đặc tả màn hình)

| Màn hình | Mục đích | Hành động chính | State cần có |
| --- | --- | --- | --- |
| Child Home | Chọn nội dung nhanh | Mở video/playlist | loading, empty, offline, error |
| Watch | Xem một video đã duyệt | play, pause, back | unavailable, ended, restricted |
| Search | Tìm trong allowlist | nhập từ khóa, mở video | no result, typo, loading |
| Parent Review | Duyệt video mới | approve, reject, batch review | empty, partial failure |
| Add Source | Thêm video/kênh | paste, validate, confirm | invalid URL, duplicate, quota error |
| Library | Quản lý nội dung | filter, move, remove | stale metadata, unavailable |
| Settings | Quản lý trẻ | PIN, autoplay, history | incorrect PIN, session expired |

### Quy tắc giao diện

- Dùng layout media lớn, ít chrome, không mô phỏng logo/brand YouTube.
- Không có carousel tự chạy, badge lượt xem, like count, trending hoặc endless scroll.
- Mỗi hàng nội dung có số lượng hữu hạn; nút “Xem thêm” chỉ mở thư viện đã duyệt.
- Một accent color (màu nhấn) riêng của sản phẩm, tối đa hai typeface (kiểu chữ).
- Target cảm ứng tối thiểu 44x44 px; focus rõ; contrast đạt WCAG AA.
- Hỗ trợ keyboard, remote TV và `prefers-reduced-motion` (tùy chọn giảm chuyển động).
- Motion có chủ đích: xuất hiện nhẹ khi tải thư viện, chuyển focus rõ trên TV, chuyển màn hình watch nhanh; không dùng hiệu ứng giữ chân trẻ.

## 7. Kiến trúc đề xuất

### Nguyên tắc

- Bắt đầu bằng `modular monolith` (ứng dụng đơn khối chia module rõ), tránh microservice khi tải và team còn nhỏ.
- Mọi kiểm tra quyền phải thực hiện ở server.
- YouTube API key chỉ tồn tại phía server và nằm trong secret manager.
- Không lưu hoặc proxy nội dung video; chỉ lưu metadata cần thiết và dùng embedded player chính thức.

### Stack đề xuất

- `Next.js` (framework web React) + TypeScript cho UI và server routes.
- PostgreSQL cho household, user, source, video, approval, playlist và audit log.
- `Auth.js` hoặc dịch vụ managed auth cho đăng nhập cha mẹ.
- Scheduler của nền tảng triển khai hoặc worker nhỏ để đồng bộ kênh.
- `YouTube Data API v3` để lấy metadata; `YouTube IFrame Player API` để phát video.

Stack có thể đổi theo hạ tầng sẵn có; các boundary phía dưới nên giữ nguyên.

### Component diagram (sơ đồ thành phần)

```mermaid
flowchart LR
    ParentUI[Parent UI] --> App[Next.js application]
    ChildUI[Child UI] --> App
    App --> Guard[Dev auth guard and household authorization]
    App --> Intake[Direct-video intake and review]
    App --> Library[Child library and watch authorization]
    App --> Audit[Audit and telemetry]
    Guard --> DB[(PostgreSQL)]
    Intake --> DB
    Library --> DB
    Audit --> DB
    Library --> Player[Official YouTube IFrame Player]
```

Đây là architecture **local credentialless**: không có Google OAuth, YouTube Data API adapter, channel sync, scheduler, PWA hoặc live credential trong scope hiện tại. Player/API behavior ngoài local implementation vẫn cần evidence Pending theo [spike](docs/spikes/2026-08-27-youtube-integration-spike.md).

### Data model tối thiểu

| Entity | Trường chính |
| --- | --- |
| `households` | id, name, settings, created_at |
| `users` | id, household_id, role, auth_subject |
| `child_profiles` | id, household_id, display_name, settings |
| `sources` | id, household_id, type, youtube_id, sync_cursor, status |
| `videos` | youtube_id, channel_id, title, duration_seconds, published_at, embeddable, availability, refreshed_at |
| `approvals` | household_id, video_id, status, risk_flags, reviewed_by, reviewed_at |
| `playlists` | id, household_id, name, autoplay_enabled, position |
| `playlist_items` | playlist_id, video_id, position |
| `watch_history` | child_profile_id, video_id, progress_seconds, watched_at |
| `audit_logs` | household_id, actor_id, action, resource_type, resource_id, created_at |

Mọi bảng thuộc người dùng phải có `household_id` và index phù hợp để ngăn `IDOR` (truy cập trái phép tài nguyên qua ID) và tránh full scan.

### API nội bộ dự kiến

| Method | Path | Quyền | Mục đích |
| --- | --- | --- | --- |
| POST | `/api/admin/sources/video` | Parent | Thêm video |
| POST | `/api/admin/sources/channel` | Parent | Thêm kênh |
| GET | `/api/admin/review-queue` | Parent | Xem hàng chờ có pagination |
| POST | `/api/admin/videos/:id/approve` | Parent | Duyệt video, hỗ trợ idempotency |
| POST | `/api/admin/videos/:id/reject` | Parent | Từ chối video |
| GET | `/api/child/library` | Child | Chỉ trả nội dung đã duyệt |
| GET | `/api/child/videos/:id` | Child | Kiểm tra quyền trước khi mở watch |
| POST | `/api/child/history` | Child | Lưu progress nếu được bật |
| POST | `/api/internal/sync-channels` | Internal | Đồng bộ nguồn có khóa và rate limit |

## 8. Giới hạn nền tảng YouTube cần chấp nhận

1. YouTube Data API có `contentDetails.duration` nhưng không có trường chính thức `isShort`. Vì vậy rule “không quá 3 phút” chỉ là bộ lọc rủi ro; cha mẹ vẫn là người quyết định cuối.
2. Shorts có thể dài tới 3 phút. Duration đơn thuần không phân biệt được video thường ngắn với Shorts.
3. Tham số `rel=0` không còn tắt hoàn toàn related videos; nó chỉ giới hạn related videos về cùng kênh.
4. Chính sách YouTube không cho che, sửa hoặc chặn các thành phần chuẩn của embedded player, kể cả các liên kết related video vốn xuất hiện trong player.
5. Vì vậy app kiểm soát chắc chắn danh sách video ở bên ngoài player, nhưng không thể cam kết trẻ không bao giờ bấm logo/liên kết trong player để đi sang YouTube.

### Hai mức bảo vệ

- **Mức A — đề xuất cho MVP:** embedded player + allowlist phía app + parent PIN + chế độ kiosk/PWA. Dễ triển khai, đúng chính sách hơn, nhưng vẫn có đường thoát từ player.
- **Mức B — khóa chặt:** chỉ phát video do gia đình sở hữu hoặc đã có quyền phân phối, lưu trên object storage/CDN và dùng player riêng. Không tải lại video YouTube nếu không có quyền. Mức này mới cho phép loại bỏ hoàn toàn liên kết ra YouTube.

## 9. Security, privacy, reliability và scale

### Security (bảo mật)

- Parent session dùng secure, HttpOnly, SameSite cookie; có CSRF protection cho mutation.
- PIN được hash bằng Argon2id hoặc thuật toán phù hợp; rate limit và cooldown sau nhiều lần sai.
- RBAC kiểm tra role và household tại server cho từng request.
- Validate URL/video/channel ID bằng schema và allowlist hostname; không fetch URL tùy ý để tránh SSRF.
- API key chỉ ở server, giới hạn theo API/referrer/IP nếu nền tảng hỗ trợ, có quy trình rotate.
- Escape metadata trước khi render để tránh XSS; không dùng HTML từ description.
- Audit log cho thao tác nhạy cảm; không log cookie, token, email đầy đủ hoặc lịch sử xem không cần thiết.

### Privacy (quyền riêng tư)

- Mặc định không yêu cầu tên thật, ngày sinh hoặc email của trẻ.
- Cho phép tắt và xóa watch history.
- Dùng `youtube-nocookie.com` khi phù hợp, nhưng vẫn phải thông báo rằng trình phát YouTube có thể trao đổi dữ liệu khi được tải/phát.
- Nếu sản phẩm mở cho công chúng thay vì chỉ gia đình tự dùng, cần legal review về quyền riêng tư trẻ em, consent và chính sách YouTube trước release.

### Reliability và async safety (an toàn xử lý bất đồng bộ)

- Sync theo từng channel, có distributed lock để tránh chạy trùng.
- Mỗi call YouTube có timeout, retry có exponential backoff và giới hạn; lỗi 4xx không retry mù quáng.
- Upsert theo `(source_id, youtube_video_id)` để idempotent và tránh duplicate.
- Giới hạn concurrency theo quota; dùng pagination và checkpoint.
- Scheduler không dùng fire-and-forget. Process phải await toàn bộ batch hoặc lưu checkpoint trước shutdown.
- Graceful shutdown chờ job đang chạy trong khoảng giới hạn; batch chưa xong được tiếp tục ở lần sau.
- Nếu quy mô gia đình nhỏ, chưa cần queue riêng; thêm queue khi số channel/burst vượt ngưỡng đo được.

### Performance và scale

- Cache danh sách child library thời gian ngắn; invalidation ngay khi approval thay đổi.
- Pagination cho review queue và library; virtualize danh sách lớn.
- Tối ưu thumbnail bằng image component nhưng không chỉnh sửa nội dung thumbnail YouTube.
- Index chính: approvals `(household_id, status, reviewed_at)`, sources `(status, next_sync_at)`, playlist_items `(playlist_id, position)`.
- Mục tiêu ban đầu: p95 API nội bộ dưới 400 ms khi không chờ YouTube; UI tương tác chính dưới 2,5 giây trên Wi-Fi gia đình phổ thông.

### Observability (khả năng quan sát vận hành)

- Structured logs có request_id, household_id đã pseudonymize, source_id và error_code.
- Metrics: sync success/failure, quota usage, queue age, API latency, player error, rejected risk flag.
- Alert khi sync thất bại liên tiếp, quota còn dưới 15%, hoặc queue age vượt 24 giờ.
- Dashboard tách lỗi hệ thống khỏi video bị xóa/private/region-restricted.

## 10. Acceptance criteria (tiêu chí nghiệm thu) cốt lõi

### AC-01 — Không lộ video chưa duyệt

- Given trẻ đang dùng child session
- When gọi library, search hoặc URL watch trực tiếp với video `PENDING`/`REJECTED`
- Then server không trả metadata phát và player không được khởi tạo.

### AC-02 — Thêm kênh an toàn

- Given cha mẹ thêm một kênh hợp lệ
- When sync hoàn tất
- Then video mới nằm ở `PENDING`; không video nào tự xuất hiện trong child library.

### AC-03 — Cờ nguy cơ Shorts

- Given metadata có duration không quá 180 giây
- When video vào review queue
- Then video có cờ `SHORT_FORM_RISK` và cần thao tác duyệt rõ ràng.

### AC-04 — Autoplay bị giới hạn

- Given trẻ xem video cuối playlist hoặc autoplay tắt
- When video kết thúc
- Then app không tự mở video ngoài playlist đã duyệt.

### AC-05 — Phân quyền server-side

- Given child session hoặc user thuộc household khác
- When gọi admin API hoặc tài nguyên ngoài household
- Then trả `401/403/404` phù hợp và không rò rỉ metadata.

### AC-06 — Async không kết thúc sớm

- Given channel sync đang xử lý nhiều page
- When scheduler tiến tới thời điểm shutdown/deploy
- Then job hoàn thành trong grace period hoặc lưu checkpoint nhất quán; không mất batch âm thầm.

### AC-07 — Video không còn phát được

- Given video từng được duyệt nhưng nay private/deleted/not embeddable
- When metadata refresh hoặc player báo lỗi
- Then app không tiếp tục đề xuất video, hiện thông báo rõ cho cha mẹ và ghi metric.

## 11. Kế hoạch triển khai theo sprint

**Lịch sử quyết định:** roadmap Sprint 0–4 bên dưới được giữ lại để trace product direction ngày 2026-08-27, nhưng được **Superseded by MVP local credentialless 2026-08-28** cho thứ tự thực thi hiện tại. Work hiện tại theo [backlog rebaseline](docs/backlog/sprint-1-ready-backlog.md): foundation → persistence → identity/session/PIN → direct intake → review → Child Home/Watch → verification. Channel, search, playlists, history, PWA/TV, live credential/API và release không được suy ra là Sprint 1 scope chỉ vì có trong roadmap lịch sử.

Giả định team nhỏ gồm 1 full-stack engineer và 1 người kiêm Product/QC; mỗi sprint dài 1 tuần. Nếu chỉ có một người làm ngoài giờ, nhân thời lượng lên khoảng 2–3 lần.

### Sprint 0 — Chốt sản phẩm và rủi ro (2–3 ngày)

- Chốt mức bảo vệ A hay B.
- Chốt nền tảng ưu tiên: tablet, desktop hay TV.
- Tạo wireframe cho Child Home, Watch, Parent Review và Add Source.
- Tạo Google Cloud project, API credential và quota budget.
- Viết ADR cho embedded YouTube và threat model tối thiểu.
- Gate: câu hỏi mở quan trọng đã có owner; API/policy spike chứng minh luồng phát hợp lệ.

### Sprint 1 — Nền tảng và thư viện video

- Khởi tạo Next.js, database migration, auth và household boundary.
- Thêm video trực tiếp, lấy metadata, approve/reject.
- Child Home và Watch chỉ cho video approved.
- Unit/integration test cho URL validation, RBAC, tenant isolation và state transition.
- Gate: không thể phát video chưa duyệt qua UI hoặc direct API.

### Sprint 2 — Kênh, review queue và playlist

- Thêm channel source và scheduler sync uploads playlist.
- Duration risk flag, pagination, dedupe, timeout/retry/checkpoint.
- Review queue và batch approval có confirmation.
- Playlist ordering và autoplay trong allowlist.
- Gate: test duplicate, partial failure, quota exhaustion, shutdown giữa batch và rerun idempotent.

### Sprint 3 — Child UX, privacy và hardening

- Search nội bộ, PWA/kiosk hints, PIN gate, responsive và accessibility.
- History opt-in/erase, audit log, metadata refresh.
- Rate limit, CSRF, XSS/SSRF test, dependency scan.
- Metrics, dashboard và alert cơ bản.
- Gate: security review, performance budget, browser/device regression pass.

### Sprint 4 — Pilot gia đình và release

- Pilot trên thiết bị thật trong 5–7 ngày.
- Quan sát việc trẻ có thoát qua embedded player hay không.
- Sửa usability, player errors và parental workflow.
- Viết runbook, backup/restore và rollback.
- Gate: cha mẹ chấp nhận rõ giới hạn Mức A; không còn lỗi severity cao; rollback đã thử.

## 12. Test strategy (chiến lược kiểm thử)

- Unit test: URL parser, duration parser, state machine approval, permissions.
- Integration test: YouTube adapter bằng stub, DB transaction, idempotent sync, pagination.
- End-to-end test: parent add/approve → child sees → revoke → child cannot see.
- Security test: child gọi admin API, cross-household ID, forged PIN/session, SSRF URL, XSS metadata, CSRF.
- Async test: timeout, rate limit, retry-after, partial page failure, duplicate event, shutdown và resume.
- UI test: mobile/tablet/desktop, keyboard, screen reader, reduced motion, slow network, empty/offline/error.
- Policy test thủ công: player size, Referer, branding, controls, overlay và autoplay tuân thủ YouTube.

## 13. Definition of Ready (định nghĩa sẵn sàng) trước khi coding

**Lịch sử quyết định:** checklist ngày 2026-08-27 bên dưới được giữ nguyên để trace discovery nhưng được **Superseded by** gate tách local implementation/live-release trong [Sprint 0 DoR](docs/plans/2026-08-27-sprint-0-definition-of-ready.md). Local direct-video credentialless implementation đã `OPEN`; các checkbox không được dùng để chặn scope local hoặc tuyên bố live/release ready.

- [ ] Xác nhận “không phát video ngắn” hay “chỉ phát video ngắn đã chọn”.
- [ ] Chọn Mức A hoặc Mức B và chấp nhận trade-off.
- [ ] Chọn thiết bị ưu tiên và cách trẻ mở app.
- [ ] Chốt auth của cha mẹ, PIN và số hồ sơ trẻ.
- [ ] Chốt autoplay mặc định và việc lưu lịch sử.
- [ ] Wireframe cùng loading/empty/error/permission states được duyệt.
- [ ] Acceptance criteria kiểm thử được và dependency YouTube đã spike.
- [ ] Security/privacy impact, NFR và cách đo metric đã rõ.
- [ ] Estimate và owner/reviewer cho từng story.

## 14. Quality gates (cổng kiểm soát chất lượng)

| Gate | Bằng chứng bắt buộc |
| --- | --- |
| Requirement ready | PRD, wireframe, AC, rule và dependency rõ |
| Architecture ready | ADR, data model, auth boundary, quota plan, failure flow |
| Implementation ready | lint/typecheck/test pass, migration review, no secret in client |
| Async safety | timeout/retry/idempotency/backpressure/checkpoint/graceful shutdown test |
| Security | RBAC/IDOR/CSRF/XSS/SSRF/rate-limit test và dependency scan |
| Release | E2E trên thiết bị thật, monitoring/alert, backup/restore, rollout/rollback |

## 15. Rủi ro chính và giảm thiểu

| Rủi ro | Mức | Giảm thiểu |
| --- | --- | --- |
| Trẻ thoát sang YouTube qua player | Cao | Nêu rõ giới hạn; dùng kiosk/device controls; chọn Mức B nếu cần khóa tuyệt đối |
| Shorts không có cờ API đáng tin cậy | Cao | Channel → pending; duration ≤180s → risk flag; cha mẹ duyệt |
| Vi phạm YouTube API policies | Cao | Không clone branding, không che player/ads/link, policy review trước release |
| Video bị xóa/tắt embed/giới hạn vùng | Trung bình | Refresh metadata, xử lý player error, tự ẩn khỏi đề xuất |
| API quota cạn | Trung bình | Dùng uploads playlist, cache, incremental sync, quota metric/alert |
| Child vượt PIN hoặc gọi admin API | Cao | Server-side RBAC, hashed PIN, rate limit, short admin session |
| Thu thập dữ liệu trẻ quá mức | Cao | Data minimization, history opt-in, delete flow, legal review nếu public |
| Job sync bị cắt khi deploy | Trung bình | Checkpoint, idempotent upsert, await batch, graceful shutdown |

## 16. Câu hỏi cần người dùng chốt

1. Anh/chị muốn **không phát bất kỳ video nào dưới 3 phút**, hay vẫn cho phát video ngắn nếu chính cha mẹ duyệt?
2. Mức kiểm soát cần là **Mức A** (dùng YouTube embed, vẫn có khả năng bấm ra YouTube) hay **Mức B** (khóa tuyệt đối, chỉ dùng nội dung có quyền lưu/phát riêng)?
3. Thiết bị chính là TV, tablet hay laptop? Có cần điều khiển bằng remote không?
4. Chỉ một gia đình dùng hay dự định mở thành sản phẩm cho nhiều gia đình?
5. Có cần giới hạn tổng thời gian xem, khung giờ xem và báo cáo cho cha mẹ ngay trong MVP không?

## 17. Bước tiếp theo đề xuất

Sau khi trả lời 5 câu hỏi trên:

1. Chuyển kế hoạch này thành PRD hoàn chỉnh và backlog có estimate.
2. Dựng wireframe cho bốn màn hình cốt lõi.
3. Làm technical spike nhỏ để xác nhận player behavior, metadata, quota và đường thoát trên thiết bị thật.
4. Chỉ bắt đầu Sprint 1 sau khi vượt Definition of Ready.

## 18. Tài liệu tham chiếu chính thức

- YouTube Data API — Videos resource: https://developers.google.com/youtube/v3/docs/videos
- YouTube IFrame Player parameters: https://developers.google.com/youtube/player_parameters
- YouTube API Required Minimum Functionality: https://developers.google.com/youtube/terms/required-minimum-functionality
- YouTube Developer Policies guide: https://developers.google.com/youtube/terms/developer-policies-guide
- YouTube Help — Three-minute Shorts: https://support.google.com/youtube/answer/15424877
