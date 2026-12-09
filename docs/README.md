# SmartRide — Tài liệu Kiến trúc & 5 Luồng Nghiệp vụ Cốt lõi

Thư mục này lưu trữ toàn bộ 5 tài liệu phân tích kiến trúc, thuật toán và tổng hợp kiểm chứng kỹ thuật cho hệ thống SmartRide:

| STT | Tài liệu | Nội dung chính |
| :---: | :--- | :--- |
| 01 | [artifact_01_luong_dang_chuyen.md](./artifact_01_luong_dang_chuyen.md) | Luồng Đăng chuyến Tài xế (VietMap Route, Mapbox Isochrone, Backward Scheduling `T_0 - 24h`, BullMQ Freeze) |
| 02 | [artifact_02_tim_chuyen_va_thuat_toan_toi_uu.md](./artifact_02_tim_chuyen_va_thuat_toan_toi_uu.md) | Luồng Tìm chuyến Phễu 4 tầng (SQL → PostGIS `en_route_geom` 20 km → Matrix → What-If Held-Karp & Chấm điểm 7 tiêu chí, Trạm xăng dọc tuyến) |
| 03 | [artifact_03_luong_dat_ve_va_vi_du_3_khach.md](./artifact_03_luong_dat_ve_va_vi_du_3_khach.md) | Luồng Đặt vé AUTO_ACCEPT, Distributed Lock, Dynamic Re-optimization 3 pha, PayOS VietQR, Hủy vé & Ví dụ 3 hành khách |
| 04 | [artifact_04_man_hinh_di_chuyen_driver.md](./artifact_04_man_hinh_di_chuyen_driver.md) | Màn hình Di chuyển Tài xế (Single Active Leg, tách Real GPS vs Simulator, Popup Lộ trình, No-Show Cascade, Quyết toán trừ 10% phí nền tảng, Báo trễ & SOS) |
| 05 | [artifact_05_man_hinh_theo_doi_hanh_khach.md](./artifact_05_man_hinh_theo_doi_hanh_khach.md) | Màn hình Theo dõi Chuyến đi Hành khách (Live Tracking 2 giai đoạn Đón → Trả, Stepper 5 nấc, WebSocket ETA đồng bộ, Chỉ đường ra Trạm xăng dọc tuyến) |
