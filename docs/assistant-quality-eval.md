# Đánh giá chất lượng AI Chat và luồng cải thiện

Ngày 06/12/2026. Mốc so sánh là bản source local sau nâng cấp hội thoại trên nền 15d341e. Bản sửa chất lượng đang ở workspace. Dữ liệu kiểm thử là bản sao SQLite với 8 tài liệu đã công bố. Các lần chạy mô hình thật dùng cùng tập câu, điều kiện tìm web tắt và cấu hình kiểm thử hai luồng. Các lượt nối tiếp nhận câu trả lời sinh ra ở lượt trước của chính lần chạy.

## Những lỗi đã tái hiện và cách sửa

| Lỗi | Nguyên nhân | Thay đổi |
|---|---|---|
| Hỏi giá theo ngành rồi đổi khóa dễ mất chương trình | Truy vấn bảng ưu tiên mã ngành. Tên ngành trong phụ lục có chú thích kiểm định; câu nối tiếp có thể bị hiểu là chủ đề mới. | Tìm tên ngành trong chính bảng đã công bố, đối chiếu năm, khóa, chương trình và sự duy nhất của mã. Câu nối tiếp giữ ngành/chương trình và thay khóa người dùng nêu. |
| Hỏi kỳ II 2025–2026 nhưng dẫn học phí kỳ I 2026–2027 | Đường tra cổng MyDTU gắn thông báo kỳ I cố định khi thấy cụm “nộp học phí”, bất kể thời hạn trong câu. | Câu có kỳ hoặc năm cụ thể đi qua luồng tìm nguồn đúng phạm vi. Bộ đánh giá đòi đúng tài liệu của kỳ được hỏi. |
| Câu gõ “đăng ký môn học” không khớp hướng dẫn đã có | Chuẩn hóa đã đổi “đăng ký môn” thành “đăng ký học phần” nhưng để dư từ “học”. | Chuẩn hóa theo cả cụm từ. Yêu cầu xem lại nguồn lấy đúng trích dẫn đã lưu, kể cả khi người dùng nói “tài liệu bạn dựa vào”. |
| Bản nháp có thể khẳng định quy định mà chưa dẫn nguồn | Bộ kiểm duyệt mô hình đôi khi chấp nhận một câu “theo hướng dẫn chung” trong email soạn thảo. | Chặn dạng dẫn chính sách không nguồn đó trước khi xuất bản nháp và thử sửa một lần theo đường hiện có. Mẫu dự phòng giữ câu hỏi về học phần, không đưa ra quyết định thay trường. |
| Câu hỏi phép tính có ngoặc rơi sang RAG | Bộ tính cũ chỉ nhận dãy số và toán tử phẳng. | Bộ tính hỗ trợ ngoặc, âm/dương và ưu tiên toán tử, từ chối biểu thức sai hoặc không xác định. |

## Luồng đánh giá và phản hồi

- Sinh viên có thể chọn Hữu ích hoặc Chưa tốt, phân loại lỗi và nhập câu trả lời mong muốn. Sau khi gửi, thông tin nằm ở phản hồi của sinh viên.
- Quản trị xem câu hỏi, câu trả lời, trích dẫn, từng bước gọi công cụ và thời gian. Chấm trên bảy tiêu chí với ba trạng thái, đạt, chưa đạt hoặc chưa đánh giá. Khâu lỗi quản trị xác nhận được hiển thị riêng với khâu hệ thống nghi ngờ.
- Ví dụ rút từ góp ý chỉ đi vào kho khi quản trị biên soạn lại, chọn đoạn nguồn đang công bố và xác nhận đã đối chiếu. Bản nháp hoặc phản hồi chưa duyệt không được đưa vào prompt. Khi đoạn nguồn hết phục vụ, ví dụ không còn đủ điều kiện sử dụng.
- Self-Correction dành tối đa 9 giây và một lần tìm lại trong luồng sửa dựa trên nguồn. Chỉ chấp nhận kết quả đã xác minh, giữ bản trả lời trước nếu lần sửa không mang lại bằng chứng mới.
- Dashboard nằm tại Quản trị → Thống kê. Có p50/p95, số lỗi, lượt chưa đầy đủ, tỷ lệ hữu ích, trích dẫn, số token và chi phí đã ước tính. Điểm nguồn dựa trên phản hồi có chấm, không được suy từ số lượt có trích dẫn. Dashboard giới hạn tối đa 2.000 lượt chat gần nhất cho số liệu vận hành và ghi rõ khi lấy mẫu.

## Phép đo

Bộ câu mới có **5 câu độc lập và 4 hội thoại**, tổng cộng 15 lượt. Các câu này chưa xuất hiện trong code điều phối hoặc prompt của mốc trước. File bộ câu ghi mục tiêu và tài liệu cần đối chiếu. Điểm tự động dựa trên rubric loại câu trả lời, từ khóa, nguồn và tính nhất quán trích dẫn. Độ tự nhiên, đầy đủ và căn cứ ngữ nghĩa được kiểm tra bổ sung ở các lượt quan trọng; không suy ra các mục tiêu 95% hoặc 98% trong hình.

| Lần chạy | Qua rubric | p50 | p95 | Lượt có timeout API | Bước có gọi model |
|---|---:|---:|---:|---:|---:|
| Mẫu mới, trước sửa, SaveGate | 2/15 | 12,126 s | 22,276 s | 12 | 31 |
| Mẫu mới, sau sửa, SaveGate | 8/15 | 2,490 s | 21,576 s | 7 | 22 |
| Qwen 3.5 Flash độc lập | 10/15 | 4,520 s | 28,465 s | 5 | 20 |
| Qwen 3.8 Max độc lập | 10/15 | 0,235 s | 20,471 s | 5 | 14 |
| Bộ cũ, tắt API, trước sửa | 68/196 | 0,039 s | 0,077 s | 0 | 0 |
| Bộ cũ, tắt API, sau sửa | 69/196 | 0,112 s | 0,300 s | 0 | 0 |

Mẫu SaveGate sau sửa nhận được 41,816 token vào và 1,378 token ra ở 10/22 bước. Không có đơn giá đã xác nhận cho tài khoản đang dùng, nên chưa quy đổi tổng tiền. Các lỗi hoặc timeout không có usage đầy đủ.

## Đối chiếu thực tế

- Kiểm thử trên trình duyệt đã gửi chat qua API thật, mở lại nguồn, gửi góp ý với câu trả lời mong muốn rồi dùng tài khoản quản trị chấm nguồn và thấy điểm hiện trên dashboard. Bộ test phân quyền dùng phiên xác thực thật trên SQLite tạm và xác nhận người dùng khác không gửi góp ý thay chủ hội thoại. Ví dụ nháp chỉ bắt đầu ảnh hưởng sau khi công bố và mất hiệu lực khi nguồn bị gỡ.
- Đối chiếu lượt học phí mã 410(CMU) với các dòng trong kho tài liệu. Cùng năm học 2026–2027, K29 là 14.900.000 đồng/học kỳ và K30 là 16.000.000 đồng/học kỳ. Trợ lý giữ cùng ngành, đổi đúng bảng và giữ thông tin đơn giá tín chỉ riêng. [PDF K29](https://files01.duytan.edu.vn/svruploads/cmp-duytan/639201529348748991-tb-muc-thu-hoc-phi-trinh-do-dai-hoc-doi-voi-khoa-k29-nam-hoc-20262027.pdf#page=5) · [PDF K30](https://files01.duytan.edu.vn/svruploads/cmp-duytan/639201530022789032-tb-muc-thu-hoc-phi-trinh-do-dai-hoc-doi-voi-khoa-k30-nam-hoc-20262027.pdf#page=5)
- Mẫu kho 8 tài liệu thiếu hướng dẫn myDTU 2021 và thông báo học phí kỳ II 2025–2026. Câu hỏi các tài liệu này vẫn chưa đạt nếu nguồn không có trong môi trường kiểm thử. Bản ghi trên Railway và kết quả PDF riêng ở đợt trước không được trộn vào thống kê của lần này.
- Lượt sửa ngày trong thư và lượt rút gọn để gửi Zalo vẫn phụ thuộc chất lượng bản nháp, thời gian gọi model và bước kiểm chứng. Những lượt này không được đánh dấu đạt khi kết quả còn thiếu chi tiết hoặc lỗi.

- Lượt bổ sung rút gọn nguồn trong ảnh cũng được kiểm tra với PDF myDTU thật ở cơ sở dữ liệu riêng. Hướng dẫn vị trí khảo sát giảng viên trích đúng trang 42.
- So từng lượt ở bộ 196 câu phát hiện 2 cải thiện và 1 trường hợp giảm điểm. Câu giảm hỏi lịch sử đóng học phí theo tài liệu năm 2021. Bản trước được rubric cũ tính đạt dù dẫn thông báo 2026–2027. Bản sau báo thiếu nguồn trong kho thử. Số đo bộ cũ chạy đồng thời với các bài kiểm thử khác nên không dùng để kết luận chi phí riêng của bộ tra cứu.

## Đọc sai số và chạy lại

Số đo trên là backend local, chưa bao gồm độ trễ trình duyệt, tải Railway hoặc lỗi dịch vụ tìm web. Mỗi model được chạy trên cùng bộ câu mới, không đổi model mặc định chỉ dựa vào mẫu nhỏ. Các lượt không gọi model có thể được xử lý trực tiếp bằng dữ liệu đã duyệt, vì vậy bảng là so sánh trải nghiệm toàn hệ thống theo cấu hình model, không phải bài đo năng lực thuần của mô hình.

Dùng ASSISTANT_EVAL_HOLDOUT=1 với npm run test:chat:assistant. Để thử model độc lập, đặt SAVEGATE_MODEL và tắt model ưu tiên bằng SAVEGATE_FAST_MODEL trống. Thiết lập AI_QUALITY_RATES_JSON theo provider/model với hai trường input và output, tính USD trên một triệu token. Đối với PostgreSQL đã tồn tại, migration 006_chat_quality.sql bổ sung ba cột mới trước khi chạy mã này. SQLite tự cập nhật schema.

## Chi tiết từng lượt SaveGate

| Ca | Câu hỏi | Trước | Sau | Rubric trước → sau | Lý do hoặc tuyến sau |
|---|---|---:|---:|---|---|
| h-correction-brief/1 | Nhờ viết email xin giảng viên cho em nghỉ thứ Hai vì có buổi khám | 4,522 s | 4,578 s | Chưa → Chưa | study_email_template |
| h-correction-brief/2 | Em đi nhầm lịch, sửa ngày nghỉ sang thứ Tư trong thư | 15,609 s | 15,913 s | Chưa → Chưa | provider_unavailable_dialogue |
| h-exact-source/1 (đo lại) | Đăng ký môn học ở DTU thực hiện ra sao nhỉ? | 12,126 s | 0,142 s | Chưa → Đạt | reviewed_dtu_source |
| h-exact-source/2 (đo lại) | Tài liệu bạn dựa vào cho ý vừa giải thích là tài liệu nào? | 5,245 s | 0,004 s | Đạt → Đạt | prior_answer_sources |
| h-graduation-unknown/1 | Dựa theo nguồn, năm 2035 em bảo vệ đồ án vào hôm nào? | 20,749 s | 10,186 s | Chưa → Chưa | provider_unavailable_sources_shown |
| h-math/1 | (19+5)*2-7= | 12,630 s | 0,038 s | Chưa → Đạt | conversational |
| h-mis-scope/1 | Mình cần ước lượng khoản phải trả của khóa K29 ngành Hệ thống thông tin quản lý cho kỳ I năm 2026–2027 | 12,124 s | 0,177 s | Chưa → Đạt | structured_tuition |
| h-mis-scope/2 | bên CMU ấy | 22,276 s | 0,108 s | Chưa → Đạt | structured_tuition |
| h-mis-scope/3 | thử đổi sang khóa 30 để mình xem | 16,421 s | 0,025 s | Chưa → Đạt | structured_tuition |
| h-mydtu/1 | Xem chỗ khảo sát giảng viên theo bản hướng dẫn myDTU 2021 thì thao tác ở menu nào? | 19,499 s | 16,620 s | Chưa → Chưa | provider_unavailable_sources_shown |
| h-smalltalk/1 | Mình mới dùng lần đầu, ở đây giúp sinh viên được những việc gì nhỉ | 6,503 s | 0,002 s | Đạt → Đạt | capabilities |
| h-written-context/1 (đo lại) | Em chưa qua học phần dữ liệu tự chọn, giúp em biết bước tiếp theo | 12,192 s | 0,201 s | Chưa → Đạt | reviewed_dtu_source |
| h-written-context/2 (đo lại) | Nếu phải hỏi cô phụ trách thì viết hộ em một thư về môn vừa nhắc | 12,024 s | 1,145 s | Chưa → Đạt | study_support |
| h-written-context/3 (đo lại) | Đổi email đó thành lời nhắn Zalo, gọn nhé | 8,293 s | 13,631 s | Chưa → Chưa | clarification |
| h-year-scope/1 (đo lại) | Chỉ giúp mình kiểm tra thông báo nộp học phí kỳ hai 2025–2026 để đối chiếu đợt cũ | 3,537 s | 14,875 s | Chưa → Chưa | insufficient |

Các dòng đo lại dùng các sửa đổi thêm ở kiểm chứng email và chuẩn hóa cụm “đăng ký môn học”. Bảng tổng hợp giữ cùng một lần chạy cho tất cả các lượt, không ghép số đo giữa lần chạy.

## Regression
352 ca, 351 đạt, 0 lỗi, 1 bỏ qua do fixture embedding ghim phiên bản chưa có trong môi trường test. Playwright đạt 13/13 trên frontend đã build, gồm luồng góp ý và quản trị chấm nguồn. TypeScript, ESLint trên các tệp chính và bộ 9 câu có nguồn đã duyệt đều đạt. Build thành công khi chạy lại sau cảnh báo advisory của Next.js.
