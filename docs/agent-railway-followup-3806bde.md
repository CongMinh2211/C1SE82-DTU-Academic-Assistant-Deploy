# Kiểm thử hội thoại học hai chương trình trên Railway

Ngày 06/12/2026. Bản triển khai `3806bde`.

Một hội thoại thử với tài khoản quản trị đã đăng nhập được gửi qua API web, bật sử dụng tài liệu nội bộ. Thời gian gồm gửi yêu cầu đến nhận kết quả.

| Lượt | Kết quả | Thời gian |
|---|---|---:|
| Muốn học thêm một chương trình ở DTU | Chưa tổng hợp được, dẫn đoạn Quy chế đào tạo trình độ đại học trang 19 | 19,95 giây |
| Muốn học đồng thời, năm 3 ngành Hệ thống thông tin quản lý, muốn học Marketing | Báo dịch vụ AI gián đoạn, không gắn nguồn | 0,70 giây |
| Giải thích điều kiện quan trọng và cho nguồn | Báo dịch vụ AI gián đoạn, không gắn nguồn | 0,41 giây |

Trong bản trước đó, hai lượt sau từng dẫn nguồn thạc sĩ và điều kiện tốt nghiệp của Trường Du lịch. Không coi hai lượt trả lỗi trên là trả lời đạt yêu cầu. Chúng cho thấy thay đổi đã ngăn trường hợp dẫn nguồn sai khi planner thất bại.

Log backend của lượt đầu ghi nhận tìm nguồn nội bộ khoảng 0,2 giây cho các lần tìm và planner bị timeout ở cả hai gateway. Khi thử trực tiếp câu hỏi phép tính đơn giản với cấu hình model của Railway từ máy local, SaveGate gpt-4.1-mini trả HTTP 200 sau 5,29 giây; Xkiro hết thời gian ở 10 giây. Đây là một lần đo, không thể kết luận độ ổn định dài hạn.

Kiểm thử cục bộ sau sửa gồm 53 kiểm thử Agent, hội thoại, trích dẫn và nguồn đạt, 9 câu đã duyệt đạt và kiểm tra TypeScript đạt. Trường hợp provider không sẵn sàng và câu hỏi tiếp chung đã được bổ sung vào kiểm thử hồi quy.

Vẫn cần cải thiện khả năng tổng hợp có nguồn, hiểu ngữ cảnh khi provider gián đoạn và benchmark nhiều lượt với nguồn thật. Không có đủ dữ liệu để công bố tỷ lệ chính xác hoặc tốc độ của toàn hệ thống.
