# Kiểm tra bước kiểm chứng và provider

Ngày 06/12/2026, trên mã `befa140`, chưa triển khai.

- Nhánh tìm tài liệu nội bộ giới hạn cả soạn và kiểm chứng trong 10 giây, nhưng bước soạn được phép dùng hết thời gian đó. Đã nâng giới hạn nhánh lên tối đa 18 giây và dành tối đa 5 giây (không quá một nửa thời gian còn lại) cho bước kiểm chứng. Giới hạn của yêu cầu cha vẫn áp dụng. Khi hết thời gian không bỏ qua kiểm chứng để xuất bản nháp.
- Trước sửa, 10/10 kiểm thử liên quan đạt; sau sửa 11/11 đạt, gồm kiểm tra ngân sách, sửa bản nháp và kiểm chứng độc lập, nguồn dự phòng, lỗi provider và failover giả lập. `npx tsc --noEmit --pretty false` đạt. Đây không phải kiểm thử chất lượng suy luận thực tế.
- Máy làm việc không có khóa OpenAI, Gemini, SaveGate hay Xkiro trong môi trường và không có `.env.local`. Chưa đo trực tiếp provider, Mastra hay toàn pipeline với model thật; chưa có P50/P95, chi phí hoặc so sánh chất lượng trước/sau cho thay đổi này. Không suy ra rằng chỉ thay timeout sẽ sửa được khả năng suy luận.
- Rủi ro: giới hạn nhánh tăng có thể kéo dài thời gian phản hồi; dự trữ thời gian có thể khiến bước soạn chậm bị ngắt sớm. Cần benchmark A/B trên cùng dữ liệu và model thực khi có cấu hình, sau đó mới quyết định ngân sách và các thay đổi agent/memory tiếp theo. Chưa kiểm tra migration 007 hoặc Railway.

## Kiểm tra provider ngày 06/12

- Trên Railway, câu hỏi Điều 21 vẫn trả đoạn nguồn thay cho lời tổng hợp. Log cho thấy SaveGate `gpt-4.1-mini` timeout khoảng 3,7 giây; Xkiro dự phòng cũng timeout. Truy vấn nội bộ tìm được Điều 21.
- Đã sửa cục bộ để không cắt cứng SaveGate ở 3,5 giây khi có provider dự phòng và cấp tối đa 80% thời gian của một bước cho provider thử trước. Các giới hạn thời gian cha và kiểm chứng vẫn có hiệu lực. Các giới hạn mới có thể kéo dài thời gian chờ provider dự phòng.
- 11/11 kiểm thử liên quan và TypeScript đạt. Một lượt thử `groundAnswer` cục bộ với SaveGate `gpt-4.1-mini` và dữ kiện giả định trả lời có nguồn, kiểm chứng thành công trong 4,6 giây. Đây không phải benchmark độ ổn định hoặc nghiệm thu trên Railway.
- Sau đó cấu hình Railway đổi sang `gpt-4.1-mini` và mã sửa timeout được triển khai ở `1726cde`. Câu hỏi Điều 21 trả lời có nguồn, nhưng còn tóm tắt chung hai điều kiện mà không nêu đủ chi tiết.

## Đối chiếu kiểm chứng điều kiện

Trên `1726cde`, bản nháp giả định chỉ nói “một trong hai điều kiện” nhưng bỏ cả ngưỡng và nội dung hai điều kiện đã được model kiểm chứng đánh dấu đầy đủ. Khi yêu cầu verifier liệt kê từng điều kiện có liên quan, cùng bản nháp bị từ chối; bước viết lại tiếp tục timeout nên hệ thống chỉ hiển thị nguồn và báo chưa kiểm chứng. Đây là một phép thử với bản nháp giả lập và verifier thật, không chứng minh mọi thiếu sót đều được phát hiện hoặc bước sửa đã ổn định.

Ba câu hỏi giả định độc lập về lựa chọn điều kiện, mức phí và ngoại lệ quy trình được `gpt-4.1-mini` trả lời có nguồn ở cả trước và sau. Thời gian lần lượt trước sửa là 9,4; 10,5; 7,8 giây và sau sửa là 6,0; 2,6; 5,4 giây. Mỗi trường hợp chỉ chạy một lần, gateway có thể cache, không dùng các số này để kết luận hiệu năng hoặc chất lượng tổng thể. Kiểm thử kỹ thuật xác nhận bản nháp bị đánh dấu thiếu điều kiện không được chấp nhận, và mọi bản sửa vẫn phải được kiểm chứng lại.
