# Xóm Chơi

Web chơi game nhiều người theo phòng: tạo phòng, gửi mã hoặc link cho bạn bè, vừa chơi vừa chat. Không cần tài khoản.

## Trò chơi

| Trò | Số người | Ghi chú |
| --- | --- | --- |
| Vẽ đoán | 2–8 | Một người vẽ, cả phòng đoán qua khung chat |
| Tiến lên | 2–4 | Tiến lên miền Nam, có chặt heo bằng tứ quý và đôi thông |
| Cá ngựa | 2–4 | Đổ 1 hoặc 6 để ra quân, đổ 6 được thêm lượt |
| Giành đất | 2–6 | Đặt ô trên bàn lục giác, vây ô đối thủ để đổi màu |
| Cờ tỷ phú | 2–6 | Bàn địa danh Việt Nam, mua đất, xây nhà, thu tiền thuê |
| Ma sói | 5–8 | Sói, tiên tri, bảo vệ, dân làng; server làm quản trò |
| Bầu cua | 2–8 | Đặt cược rồi lắc ba xúc xắc |
| Nối từ | 2–8 | Nối từ ghép hai tiếng qua khung chat |

## Chạy

```bash
npm install
npm run dev      # server ở :3000, giao diện ở :5173
npm test
npm run build && npm start   # một cổng duy nhất, mặc định :3000 (đổi bằng PORT)
```

## Cấu trúc

- `shared/protocol.ts`: tin nhắn giữa client và server, và phần mỗi người chơi được thấy của từng trò.
- `server/rooms.ts`: phòng, người chơi, chat, chủ phòng, vào lại sau khi rớt mạng.
- `server/games/`: luật từng trò. Server giữ toàn bộ trạng thái, client chỉ gửi nước đi.
- `client/src/`: giao diện React, mỗi trò một file trong `games/`.

Thêm trò mới: viết một `Factory` trong `server/games/`, đăng ký ở `server/games/index.ts`, thêm vào `GAMES` trong `shared/protocol.ts` và một component trong `client/src/games/`.

Danh sách từ của Nối từ lấy từ Wiktionary tiếng Việt (CC BY-SA 4.0), xem đầu file `server/games/noitu-words.ts`.
