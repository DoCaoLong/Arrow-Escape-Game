# CHANGE_MEMORY

Chỉ ghi thay đổi **đã làm thật**, mới nhất ở trên. Format: `## YYYY-MM-DD — tiêu đề`, rồi tóm tắt, file chính, verify. Không ghi ý tưởng/kế hoạch (→ FEATURE_BACKLOG).

## 2026-11-30 — Âm thanh + sửa nút gợi ý

- `lib/client/sound.mjs`: hiệu ứng Web Audio tự tổng hợp (tap, whoosh, hit, key, hint, win, lose), bật/tắt trong Cài đặt (`localStorage ae-sound`).
- Nút gợi ý: trước đây bị bỏ qua im lặng khi nước đi còn đang gửi; giờ chờ hàng đợi gửi xong và giữ khoảng cách ≥150ms (tránh 429).
- Verify: 37/37 test; Chrome headless: gợi ý bấm 30ms sau nước đi vẫn tô sáng, bật/tắt âm thanh hoạt động. Chưa nghe thử âm thanh thật.

## 2026-11-27 — Mở khóa màn tuần tự

- Level N chỉ mở khi đã thắng Level N-1 cùng chế độ (`maxUnlocked`/`isUnlocked` trong `lib/server/limits.mjs`). Route `start` trả 403 nếu chưa mở; cache người chơi cập nhật progress ngay khi thắng. Client: lưới chọn màn hiện 🔒, ô nhập số báo chưa mở, URL/đổi chế độ tự giới hạn về màn đã mở.
- Verify: 37/37 test; jsdom + server thật (in-memory): L2 bị 403 trước khi thắng, thắng L1 → L2 mở, L3 vẫn 403; picker 398 ô khóa.

## 2026-11-27 — Khóa ở màn hình dạng, click liên tục, mũi tên bay khỏi màn hình

- Engine: màn hình dạng có level%4==0 (từ L8) có 1–2 cổng khóa nhẹ (factor .12).
- Client: click liên tục — dự đoán + cập nhật bàn cục bộ, hàng đợi gửi server tuần tự (cách nhau ≥150ms, đúng revision); lệch/lỗi/hết giờ thì đồng bộ lại khi hàng đợi rỗng. Mũi tên thoát bay hết màn hình (svg/board-wrap overflow visible khi không zoom).
- Verify: 36/36 test; giải được 597 bàn L1–199 (93 có khóa); jsdom: click nhanh 3 vòng → thắng, server xác nhận.

## 2026-11-27 — Hình bàn cho màn đầu, nút gợi ý bóng đèn, click đi ngay

- Engine: màn 1–99 (và 1/3 số màn 100–199) có hình dạng; test full-grid đổi sang `board.cells`. Client chỉ vẽ chấm trong hình. Nút gợi ý: ô vuông, bóng đèn xanh, badge số. Click mũi tên animate ngay theo dự đoán cục bộ; test đối chiếu với `blocker`.
- Verify: 36/36 test; giải được 360 bàn (L1–120 × 3 mode); build pass; jsdom sim. Chưa xem trên trình duyệt thật.

## 2026-11-27 — deploy.sh

- Thêm `deploy.sh` (git pull, npm ci, test, build, pm2 1 instance, health check). Chưa chạy trên server thật; chỉ kiểm tra cú pháp `bash -n`.

## 2026-11-27 — UI/UX game: URL theo màn, zoom bàn, thẻ độ khó

- URL `/?mode=&level=` giữ màn đang chơi (reload không về menu); thẻ chọn độ khó; Cài đặt có Độ khó/Xếp hạng/Chơi lại/Về menu; ☰ về menu chính; gợi ý icon 🔍.
- Zoom bàn: nút ＋/－/⤢, lăn chuột, pinch, kéo để pan (đổi `viewBox` của `#board`, reset mỗi session mới). File: `lib/client/game.mjs`, `components/Game.tsx`, `app/globals.css`.
- Verify: build + test pass, mô phỏng jsdom cho URL/menu. Zoom/pan chưa kiểm thử trên trình duyệt thật (jsdom không có layout).

## 2026-11-27 — Màn hình chính (splash) + style game

- Splash: nền mê cung mũi tên màu (`components/mazeBg.ts`), tiêu đề viền đậm, nút Chơi → nhập tên (inline) hoặc menu (Tiếp tục/Chơi mới/Xếp hạng/Cài đặt + lời chào). Font Baloo 2 (`next/font`), nút 3D nhiều màu. Modal thắng/thua có nút Trang chủ.
- File chính: `components/Game.tsx`, `components/mazeBg.ts`, `lib/client/game.mjs`, `app/globals.css`, `app/layout.tsx`.
- Verify: build + test pass; mô phỏng jsdom: splash → login → menu → chơi → tải lại → Tiếp tục. Chưa xem bằng trình duyệt thật.

## 2026-11-27 — Chơi tiếp khôi phục ván dở, admin sidebar, BXH ở header

- `resume` khôi phục đúng ván đang dở (mũi tên đã bỏ, mạng, gợi ý, thời gian) và lưu bền qua DB; admin dashboard có sidebar, danh sách người chơi + chi tiết; nút BXH chuyển lên header.
- File chính: `lib/server/{store,repo}.mjs`, `app/api/{game,admin}/route.ts`, `app/admin/*`, `lib/client/game.mjs`, `components/Game.tsx`.
- Verify: `npm test` 35/35, typecheck, build pass; smoke HTTP (repo in-memory): login → start → resume → admin players/player/overview. Chưa kiểm thử MongoDB thật và UI trình duyệt.

## 2026-11-27 — Tên người chơi, đồng hồ, leaderboard, admin

- Nhập tên + Chơi tiếp; đồng hồ đếm lên + giới hạn thời gian theo mode/level; leaderboard top 10 mỗi mode+level (nút 🏆); `/admin` chỉnh giới hạn thời gian; lưu MongoDB (fallback in-memory khi thiếu `MONGODB_URI`).
- File chính: `lib/server/{repo,limits,http,store,engine}`, `app/api/{player,leaderboard,admin,game}`, `app/admin/*`, `lib/client/game.mjs`, `components/Game.tsx`, `tests/features.test.mjs`, `.env.example`.
- Verify: `npm test` 34/34, `npm run typecheck`, `npm run build` pass; smoke test HTTP với repo in-memory (login, start 401, admin set limit, timeout). Chưa kiểm thử với MongoDB thật và chưa kiểm thử UI trên trình duyệt.

## 2026-11-26 — Setup instruction + memory system

- Thêm `AGENTS.md`, `CLAUDE.md`, `docs/CODEBASE_MEMORY.md`, `docs/CHANGE_MEMORY.md`, `docs/FEATURE_BACKLOG.md`. Không đổi source code.
- Verify: `npm test` 29/29 pass; `npm run typecheck` pass. `npm run build` chưa chạy.
