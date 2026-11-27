# CODEBASE_MEMORY

Chỉ ghi kiến trúc, flow, module, quyết định kỹ thuật **hiện tại**. Không ghi ý tưởng chưa làm (→ FEATURE_BACKLOG) hay lịch sử thay đổi (→ CHANGE_MEMORY).

## Stack

Next.js ^16 (App Router), React ^19.2, TypeScript ^5.9, Node >= 20.9. Test bằng `node --test`. Chưa có ESLint (Needs verification nếu cần lint).

## Cấu trúc

| Path | Vai trò |
|---|---|
| `app/page.tsx`, `app/layout.tsx`, `app/globals.css` | Trang game, layout, CSS gốc + overlay anti-cheat |
| `app/api/game/route.ts` | Route Handler POST `/api/game`: chặn cross-site (403), yêu cầu JSON (415), body <= 4096 (413), cookie `ae_session` (48 hex), gọi `transact` |
| `components/Game.tsx` | Client shell: `installDeterrent` rồi `mountGame` trong `useEffect`, dispose khi unmount |
| `lib/client/game.mjs` | SVG renderer, animation, mini tutorial 6×6 (chạy độc lập client), gọi API |
| `lib/client/anti-cheat.mjs` | Chặn phím tắt, phát hiện DevTools (heuristic); `NEXT_PUBLIC_DEVTOOLS_GUARD=0` để tắt |
| `lib/server/engine.mjs` | `generate`, `createBoard`, `blocker`, `findMovable`, `publicState`: sinh lưới, va chạm, khóa/chìa, hint |
| `lib/server/store.mjs` | `createSession`, `applyAction`, `transact`, `GameError`: phiên, revision, rate limit, TTL |
| `lib/server/repo.mjs` | Persistence: MongoDB nếu có `MONGODB_URI`, ngược lại in-memory. Collections `players`, `scores`, `settings` (`_id:"limits"`) |
| `lib/server/limits.mjs` | Validate/lookup giới hạn thời gian theo mode/level, `normalizeName` |
| `lib/server/http.ts` | Helper route: guard cross-site/JSON, readBody, cookieOpts |
| `app/api/player`, `app/api/leaderboard`, `app/api/admin` | Đăng nhập tên (cookie `ae_player`), top 10 theo mode+level, admin (cookie `ae_admin`, `ADMIN_PASSWORD`) |
| `app/admin/page.tsx` | Dashboard admin chỉnh giới hạn thời gian |
| `tests/engine.test.mjs`, `tests/features.test.mjs` | 34 test: engine, transaction, limits, timeout, memory repo |
| `next.config.ts` | Tắt poweredBy, strict mode, security headers (nosniff, X-Frame-Options DENY, Referrer-Policy) |

## Flow chính

1. Client gọi POST `/api/game` với action `start|move|hint|state` (bảng API trong README).
2. Route xác thực + gán cookie phiên → `transact(owner, body)` trong store.
3. Server xác nhận nước đi, cập nhật mạng/chìa/revision, trả `publicState` (không lộ seed/witness/ID gốc; ID mũi tên random, danh sách xáo trộn).
4. Client animate theo kết quả server; request lỗi → đồng bộ lại bằng `state`.

## Người chơi, thời gian, leaderboard, admin

- Phải nhập tên (2–20 ký tự) trước khi chơi; `start` trả 401 nếu thiếu cookie `ae_player`. Không mật khẩu: nhập cùng tên (không phân biệt hoa thường) = vào lại cùng người chơi. "Chơi tiếp": ván đang dở được lưu vào player (`saved`, JSON của session qua `snapshot()` sau mỗi start/move/hint, xóa khi thắng/thua) và khôi phục bằng action `resume` (kể cả sau restart server); thời gian nghỉ không tính. Không có ván dở → bắt đầu lại level từ `last`/`progress`. Nút 🏆 BXH nằm ở header game; `/admin` có sidebar: Tổng quan, Người chơi (list + chi tiết), Giới hạn thời gian.
- Thời gian do server tính (`startedAt` → `elapsedMs`); `limitMs` lấy từ settings lúc `start` (0 = không giới hạn). Quá giờ → `lost`, `timedOut`, move/hint trả `result.timeout`. Client chỉ hiển thị đồng hồ và gọi `state` khi hết giờ.
- Thắng (`result.removed` và status `won`) → route ghi `recordWin`: cập nhật progress, giữ thời gian tốt nhất mỗi (người chơi, mode, level).
- Limits: mỗi mode là danh sách dòng `{from,to,seconds}`, dòng sau ghi đè dòng trước. `transact(owner, body, now, {limitMs})` vẫn đồng bộ; DB chỉ truy cập trong route.
- Admin: đăng nhập bằng `ADMIN_PASSWORD` (>= 8 ký tự, nếu thiếu thì admin tắt), cookie là HMAC, giới hạn 5 lần sai/phút (in-memory).

- Màn hình chính `#home` (hiện khi body có class `choosing-mode`): `splash()` → `login()`/`home()` render vào `#homeMenu`; game `.game` ẩn cho tới khi start/resume.

## Quyết định kỹ thuật hiện tại

- Server-authoritative; không có API tự khai báo thắng.
- Revision tăng 1 mỗi move/hint thành công; 409 nếu cũ, 404 nếu phiên sai/hết hạn, 429 nếu quá nhanh.
- Store in-memory: tối đa 500 phiên, 1 bàn/cookie, TTL 2 giờ, mất khi restart; chỉ phù hợp 1 tiến trình Node.
- Rate limit: 140 ms giữa move/hint, 300 ms giữa update/khởi tạo lại.
- Random seed từ crypto Node.js; chơi lại cùng level/mode so sánh bố cục lần trước.
- 400 level/mode; easy/medium/hard → 5/3/1 mạng và hint; khóa: level 1–199 không, 200–299 ít, 300+ nhiều.
- Hình bàn (`shapeFor` trong engine): level 1–99 luôn có hình (kim cương, tim, sao, tam giác, lục giác, tròn, chữ thập), 100–199 mỗi 3 màn, 200+ lưới chữ nhật đầy. Hình sinh bằng ghép domino tối đa (Kuhn) trong mask theo ô; `publicState.mask` chỉ là hình dạng, không lộ lời giải.
- Client dự đoán va chạm (`predictBlock`, cùng luật `blocker`) và cập nhật bàn cục bộ ngay khi click; `moveQueue`/`pump()` gửi từng nước lên server theo thứ tự, `settle()` lấy số liệu server khi rảnh hoặc đồng bộ lại toàn bộ nếu lệch. Server vẫn quyết định.
- Màn hình dạng level%4==0 (từ L8) có vài cổng khóa nhẹ; text khóa dựa vào `board.gates.length`, không còn dựa vào level>=200.
- Mở khóa màn tuần tự theo `player.progress[mode]` (màn thắng cao nhất): mở tới progress+1. Server kiểm tra ở `start` (403), client (`unlockedUpTo`) chỉ để hiển thị/giới hạn.
- F12 guard chỉ là deterrent, không phải lớp bảo mật.
