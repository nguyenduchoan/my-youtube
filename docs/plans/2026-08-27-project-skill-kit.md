# Kế hoạch tạo project skill kit

## Mục tiêu

Tạo một `repo-scoped skill` (skill chỉ có hiệu lực trong repository) dành riêng cho My YouTube, kế thừa các quality gate và engineering workflow cần thiết từ `agile-product-agent-kit`, đồng thời đưa các invariant về kiểm soát nội dung trẻ em, YouTube integration, security, async safety và release readiness vào đúng ngữ cảnh project.

## Phạm vi

- Tạo `.agents/skills/my-youtube-product-kit/SKILL.md` làm router chính.
- Tạo `agents/openai.yaml` để skill hiển thị rõ trong UI và hỗ trợ implicit invocation.
- Tách reference theo nhu cầu để giữ progressive disclosure:
  - project context và invariant;
  - product discovery/refinement;
  - solution architecture/backend;
  - frontend/UX;
  - quality/release.
- Không sao chép toàn bộ Agile Product Agent Kit hoặc tạo script khi chưa có thao tác lặp lại cần automation.

## Trình tự

1. Đọc workflow, checklist và role prompts có ảnh hưởng trực tiếp.
2. Rút gọn các rule chung thành hướng dẫn chuyên biệt cho project.
3. Tạo skill entrypoint, metadata và reference bằng `apply_patch`.
4. Chạy `quick_validate.py` của skill-creator.
5. Kiểm tra thủ công trigger coverage, reference routing, thuật ngữ và các invariant an toàn.

## Acceptance criteria

- Skill nằm trong `.agents/skills` và có YAML frontmatter hợp lệ.
- Description nêu rõ lúc nên và không nên kích hoạt.
- `SKILL.md` không tải mọi reference mặc định; mỗi loại task chỉ đến đúng reference cần đọc.
- Các rule cốt lõi được bảo vệ: allowlist server-side, channel sync vào review queue, không suy luận tuyệt đối Shorts từ duration, không che/sửa YouTube player, không để async kết thúc sớm.
- Implementation/review/release đều có verification evidence và failed-gate loop.
- Skill vượt qua `quick_validate.py` và không còn placeholder scaffold.

## Rủi ro và kiểm soát

- Skill quá rộng: dùng router ngắn và reference theo mode.
- Trùng lặp global skill: chỉ giữ context và invariant riêng của project; dùng engineering loop tương thích nhưng không copy nguyên bộ role catalog.
- Rule lỗi thời theo YouTube policy: yêu cầu xác minh tài liệu chính thức trước thay đổi integration hoặc release.
- Skill tự mở rộng quyền: ghi rõ mọi external mutation, deployment và secret operation vẫn cần authorization tương ứng.
