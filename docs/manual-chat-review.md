# Kiểm thử hội thoại thủ công — 07/12/2026

Hỏi từng câu trực tiếp qua giao diện, đọc câu trả lời và đoạn trích; không dùng bộ chấm tự động cho các kết quả dưới đây. Thời gian là thời gian máy chủ hiển thị trên giao diện.

## Railway — bản 51825fe

Hội thoại: https://dtu-academic-assistant.up.railway.app/sinh-vien/hoi-dap?c=d5c03514-7c7e-4d9e-bf39-0b6bf2b630ec

| Lượt | Câu hỏi / hành động | Thời gian | Quan sát thủ công |
|---|---|---:|---|
| 1 | Năm 3 muốn học thêm ngành, hỏi điều kiện | 21,59 s | Chưa trả lời được; gợi ý Quy định 3197 trang 8, phần hiển thị chủ yếu về lớp học và tổ chức giảng dạy, không chứng minh điều kiện học thêm ngành. |
| 2 | Bổ sung ngành Hệ thống thông tin quản lý và muốn học Marketing | 17,21 s | Chưa trả lời được; trích trang 9 về thời gian đào tạo, không giải quyết các điều kiện đăng ký. |
| 3 | Nhờ soạn email hỏi thầy về ngành đó | 13,79 s | Thư giữ được năm 3 và hai ngành; nêu câu hỏi về điều kiện, thủ tục. |
| 4 | Rút gọn để gửi Zalo | 6,58 s | Báo dịch vụ AI gián đoạn, không tạo tin nhắn. |

## Bản thử cục bộ — thay đổi chưa triển khai

Frontend và backend chạy cục bộ với model thật qua SaveGate. Kho là bản sao chỉ có 8 tài liệu được xuất bản và không tương đương kho Railway, vì vậy không so trực tiếp chất lượng truy xuất hay thời gian giữa hai môi trường.

| Lượt | Câu hỏi / hành động | Thời gian | Quan sát thủ công |
|---|---|---:|---|
| 1 | Cùng câu hỏi năm 3 | 14,78 s | Chưa trả lời; trích lời mở đầu của thông báo đăng ký học phần, không liên quan. |
| 2 | Bổ sung hai ngành | 20,03 s | Bản nháp không qua kiểm chứng; không có đáp án. |
| 3 | Soạn email hỏi thầy | 8,27 s | Thư giữ năm 3 và hai ngành, hỏi điều kiện và thủ tục. |
| 4 | Rút gọn gửi Zalo | 11,35 s | Có tin nhắn ngắn, giữ năm 3 và hai ngành. Đây chỉ là một lần thành công, chưa chứng minh ổn định. |

Sau đó thử lại câu đầu hai lần: bộ lọc từ khóa vẫn gợi ý đoạn về chứng chỉ tốt nghiệp (9,33 s). Sau khi ngừng hiển thị đoạn dự phòng chưa được kiểm chứng với câu hỏi rộng, lượt tiếp theo trả "chưa có đủ căn cứ" sau 6,49 s và không gắn nguồn lạc đề. Thay đổi cuối về cách diễn đạt thông báo được thực hiện sau lần thử đó. Cách này hạn chế trích dẫn sai nhưng chưa tìm được đúng tài liệu hoặc trả lời nội dung; cần kiểm tra thêm bằng kho đầy đủ.

Không triển khai thay đổi vì chưa đạt yêu cầu trả lời đúng nguồn trên dữ liệu và điều kiện tương đương production.

## Thử lại sau khi sửa truy xuất điều khoản

Hỏi thủ công trên Chrome với kho thử cục bộ và SaveGate. Văn bản công khai [Quy định 3197 của DTU, trang 16](https://files01.duytan.edu.vn/svruploads/kdientu-duytan/639133598114130843-5b942d2f-7c25-4eee-8a99-881612956e7aquidinhso3197vedaotaotinchitaidtu.pdf#page=16) có Điều 20 về học cùng lúc hai chương trình. Kho thử có một văn bản khác với Điều 21, trang 19–20. Hai điều khoản không thể dùng thay thế cho nhau khi chưa xác định phạm vi theo khóa.

| Lượt hỏi | Thời gian máy chủ | Kết quả quan sát |
|---|---:|---|
| Năm 3 muốn học thêm một ngành, hỏi các điều kiện | 14,70 s | Dịch vụ AI lỗi. Mở được Điều 21, trang 19–20, nguyên văn có cả hai phương án và ghi chú phạm vi khóa tuyển sinh 2026. Chưa xác nhận điều kiện riêng của sinh viên. |
| Bổ sung K29, Hệ thống thông tin quản lý và Marketing | 16,92 s | Dịch vụ AI lỗi. Không có câu trả lời hoặc trích dẫn mới cho K29. |

Đợt này kiểm chứng được việc mở đúng đoạn gốc ở lượt đầu khi model lỗi. Chưa đạt yêu cầu trả lời học vụ theo khóa và chưa triển khai.

## Đối chiếu Quyết định 300 cho K29

Mở trực tiếp [PDF Quyết định 300 đã ký ngày 06/11/2024](https://files01.duytan.edu.vn/svruploads/set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf#page=18). Điều 1 ở trang 2 xác định phạm vi từ khóa tuyển sinh 2021 cho đại học chính quy theo tín chỉ. Điều 18 ở trang 18–19 cung cấp điều kiện và thủ tục. [Thông báo nhập học DTU](https://duytan.edu.vn/tuyen-sinh/Page/EnrollArticleViewDetail.aspx?id=927) xác nhận K29 là khóa tuyển sinh 2023.

| Lượt hỏi trên bản cục bộ | Thời gian máy chủ | Đối chiếu thủ công |
|---|---:|---|
| Em học K29 Hệ thống thông tin quản lý, muốn học đồng thời ngành Marketing. Điều kiện nào áp dụng cho khóa em? | 1,166 s | Có nguồn, đúng ba nhóm điều kiện, gồm ngưỡng 2,68/4 và tỷ lệ tín chỉ chưa đạt dưới 10%. Mở được chi tiết trích dẫn, phạm vi và liên kết tới trang 18 của PDF. Chưa xác nhận Marketing đang nhận hồ sơ hoặc sinh viên đủ mọi điều kiện cá nhân. |
| nguồn đâu | 0,017 s | Trả lại đúng bốn trích dẫn của câu trước trong cùng hội thoại. |
| vậy 2,60 thì đăng ký được chưa | 18,143 s | Dịch vụ AI lỗi. Kết quả dự phòng trỏ lại Điều 21 từ kho thử, trong khi ngữ cảnh cần Điều 18 cho K29. Lượt này chưa đạt. |

Thời gian trước/sau cho cùng câu K29 trên kho thử cục bộ là 16,917 s và 1,166 s. TypeScript, git diff --check và kiểm tra hồi quy test:chat:verified đều qua. Chưa triển khai lên Railway.

## Thử dùng lại bằng chứng ở câu hỏi tiếp

Sau khi bổ sung đường đưa đoạn trích đã dẫn vào bằng chứng cho câu hỏi tiếp được planner xác định cùng chủ đề, hỏi trên giao diện cục bộ bằng model SaveGate thật: “Nếu điểm tích lũy của em là 2,60 thì có đủ điều kiện không?”. Kết quả là dịch vụ AI tạm lỗi sau 21,134 giây. Trace ghi planner 4,605 giây, truy xuất tài liệu khoảng 0,57 giây, gọi model soạn câu trả lời thất bại sau 10,512 giây và tìm web thất bại sau 2,947 giây. Không có câu trả lời để kiểm tra lập luận hoặc nguồn, nên chưa xác nhận cải tiến hoạt động thực tế. Kho thử chỉ gồm 8 tài liệu. TypeScript và test:chat:verified qua. Thay đổi chưa triển khai.

## Thử Gemini và câu hỏi tiếp có nguồn

Ngày 07/12/2026, thử thủ công qua giao diện cục bộ, dùng Gemini 2.5 Flash thật và kho sao chép 8 tài liệu. Chuyển lượt tiếp sau câu trả lời có nguồn sang truy xuất và kiểm chứng khi planner chọn hỗ trợ nhưng người dùng không yêu cầu viết văn bản. Các đoạn trích của lượt trước được đưa vào bằng chứng khi planner xác định cùng chủ đề.

| Lượt | Thời gian máy chủ | Kết quả |
|---|---:|---|
| K29 HTTTQL muốn học đồng thời Marketing, hỏi điều kiện | 1,962 s | Có ba nhóm điều kiện và bốn nguồn. Đây là câu trả lời đã được kiểm duyệt, không phải kiểm thử khả năng truy xuất tổng quát. |
| em 2,6 thì sao | 4,728 s | Gemini nối đúng K29, nói chưa đạt ngưỡng điểm 2,68 và dẫn Quyết định 300 trang 18 và phạm vi trang 2. |
| còn nếu em được 2,8 thì sao | 6,865 s | Gemini xác định đạt điều kiện về điểm, dẫn hai trang trên. Chưa kết luận đủ mọi điều kiện. |
| Đổi chủ đề nhé, làm sao đăng ký học phần trên myDTU? | 4,873 s | Đổi đúng chủ đề và có nguồn, nhưng nội dung thiên về lưu ý và thiếu các bước thực hiện. Chưa đạt về độ đầy đủ. |

Trong hội thoại cũ với nhiều lượt lỗi, một lượt Gemini trả lời theo quy chế khóa 2026 cho bối cảnh K29. Tình huống này cần kiểm tra và sửa tiếp trước triển khai. TypeScript, 26 bài kiểm tra agent/routing/provider và test:chat:verified qua. Suite answer-repair còn 2 lỗi kỳ vọng nguồn dự phòng với fixture, chưa được sửa. Chưa push và chưa triển khai thay đổi source. Biến Gemini trên Railway đã được lưu trước đó với tùy chọn bỏ qua triển khai, và có thể áp dụng ở lần triển khai tiếp theo.

## Thử lại phạm vi và quy trình myDTU

Đã bổ sung kiểm tra phạm vi khóa dựa trên năm tuyển sinh có trong trích dẫn trước, và đưa thông tin câu trả lời có nguồn trước đó vào bộ nhớ của planner. Với câu hỏi quy trình, kiểm chứng yêu cầu các bước thao tác hoặc nhận diện thiếu bước.

Kiểm thử thủ công Gemini 2.5 Flash tại kho cục bộ ngày 07/12/2026:
- Hội thoại dài từng áp dụng nhầm quy chế khóa 2026 cho K29, hỏi lại điều kiện 2,6: 19,359 s, bản nháp không vượt kiểm chứng, chưa trả lời.
- Đổi chủ đề hỏi cách đăng ký học phần myDTU: 13,259 s, bản nháp không vượt kiểm chứng, chưa hướng dẫn được thao tác. Google trả HTTP 429 ở lần gọi sửa bản nháp.
- PDF myDTU 2021 đã được tải vào kho thử nhưng lập chỉ mục lỗi vì worker thiếu Tesseract và dữ liệu vie+eng. Chưa xuất bản tài liệu này.

TypeScript và 39 kiểm tra liên quan chạy qua. Hai kiểm tra nguồn dự phòng được cập nhật để xác nhận hệ thống không gắn đoạn chưa được xác định liên quan. Kết quả trên chưa đạt yêu cầu chất lượng thực tế. Chưa triển khai source lên Railway.

## Thử GPT-5.4 qua SaveGate

Kiểm thử ngày 07/12/2026 trên giao diện cục bộ, cùng kho thử 8 tài liệu và source đang chỉnh sửa. Backend chỉ cấu hình SaveGate model gpt-5.4, không bật Gemini hoặc xKiro dự phòng.

- Câu đầu về học đồng thời K29: 1,044 s, câu trả lời đã kiểm duyệt, trace xác nhận không gọi model.
- Câu tiếp “em 2,6 thì sao”: 6,990 s, báo dịch vụ AI gián đoạn. Lượt planner GPT-5.4 timeout sau 6,883 s, chưa có câu trả lời hoặc trích dẫn mới.
- Đổi chủ đề hỏi đăng ký học phần trên myDTU: 6,660 s, cũng báo dịch vụ AI gián đoạn, planner timeout sau 6,545 s.
- Gửi riêng phép tính đơn giản trực tiếp đến SaveGate GPT-5.4 với giới hạn 35 s: HTTP 429 sau 15,84 s. Gửi phép tính qua xKiro với model gpt-5.4: HTTP 404 sau 1,36 s. Cần kiểm tra quyền truy cập hoặc giới hạn của từng cổng. Không thể đánh giá chất lượng lập luận hoặc so sánh chính xác tốc độ với Gemini từ hai lượt lỗi.
