# Kiểm thử AI Agent học vụ DTU ngày 06/12/2026

## Hội thoại trên trình duyệt

Cột Railway là thời gian máy chủ của bản đang triển khai. Hai cột local đo bản build đã sửa từ trang hỏi đáp qua backend và CSDL tạm có hai bảng thi thật. Thời gian trình duyệt bao gồm thao tác gửi và đợi nội dung xuất hiện. Lượt đầu có thời gian khởi động lần đầu của giao diện và backend.

| Câu hỏi | Railway hiện tại | Máy chủ local | Trình duyệt local | Kết quả |
| --- | ---: | ---: | ---: | --- |
| tôi muốn tra lịch thi | 33.860 s | 1.295 s | 5.023 s | Hỏi loại kỳ thi và gợi ý cung cấp mã học phần. |
| CMU-SE 403 QIS | 30.028 s | 0.086 s | 0.601 s | Đúng khối QIS, 15h30 ngày 22/12/2026, 254 Nguyễn Văn Linh, hàng 548. Bảng có nhiều phòng. |
| môn đó học về gì vậy | 33.622 s | 0.010 s | 0.402 s | Giữ CMU-SE 403, chuyển sang mô tả môn và tiên quyết. |
| lập kế hoạch ôn thi môn đó trong 3 ngày đi | 9.392 s | 0.006 s | 0.441 s | Lịch 3 ngày về vai trò kiến trúc, thiết kế và đánh giá, kèm bài tập gợi ý. |
| nguồn đâu | 26.068 s | 0.011 s | 0.508 s | Mở lại nguồn mô tả học phần vừa dùng. |
| CMU-SE 214 gồm các nội dung gì? | 31.513 s | 0.009 s | 0.432 s | Đổi sang Requirements Engineering và dẫn đúng mục. |
| Cho em lịch ôn môn đó 2 ngày | 29.779 s | 0.009 s | 0.476 s | Hiểu câu rút gọn và lập lịch 2 ngày cho CMU-SE 214. |
| đổi thành 4 ngày, mỗi ngày 45 phút | — | 0.006 s | 0.787 s | Sửa đúng số ngày và thời lượng, giữ CMU-SE 214. |
| Học phí xem ở đâu? | 34.355 s | 0.020 s | 0.554 s | Đổi chủ đề sang học phí, dẫn myDTU. |
| CMU-SE 303 có nội dung gì? | — | 0.005 s | 0.556 s | Chọn mục Software Testing của DTU. |
| năm 2032 bảo vệ đồ án vào hôm nào? | — | 0.204 s | 0.615 s | Với tìm web tắt, báo rõ kho đã tra thiếu lịch năm đó. |

Bản Railway trả lỗi dịch vụ hoặc thiếu nguồn trong cả tám lượt đã thử. Trên bản sửa, cả 11 lượt đạt nội dung mong đợi của ca thử. Câu ngắn về lịch ôn được tái hiện lỗi trên trình duyệt và đã kiểm tra lại sau khi sửa.

[Lịch thi chính thức tuần 19–20 của DTU](https://khaothi.duytan.edu.vn/Home/ArticleDetail/vn/148/3682/lich-thi-kthp-hk-i-20262027-tuan-1920-chinh-thuc) · [Mô tả các học phần Kỹ thuật Phần mềm DTU](https://is.duytan.edu.vn/en/programs/software-engineering/course-description-bachelor-degree-in-software-engineering/software-engineering-courses-core-description-s5x) · [Cổng myDTU](https://mydtu.duytan.edu.vn/)

## Trace với cấu hình model thực

- Trước khi giới hạn nguồn theo năm của sự kiện, câu hỏi về lịch bảo vệ năm 2035 mất 20,27 giây. Tìm tài liệu nội bộ mất khoảng 73 ms. Bản nháp từ Xkiro về sau khoảng 7,10 giây rồi cả hai cổng đều hết hạn ở bước xác minh phần giải thích thiếu nguồn.
- Sau sửa, cùng câu hỏi đi đến kết quả thiếu lịch đúng năm trong 180 ms ở môi trường local dùng dữ liệu thử nghiệm thật. Nguồn của đợt khác không được dùng để suy ngày.
- Mẫu holdout 4 kịch bản, 9 lượt đạt, gồm đổi khóa khi hỏi học phí, tra lại trích dẫn, thiếu lịch đúng năm, và soạn email rồi rút gọn cho Zalo. Hai lượt viết tự do vẫn gặp lỗi từ dịch vụ model và dùng nội dung dự phòng sau 10,72 giây và 7,85 giây. Chưa có số liệu chi phí cho các lượt lỗi.
- Build và typecheck đạt. Bộ hồi quy tổng thể ở lần chạy trước bước sửa cuối đạt 356 bài, bỏ qua một bài. Bộ test:chat:verified đạt 9/9. Bộ kiểm thử Agent và hội thoại chạy lại sau lần sửa cuối đạt 37/37.

Chưa đưa bản sửa lên Railway. Các số đo local kiểm tra chức năng qua một lần chạy và không dự báo thời gian đáp ứng dưới tải production.
