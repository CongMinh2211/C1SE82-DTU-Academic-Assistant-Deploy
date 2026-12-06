# Kiểm tra Agent và truy xuất bằng chứng

Ngày 06/12/2026. Bản đối chiếu `91460bf` đang chạy trên Railway. Thực hiện trong checkout riêng để giữ các thay đổi OTP và email chưa commit.

## Thay đổi

Planner Mastra có thể gọi tối đa hai công cụ truy xuất cho câu hỏi học vụ nhiều yêu cầu hoặc câu hỏi tiếp cần kiểm tra ngữ cảnh. Kết quả tìm tài liệu được giữ trong lượt xử lý để bước tổng hợp có thể dùng lại khi truy vấn trùng. Trước khi dùng lại, backend kiểm tra phiên bản đang công bố, ngày hiệu lực, phạm vi, tiêu đề, URL và phiên bản. Truy vấn khác tiếp tục dùng tìm kiếm thông thường.

Sửa bộ đọc bộ đánh giá để nhận file có dòng trống chứa khoảng trắng và ký tự xuống dòng CRLF. Cập nhật fixture kiểm chứng để phù hợp schema về các điều kiện cần đáp ứng.

## Đo thực tế

Chạy model SaveGate gpt-4.1-mini với Điều 21 trang 19–20 của kho tài liệu DTU. Một lượt HTTP trực tiếp trả kết quả sau 6.008 ms. Một lượt Mastra cùng nội dung trả sau 233 ms, hai đầu ra giống hệt nhau. Cổng có thể đã dùng cache, nên hai con số không thể dùng kết luận về chênh lệch hiệu năng. Cần đánh giá độc lập cả nội dung và phạm vi thực tế của quy chế.

Chạy bộ holdout trên snapshot local gồm 3 kịch bản, 7 lượt, có model thật và tra cứu local chế độ từ khóa. Trước và sau đều đạt 6/7 lượt theo bộ kiểm tra tự động. Câu Điều 21 còn thiếu bản tổng hợp đã kiểm chứng do SaveGate lỗi và Xkiro timeout. Trước sửa mất 12.372 ms, sau sửa 9.487 ms. Mỗi cấu hình chỉ chạy một lần, có chạy đồng thời và cổng có thể cache. Chưa đủ dữ liệu để kết luận tốc độ hoặc chất lượng đã cải thiện.

Lượt soạn và sửa thư sau thay đổi có hai lần gọi model mỗi lượt, lần lượt 896 ms và 232 ms trong phép chạy này. Chưa xác minh được tool tìm tài liệu được model thật chọn trong các kịch bản trên. Tool calling được kiểm tra qua fixture giao thức và việc dùng lại dữ liệu đã kiểm tra bằng test khi nguồn được xuất bản và bị gỡ.

Đã chạy 47 kiểm thử Agent, hội thoại và kiểm chứng, cùng 9 câu test đã xác minh. TypeScript đạt. Những kết quả này chưa chứng minh tỷ lệ hiểu ý định, khả năng suy luận và độ chính xác nguồn trên toàn bộ tập đánh giá.
