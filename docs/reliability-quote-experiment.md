# Thử nghiệm kiểm chứng đoạn trích — 07/12/2026

Thử nghiệm cục bộ trên bản sao kho DTU, không triển khai production. Thay đổi yêu cầu mỗi nhận định có đoạn trích nguyên văn trong phần bằng chứng mà model thực sự nhìn thấy, rồi gửi đoạn trích đó cho bước kiểm chứng cùng ngữ cảnh để kiểm tra điều kiện và ngoại lệ. Văn bản do model sinh không được xem là đúng chỉ vì trích nguyên văn: vẫn cần kiểm tra nội dung nhận định theo nguồn.

## So sánh trước và sau

Dùng GPT-4.1-mini qua SaveGate và cùng ba kịch bản holdout (7 lượt). Trước thay đổi: 3/7 lượt vượt kiểm tra tự động, một kịch bản hoàn thành; sau thay đổi: 2/7 lượt, không kịch bản nào hoàn thành. Đây là kiểm tra sơ bộ theo tiêu chí trong bộ test, không phải điểm chính xác do con người chấm. Bộ dữ liệu cục bộ thiếu lịch thi của kịch bản lịch thi, ảnh hưởng ba lượt ở cả hai lần.

Câu về học hai chương trình: trước thay đổi có câu trả lời sau 14,71 giây; sau thay đổi có đoạn nguồn nhưng chưa tạo được câu trả lời hoàn chỉnh sau 10,54 giây. Thử lại cho thấy hai claim có `missing_or_invalid_quote`; lần sửa tiếp theo bị lỗi provider. Không được suy ra câu trả lời trước thay đổi là chính xác chỉ vì kiểm tra tự động chấp nhận.

Hai lần kiểm thử nhỏ và tình trạng cache/provider không cho phép kết luận về tốc độ hay tỷ lệ lỗi tổng quát. Kết quả chi tiết nằm trong `test-results/reliability-quote-before.json`, `test-results/reliability-quote-after.json` và `test-results/reliability-diagnostics.json` ở máy thử; các file có thể chứa câu hỏi và trích đoạn tài liệu nên không tự động commit hoặc công bố.

## Quyết định

**Chưa triển khai.** Mã thử nghiệm giữ tiêu chuẩn kiểm chứng và ghi rõ lỗi đoạn trích vào báo cáo đánh giá. Cần cải thiện cách model chọn đoạn nguyên văn và thử lại nhiều model, tài liệu và hội thoại trước khi cân nhắc bật cơ chế này. Không chỉ nới điều kiện kiểm tra để làm tăng số lượt đạt. Cần đồng thời kiểm tra nội dung từng đoạn trích có thật sự chứng minh claim, đúng phiên bản và phạm vi áp dụng.

## Thử tiếp: khôi phục phần model lược bỏ

Model dùng dấu ba chấm trong hai đoạn trích, có thể bỏ mất điều kiện ở giữa. Bản thử tiếp chỉ khôi phục bằng cách tìm lần lượt các phần nguyên văn trong cửa sổ nguồn và lấy toàn bộ đoạn liên tục ở giữa; với dấu lược ở cuối, phần còn lại của đoạn văn cũng được giữ. Đoạn không tìm thấy, sai thứ tự hoặc quá dài vẫn bị từ chối. Sau đó vẫn kiểm chứng nội dung và phạm vi qua model; chuỗi khớp nguyên văn không tự chứng minh nhận định đúng.

Trên một lượt hỏi học hai chương trình, hệ thống trở lại trạng thái có câu trả lời sau 9,77 giây; đoạn trích khôi phục giữ điều kiện đầu vào cuối phương án thứ hai. Kiểm tra tự động cho lượt đó đạt nhưng cần người đối chiếu với văn bản và thời hạn áp dụng.

Thử thêm bốn kịch bản holdout gồm 6 lượt: 5/6 lượt vượt kiểm tra tự động, còn lỗi mẫu email chung khi model hết thời gian; một bước provider timeout. Lượt hỏi học hai chương trình lần hai rất nhanh (0,67 giây), có khả năng do cache provider, không đại diện độ trễ thực tế. Bộ test còn nhỏ và chỉ một model nên vẫn chưa đủ điều kiện triển khai hay kết luận tổng quát.

## Thử tiếp: soạn và sửa thư khi provider lỗi

Mẫu dự phòng nay giữ yêu cầu nguyên văn và nói rõ thư chưa hoàn chỉnh; bộ đánh giá không tính mẫu đó là một câu soạn thư đạt yêu cầu. Không tự rút gọn mẫu chưa hoàn chỉnh thành tin nhắn. Đồng thời bổ sung kiểm tra ngăn bản sửa khẳng định thư đã được gửi/nộp khi người dùng chưa nói điều đó.

Thử lại hai lượt thật trên SaveGate: lượt đầu timeout sau 4,63 giây và chỉ có mẫu chưa hoàn chỉnh; lượt sửa timeout sau 12,08 giây và trả lỗi. Cả hai lượt chưa đạt. Bộ kiểm thử mô phỏng xác nhận chặn được trường hợp tự bịa đã gửi; kết quả thực tế chưa chứng minh model có thể tự sửa thành công khi provider hoạt động. Chưa triển khai production.
