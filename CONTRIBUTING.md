# Contributing to My YouTube

Cảm ơn bạn đã quan tâm đến project. Trước khi đóng góp, hãy đọc `README.md`, các ADR trong `docs/adr/` và threat model trong `docs/security/`.

## Development workflow

1. Fork repository và tạo branch ngắn, mô tả rõ mục đích.
2. Tạo `.env` từ `.env.example`; chỉ dùng local credentials.
3. Chạy PostgreSQL bằng Docker Compose và apply migrations.
4. Giữ thay đổi nhỏ, có test cho behavior mới và negative case liên quan.
5. Chạy `pnpm lint`, `pnpm typecheck` và `pnpm test` trước khi mở PR.
6. Mô tả scope, security/privacy impact, migration impact và verification evidence trong PR.

## Safety rules

- Không commit secret, token, PIN, child data, production URL hoặc private playback history.
- Không chuyển authorization từ server sang client-side UI.
- Không auto-approve nội dung; candidate phải qua explicit parent approval.
- Không thêm global search, Shorts feed, recommendations, comments, download/proxy playback hoặc overlay player nếu chưa có product/security review.
- Không dùng local dev auth hoặc fake YouTube adapter như bằng chứng production readiness.

## Pull request checklist

- [ ] Scope và acceptance criteria rõ ràng.
- [ ] Có test cho happy path và relevant negative paths.
- [ ] `pnpm lint` pass.
- [ ] `pnpm typecheck` pass.
- [ ] `pnpm test` pass.
- [ ] Không có secret/PII mới trong source, fixture, log hoặc screenshot.
- [ ] Đã mô tả migration, rollout/rollback và residual risk nếu có.
