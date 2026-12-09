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

## Railway — bản 97a90a0 (kiểm thử trực tiếp ngày 09/12/2026)

Triển khai commit `97a90a0` trên `dtu-backend` (`11cf33e5`) và frontend (`98ac84f8`). Tạo tài khoản sinh viên kiểm thử mới trên `/dang-ky` và chạy tuần tự qua giao diện web thật với cấu hình model thật của Railway (`gemini-2.5-flash` chính, dự phòng `savegate` `gpt-4.1-mini` và `xkiro` `qwen/qwen3.7-flash:free`).

Hội thoại 1: `https://dtu-academic-assistant.up.railway.app/sinh-vien/hoi-dap?c=b3f17369-5c3d-491b-b3cf-53ade9631c7c`

| Lượt | Câu hỏi | Thời gian UI | Log `chat_stage_timing` (`totalMs` / `reason`) | Quan sát thực tế & chặng lỗi |
|---|---|---:|---:|---|
| 1 | Em học K29 Hệ thống thông tin quản lý, muốn học đồng thời ngành Marketing. Điều kiện nào áp dụng cho khóa em? | 22,876 s | 22.891 ms · `provider_unavailable_sources_shown` | Trả thông báo chưa kiểm chứng được và đính kèm `Quy chế đào tạo trình độ đại học` (Phiên bản 3, Điều 21, trang 19–20). Kho Railway chưa có Quyết định 300/QĐ-ĐHDT và nguồn xác định K29 = khóa 2023. Planner timeout ở cả 3 cổng (`gemini` 5.720 ms, `savegate` 1.810 ms, `xkiro` 970 ms); `grounded_draft:gemini` chạy xong 7.073 ms (6.227 in / 103 out) nhưng `verify` timeout ở cả 3 cổng. |
| 2 | em 2,6 thì sao | 8,567 s | 8.581 ms · `provider_unavailable_context` | Báo dịch vụ AI đang gián đoạn, không đoán nguồn. Planner timeout ở cả 3 cổng (`gemini` 5.528 ms, `savegate` 1.935 ms, `xkiro` 1.039 ms). |
| 3 | còn nếu em được 2,8 thì sao | 10,127 s | 10.142 ms · `provider_unavailable_sources_shown` | `plan:gemini` thành công trong 910 ms (1.705 in / 134 out); tìm kiếm SQL ~405 ms; sau đó `grounded_draft:gemini` lỗi sau 1.888 ms, `savegate` timeout 6.575 ms, `xkiro` HTTP 521 (272 ms). Mở lại đoạn gốc Điều 21 từ kho hiện có. |
| 4 | nguồn đâu | 0,043 s | 63 ms · `prior_answer_sources` | Mở lại đúng trích dẫn của lượt trước (`Quy chế đào tạo trình độ đại học`, trang 19–20). |
| 5 | Đổi chủ đề nhé, làm sao đăng ký học phần trên myDTU? | 8,540 s | 8.559 ms · `mydtu_guide_page` | Đổi chủ đề thành công: planner timeout ở 3 cổng (8.515 ms) nhưng nhánh hướng dẫn đã đối chiếu (`Hướng dẫn sử dụng myDTU cho sinh viên - 2021`, Phiên bản 2, trang 24) trả đủ 3 bước thao tác và ghi rõ cảnh báo giao diện có thể đã thay đổi. |
| 6 | nhờ soạn email gửi thầy hỏi về việc học đồng thời ngành Marketing của em | 13,536 s | 13.560 ms · `study_email_template` | `study_draft:gemini` timeout 9.001 ms, `savegate` timeout 4.226 ms, `xkiro` HTTP 521 (260 ms). Trả mẫu thư chưa hoàn chỉnh có giữ nguyên câu hỏi người dùng (không bịa chi tiết). |
| 7 | rút gọn để gửi Zalo | 0,291 s | 306 ms · `provider_unavailable_dialogue` | `gemini` và `savegate` đang ở cửa sổ cooldown 45 s sau các lỗi liên tiếp ở lượt 6; thử nhanh `xkiro` trả HTTP 521 (270 ms) nên trả thông báo lỗi. |

Hội thoại 2 (mở hội thoại mới): `https://dtu-academic-assistant.up.railway.app/sinh-vien/hoi-dap?c=d806b2f9-b8a6-4aeb-8175-b74147fad7f3`

| Lượt | Câu hỏi | Thời gian UI | Log `chat_stage_timing` (`totalMs` / `reason`) | Quan sát thực tế & chặng lỗi |
|---|---|---:|---:|---|
| 8 | k29 rớt môn tự chọn thì có ảnh hưởng tốt nghiệp ko? | 0,043 s | 59 ms · `graduation_progress_rules` | Trả lời có căn cứ trong 59 ms (`Trả lời được một phần`), dẫn đúng 2 nguồn `Quy định 3197 về đào tạo theo tín chỉ – DTU` và giải thích rõ phần phụ thuộc môn bắt buộc/tự chọn, ngày chốt điểm và chuẩn đầu ra theo đợt. |

### Kết luận thực tế sau kiểm thử Railway (09/12/2026)

- **Đã xác nhận hoạt động tốt:** Truy xuất nguồn nội bộ nhanh (59–405 ms), `nguồn đâu` (0,043 s), đổi chủ đề sang hướng dẫn myDTU 2021 (có bước thực hiện + cảnh báo năm 2021 + trang 24), không bịa thông tin khi model lỗi (lượt 2 giữ im lặng an toàn, lượt 6 giữ nguyên câu hỏi trong mẫu chưa hoàn chỉnh), câu viết tắt/không dấu mới về rớt môn tự chọn K29 (0,043 s với 2 nguồn Quy định 3197), và kiểm chứng OCR cục bộ 52 trang myDTU 2021 + timeout guard `BE/ocr.ts`.
- **Hai nút thắt còn tồn tại trên production (chưa thể xem là đạt mục tiêu tổng thể):**
  1. **Model & cổng AI:** `gemini-2.5-flash` trên `GEMINI_API_KEY` hiện tại thường vượt ngưỡng 5,5–9 giây ở các bước `plan` / `verify` / `study_draft` (hoặc lỗi ở `grounded_draft` lượt 3), trong khi dự phòng `savegate` (`gpt-4.1-mini`) cũng timeout ở hầu hết lượt dài và `xkiro` (`qwen/qwen3.7-flash:free`) đang trả HTTP 521. Cần kiểm tra chuyển `GEMINI_MODEL` sang `gemini-2.5-flash-lite` (hoặc tắt thinking/nâng ngân sách step) và xoay khóa mới cho các provider.
  2. **Kho tài liệu Railway:** Tài liệu **Quyết định 300/QĐ-ĐHDT** và nguồn xác định **K29 = khóa tuyển sinh 2023** chưa được tải/xuất bản trong kho production Railway, nên lượt học đồng thời K29 chỉ tìm thấy Quy chế 2026 (Điều 21). Ngoài ra, file PDF gốc Quyết định 300 nặng ~22,2 MB (vượt giới hạn 20 MB trong `BE/config.ts`) và là bản scan 50 trang cần OCR, nên khi đưa lên Railway Admin cần nén hoặc tách nhỏ và rà kỹ OCR trang 1–2.

## Railway — bản 0f35735 (tắt thinking, sửa circuit breaker 521/404, 30 MB upload & mic đơn giản hóa)

Triển khai commit `0f35735` trên `dtu-backend` (`33aaa944`) và frontend (`cd89743d`). Kiểm tra giao diện xác nhận nút chọn ngôn ngữ `Auto ⌄` đã được gỡ bỏ, chỉ còn nút micro đa ngôn ngữ.

Hội thoại 1: `https://dtu-academic-assistant.up.railway.app/sinh-vien/hoi-dap?c=6ddf2bfc-e157-424f-af30-8fdfa94cc04c`

| Lượt | Câu hỏi | Thời gian UI | Log `chat_stage_timing` (`totalMs` / `reason`) | Quan sát thực tế |
|---|---|---:|---:|---|
| 1 | Em học K29 HTTTQL, muốn học đồng thời Marketing... | 19,656 s | 19.677 ms · `provider_unavailable_sources_shown` | `AI_PRIMARY_PROVIDER=savegate` chạy `plan:savegate` trước (timeout 6.808 ms), `plan:gemini` trả HTTP 404 (132 ms) do mặc định `gemini-2.5-flash-lite`; hiển thị Điều 21 (kho chưa có QĐ 300). |
| 2 | em 2,6 thì sao | 8,581 s | 8.604 ms · `provider_unavailable_context` | Báo dịch vụ AI gián đoạn an toàn; `savegate` và `xkiro` đều timeout ở planner. |
| 3 | còn nếu em được 2,8 thì sao | 8,558 s | 8.573 ms · `provider_unavailable_context` | `xkiro` timeout ở planner sau 8.502 ms; không đoán nguồn. |
| 4 | nguồn đâu | 0,044 s | 58 ms · `prior_answer_sources` | Mở lại đúng trích dẫn Điều 21 của lượt 1. |
| 5 | Đổi chủ đề nhé, làm sao đăng ký học phần trên myDTU? | 8,564 s | 8.582 ms · `mydtu_guide_page` | Đổi chủ đề đúng, trả đủ 3 bước từ hướng dẫn myDTU 2021 (trang 24). |
| 6 | nhờ soạn email gửi thầy hỏi về việc học đồng thời ngành Marketing của em | 9,959 s | 9.979 ms · `study_support` | **`study_draft:gemini` (`gemini-2.5-flash` tắt thinking) thành công 7.237 ms**, `verify:dialogue:savegate` 2.669 ms. Trả đủ email có K29 HTTTQL + Marketing. |
| 7 | rút gọn để gửi Zalo | 11,643 s | 11.848 ms · `study_support` | **`study_draft:savegate` 7.925 ms + `verify:dialogue:savegate` 3.666 ms**. Rút gọn đúng thành tin nhắn Zalo giữ đủ K29 HTTTQL + Marketing. |

Hội thoại 2 (câu hỏi mới ngoài FAQ): `https://dtu-academic-assistant.up.railway.app/sinh-vien/hoi-dap?c=136c399d-56e8-47ca-a6c3-09ea703b8dab`

| Lượt | Câu hỏi | Thời gian UI | Log `chat_stage_timing` (`totalMs` / `reason`) | Quan sát thực tế |
|---|---|---:|---:|---|
| 8 | sinh viên có thể học tối đa bao nhiêu tín chỉ mỗi học kỳ ở DTU? | 24,196 s | 24.217 ms · `grounded` | **Trả lời đầy đủ, chính xác có 2 trích dẫn** từ `Quy định 3197 đào tạo đại học chính quy theo tín chỉ 2021` (trang 10): 19/20 tín chỉ kỳ chính (trừ GDTC) + học vượt tối đa 3 tín chỉ ở 3–4 kỳ cuối (trừ học lực yếu). `grounded_draft:savegate` 8.692 ms + `verify:savegate` 8.535 ms. |

Ghi chú xử lý tiếp ngay sau lượt thử này: từ log `plan:gemini` trả HTTP 404 với `gemini-2.5-flash-lite`, đã cập nhật `BE/rag/model.ts` để vai trò `fast` kế thừa `GEMINI_MODEL` (`gemini-2.5-flash` tắt thinking `reasoningEffort: "none"`) khi không đặt `GEMINI_FAST_MODEL`.
