# ADR-0001 — Playback Protection Level

- **Status:** Accepted
- **Date:** 2026-08-27
- **Decision owner:** Product Owner — đại diện phụ huynh của household
- **Technical owner:** Technical Lead — Full-stack
- **Reviewers:** Security & Privacy Reviewer; Product & Quality Reviewer
- **Related decisions:** PD-S0-01, PD-S0-02, PD-S0-07 trong [Sprint 0 product decisions](../product/sprint-0-product-decisions.md)

## Context

Sản phẩm cần để trẻ xem một library do parent curate, đồng thời dùng video YouTube đúng các giới hạn của nền tảng. Cần chọn rõ mức protection mà MVP hứa hẹn.

YouTube embed tạo một ranh giới độc lập với application: app kiểm soát route, authorization và video ID mình gửi vào iframe; YouTube kiểm soát UI/links/branding/recommendations hiển thị trong player. Các tham số player không xóa ranh giới này:

- `rel=0` chỉ giới hạn related videos về cùng channel khi video kết thúc; không tắt related videos.
- Khi IFrame API dùng `enablejsapi=1`, embedding domain cần được đặt bằng `origin`.
- Embed có controls cần viewport tối thiểu 200×200 px; kích thước 480×270 cho 16:9 là recommendation.
- Required Minimum Functionality cấm thay đổi appearance/branding hoặc đặt overlay/frame/visual element lên vùng player, kể cả controls.

Nguồn hiện hành cần re-check trước release: [YouTube Player Parameters](https://developers.google.com/youtube/player_parameters), [Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality), và [Developer Policies Guide](https://developers.google.com/youtube/terms/developer-policies-guide), truy cập 2026-08-27.

## Decision

Chọn **Protection Level A** cho MVP:

1. Phát video bằng official YouTube IFrame Player trong Watch page.
2. Application server chỉ cấp watch authorization cho `APPROVED` video thuộc active household, chưa revoked và còn available/embeddable theo metadata hiện hành.
3. Client chỉ khởi tạo iframe khi authorization đó thành công. Cùng check phải được lặp lại trước bất kỳ autoplay nào trong tương lai.
4. Autoplay mặc định off. App không theo player recommendation để chọn video sau; nếu parent bật autoplay trong scope đã được duyệt sau này, next item phải là item authorized trong approved playlist.
5. Video có duration `<=180` giây nhận `SHORT_FORM_RISK`, vào review và cần explicit parent approval. Duration không phải proof rằng video là Shorts.
6. Không tải video về server, proxy stream, extract audio/video, chặn ads, che/sửa controls, che branding, đặt overlay, intercept event trong player, hay hứa ngăn hoàn toàn mọi link ra YouTube.
7. Khi player báo unavailable/private/non-embeddable error hoặc metadata stale/revoked, application fail closed: không đề xuất lại video và parent nhận trạng thái quản trị phù hợp. Không làm giả một player khác để vượt lỗi đó.
8. Parent nhận residual risk bằng việc chọn Level A: một child vẫn có thể rời app thông qua hành vi/UI hợp lệ của embedded YouTube player. Device/browser/kiosk controls có thể giảm rủi ro theo household nhưng không biến Level A thành zero-exit guarantee.

```mermaid
flowchart LR
    P[Parent authenticated session] -->|Approve candidate| A[(Approval record: APPROVED)]
    C[Child mode] -->|Request video ID| S[Application server]
    S -->|household + approval + availability check| A
    S -->|Authorized ID only| W[Watch page]
    W -->|Official IFrame API; autoplay=0| Y[YouTube embedded player]
    Y -. residual user-driven links / related UI .-> E[YouTube app or browser]

    S -->|Denied, stale or revoked| D[403/404; no player initialization]

    classDef app fill:#e8f0fe,stroke:#1a73e8,color:#172b4d
    classDef external fill:#fce8e6,stroke:#c5221f,color:#5f1111
    classDef decision fill:#e6f4ea,stroke:#137333,color:#173b24
    class P,C,S,W,D app
    class Y,E external
    class A decision
```

## Consequences

### Positive

- Ít dependency và không yêu cầu quyền sở hữu/phân phối riêng cho video YouTube.
- Ràng buộc review, tenant authorization, privacy và approval state vẫn enforce được tại server.
- Cách dùng player phù hợp với requirement không thay đổi hoặc obscure player presentation.
- Rủi ro platform được nói rõ, có thể kiểm chứng bằng manual device/policy evidence thay vì giả định application control là tuyệt đối.

### Negative và không được che giấu

- Không thể bảo đảm zero-exit. `rel=0`, kiosk hint hoặc PIN exit gate không xóa mọi navigation path của player.
- YouTube quyết định availability, region, playback, UI và một phần data exchange; application phải chịu domain outcome như private, deleted, restricted và embedding disabled.
- Test automation không chứng minh đầy đủ visual/policy behavior trên tablet thật; cần manual evidence riêng.
- Đây không phải thay thế cho parental supervision hoặc device-level controls.

## Alternatives considered

| Alternative | Decision | Lý do |
| --- | --- | --- |
| **Level B — nội dung có quyền phân phối, object storage/CDN, player riêng** | Not chosen cho MVP | Có thể hỗ trợ zero-exit player nhưng chỉ khi household sở hữu/có license phân phối. Nó cần media rights, storage, delivery, player, abuse handling và legal/operational scope khác; không được đạt bằng downloading/rehosting YouTube video. |
| YouTube embed với overlay để chặn link/control | Rejected | Mâu thuẫn requirement/policy về không overlay, không alter player/controls; vẫn không phải security boundary tin cậy. |
| Fullscreen/kiosk/PWA như security control | Rejected như một lời hứa protection | Đây chỉ là device-level friction có thể cấu hình ngoài app. Không thay thế server authorization hoặc loại bỏ exit path của player. |
| Allow mọi video từ channel đã follow | Rejected | Channel là discovery source, không phải approval grant. Video mới phải là `PENDING`. |

## Security, privacy và runtime requirements

- Server authorization là source of truth cho library, search, direct watch, playlist và autoplay; client UI chưa từng là authorization control.
- Video ID/URL được parse theo permitted host/path/ID; server không fetch arbitrary URL.
- Player must remain visible, unmodified and without overlays. Manual test phải quan sát player size, controls, origin/Referer behavior, end screen/related UI và path rời app.
- `youtube-nocookie.com` có thể được cân nhắc khi implementation phù hợp, nhưng không phải cam kết không trao đổi dữ liệu. Privacy notice vẫn nêu rõ player YouTube có thể xử lý dữ liệu khi được tải/phát.
- Player errors, denied watch authorization, availability change và attempts mở unknown video cần metric/log structured không chứa child data, OAuth token, PIN hoặc raw sensitive URL.

## Acceptance evidence và gate

| Control | Evidence cần trước khi claim behavior | Owner | Reviewer | Gate state tại Sprint 0 |
| --- | --- | --- | --- | --- |
| Child chỉ khởi tạo player cho approved household video | API/integration test cho pending, rejected, revoked, direct ID và cross-household; UI check iframe không tạo khi deny | Backend Engineer | Security & Privacy Reviewer | Design defined; implementation pending Sprint 1 |
| `SHORT_FORM_RISK` ở ngưỡng 180 giây | Metadata adapter test từ `contentDetails.duration`; review state transition test | Backend Engineer | Product & Quality Reviewer | Design defined; implementation pending Sprint 1 |
| Autoplay default off và no-recommendation next | IFrame fixture record `autoplay=0`; E2E end-of-video test; code review next-item source | Frontend Engineer | Product & Quality Reviewer | Fixture exists; app evidence pending Sprint 1 |
| Player tuân thủ và residual exit được quan sát | Test trên tablet thật, gồm size, controls, no-overlay, link/related UI, error code và return path | UX Lead | Security & Privacy Reviewer | **External pending** |
| Credential/client identity và API behavior hợp lệ | Google Cloud credential rotation confirmation; scoped credential check; manual Data API/player evidence không lộ secret | Platform Engineer | Security & Privacy Reviewer | **External pending** |

Các thiếu evidence external giữ [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md) ở trạng thái `CONDITIONAL`; chúng không được diễn giải là PASS chỉ vì fixture hoặc document tồn tại.

## Conditions to revisit Level B

Mở ADR mới và không tự chuyển implementation sang Level B nếu có một trong các trigger:

1. Product Owner yêu cầu cam kết zero-exit hoặc evidence pilot cho thấy residual path Level A không thể chấp nhận.
2. Product mở ra public/multiple household, cần policy/legal posture khác, hoặc stakeholder yêu cầu kiểm soát playback sâu hơn YouTube embed cho phép.
3. Household có video do mình sở hữu hoặc có quyền phát/phân phối đã được xác minh, cùng budget cho storage/CDN/player riêng.
4. YouTube thay đổi policy/player behavior làm Level A không còn đáp ứng permitted integration.

Bất kỳ thay đổi nào trong các trường hợp trên cần security/privacy review, rights/legal assessment, rollout/rollback plan và explicit Product Owner acceptance trước khi thêm media delivery infrastructure.

## Follow-up traceability

- Product behavior và UI state contracts: [Sprint 0 product decisions](../product/sprint-0-product-decisions.md).
- Threats bao gồm player escape, stale authorization, unavailable player và credential leakage: [Sprint 0 threat model](../security/sprint-0-threat-model.md).
- Gate và external evidence: [Sprint 0 DoR](../plans/2026-08-27-sprint-0-definition-of-ready.md).
