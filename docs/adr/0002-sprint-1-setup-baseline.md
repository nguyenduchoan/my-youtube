# ADR-0002: Baseline thiết lập Sprint 1

- **Trạng thái:** Accepted
- **Ngày:** 2026-08-27
- **Quyết định tại:** Sprint 0
- **Phạm vi:** Baseline quyết định và gate để Sprint 1 bắt đầu; không phải bootstrap hay triển khai ứng dụng.
- **Cập nhật 2026-08-28:** Dependency local cho MVP credentialless đã được user phê duyệt; chi tiết và boundary ở [ADR-0003](0003-local-credentialless-mvp-dependencies.md). Các dependency gate chung bên dưới được **Superseded by ADR-0003** trong phạm vi local đó; Google OAuth/Auth.js, YouTube Data API và release/deployment vẫn không được mở.
- **Nguồn:** Product plan đã được chấp thuận, `PLAN.md`, architecture/backend lane, quality/release lane và quyết định trực tiếp của người yêu cầu.

## Bối cảnh

MVP My YouTube là web app cho gia đình: phụ huynh kiểm soát allowlist video, trẻ chỉ xem video đã được duyệt trong đúng household. Các rủi ro ưu tiên cao là rò rỉ nội dung chưa duyệt hoặc khác household, vượt qua ranh giới parent/child, lộ credential YouTube/Google, và công việc đồng bộ làm mất hoặc nhân đôi dữ liệu.

Sprint 1 theo kế hoạch sẽ xây nền tảng và thư viện video tối thiểu. Sprint 0 chỉ chốt các boundary, default vận hành và các gate chọn dependency để Sprint 1 có thể triển khai theo thứ tự, không biến quyết định công nghệ chưa được duyệt thành package hay cấu hình thực tế.

## Quyết định

### 1. Kiến trúc và công nghệ được chấp nhận

| Chủ đề | Baseline accepted | Ràng buộc bắt buộc |
| --- | --- | --- |
| Kiến trúc ứng dụng | **Next.js + TypeScript modular monolith** | Phân chia module rõ: identity/session, household authorization, child profile, source/YouTube metadata, approval, child library/watch, audit/telemetry. Không tạo microservice hay queue riêng nếu chưa có số liệu chứng minh cần thiết. |
| Cơ sở dữ liệu | **PostgreSQL** | Mọi record thuộc người dùng mang `household_id` khi phù hợp; truy vấn và mutation luôn scope theo household; thiết kế index theo access path. |
| Package manager | **pnpm** | **Superseded by ADR-0003 cho local MVP:** lockfile/script và dependency approved có thể được tạo cho foundation local. Không dùng package manager thứ hai. |
| Đăng nhập phụ huynh | **Google OAuth theo hướng Auth.js** | Baseline future/live; **không thuộc local credentialless MVP**. Local scope dùng dev auth guards đã được ADR-0003 phê duyệt, không phải OAuth/package/credential thật. |
| Hồ sơ trẻ | **Một child profile cho mỗi household trong MVP** | Không thiết kế UI/API nhiều profile ở Sprint 1; schema/boundary không được cho phép child profile thuộc household khác. |
| Phân quyền | **Household-scoped authorization tại server** | Hiding UI không phải control. Parent mutation yêu cầu parent session; child reads chỉ trả video `APPROVED`, currently available, thuộc household/profile đang hoạt động. Direct ID, search, playlist, watch và autoplay đều re-check scope. |
| YouTube credential | **YouTube Data API key chỉ ở server** | Credential chỉ lấy từ secret store/runtime server env; không xuất hiện trong browser bundle, URL, client config, log, test fixture hoặc audit event. Không proxy hay lưu audiovisual content. |

### 2. Default bắt buộc cho production web app

| Concern | Baseline bắt buộc |
| --- | --- |
| Approval writes | `approve` và `reject` là mutation idempotent: yêu cầu idempotency key, lưu durable outcome/fingerprint theo household + actor + operation, trả lại kết quả cũ cho retry cùng payload và từ chối key reuse với payload khác. |
| State và concurrency | Chỉ cho transition hợp lệ, tối thiểu `PENDING -> APPROVED` hoặc `PENDING -> REJECTED`; revoke/unavailable là transition riêng. Dùng optimistic concurrency (`version` hoặc conditional update) để concurrent approve/reject không ghi đè im lặng. Mutation thất bại do state/version cũ trả conflict có ngữ cảnh an toàn. |
| Transaction boundary | Database transaction chỉ bao quanh thay đổi trạng thái/audit/outbox-like durable intent cần thiết; không giữ transaction trong lúc gọi Google/YouTube HTTP hoặc player. |
| External calls | Mỗi call ra Google/YouTube phải có timeout cấu hình rõ, không dùng timeout mặc định thư viện: mục tiêu ban đầu connect không quá 2 giây, toàn request không quá 10 giây; batch/job có deadline riêng. Giá trị phải được ghi trong adapter configuration khi HTTP client được chọn. |
| Retry | Không retry mù approval write hay thao tác có side effect. Chỉ retry lỗi transient của metadata read (network, timeout, 5xx, `429` theo `Retry-After`) với exponential backoff, cap và tổng deadline; lỗi validation/4xx terminal được ghi nhận, không lặp. |
| Authentication và authorization | Fail closed: session không hợp lệ/hết hạn, role mismatch hoặc household/resource mismatch không được trả metadata nhạy cảm hay khởi tạo player. Dùng `401`, `403` hoặc `404` theo policy chống enumeration. CSRF protection áp dụng cho cookie-based mutation. |
| Audit | Audit immutable cho source change, approve/reject/revoke, và security/PIN change: actor, household pseudonymized, action, resource, timestamp, correlation/request ID và outcome. Không ghi token, cookie, PIN material, full email hoặc watch history không cần thiết. |
| Reconciliation | Metadata là dữ liệu có thể stale. Thiết kế từ đầu `refreshed_at`, availability/embeddable/risk signals và kế hoạch refresh định kỳ; video deleted/private/region-or-age-restricted/not-embeddable phải bị gỡ khỏi child visibility sau khi phát hiện. |
| Testing | Mọi story có unit và tầng test phù hợp. Critical path bắt buộc cover state transition, parent/child RBAC, cross-household IDOR, direct watch URL, duplicate submission/replay, và unavailable/revoked content. |
| Security và privacy | Validate YouTube URL/ID theo permitted host/path/schema, không fetch arbitrary URL; escape metadata trước render; data minimization cho trẻ, history mặc định không được mở rộng ngoài scope và phải có hướng xóa/tắt trước khi được thêm. |
| Observability | Structured logs không chứa secret/PII không cần thiết; có correlation ID và household pseudonym. Baseline metrics: authorization denial, approval conflict/idempotency replay, metadata latency/error/timeout, API quota, child watch denial, stale metadata và refresh age. |

## Ranh giới quyết định dependency

Quy tắc cũ “chưa chọn dependency” được **Superseded by ADR-0003** cho local credentialless MVP sau khi user phê duyệt trực tiếp. Các quyết định đã được phép dùng trong scope local là: `pg` cho PostgreSQL data access, `node-pg-migrate` cho migration, `Zod` cho validation/config schema, `Vitest` cho unit/integration test và Docker Compose cho PostgreSQL local. Dev auth guards được chấp thuận như code boundary local; chúng không phải Google OAuth, không dùng credential thật và không thể dùng làm release authentication.

| Gate / quyết định | Trạng thái theo scope | Ràng buộc |
| --- | --- | --- |
| Data access + migration | **Accepted local:** `pg` + `node-pg-migrate` | Query/mutation vẫn household-scoped; migration phải có forward và rollback review; optimistic conditional update/unique constraint vẫn bắt buộc. Không suy ra ORM hoặc managed database provider. |
| Validation | **Accepted local:** `Zod` | Parse URL/ID và server config trước outbound I/O; schema không được khiến browser quyết định role/household. |
| Test tooling | **Accepted local:** `Vitest` | Phải cover unit/integration security-critical local paths; một suite xanh không thay evidence live/release. |
| Local runtime | **Accepted local:** Docker Compose | Chỉ phục vụ PostgreSQL local; không là deployment provider, secret store hoặc production topology. |
| Dev auth guard | **Accepted local:** server-side parent/child guard có deny-by-default | Chỉ seed/test local identity/session/household context; PIN không cấp admin capability; không OAuth callback, token hoặc credential provider. |
| OAuth, YouTube Data API, deployment provider | **Deferred / conditional** | Vẫn cần gate compatibility, credential ownership/rotation, external spike và release review trước khi thêm package/config hoặc gọi live service. |

Các quyết định direct ở bảng này có trace và implementation boundary đầy đủ trong [ADR-0003](0003-local-credentialless-mvp-dependencies.md). Chúng không thay đổi baseline chức năng future/live của ADR này.

## Contract cấp Sprint 1

1. Parent session xác thực Google OAuth có thể thao tác source/review trong household của chính mình; child mode không thể gọi mutation admin.
2. Một household chỉ có một child profile trong MVP. Mọi route resource lookup bắt đầu từ active household, không bắt đầu từ unscoped resource ID.
3. Direct video source luôn đi qua normalization, validation và server-side metadata lookup; record mới không trở thành child-visible trước transition `APPROVED` thành công.
4. Child library/search/watch chỉ return và play resource `APPROVED` + available + embeddable trong đúng household. Player error hoặc metadata refresh có thể revoke visibility.
5. YouTube API key và OAuth secret không có contract client; browser chỉ nhận metadata tối thiểu cần hiển thị và video ID đã được authorized.
6. Autoplay, nếu được đưa vào scope sau này, chỉ chọn next item trong approved playlist và re-authorize trước khi phát.

## NFR ban đầu và cách chứng minh

| Mục tiêu | Ngưỡng/định nghĩa | Evidence trước khi qua gate liên quan |
| --- | --- | --- |
| Tenant isolation | 0 response child/admin cross-household trong integration/API security suite | Test trực tiếp cùng resource ID khác household; kiểm tra query scope. |
| Unapproved exposure | 0 metadata phát/player init cho `PENDING`, `REJECTED`, `REVOKED`, unavailable | API + E2E direct-ID test. |
| Internal read latency | p95 dưới 400 ms cho request không chờ YouTube | Instrumentation và test/load sample sau khi ứng dụng tồn tại. |
| Metadata path | External call timeout rõ và metric đủ phân biệt timeout, terminal error, quota | Adapter test với timeout/429/5xx và telemetry assertion. |
| Sync/refresh planning | Có cadence, freshness target, checkpoint/idempotency, quota budget và alert plan trước Sprint 2 scheduler | Design/review evidence; chưa chạy scheduler ở Sprint 0. |
| Privacy | Không có secret, raw PIN, token, full child history hay email đầy đủ trong client/log/audit | Secret scan, log assertion và reviewer Security evidence. |

## Hệ quả

### Hệ quả tích cực

- Có một ranh giới an toàn rõ trước khi code: allowlist server-side, household isolation và key server-only không phụ thuộc UI.
- Backlog có thể tiến tuần tự từ foundation sang persistence, identity, source, state và child read path mà không chọn package một cách ngầm định.
- Approval và metadata refresh đã tính đến duplicate, concurrent mutation, stale data, quota và failure thay vì chỉ thiết kế happy path.

### Chi phí và giới hạn chấp nhận

- Sprint 1 không được nhanh bằng cách bỏ qua idempotency, optimistic concurrency, audit, test và telemetry baseline.
- Google OAuth/Auth.js direction không thay thế security review cho callback, session, CSRF, secret rotation hay account-linking behavior.
- Một child profile là giới hạn MVP rõ ràng; yêu cầu multi-profile là thay đổi scope cần một ADR/backlog mới.
- Embedded YouTube vẫn không thể cam kết ngăn tuyệt đối trẻ rời player; mô tả sản phẩm và release gate phải duy trì giới hạn này.

## Triển khai, dừng và rollback

- **Hiện tại:** ADR chỉ tạo artifact Sprint 0. Không bootstrap app, không tạo package manifest, không cài dependency, không tạo credential, không deploy và không gọi external API.
- **Stop condition để bắt đầu Sprint 1:** một trong ba dependency gate cần cho story kế tiếp chưa pass; chưa có owner/reviewer; threat/authorization path không testable; hoặc Google/YouTube policy/credential ownership không được xác nhận.
- **Rollback cho implementation sau này:** rollout theo capability/route hẹp; khi có authorization leak, approval state conflict, secret exposure, timeout/retry storm hoặc stale metadata khiến child thấy video không hợp lệ, disable child exposure/mutation route theo scope hẹp, giữ audit evidence, và rollback release/migration theo kế hoạch đã được review. Không xóa audit hay dữ liệu để che sự cố.
- **Rollback của quyết định:** thay đổi framework, database, auth direction hoặc one-profile boundary yêu cầu ADR thay thế, impact analysis, compatibility/migration plan và approval mới; không sửa ngầm baseline này.

## Cách tạo artifact

Theo lựa chọn rõ của người yêu cầu, **Sonnet** phù hợp để soạn ADR/backlog này vì quyết định nền tảng và pattern đã được chốt, cân bằng chất lượng với tốc độ. Đây chỉ là lựa chọn tạo tài liệu, không phải dependency, runtime model hay tính năng của ứng dụng.

## Quyết định liên quan

- Product safety rules, business rules và Sprint 1 scope: `PLAN.md`.
- Architecture/backend boundaries: `.agents/skills/my-youtube-product-kit/references/architecture-and-backend.md`.
- Backlog/release evidence requirements: `.agents/skills/my-youtube-product-kit/references/quality-and-release.md`.
- Backlog thực thi theo baseline này: `docs/backlog/sprint-1-ready-backlog.md`.
