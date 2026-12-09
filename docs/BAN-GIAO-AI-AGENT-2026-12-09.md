# Bàn giao AI Agent DTU Academic Assistant

Ngày lập: 09/12/2026. Kết quả thực tế dưới đây được ghi nhận ngày 07/12/2026. Cần kiểm tra lại trạng thái Git, Railway và nhà cung cấp trước khi tiếp tục.

## Mục tiêu

Phát triển trợ lý học vụ có thể hiểu câu hỏi tự nhiên và hội thoại nhiều lượt, tự truy xuất và kết hợp nguồn DTU, giải thích có căn cứ và phản hồi nhanh. Người dùng yêu cầu kiểm thử thủ công trên giao diện với model và tài liệu thật, cùng với kiểm tra hồi quy. Không thêm câu trả lời cố định để vượt qua bài thử.

## Hành vi trợ lý cần xây dựng

Trợ lý cần hiểu câu hỏi có dấu, không dấu, viết tắt và câu trả lời ngắn. Trong một hội thoại, trợ lý phải giữ thông tin sinh viên đã cung cấp, cập nhật thông tin khi sinh viên sửa lại và nhận biết khi sinh viên chuyển chủ đề. Khi có đủ dữ liệu để trả lời một phần, hãy trả lời phần đó và chỉ hỏi thêm thông tin thật sự cần thiết.

- Với tình huống rớt môn, trợ lý cần tiếp nhận loại môn, khóa và ngành qua các lượt, tra quy định và chương trình phù hợp, rồi giải thích tác động tới việc học và tốt nghiệp theo nguồn tìm được.
- Với câu hỏi tiếp như “vậy 2,6 thì sao”, trợ lý phải hiểu con số gắn với điều kiện vừa trao đổi, đối chiếu đúng phạm vi và trích dẫn nguồn cho kết luận. Khi sinh viên đổi điểm hoặc khóa, phải dùng thông tin mới.
- Với “nguồn đâu”, trợ lý phải mở lại chính các trích dẫn của câu trả lời được hỏi. Tên tài liệu, đoạn trích, trang, phiên bản và đường dẫn phải tương ứng với bằng chứng thực tế.
- Với yêu cầu soạn email hoặc tin nhắn, trợ lý cần lấy tình huống từ hội thoại, tạo bản nháp có thể dùng được và giữ chi tiết khi người dùng yêu cầu rút gọn hay chỉnh sửa. Các thông tin chưa biết được để trống.
- Tóm tắt, giải thích thêm và ví dụ cần thực hiện đúng yêu cầu trên nội dung đang trao đổi. Ví dụ giả định cần được ghi rõ và không được biến thành quy định của trường.
- Với câu hỏi ngoài học vụ, trợ lý vẫn cần hội thoại tự nhiên và thực hiện các việc học tập phù hợp. Câu hỏi xã giao đơn giản không cần đi qua toàn bộ bước truy xuất tài liệu.

Các tình huống trên là tiêu chuẩn hành vi để đánh giá. Cần thử thêm cách diễn đạt mới và chủ đề khác để đánh giá khả năng tổng quát.

## Hướng triển khai AI Agent

1. Đọc toàn bộ luồng hiện tại từ `BE/chat.ts` qua `BE/rag/answer.ts`, `BE/rag/intent.ts`, `BE/rag/conversation-memory.ts`, `BE/rag/retrieval-plan.ts`, `BE/rag/retrieve.ts`, `BE/rag/model.ts` và giao diện hỏi đáp. Đối chiếu với thay đổi chưa commit trước khi sửa.
2. Để model phân tích ý định, ngữ cảnh và công việc cần làm, sau đó chọn câu trả lời hội thoại, viết nháp, truy xuất tài liệu, tìm web hoặc dùng công cụ dữ liệu có cấu trúc. Giữ giới hạn và kiểm tra ở phía máy chủ để model không tự tạo nguồn hoặc thực hiện công cụ ngoài quyền.
3. Lưu và cung cấp ngữ cảnh theo lượt có thứ tự, phân biệt thông tin sinh viên cung cấp, nội dung trợ lý đã nói và đoạn trích làm bằng chứng. Đưa nguồn cũ vào lượt tiếp chỉ khi phù hợp với yêu cầu và phạm vi mới. Không để câu trả lời sai trước đó trở thành căn cứ.
4. Đưa tài liệu DTU đã được duyệt vào pipeline xử lý và lập chỉ mục. Giữ nguồn gốc, số trang, đề mục, bảng, phiên bản, ngày và đối tượng áp dụng khi có. Chỉ đọc lại hoặc tạo embedding khi lập chỉ mục hay cập nhật tài liệu.
5. Nâng truy xuất theo câu hỏi và phạm vi, kết hợp tìm kiếm từ khóa, ngữ nghĩa và dữ liệu có cấu trúc khi phù hợp. Đối chiếu các nguồn có thể liên quan, ưu tiên nguồn chính thức phù hợp và mới trong cùng phạm vi. Nguồn PDF được ưu tiên khi phù hợp câu hỏi và xác định được hiệu lực.
6. Cho model tổng hợp từ các đoạn đã truy xuất, kiểm chứng từng nhận định quan trọng và giữ trích dẫn có thể mở về đúng đoạn gốc. Khi còn thiếu dữ liệu hoặc nguồn mâu thuẫn, cho biết cụ thể phần đã xác minh và phần chưa thể kết luận. Giới hạn số lần tìm lại và sửa bản nháp theo thời gian còn lại.
7. Đo thời gian theo từng bước, số lần gọi model và token thực tế. Kiểm tra timeout, HTTP 429, cổng dự phòng và cache. Nội dung học vụ phải được kiểm chứng trước khi hiển thị, kể cả khi giao diện phát trạng thái hoặc streaming.
8. Giữ các chức năng quản trị, phân quyền và giao diện hiện có. Rà các nhánh xử lý riêng trong `BE/rag/reviewed-academic-sources.ts` và các module liên quan, chuyển kiến thức có thể tổng quát hóa thành nguồn truy xuất có metadata, sau khi bảo đảm hành vi và căn cứ hiện có được kiểm tra lại.

## Cách nghiệm thu trợ lý

Chuẩn bị tối thiểu 100 câu hỏi độc lập và 30 hội thoại nhiều lượt, có câu hỏi mới không nằm trong prompt hoặc ví dụ có sẵn. Bao phủ viết tắt, sai chính tả, không dấu, câu trả lời ngắn, đổi chủ đề, thay đổi khóa hoặc điểm, so sánh, tính toán, soạn và sửa văn bản, hỏi lại nguồn. Dùng câu hỏi này để chọn các lượt kiểm thử trực tiếp trên web với dữ liệu và model thật; bộ kiểm tra tự động bổ trợ cho hồi quy.

Với mỗi lượt thực tế, lưu câu hỏi, ngữ cảnh cần thiết, nội dung trả lời, trạng thái, thời gian, nguồn và đánh giá thủ công về ý định, ngữ cảnh, độ đúng, độ đủ và độ phù hợp của nguồn. Mở đối chiếu tài liệu gốc, đặc biệt với trang, thời gian và phạm vi khóa. Ghi riêng trường hợp timeout, nguồn thiếu, nguồn sai phạm vi và câu trả lời đúng một phần.

So sánh trước và sau bằng cùng điều kiện thử, ghi rõ khác biệt dữ liệu hoặc model. Đo thêm thời gian truy xuất, gọi model, kiểm chứng, số token và chi phí khi có giá đáng tin cậy. Chỉ báo đạt từng tiêu chí khi có kết quả thực tế; không suy ra chất lượng từ việc source chạy được hoặc unit test thành công.

## Vị trí và trạng thái source

- Worktree đang làm việc: `C:/Users/VIC/.codex/worktrees/dtu-agent-reasoning/assistant`.
- Nhánh: `codex/dtu-agent-reasoning`. Commit nền đang checkout: `51825fe`.
- Worktree có nhiều thay đổi và file chưa theo dõi. Những sửa đổi này chưa được commit hoặc push trong đợt kiểm thử mô tả ở đây. Không dùng `git reset` hoặc ghi đè trước khi kiểm tra diff.
- Cần kiểm tra nhánh remote và deployment hiện tại trước khi tích hợp. Không suy ra Railway đã chạy các thay đổi cục bộ từ việc chúng có trong worktree.
- Ghi chép chi tiết và thời gian từng lượt ở `docs/manual-chat-review.md`. Các báo cáo khác gồm `docs/model-benchmark-experiment.md`, `docs/reliability-quote-experiment.md` và `docs/agent-railway-followup-3806bde.md`.

## Những thay đổi đang thử

- `BE/rag/answer.ts` điều phối câu hỏi tiếp, đưa một số trích dẫn của lượt trước vào bằng chứng và yêu cầu kiểm chứng câu trả lời. Có thay đổi xử lý dự phòng và kiểm chứng độ đầy đủ của câu hỏi quy trình.
- `BE/rag/conversation-memory.ts` giữ thêm thông tin về một câu trả lời có trích dẫn trước cửa sổ hội thoại gần đây. Nội dung hội thoại chỉ là ngữ cảnh; nhận định học vụ vẫn cần bằng chứng.
- `BE/rag/retrieval-plan.ts` và `BE/rag/retrieve.ts` điều chỉnh truy xuất và lọc phạm vi tuyển sinh khi dữ liệu trích dẫn chứng minh được khóa và năm. `BE/tests/intake-scope.test.ts` kiểm tra các trường hợp loại và không loại nguồn.
- `BE/rag/intent.ts`, `BE/rag/email-context.ts` và các file kiểm thử liên quan có thay đổi chưa commit từ các lượt trước. Cần đọc toàn bộ diff và các caller trước khi tích hợp.
- `BE/rag/reviewed-academic-sources.ts` hiện có nhánh trả lời đã kiểm duyệt cho trường hợp K29 học đồng thời. Đây là xử lý riêng theo nguồn đã đối chiếu, chưa chứng minh khả năng tổng quát của Agent. Cần đưa nội dung tài liệu vào kho truy xuất và đánh giá luồng chung theo yêu cầu người dùng.
- Hai kiểm tra trong `BE/tests/answer-repair.test.ts` đã được điều chỉnh theo hành vi hiện tại là không đính kèm đoạn dự phòng chưa xác định được liên quan. Cần rà lại mức bao phủ và bảo đảm có kiểm thử cho đoạn gốc phù hợp được phép hiển thị.

## Kiểm thử thực tế gần nhất

Môi trường cục bộ dùng bản sao kho có 8 tài liệu đã xuất bản, không tương đương kho Railway. Thời gian là thời gian máy chủ hiển thị, không phải thống kê độ trễ có ý nghĩa đại diện.

| Tình huống | Kết quả quan sát |
|---|---|
| Gemini 2.5 Flash, câu đầu hỏi điều kiện học đồng thời K29 | 1,962 giây, câu trả lời đã kiểm duyệt sẵn, không chứng minh model tự truy xuất. |
| Gemini, hỏi tiếp “em 2,6 thì sao” | 4,728 giây, hiểu ngữ cảnh và dẫn Quyết định 300. |
| Gemini, thay điểm thành 2,8 | 6,865 giây, nói đạt điều kiện về điểm và dẫn nguồn, chưa kết luận đủ mọi điều kiện. |
| Gemini, hội thoại dài từng chọn nhầm quy chế khóa 2026 cho K29 | 19,359 giây, bản nháp không qua kiểm chứng. Chưa xác nhận sửa xong lỗi ngữ cảnh dài. |
| Gemini, hỏi cách đăng ký học phần myDTU | 13,259 giây, bản nháp không qua kiểm chứng. Google trả HTTP 429 ở một lần gọi sửa bản nháp. |
| GPT-5.4 qua SaveGate, “em 2,6 thì sao” | 6,990 giây, hết thời gian ở bước hiểu câu hỏi. |
| GPT-5.4 qua SaveGate, hỏi cách đăng ký myDTU | 6,660 giây, hết thời gian ở bước hiểu câu hỏi. |
| GPT-5.4 gọi trực tiếp qua SaveGate bằng phép tính đơn giản | HTTP 429 sau 15,84 giây. xKiro với tên model `gpt-5.4` trả HTTP 404 sau 1,36 giây. Chưa có câu trả lời để đánh giá chất lượng model. |

Một lượt Gemini trước đó đã lấy quy chế khóa 2026 trong hội thoại về K29. Không sử dụng kết quả đó làm căn cứ học vụ. Đối chiếu nguồn gốc và phạm vi khi kiểm thử lại. [Quyết định 300, trang PDF 18](https://files01.duytan.edu.vn/svruploads/set-duytan/639191203600677601-2024.11.qd300daotaotinchi.pdf#page=18), [hướng dẫn nhập học K29 của DTU](https://duytan.edu.vn/tuyen-sinh/Page/EnrollArticleViewDetail.aspx?id=927).

## Tài liệu và cấu hình

- PDF hướng dẫn myDTU 2021 có trong `D:/documents/Capstone 1/C1SE.82_DTU_Academic_Assistant_2026/03_SOURCE_CODE/Huong Dan Su dung myDTU - Cho Sinh Vien.pdf`. Tài liệu đã tải vào kho thử cục bộ nhưng lập chỉ mục thất bại do thiếu Tesseract và dữ liệu `vie+eng`. Bản thử này chưa xuất bản. Hướng dẫn năm 2021 cần ghi rõ thời điểm và đối chiếu giao diện hiện hành.
- Khóa Gemini và tên model đã được lưu vào biến môi trường Railway với tùy chọn bỏ qua triển khai vào ngày 07/12. Cấu hình có thể được áp dụng ở lần triển khai sau. Cần kiểm tra trạng thái thực tế và thứ tự nhà cung cấp trước khi triển khai. Trong code hiện tại, khi có nhà cung cấp trực tiếp, SaveGate/xKiro không được thêm vào danh sách dự phòng thông thường.
- Khóa đã được gửi trong hội thoại. Người quản trị cần thay bằng khóa mới và thu hồi khóa cũ. Không chép khóa, cookie hay nội dung biến môi trường vào source, báo cáo, log hoặc Git.

## Kiểm tra kỹ thuật và việc còn lại

1. Kiểm tra cấu hình GPT-5.4, quyền truy cập, hạn mức và tên model trên từng cổng. HTTP 429 và 404 được ghi nhận ở trên chưa xác định được nguyên nhân chi tiết. Đánh giá model bằng cùng câu hỏi và nguồn khi dịch vụ thực sự trả lời.
2. Sửa luồng hội thoại dài để khôi phục đúng khóa, chủ đề và nguồn đã xác minh, đồng thời xử lý thay đổi chủ đề và thông tin mới. Thử các câu mới, câu viết tắt và hội thoại nhiều lượt bằng model thật.
3. Cài hoặc cấu hình worker OCR phù hợp trong môi trường thử, lập chỉ mục lại PDF myDTU, kiểm tra các trang và ảnh gốc, sau đó chỉ xuất bản nguồn khi nội dung và phạm vi đã được rà soát. Kiểm tra cách triển khai tương ứng trên Railway.
4. Kiểm tra việc Agent tìm và kết hợp các nguồn phù hợp theo khóa, ngày hiệu lực và phiên bản. Với yêu cầu quy trình, kiểm tra câu trả lời thực sự có bước thực hiện và nêu rõ phần chưa xác minh.
5. Đo riêng planner, tìm nguồn, model, kiểm chứng và tổng thời gian. Ghi trạng thái, trích dẫn, nội dung và giới hạn của từng lần thử. Đánh giá thủ công với dữ liệu gần production, tránh kết luận từ số mẫu nhỏ hoặc câu trả lời cố định.
6. Chạy `npx tsc --noEmit`, `npm run test:chat:verified` và các kiểm thử liên quan. Lần gần nhất 39 kiểm tra agent, định tuyến, provider, sửa câu trả lời và phạm vi khóa đã qua. Bộ kiểm tra này không thay thế kiểm thử chất lượng thực tế.
7. Sau khi các trường hợp thực tế đạt yêu cầu, rà toàn bộ diff, tách thay đổi phù hợp, kiểm tra Git và cấu hình Railway rồi triển khai theo yêu cầu đã được người dùng cho phép. Xác minh deployment và hỏi đáp trực tiếp trên Railway.

Chưa có bằng chứng để kết luận trợ lý đã đạt mục tiêu về tốc độ, độ đầy đủ, ngữ cảnh hay độ tin cậy trên kho production.
