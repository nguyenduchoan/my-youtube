# My YouTube

`My YouTube` là một web app (ứng dụng web) gia đình, trong đó parent (phụ huynh) curate (tuyển chọn) video và child mode (chế độ trẻ em) chỉ hiển thị nội dung đã được server xác nhận là `APPROVED` trong đúng household (hộ gia đình).

Đây là một local MVP (bản thử nghiệm tối thiểu chạy local), chưa phải production deployment (triển khai môi trường thật). Repository này được public để chia sẻ code, thảo luận và đóng góp; không nên dùng để quản lý dữ liệu trẻ em thật trước khi hoàn tất các security/release gate (cổng kiểm tra bảo mật/phát hành).

## Tính năng và boundary

- Parent review queue (hàng chờ duyệt) với các state (trạng thái) `PENDING`, `APPROVED`, `REJECTED`, `REVOKED` và `UNAVAILABLE`.
- Child library (thư viện trẻ em) và direct watch authorization (ủy quyền xem trực tiếp) được kiểm tra ở server theo household.
- Official YouTube embed (trình phát nhúng chính thức), không tải xuống, proxy hoặc sửa nội dung playback.
- `SHORT_FORM_RISK` là risk signal (tín hiệu rủi ro) dựa trên duration; không phải classifier (bộ phân loại) xác định chắc chắn video là Shorts.
- Local `dev auth` (xác thực phát triển) và `fake` YouTube adapter (bộ kết nối giả lập) chỉ dành cho development/test.

Các non-goals (ngoài phạm vi) hiện tại gồm global YouTube search, Shorts feed, recommendations, comments, engagement counters, infinite scroll, production OAuth credential, channel sync và deployment infrastructure. Chi tiết product decisions (quyết định sản phẩm), threat model (mô hình mối đe dọa) và ADR (Architecture Decision Record — bản ghi quyết định kiến trúc) nằm trong [`docs/`](docs/).

## Yêu cầu

- Node.js `>=24.0.0`
- pnpm `10.33.0`
- Docker Desktop hoặc Docker Engine có Docker Compose

Kiểm tra nhanh:

```bash
node --version
pnpm --version
docker compose version
```

## Quick Start

### 1. Cài dependency

```bash
pnpm install --frozen-lockfile
cp .env.example .env
```

Chỉnh `.env` cho local. Tạo secret ngẫu nhiên bằng lệnh sau, sau đó copy giá trị vào `NEXTAUTH_SECRET`, `PIN_PEPPER` và `CSRF_SECRET`:

```bash
openssl rand -base64 32
```

`YOUTUBE_ADAPTER=fake` không cần YouTube API key và phù hợp cho local test. Không commit `.env`; file này đã được ignore bởi `.gitignore`.

### 2. Khởi động PostgreSQL

`docker-compose.yml` chỉ cung cấp PostgreSQL cho local development; app Next.js chạy trên host. Đặt password trong shell, không ghi password thật vào YAML:

```bash
export POSTGRES_PASSWORD=local-dev-only-change-me
docker compose up -d postgres
```

Để chạy database test riêng:

```bash
export POSTGRES_TEST_PASSWORD=local-test-only-change-me
docker compose --profile test up -d postgres-test
```

### 3. Kết nối database và migrate

Với cấu hình Compose mặc định:

```bash
export DATABASE_URL=postgres://my_youtube:${POSTGRES_PASSWORD}@localhost:5432/my_youtube
pnpm db:migrate
pnpm db:seed
```

Seed tạo identity local mẫu (`dev-household`, `dev-parent`, `dev-child`). Seed chỉ dành cho local và không tạo credential production.

### 4. Chạy app

```bash
pnpm dev
```

Mở <http://localhost:3000>. Local dev auth được bật bằng `DEV_AUTH_ENABLED=true` trong `.env`; chỉ dùng trên loopback/local origin. Không bật setting này trong production.

## Environment variables

`.env.example` là canonical template (template chuẩn) cho các biến runtime. Các nhóm chính:

| Nhóm | Biến | Ghi chú |
| --- | --- | --- |
| App/auth | `APP_ORIGIN`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET` | Local dùng `http://localhost:3000`; production cần HTTPS và secret manager. |
| Local auth | `DEV_AUTH_ENABLED`, `DEV_PARENT_AUTH_SUBJECT` | Chỉ local development; không phải authentication solution cho production. |
| Security | `PIN_PEPPER`, `CSRF_SECRET` | Server-only secret; không đưa vào client bundle hoặc log. |
| YouTube | `YOUTUBE_ADAPTER`, `YOUTUBE_API_KEY` | Chọn `unconfigured`, `fake` hoặc `live`; API key chỉ server-side. |
| PostgreSQL | `DATABASE_URL` và các pool/timeout settings | Không commit connection string có credential thật. |

Production configuration phải có owner, secret rotation, backup/restore, observability, rollback và review riêng. Local Compose không cung cấp các control này.

## Scripts

| Command | Mục đích |
| --- | --- |
| `pnpm dev` | Chạy Next.js development server |
| `pnpm build` | Tạo production build để kiểm tra compilation |
| `pnpm start` | Chạy build đã tạo |
| `pnpm lint` | Chạy ESLint |
| `pnpm typecheck` | Kiểm tra TypeScript |
| `pnpm test` | Chạy Vitest unit/integration tests |
| `pnpm test:e2e` | Chạy Playwright end-to-end tests |
| `pnpm db:migrate` | Apply PostgreSQL migrations |
| `pnpm db:rollback` | Roll back migration gần nhất; chỉ dùng theo runbook local |
| `pnpm db:seed` | Tạo dữ liệu mẫu local |

Trước khi mở pull request (PR — yêu cầu hợp nhất thay đổi), chạy tối thiểu:

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## Project structure

- `src/app/`: Next.js routes, pages và API endpoints.
- `src/modules/`: domain modules cho intake, review, child library và YouTube adapter.
- `src/server/`: auth, authorization, database, security, logging và persistence.
- `migrations/`: PostgreSQL schema migrations.
- `e2e/`: Playwright end-to-end scenarios.
- `docs/adr/`: architectural decisions.
- `docs/security/`: threat model và security boundary.
- `docs/plans/`: plans và engineering evidence.

## Safety, privacy và YouTube policy

Child-visible content phải được server authorization theo household và approval state; client-side hiding không phải security control. Không đưa API key, auth token, PIN material, child data hoặc private history vào bundle, log, error response hay screenshot.

Official YouTube player vẫn có thể cung cấp đường rời app sang YouTube. Project không tuyên bố zero-exit environment (môi trường không thể thoát). Hãy đọc [`docs/adr/0001-playback-protection-level.md`](docs/adr/0001-playback-protection-level.md) trước khi thay đổi playback.

## Contributing

Xem [`CONTRIBUTING.md`](CONTRIBUTING.md) để biết workflow, quality checks và nguyên tắc thay đổi. Với bug bảo mật, không mở issue public; xem [`SECURITY.md`](SECURITY.md).

## License

Project được phát hành theo [`MIT License`](LICENSE). License này không phải sự cho phép sử dụng thương hiệu YouTube hoặc các tài sản/nội dung của bên thứ ba.

## Documentation map

- [Product decisions](docs/product/sprint-0-product-decisions.md)
- [Threat model](docs/security/sprint-0-threat-model.md)
- [Local dependency decision](docs/adr/0003-local-credentialless-mvp-dependencies.md)
- [Local development onboarding plan](docs/plans/2026-08-28-open-source-onboarding.md)
