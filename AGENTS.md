# AGENTS.md — Arrow Escape V10 (Next.js)

Luật chính cho mọi AI agent (Codex, Claude Code, ...) làm việc trong repo này. `CLAUDE.md` import file này; chỉ sửa luật ở đây.

## 1. Scope của repo

- Game puzzle "Arrow Escape" V10: Next.js 16 App Router + React 19 + TypeScript 5.9, Node >= 20.9.
- Server-authoritative: luật chơi, phiên chơi, khóa/chìa, hint, win/loss nằm ở server (`lib/server/*`). Client chỉ render SVG/animation và gọi API.
- Không có database, tài khoản, leaderboard. Store in-memory, 1 tiến trình Node.js.
- Entrypoints: `app/page.tsx` → `components/Game.tsx` → `lib/client/game.mjs` (`mountGame`); API: `app/api/game/route.ts` (POST) → `lib/server/store.mjs` (`transact`).
- Ngoài scope hiện tại: tài khoản, leaderboard, multi-instance, Redis (chỉ là ghi chú trong README).

## 2. Build / test / lint commands

| Việc | Command | Trạng thái |
|---|---|---|
| Dev | `npm run dev` | có trong package.json |
| Build | `npm run build` | có trong package.json; chưa xác nhận chạy khi setup |
| Start | `npm start` | có trong package.json |
| Unit test | `npm test` (= `node --test tests/*.test.mjs`) | đã chạy: 29/29 pass |
| Typecheck | `npm run typecheck` (= `tsc --noEmit`) | đã chạy: pass |
| Lint | Needs verification | không có script/config ESLint; không tự bịa |

Sau khi sửa code: tối thiểu chạy `npm test` và `npm run typecheck`. Sửa route/UI thì cân nhắc thêm `npm run build`.

## 3. Coding conventions

- Giữ style hiện có: 4 spaces, double quotes, semicolons. `engine.mjs`/`game.mjs` viết rất dày đặc; chỉ sửa đúng chỗ cần, không reformat cả file.
- Logic game/server viết ở `.mjs` trong `lib/`; `app/` và `components/` là TSX. Import `.mjs` bằng đường dẫn tương đối.
- `app/api/game/route.ts` import `server-only`; không import `lib/server/*` vào code client.
- Không để lộ seed, ID mũi tên gốc, witness solution hay prerequisites trong state public (có test bảo vệ).
- Thay đổi API/engine/store phải thêm hoặc cập nhật test trong `tests/engine.test.mjs`.
- Không thêm dependency khi chưa cần; không commit `.env*`, `.next/`, `node_modules/`.

## 4. Context efficiency rules

- Không scan toàn repo. Đọc theo thứ tự ở mục 6, chỉ mở file liên quan.
- `lib/client/game.mjs` (~700 dòng): dùng Grep rồi đọc theo đoạn (offset/limit), không đọc cả file nếu không cần.
- Không đọc `node_modules/`, `.next/`, `package-lock.json`.
- Không lặp lại nội dung đã có trong docs; trỏ tới file/dòng.

## 5. Encoding / text rules

- Mọi file là UTF-8. Repo có tiếng Việt (README, UI text, comment).
- Chống mojibake: không dùng lệnh/pipe làm hỏng encoding (Windows PowerShell 5.1 `Set-Content` mặc định ANSI; dùng `-Encoding utf8` hoặc dùng Write/Edit tool). Giữ nguyên dấu tiếng Việt, không để thành `?`, `Ã¡`, `á»`, `â€`, `�`.
- Sau khi sửa file có tiếng Việt, grep các dấu hiệu mojibake trên trong file đã sửa.
- Không tự dịch/đổi user-facing text nếu không được yêu cầu.

## 6. File-first reading order

1. `AGENTS.md` (file này)
2. `docs/CODEBASE_MEMORY.md` — kiến trúc, flow hiện tại
3. `docs/CHANGE_MEMORY.md` — phần gần nhất khi cần lịch sử
4. `docs/FEATURE_BACKLOG.md` — chỉ khi liên quan tới ý tưởng/feature
5. `README.md` — API, anti-cheat, giới hạn deploy
6. Source liên quan trực tiếp tới task

## 7. Memory update rules

- `docs/CODEBASE_MEMORY.md`: chỉ kiến trúc, flow, module, quyết định kỹ thuật **hiện tại**. Cập nhật khi cấu trúc/flow/quyết định đổi. Không ghi ý tưởng chưa làm.
- `docs/CHANGE_MEMORY.md`: chỉ thay đổi **đã làm thật** (mới nhất ở trên: ngày, tóm tắt, file chính, verify). Không ghi ý tưởng/kế hoạch.
- `docs/FEATURE_BACKLOG.md`: chỉ ý tưởng/feature **chưa implement**, mỗi mục có `Status:` (proposed / approved / in-progress / done / dropped). Implement xong: đổi Status hoặc xóa mục, và ghi vào CHANGE_MEMORY.
- Ngắn gọn; không sao chép code vào memory. Cập nhật memory trong cùng lượt làm việc.

## 8. Feature suggestion rules

- Khi hoàn thành một feature mới, gợi ý 1–3 follow-up feature liên quan (ngắn gọn) ở cuối câu trả lời.
- KHÔNG tự implement follow-up nếu người dùng chưa yêu cầu.
- Follow-up đáng lưu → ghi vào `docs/FEATURE_BACKLOG.md` với `Status: proposed`.
- KHÔNG ghi ý tưởng chưa implement vào `docs/CHANGE_MEMORY.md` hay `docs/CODEBASE_MEMORY.md`.

## 9. Final checklist trước khi trả lời

- [ ] Đã chạy `npm test` và `npm run typecheck` (hoặc nêu rõ lý do không chạy / kết quả).
- [ ] Không lộ thông tin bí mật của phiên chơi ra public state.
- [ ] File sửa vẫn UTF-8, không mojibake.
- [ ] Đã cập nhật CODEBASE_MEMORY / CHANGE_MEMORY nếu cần; không lẫn ý tưởng vào hai file đó.
- [ ] Đã gợi ý follow-up (nếu là feature mới) và ghi backlog nếu đáng lưu; không tự implement.
- [ ] Trả lời ngắn gọn: file đã đổi, command đã chạy, ghi chú / needs verification.
