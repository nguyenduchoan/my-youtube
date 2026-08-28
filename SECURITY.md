# Security Policy

## Supported versions

Đây là local MVP đang phát triển. Chưa có bản production release được cam kết hỗ trợ; hãy luôn kiểm tra branch và commit trước khi đánh giá security posture (trạng thái bảo mật).

## Reporting a vulnerability

Không mở public issue cho lỗ hổng chưa được xử lý. Hãy gửi private report cho repository owner qua GitHub Security Advisory nếu repository đã bật tính năng này, hoặc liên hệ trực tiếp owner qua GitHub profile.

Vui lòng cung cấp:

- mô tả và impact;
- steps to reproduce tối thiểu;
- endpoint/component bị ảnh hưởng;
- log hoặc sample request đã loại bỏ secret/PII;
- đề xuất mitigation nếu có.

Không truy cập, sửa, xóa hoặc tải dữ liệu của người khác; không thực hiện denial-of-service, spam hoặc social engineering.

## Security boundaries

- Child content visibility và watch access phải được authorize ở server theo household và approval state.
- `DEV_AUTH_ENABLED=true` và `YOUTUBE_ADAPTER=fake` chỉ được dùng trên local development.
- API keys, auth tokens, PIN material và database credentials phải ở secret store/environment, không ở Git.
- Không dùng `docker-compose.yml` này làm production deployment topology.

## Disclosure

Owner sẽ xác nhận đã nhận report, đánh giá impact và phối hợp disclosure sau khi có bản sửa phù hợp. Không cam kết thời hạn phản hồi cụ thể cho local MVP.
