# Kế hoạch: Open-source onboarding cho My YouTube

## Mục tiêu

Đưa repository về trạng thái có thể public và chia sẻ: người mới có thể hiểu phạm vi sản phẩm, chạy PostgreSQL local bằng Docker Compose, cấu hình môi trường, migrate/seed database, chạy app và kiểm tra chất lượng mà không cần đoán các secret hoặc boundary an toàn.

## Phạm vi thay đổi

1. Rà soát runtime/config hiện tại và các file đã được Git track.
2. Chuẩn hóa `docker-compose.yml` cho local development, giữ secret ở environment và không đưa credential thật vào repository.
3. Tạo `README.md` làm tài liệu entry point.
4. Tạo `CONTRIBUTING.md`, `SECURITY.md` và `LICENSE` cho public repository.
5. Bổ sung metadata GitHub cơ bản trong `package.json` nếu không làm thay đổi runtime.
6. Chạy `pnpm lint`, `pnpm typecheck`, `pnpm test` và kiểm tra diff/secret trước commit.
7. Commit và push lên `origin/main` sau khi verification đạt.

## Quality gate

`Code Ready for Test` cho documentation/config change: không secret leak, local setup có thể thực hiện theo README, các quality checks hiện có không bị regression.

## Rủi ro và rollback

- Rủi ro: người dùng hiểu nhầm Compose local là production topology; giảm thiểu bằng cảnh báo rõ trong README và Compose comments.
- Rủi ro: seed/dev auth bị dùng ngoài local; giảm thiểu bằng cảnh báo và giữ các guard hiện có.
- Rollback: revert commit onboarding; không có migration schema hay thay đổi dữ liệu production.

## Evidence cần thu thập

- `git diff --check` và secret scan theo pattern.
- Lint, typecheck, unit/integration test.
- `docker compose config` với biến password local tạm thời, không ghi password vào file.
- `git status` sạch sau commit và remote `main` trỏ đúng commit.
