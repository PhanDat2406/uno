# Game Bài UNO!™ Online 4 Người Chơi (Multiplayer Real-time)

Hệ thống cho phép **Bạn và 3 người bạn** cùng tham gia chơi bài UNO thời gian thực qua trình duyệt web trên điện thoại hoặc máy tính (cùng WiFi/mạng LAN hoặc qua Internet/Radmin/Hamachi/ngrok).

---

## 🎮 Cách vào chơi ngay bây giờ:

Máy chủ hiện đã được khởi chạy sẵn tại máy tính của bạn:

1. **Bạn (Chủ phòng):**
   - Mở trình duyệt trên máy của bạn và truy cập: **http://localhost:8080**
   - Nhập tên của bạn và bấm **"TẠO PHÒNG MỚI (4 NGƯỜI)"**.
   - Màn hình sẽ hiển thị **Mã phòng** gồm 4 chữ số (ví dụ: `8492`).

2. **3 Người bạn của bạn (Dùng điện thoại, laptop hoặc PC cùng mạng WiFi/LAN):**
   - Mở trình duyệt và truy cập vào địa chỉ IP máy của bạn: **http://192.168.6.105:8080**
   - Nhập tên của họ, điền **Mã phòng (4 số)** rồi bấm **"VÀO PHÒNG"**.

3. **Bắt đầu ván đấu:**
   - Khi các bạn đã vào đủ phòng chờ (từ 2 đến 4 người), chủ phòng chỉ cần bấm nút **"BẮT ĐẦU VÁN ĐẤU"**.

---

## ⚡ Các lần chơi tiếp theo:
Nếu bạn tắt máy tính hoặc muốn mở lại server sau này:
- Chỉ cần click đúp vào file [run_server.bat](file:///d:/mon_hoc_ky_5/uno/run_server.bat).
- Hoặc mở terminal gõ: `python server.py`.

---

## 🃏 Tính năng đầy đủ:
- **Đồng bộ thời gian thực**: Mọi thao tác đánh bài, rút bài, đổi chiều, cấm lượt (+2, +4, skip, reverse) được cập nhật ngay lập tức cho tất cả 4 người.
- **Nút UNO & Bắt phạt**: Nút hô UNO to màu vàng. Ai còn 1 lá mà quên hô, 3 người chơi còn lại có thể bấm nút **"BẮT UNO!"** để phạt người đó rút thêm 2 lá!
- **Bánh xe chọn màu 4 góc**: Khi đánh lá Wild/Wild Draw 4.
- **Biểu cảm tương tác**: Thả emoji phản ứng trực tiếp trong trận.
