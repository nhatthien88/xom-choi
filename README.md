# Xóm Chơi

Web chơi game nhiều người theo phòng: tạo phòng, gửi mã hoặc link cho bạn bè, vừa chơi vừa chat. Không cần tài khoản.

## Trò chơi

| Trò | Số người | Ghi chú |
| --- | --- | --- |
| Vẽ đoán | 2–8 | Một người vẽ, cả phòng đoán qua khung chat |
| Tiến lên | 2–4 | Tiến lên miền Nam, có chặt heo bằng tứ quý và đôi thông |
| Cá ngựa | 2–4 | Đổ 1 hoặc 6 để ra quân, đổ 6 được thêm lượt |
| Cờ tỷ phú | 2–6 | Bàn địa danh Việt Nam, mua đất, xây nhà, thu tiền thuê |
| Ma sói | 5–8 | Sói, tiên tri, bảo vệ, dân làng; server làm quản trò |
| Bầu cua | 2–8 | Đặt cược rồi lắc ba xúc xắc |
| Nối từ | 2–8 | Nối từ ghép hai tiếng qua khung chat |

Giành đất, Vẽ chung, Nuôi thú chung và Đua thú vẫn nằm trong code và có test, nhưng đang ẩn (`hidden: true` trong `shared/protocol.ts`): không hiện trên giao diện và server không cho chọn.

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

## Deploy lên VPS

Hướng dẫn cho VPS Ubuntu 22.04/24.04 (1 CPU, 1 GB RAM là đủ), có tên miền trỏ bản ghi A về IP của VPS. Thay `choi.example.com` bằng tên miền của bạn. Server là một tiến trình Node duy nhất, vừa phục vụ giao diện vừa giữ WebSocket ở `/ws`; Caddy đứng trước để lo HTTPS.

1. Cài Node 22, git và Caddy:

   ```bash
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
   sudo apt install -y nodejs git
   ```

   Ubuntu 22.04 chưa có gói `caddy` trong kho mặc định, nên thêm kho chính thức của Caddy rồi mới cài (trên 24.04 làm vậy cũng được bản mới hơn):

   ```bash
   sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
   sudo apt update && sudo apt install -y caddy
   ```

2. Tạo người dùng riêng, tải code và build:

   ```bash
   sudo useradd -r -m -d /opt/xom-choi -s /usr/sbin/nologin xomchoi
   sudo -u xomchoi git clone https://github.com/nhatthien88/xom-choi.git /opt/xom-choi/app
   cd /opt/xom-choi/app
   sudo -u xomchoi npm ci
   sudo -u xomchoi npm run build
   ```

3. Tạo dịch vụ `/etc/systemd/system/xom-choi.service` để server tự chạy và tự bật lại:

   ```ini
   [Unit]
   Description=Xom Choi
   After=network.target

   [Service]
   User=xomchoi
   WorkingDirectory=/opt/xom-choi/app
   Environment=PORT=3000 HOST=127.0.0.1 TRUST_PROXY=1
   ExecStart=/usr/bin/npm start
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now xom-choi
   ```

4. Ghi `/etc/caddy/Caddyfile` rồi nạp lại. Caddy tự xin chứng chỉ HTTPS và chuyển tiếp cả WebSocket:

   ```
   choi.example.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

   ```bash
   sudo systemctl reload caddy
   ```

5. Mở tường lửa cho SSH và web:

   ```bash
   sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
   ```

Cập nhật bản mới:

```bash
cd /opt/xom-choi/app && sudo -u xomchoi git pull && sudo -u xomchoi npm ci && sudo -u xomchoi npm run build && sudo systemctl restart xom-choi
```

Xem log: `journalctl -u xom-choi -f`.

Lưu ý:
- `HOST=127.0.0.1` để chỉ Caddy vào được cổng 3000. `TRUST_PROXY=1` để giới hạn tạo phòng/dò mã tính theo IP thật của khách; chỉ bật khi có proxy đứng trước, nếu không khách tự khai IP giả được.
- Phòng chơi nằm trong bộ nhớ: khởi động lại dịch vụ là mất các phòng đang chơi, nên cập nhật lúc vắng người.
- Chỉ chạy một tiến trình (không dùng chế độ cluster của PM2), vì các phòng không chia sẻ giữa các tiến trình.
- Không có tên miền thì bỏ bước 4, đặt `HOST=0.0.0.0`, bỏ `TRUST_PROXY`, mở cổng 3000 và vào bằng `http://IP:3000`. Chạy được nhưng không có HTTPS.
