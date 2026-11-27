# Arrow Escape V10 — Next.js Full Stack

Bản chuyển từ Arrow Escape V9.9 sang Next.js App Router. Giao diện React/TypeScript dùng lại SVG renderer, CSS và animation cũ qua một module JavaScript client. Luật chơi chính và trạng thái phiên chơi nằm trên server Node.js; mini tutorial 6×6 vẫn chạy độc lập phía client.

## Chạy local

Yêu cầu Node.js >= 20.9 (khuyến nghị Node 22 LTS), npm.

```bash
npm install
npm run dev
```

Mở http://localhost:3000. Chọn Dễ, Vừa hoặc Khó. Không cần database hoặc API key để chạy bản local.

```bash
npm test          # Unit tests cho engine và transaction, không cần cài Next.js
npm run typecheck # Sau npm install
npm run build
npm start
```

## Cấu trúc

```
app/
  page.tsx              Trang game
  layout.tsx            Root layout
  globals.css           Giao diện gốc + overlay anti-cheat
  api/game/route.ts     Route Handler POST, cookie, validation
components/Game.tsx     React client shell, lifecycle
lib/client/game.mjs     SVG renderer, animation, mini tutorial, gọi API
lib/client/anti-cheat.mjs  Chặn phím tắt và phát hiện DevTools (heuristic)
lib/server/engine.mjs   Sinh lưới, va chạm, khóa, hint, win/loss
lib/server/store.mjs    Phiên chơi, revision, rate limit, TTL
tests/engine.test.mjs   Kiểm thử Node.js
```

## Game

- 400 level mỗi chế độ. Mở khóa tuần tự: Level N chỉ mở khi đã hoàn thành Level N-1 ở cùng chế độ (server chặn bằng 403). Easy bàn dọc 9:16; Medium giới hạn chiều rộng; Hard full viewport.
- 5/3/1 mạng và 5/3/1 gợi ý theo chế độ. Level 1–99 có bàn theo hình (kim cương, tim, sao, tam giác, lục giác, tròn, chữ thập), 100–199 xen kẽ, từ 200 là lưới chữ nhật phủ kín.
- Level 1–199 không khóa; 200–299 mật độ khóa thấp hơn; từ 300 tăng mạnh.
- Random seed từ crypto Node.js, bố cục mới mỗi lần bắt đầu, so sánh bố cục lần liền trước khi chơi lại cùng level và mode.
- Tutorial thực hành khi vào màn có khóa, có nút đóng; Chơi lại/Thử lại bỏ qua tutorial. Dark mode. Không hoàn tác.

## API: POST /api/game

Tất cả requests JSON, cùng origin. Cookie `ae_session` HttpOnly, SameSite=Strict, không cần gửi token từ JavaScript; HTTPS production được đánh dấu Secure khi Next nhận biết protocol HTTPS.

| action | Request fields | Response |
|---|---|---|
| start | level, mode (`easy`, `medium`, `hard`), aspect | state |
| move | id, revision, arrowId | state + result (hit/removed) |
| hint | id, revision | state + result.hintId |
| state | id | state |

`id` là ID phiên chơi, không phải ID mũi tên. `revision` lấy từ snapshot mới nhất. Sau mỗi move hoặc hint thành công revision tăng 1. Server trả 409 nếu revision cũ, 404 nếu phiên không khớp/đã hết hạn, 429 nếu thao tác quá nhanh. Frontend đồng bộ lại state nếu request lỗi. Không có API tự khai báo thắng.

Ví dụ:

```json
{"action":"start","level":300,"mode":"hard","aspect":1.8}
```

Server gửi các đường SVG dưới dạng tọa độ lưới, số chìa còn thiếu, trạng thái mạng và gợi ý. ID mũi tên được random hóa và thứ tự danh sách được xáo trộn; không trả seed hoặc witness solution. Server xác nhận va chạm và cập nhật chìa khóa trước khi client animate. UI có thể bị thay đổi bằng extension, nhưng không thể vì thế thay đổi state chính thức trên server.

## Anti-cheat: giới hạn và triển khai production

- `next dev` tắt chặn DevTools để thuận tiện lập trình. `next build && npm start` bật mặc định. Đặt `NEXT_PUBLIC_DEVTOOLS_GUARD=0` trước khi build để tắt. Có thể nhận diện nhầm do kích thước cửa sổ, không phát hiện chắc chắn DevTools detached hoặc extension. Nếu phát hiện, dừng UI và history.back() khi có lịch sử; nếu không, hiện màn chặn.
- Rate limit theo phiên (140 ms giữa move/hint hợp lệ, 300 ms giữa cập nhật phiên và khởi tạo lại); đây chỉ là giới hạn cơ bản, không phải chống bot hoàn chỉnh. Người dùng có thể tạo nhiều cookie/phiên. Thêm reverse proxy rate limiting theo IP/tài khoản và giới hạn kích thước body khi public.
- Vì người chơi phải nhìn thấy geometry, extension có thể tự tính lời giải và gọi API với nước đi hợp lệ. Server-authoritative chống sửa trạng thái/giả mạo kết quả, không chứng minh người chơi là con người. Không dùng F12 guard làm lớp bảo mật.
- Store in-memory, tối đa 500 phiên, một bàn hoạt động/cookie, TTL 2 giờ, không lưu sau restart. Nhiều tab cùng cookie sẽ thay thế phiên cũ. Chạy một tiến trình Node.js; không phù hợp serverless hoặc nhiều replicas. Khi deploy nhiều instance, thay bằng Redis hoặc database có cập nhật revision nguyên tử (CAS/transaction), thêm đăng nhập, nhật ký và leaderboard dựa vào kết quả do server ghi. Không có tài khoản/leaderboard trong bản này.
- Cài đặt và build thực tế chưa được xác nhận ở môi trường tạo source vì không kết nối được npm registry. Đã chạy Node.js unit tests: 29/29 pass, gồm 26 bàn ở ba mode và các tỷ lệ khác nhau, xác thực trạng thái, replay, rate limit, stale revision và kiểm tra dữ liệu public. Chưa kiểm thử HTTP qua Next hoặc trình duyệt. Không có package-lock vì npm install chưa chạy; hãy tạo lockfile khi cài và commit nó.

## Người chơi, leaderboard, admin (V10.1)

Sao chép `.env.example` thành `.env.local`. `MONGODB_URI` bật lưu MongoDB (thiếu thì dùng in-memory, mất khi restart). `ADMIN_PASSWORD` (>= 8 ký tự) bật `/admin` để chỉnh giới hạn thời gian từng mode/level. Người chơi nhập tên trước khi chơi; nút Chơi tiếp quay lại level đang dở. API thêm: `/api/player`, `/api/leaderboard?mode=&level=`, `/api/admin`.
