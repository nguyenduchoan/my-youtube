# Sprint 0 — Quyết định sản phẩm và safety baseline

- **Trạng thái:** Accepted
- **Ngày chốt:** 2026-08-27
- **Lane đang hoạt động:** Product direction, frontend/UX, architecture và quality gate
- **Owner quyết định:** Product Owner — đại diện phụ huynh của household
- **Reviewer:** Product & Quality Reviewer; Security & Privacy Reviewer; Technical Lead — Full-stack
- **Gate liên quan:** Sprint 0 Definition of Ready, hiện được đánh giá tại [DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md)

## 1. Mục đích và phạm vi

Tài liệu này materialize các quyết định Sprint 0 đã được chấp thuận để Sprint 1 chỉ bắt đầu từ một baseline có thể kiểm thử. Nó không tạo ứng dụng, credential, package manifest hay dependency mới.

Mục tiêu sản phẩm vẫn là một thư viện video gia đình bình tĩnh, do phụ huynh curate; không phải bản sao YouTube. Child mode chỉ hiển thị nội dung được server xác nhận là `APPROVED`, thuộc household hiện tại và còn có thể phát. Parent mode là ranh giới quản trị riêng, không phải tập nút được ẩn trên client.

## 2. Các quyết định đã chấp thuận

| ID | Quyết định | Hành vi quan sát được và ràng buộc | Ảnh hưởng | Bằng chứng nghiệm thu cần có | Trigger xem xét lại | Owner / Reviewer |
| --- | --- | --- | --- | --- | --- | --- |
| PD-S0-01 | Chọn **Protection Level A**: YouTube embed chính thức kết hợp allowlist phía ứng dụng. | Watch route chỉ khởi tạo player cho video `APPROVED`, thuộc household và còn authorized. Player vẫn có thể cung cấp đường rời app sang YouTube. | Không được mô tả app là môi trường zero-exit; không proxy, tải xuống, che, sửa hoặc overlay player. | Review ADR-0001; policy/device spike xác nhận player hiển thị nguyên vẹn. | Cần zero-exit, có quyền phân phối nội dung riêng, hoặc đường rời player không được Product Owner chấp nhận. | Product Owner / Security & Privacy Reviewer |
| PD-S0-02 | Video có duration `<=180` giây nhận cờ `SHORT_FORM_RISK`; chỉ phát sau thao tác duyệt rõ ràng của parent. | Candidate vào review queue có cờ rủi ro; child library không hiển thị trước khi có transition sang `APPROVED`. UI không gọi video đó là Shorts một cách khẳng định. | Duration là signal, không là classifier. Direct video và channel sync đều phải áp dụng cùng rule. | Test state transition và API negative test cho child direct watch `PENDING`/`REJECTED`; evidence metadata field `contentDetails.duration`. | YouTube công bố field phân loại đáng tin cậy, hoặc Product Owner đổi ngưỡng/rule duyệt. | Product Owner / Product & Quality Reviewer |
| PD-S0-03 | **Tablet-first**; desktop là secondary; TV/remote không thuộc Sprint 1. | Tablet landscape là target ưu tiên cho Child Home, Watch, Parent Review và Add Source; touch target tối thiểu 44×44 CSS px. Desktop không làm yếu ranh giới quyền. | UX test matrix bắt đầu từ tablet; không thêm scope remote/TV trong Sprint 1. | Review state contract ở mục 4 và ảnh/chụp màn hình test trên tablet thật. | Pilot cho thấy household dùng desktop làm thiết bị chính, hoặc TV/remote được Product Owner đưa vào scope. | UX Lead / Product & Quality Reviewer |
| PD-S0-04 | MVP là **private single-household**. | Một household, một parent principal và một child profile trong MVP; mọi row/query/API được thiết kế household-scoped từ Sprint 1. | Không mở public signup, marketplace hay chia sẻ giữa household. Điều này không được dùng để bỏ qua isolation hoặc IDOR test. | Architecture/API review và cross-household negative tests trước bất kỳ mở rộng nào. | Có household thứ hai, thêm parent thứ hai, hoặc phát hành public. | Product Owner / Technical Lead — Full-stack |
| PD-S0-05 | Parent xác thực bằng **Google OAuth**; có đúng **một child profile**. | Parent session là credential quản trị duy nhất. Child profile không có Google identity, email hoặc dữ liệu định danh bắt buộc. | Callback, session và server authorization phải tách parent/child capability; schema vẫn giữ `household_id`. | Auth boundary design; parent/child role API tests; privacy review child-data inventory. | Thêm parent, child profile hoặc identity provider khác. | Technical Lead — Full-stack / Security & Privacy Reviewer |
| PD-S0-06 | PIN sáu chữ số chỉ là **exit gate** khỏi child mode. | PIN không cấp quyền thay cho parent session, không thay thế server-side RBAC và không được gửi/lưu dạng cleartext. Sai PIN chịu rate limit và cooldown. | Cần password hash phù hợp, recovery flow và audit event không chứa PIN material. | PIN brute-force/cooldown test; log review; kiểm tra child session không gọi được admin API. | PIN được đề nghị làm login admin, hoặc threat model cho thấy abuse vượt ngưỡng chấp nhận. | Technical Lead — Full-stack / Security & Privacy Reviewer |
| PD-S0-07 | Autoplay mặc định **off**. | Khi video kết thúc, player dừng. Nếu sau này parent bật autoplay, chỉ app mới có thể chuyển sang item kế tiếp trong approved playlist sau khi re-check authorization. | Không dùng related-video recommendation làm next item; không có carousel tự chạy hay infinite continuation. | E2E end-of-playlist test; autoplay flag test; player fixture xác nhận `autoplay=0`. | Product Owner thay đổi default sau pilot có evidence về child-safety và usability. | Product Owner / Product & Quality Reviewer |
| PD-S0-08 | Watch history mặc định **off**, chỉ opt-in và có thể xóa. | Khi history off, không ghi progress/watch event; khi opt-in, parent có thể xóa history và đọc lại phải trả dữ liệu đã xóa. | Data minimization áp dụng cho database, cache, logs và analytics; không có engagement metrics cho child. | Setting/API erase test; privacy/log review; data-retention evidence. | Legal/privacy requirement hoặc parent yêu cầu thay đổi retention. | Product Owner / Security & Privacy Reviewer |
| PD-S0-09 | Time controls để **Phase 2**. | Sprint 1 không có quota thời gian xem, lịch theo ngày, curfew hay báo cáo thời lượng. | Không được ngầm thêm timer, background tracking hoặc coercive UX dưới tên analytics. | Scope review trước Sprint 1 và negative check không tạo dữ liệu time-control. | Product Owner chấp thuận feature Phase 2 với privacy, UX và enforcement design riêng. | Product Owner / Security & Privacy Reviewer |
| PD-S0-10 | Sprint 1 dùng **pnpm** khi setup dependency đã được phê duyệt riêng. | Không khởi tạo package manifest/lockfile trong Sprint 0. Khi Sprint 1 được mở, package manager và lockfile phải nhất quán là pnpm. | Không tự ý thêm dependency hay bootstrap app ở phase này. | Separate dependency-approval record, sau đó `pnpm` install/build/test evidence ở Sprint 1. | Có ràng buộc hạ tầng hoặc toolchain được Product Owner và Technical Lead chấp thuận. | Technical Lead — Full-stack / Product & Quality Reviewer |

## 3. Product invariants và acceptance rules

Các rule dưới đây áp dụng xuyên suốt các quyết định; client-side filter hoặc UI hidden state không đủ để thỏa mãn rule.

1. `APPROVED` không đủ một mình: child response chỉ được chứa video `APPROVED`, đúng `household_id`, không bị revoked và còn available/embeddable theo metadata hiện hành.
2. Video thêm trực tiếp là candidate cho đến khi metadata validation và explicit parent approval thành công. Channel chỉ là nguồn discovery; không tạo blanket approval.
3. `SHORT_FORM_RISK` là cờ review do duration `<=180` giây. Nó không phải verdict về Shorts, chất lượng hay độ an toàn của video.
4. Parent mutation và child read/watch là hai capability riêng. Child, session hết hạn, role sai và cross-household ID đều fail closed, không rò metadata phát.
5. `rel=0` không phải control an toàn: nó chỉ giới hạn related videos theo cùng channel và không loại bỏ related videos. Không có application-level next route nào được suy ra từ player recommendation.
6. Không có global YouTube search, Shorts feed, comments, like/view counter, trending cue, engagement analytics hay infinite scroll trong child mode.
7. Metadata bên thứ ba được render như text đã escape. Description/HTML do YouTube trả về không bao giờ là trusted markup.
8. API key, OAuth token, PIN material, child data và private history không được xuất hiện trong client bundle, log, analytics, error response hoặc screenshot vận hành.

## 4. Tablet-first state contract cho bốn surface cốt lõi

Đây là textual wireframe baseline để Quality Reviewer có thể suy ra test. Visual mockup không thay đổi các boundary này.

```mermaid
flowchart LR
    Parent[Parent authenticated session] --> Review[Parent Review]
    Parent --> Source[Add Source]
    Child[Child mode] --> Home[Child Home]
    Home --> Watch[Watch]
    Watch -->|Back| Home
    Watch -->|Exit gate request| Pin[Six-digit PIN gate]
    Pin -->|Verified parent session| Review
    Pin -->|Invalid or cooldown| Watch

    classDef parent fill:#e8f0fe,stroke:#1a73e8,color:#172b4d
    classDef child fill:#e6f4ea,stroke:#137333,color:#173b24
    classDef gate fill:#fef7e0,stroke:#b06000,color:#4d2e00
    class Parent,Review,Source parent
    class Child,Home,Watch child
    class Pin gate
```

| Surface | Goal và cấu trúc tablet | States bắt buộc | Authorization / safety behavior | Evidence trước code-ready |
| --- | --- | --- | --- | --- |
| Child Home | Thư viện approved với tile dễ chạm và hàng hữu hạn; tablet landscape ưu tiên, desktop fallback. | loading; empty; success; offline/timeout; stale/unavailable; permission denied; expired session. | Chỉ render server response đã scoped. `PENDING`, `REJECTED`, revoked và cross-household không có metadata trong list/search. | UI state tests, API response tests và tablet screenshot có kích thước/touch target đo được. |
| Watch | Player official là vùng không bị che; action bên ngoài player chỉ là Back và entry tới exit gate. | loading; authorized success; player unavailable; ended; offline/timeout; stale authorization; permission denied; expired session. | Re-check quyền trước player init và trước next item nếu autoplay một ngày được bật. Khi revoked/stale, dừng fail closed và quay về library; không intercept control/player link. | Direct-watch negative test; player event/error record; manual policy/device check. |
| Parent Review | Hàng chờ phân biệt `SHORT_FORM_RISK`, `PENDING`, unavailable và outcome approve/reject rõ. | loading; empty; success; invalid action; partial failure; stale metadata; permission denied; expired session. | Chỉ parent session của household được review. Approval/rejection có audit event không chứa credential hoặc metadata dư thừa. | Role/cross-household tests; state-transition tests; audit log field review. |
| Add Source | Nhập video/channel YouTube hợp lệ, hiển thị metadata để parent quyết định. | loading; empty form; valid candidate; invalid URL/ID; duplicate; quota/timeout; unavailable/non-embeddable; permission denied; expired session. | Server parse allowlist hostname/ID; không fetch URL tùy ý. Candidate không child-visible trước approval. | URL/ID parser tests; SSRF-style negative tests; YouTube adapter timeout/quota tests. |

## 5. Acceptance criteria có thể kiểm thử

| ID | Given | When | Then | Evidence owner |
| --- | --- | --- | --- | --- |
| AC-S0-01 | Child session trong household A | Gọi library/search/direct watch bằng ID `PENDING`, `REJECTED`, revoked hoặc thuộc household B | Server trả `403`/`404` phù hợp, không trả metadata phát và không khởi tạo player. | Backend Engineer |
| AC-S0-02 | Candidate có duration `<=180` giây | Parent thêm trực tiếp hoặc channel sync phát hiện candidate | Candidate nhận `SHORT_FORM_RISK`, vào review queue và chỉ child-visible sau explicit approval. | Backend Engineer |
| AC-S0-03 | Video được xem trong child mode và autoplay mặc định off | Player kết thúc video | Không mở video kế tiếp, không gọi recommendation bên ngoài app. | Frontend Engineer |
| AC-S0-04 | Parent bật history opt-in rồi xóa history | Child/parent đọc history sau thao tác xóa | Không trả record đã xóa; log/analytics không giữ lại watch detail bị xóa. | Backend Engineer |
| AC-S0-05 | Child yêu cầu thoát child mode | PIN sai lặp lại hoặc PIN đúng nhưng parent session không hợp lệ | Sai PIN bị cooldown; PIN đúng không tự tạo admin capability; parent access cần parent session hợp lệ. | Backend Engineer |
| AC-S0-06 | Channel sync đang xử lý paginated batch | Deploy/SIGTERM/context close xảy ra | Job drain trong grace period hoặc persist checkpoint; lần chạy lại idempotent và không auto-approve. | Platform Engineer |

## 6. Handoff, metrics và giới hạn scope

| Năng lực Sprint 1 dự kiến | Estimate định hướng | Owner | Reviewer | Required evidence |
| --- | --- | --- | --- | --- |
| Household, Google OAuth và parent/child capability boundary | 3–5 engineer-days | Backend Engineer | Security & Privacy Reviewer | Role, session, IDOR và cross-household API tests |
| Candidate intake, metadata validation và approval state | 3–4 engineer-days | Backend Engineer | Product & Quality Reviewer | URL/ID, state transition, direct-watch negative tests |
| Tablet Child Home và Watch không overlay player | 3–4 engineer-days | Frontend Engineer | UX Lead | State coverage, accessibility và tablet player evidence |
| Parent Review, Add Source và audit | 3–4 engineer-days | Full-stack Engineer | Product & Quality Reviewer | Review/mutation authorization, audit field và error-state tests |
| History opt-in/erase và privacy telemetry boundaries | 2–3 engineer-days | Backend Engineer | Security & Privacy Reviewer | Erasure, retention, log/analytics review |

Các estimate chỉ là planning range cho một modular monolith nhỏ; chúng không là cam kết release và không thay thế backlog approval. Owner chịu trách nhiệm tạo evidence; reviewer chịu trách nhiệm đối chiếu evidence với rule, không chỉ review happy path.

### Guardrail metrics được định nghĩa trước khi code

- Tỷ lệ child request bị từ chối do `PENDING`/`REJECTED`/cross-household, theo error class và không chứa video title hoặc child identifier.
- Số candidate mang `SHORT_FORM_RISK`, số approve/reject, và tuổi của review queue.
- Player error theo code, video availability class và tỷ lệ explicit user-initiated play thành công.
- Quota usage, timeout, retry cap hit, sync duration, checkpoint/resume và shutdown outcome.
- History opt-in state và erase completion count chỉ ở mức aggregate, không ghi title/video ID vào analytics.

## 7. Traceability

- Rationale, policy boundary và residual exit risk của PD-S0-01: [ADR-0001](../adr/0001-playback-protection-level.md).
- Abuse cases, mitigations và evidence responsibilities: [Sprint 0 threat model](../security/sprint-0-threat-model.md).
- Gate-state, external pending evidence và điều kiện bắt đầu Sprint 1: [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md).
- Product context gốc: [PLAN.md](../../PLAN.md), đặc biệt business rules, acceptance criteria và Definition of Ready.
