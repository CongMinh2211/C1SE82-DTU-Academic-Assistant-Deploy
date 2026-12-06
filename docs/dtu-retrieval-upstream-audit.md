# Cải tiến Agent và kho tri thức DTU

## Thay đổi trong dự án

| Vấn đề quan sát | Thay đổi | Nơi kiểm tra |
|---|---|---|
| Planner chỉ trả tên lựa chọn. Agent chưa thể xem dữ liệu khi cần phân biệt hai cách hiểu của câu hỏi tiếp. | Planner Mastra có công cụ tìm tài liệu đã công bố và công cụ tra lịch thi chính thức. Với lượt chưa rõ, model có thể gọi tối đa một công cụ nội bộ trước khi chốt kế hoạch. Chức năng soạn và sửa bản nháp rõ ràng đi thẳng tới bộ viết. Model chịu trách nhiệm diễn giải, backend áp dụng phạm vi và kiểm chứng. | [Planner](../BE/rag/intent.ts), [điều phối](../BE/rag/answer.ts) |
| Phạm vi phiên bản được lọc sau khi FTS giới hạn số kết quả. | Lọc phiên bản hợp lệ ngay trong truy vấn SQL trước khi lấy top 100. FTS và embedding chạy song song. Với tài liệu được nêu đích danh, truy vấn thêm tập ứng viên ngay trong tài liệu và phân bổ bằng chứng theo từng ý. | [Hybrid retrieval](../BE/rag/retrieve.ts) |
| Truy vấn lấy danh sách trang của toàn bộ một số PDF, còn đoạn khớp gần cuối trang có thể bị cắt khỏi prompt. | Lưu trang riêng khi lập chỉ mục, tải vùng trang cần thiết theo ID phiên bản. Giữ lại đoạn đã khớp khi mở rộng ngữ cảnh. Chỉ coi một điều khoản nhiều trang là trích đoạn đầy đủ khi xác định được ranh giới. | [Chỉ mục trang](../BE/rag/document-pages.ts), [ngữ cảnh đoạn](../BE/rag/retrieve.ts) |
| Luồng lịch thi đọc lại snapshot JSON và tách lại toàn bộ bảng theo từng câu. | Worker tách các dòng lịch thi một lần. SQL tìm đúng mã môn, rồi backend kiểm tra khối, kỳ, tuần, giai đoạn và độ đầy đủ của lịch. Phiên bản, URL và nguyên dòng nguồn được giữ lại, gồm sheet và hàng khi xuất phát từ XLSX. | [Chỉ mục lịch thi](../BE/rag/schedule-index.ts), [tra lịch](../BE/rag/scoped-exam.ts), [migration](../migrations/007_document_indexes.sql) |
| Tìm học phí theo mã ngành phải lọc chuỗi ở các chunk tài liệu. | Lưu 499 dòng của các bảng đã nhận diện vào bảng SQL. Giữ các trường mã, ngành, hai mức phí và ghi chú riêng. Tra theo đúng mã có hậu tố chương trình, sau đó kiểm tra khóa, năm, đơn vị và trích dẫn gốc. | [Chỉ mục học phí](../BE/rag/tuition-index.ts), [tra cứu](../BE/rag/retrieve.ts) |
| Yêu cầu mở lại nguồn có thể đi tìm kho tài liệu từ đầu. Câu hỏi ngắn về giờ/phòng theo khối có thể mất mã môn. | Mở lại trích dẫn đã lưu. Lượt hỏi theo khối giữ đúng kỳ và mã môn từ chủ đề lịch thi đang tiếp diễn. Lượt yêu cầu giải thích và giữ nguồn vẫn đi vào luồng giải thích. | [Hiểu ngữ cảnh lịch thi](../BE/rag/exam-query.ts), [mở lại nguồn](../BE/rag/answer.ts) |
| Nguồn có thể mở đúng PDF nhưng đoạn hiển thị vẫn quá rộng. | Dùng đoạn trích ngắn do model chọn khi đoạn đó khớp nguyên văn với bằng chứng mà model nhận được và với dữ liệu lưu. Các nhận định tổng hợp vẫn phải qua bước kiểm chứng riêng. SSE công bố trạng thái xử lý và chỉ chuyển câu trả lời sau khi hệ thống ghi kết quả. | [Kiểm chứng và trích dẫn](../BE/rag/answer.ts), [SSE](../BE/chat-events.ts) |
| Thành công khi tạo nháp có thể xóa tín hiệu timeout của bước kiểm chứng trên cùng cổng. | Theo dõi timeout của AI và kiểm chứng riêng. Lỗi xác thực, giới hạn và lỗi cổng vẫn được theo dõi chung. Đo SQL, query embedding, kho vector, planner, sinh câu và kiểm chứng thành các span riêng. | [Provider](../BE/rag/model.ts), [trace](../BE/rag/chat-timing.ts) |

Nhánh lập chỉ mục hiện dùng ExcelJS cho XLSX, PDFParse hoặc Poppler theo cấu hình cho PDF và OCR tại worker khi cần. DOCX ưu tiên MarkItDown nếu đã cấu hình và chuyển sang Mammoth khi công cụ tùy chọn không trả được văn bản. Các bộ đọc và job index vẫn chạy ngoài luồng chat. Những tài liệu cũ có thể đọc bằng snapshot trong thời gian bản ghi trang hoặc lịch còn thiếu.

## Đối chiếu code tham khảo và license

| Repository và license của phần đọc | Implementation đã đối chiếu | Áp dụng vào DTU |
|---|---|---|
| Mastra. Apache-2.0 bên ngoài các thư mục doanh nghiệp và ngoại lệ được liệt kê. | [Vector query tool](https://github.com/mastra-ai/mastra/blob/0b3ae4693c43b8c897bd52cb30627d95adc72aca/packages/rag/src/tools/vector-query.ts), [Agent](https://github.com/mastra-ai/mastra/blob/0b3ae4693c43b8c897bd52cb30627d95adc72aca/packages/core/src/agent/agent.ts), [license](https://github.com/mastra-ai/mastra/blob/0b3ae4693c43b8c897bd52cb30627d95adc72aca/LICENSE.md) | Công cụ có schema và phạm vi do server chọn. Giới hạn lượt gọi tool. |
| Mastra RAG Workshop. Metadata package khai báo ISC. | [Basic search tool](https://github.com/mastra-ai/rag-workshop-code/blob/51f99d3ac2991acf918cb72ebb5791b0eeffae56/src/mastra/tools/basic-search.ts), [vector reranking](https://github.com/mastra-ai/rag-workshop-code/blob/51f99d3ac2991acf918cb72ebb5791b0eeffae56/src/examples/09-vector-reranking.ts), [package](https://github.com/mastra-ai/rag-workshop-code/blob/51f99d3ac2991acf918cb72ebb5791b0eeffae56/package.json) | Truy xuất tập ứng viên lớn rồi chọn tập bằng chứng nhỏ. |
| Onyx. MIT bên ngoài phần doanh nghiệp. | [Retrieval runner](https://github.com/onyx-dot-app/onyx/blob/d025421ccc7e7fe12b914b43b5e31eccf9b44e01/backend/onyx/context/search/retrieval/search_runner.py), [citation processor](https://github.com/onyx-dot-app/onyx/blob/d025421ccc7e7fe12b914b43b5e31eccf9b44e01/backend/onyx/chat/citation_processor.py), [license](https://github.com/onyx-dot-app/onyx/blob/d025421ccc7e7fe12b914b43b5e31eccf9b44e01/LICENSE) | Hai nhánh hybrid chạy song song, lọc quyền và phạm vi sớm, server gắn trích dẫn vào bằng chứng. |
| RAGFlow. Apache-2.0. | [Retrieval](https://github.com/infiniflow/ragflow/blob/60a93a6a3194c5f54fc2943e34e84193825a2b2f/internal/agent/tool/retrieval_nlp.go), [citation sources](https://github.com/infiniflow/ragflow/blob/60a93a6a3194c5f54fc2943e34e84193825a2b2f/internal/agent/component/citation_sources.go), [PDF parser](https://github.com/infiniflow/ragflow/blob/60a93a6a3194c5f54fc2943e34e84193825a2b2f/internal/deepdoc/parser/pdf/parser.go), [Office parser](https://github.com/infiniflow/ragflow/blob/60a93a6a3194c5f54fc2943e34e84193825a2b2f/internal/deepdoc/parser/office/parser.go) | Tách công cụ theo kiểu dữ liệu, xử lý theo định dạng tại worker và giới hạn lượng bằng chứng cấp cho model. |
| Kotaemon. Apache-2.0. | [Vector index](https://github.com/Cinnamon/kotaemon/blob/9ad3e4e49aa35b8acddd235918a5d9753c1cfdf9/libs/kotaemon/kotaemon/indices/vectorindex.py), [Citation QA](https://github.com/Cinnamon/kotaemon/blob/9ad3e4e49aa35b8acddd235918a5d9753c1cfdf9/libs/kotaemon/kotaemon/indices/qa/citation_qa.py) | Tách xếp hạng và chọn bằng chứng. Giữ trang và ngữ cảnh để trích dẫn. |
| Vercel AI SDK. Apache-2.0 ở license gốc. | [ToolLoopAgent](https://github.com/vercel/ai/blob/768cd3ac4d4940cfe989a32d48dd3701d2ab835e/packages/ai/src/agent/tool-loop-agent.ts), [UI stream](https://github.com/vercel/ai/blob/768cd3ac4d4940cfe989a32d48dd3701d2ab835e/packages/ai/src/ui/process-ui-message-stream.ts) | Điều kiện dừng cho tool. Giữ kiểu sự kiện tiến độ và nội dung đã kiểm chứng của SSE trong ứng dụng. |
| LangChain Docs. MIT. | [Agentic RAG](https://github.com/langchain-ai/docs/blob/020f134e2c299cda7a57dcf0b65ccce2f5c91a8e/src/oss/langgraph/agentic-rag.mdx) | Chỉ viết lại truy vấn khi còn thiếu bằng chứng và đủ ngân sách. |
| Claude Cookbooks. MIT. | [Basic workflows](https://github.com/anthropics/claude-cookbooks/blob/8ad5de647d4f0f50c95d74aabc8aa20a3f70cdd3/patterns/agents/basic_workflows.ipynb), [Evaluator optimizer](https://github.com/anthropics/claude-cookbooks/blob/8ad5de647d4f0f50c95d74aabc8aa20a3f70cdd3/patterns/agents/evaluator_optimizer.ipynb) | Giới hạn sửa bản nháp sau kiểm chứng. Giữ tác vụ đơn giản ngoài luồng truy xuất. |
| MarkItDown. MIT. | [Dispatcher](https://github.com/microsoft/markitdown/blob/06dd724d5ea980f03a25de87a02f5d25c68addd3/packages/markitdown/src/markitdown/_markitdown.py), [DOCX converter](https://github.com/microsoft/markitdown/blob/06dd724d5ea980f03a25de87a02f5d25c68addd3/packages/markitdown/src/markitdown/converters/_docx_converter.py) | Chọn parser theo định dạng và có đường dự phòng cho DOCX. |
| Docling. MIT cho code chính. | [Document converter](https://github.com/docling-project/docling/blob/a0bd0155522ad8d058d78a642f65b7fb4335a652/docling/document_converter.py), [PDF pipeline](https://github.com/docling-project/docling/blob/a0bd0155522ad8d058d78a642f65b7fb4335a652/docling/pipeline/standard_pdf_pipeline.py) | Mô hình xử lý layout, bảng và OCR dùng để đối chiếu benchmark. |
| docling.rs. MIT. | [Chunker](https://github.com/docling-project/docling.rs/blob/d454ad173d2d4d7aa64050191bd9e154ecaf6153/crates/docling-core/src/chunker.rs), [Markdown table](https://github.com/docling-project/docling.rs/blob/d454ad173d2d4d7aa64050191bd9e154ecaf6153/crates/docling-core/src/chunker/markdown_table.rs) | Giữ cấp tiêu đề và tính nguyên khối của dòng bảng. |
| PyMuPDF4LLM. AGPL-3.0 trong repo. | [PDF to Markdown](https://github.com/pymupdf/pymupdf4llm/blob/6e2675f33aab3ba18c3ed594d1a23cc2c38ab1bd/src/helpers/pymupdf_rag.py), [document layout](https://github.com/pymupdf/pymupdf4llm/blob/6e2675f33aab3ba18c3ed594d1a23cc2c38ab1bd/src/helpers/document_layout.py) | Đối chiếu metadata theo trang trong benchmark tách riêng. |

Các thay đổi triển khai bằng TypeScript, Mastra và SQL sẵn có. Kho source dùng API Mastra hiện tại. Bản Next.js được ghim lên 16.4.6 sau khi bước kiểm tra bảo mật của build báo bản 16.4.3. [Thông báo vá của Next.js](https://nextjs.org/blog/november-2026-security-release) Python của từng công cụ thử nghiệm dùng môi trường tách riêng. Nếu sau này cài parser mới, cần kiểm tra license của cả model, wheel và dependency trên image triển khai.

## Benchmark parser trên tài liệu thật

Đo một lượt chạy tiến trình nguội cho mỗi tổ hợp trên Windows. Thời gian tổng tính từ lúc tạo tiến trình. CPU là CPU time của worker. RAM là peak RSS gần đúng của tiến trình và tiến trình con theo lấy mẫu 50 ms. Các mốc văn bản là phép thử điểm kiểm tra, chưa phải độ chính xác toàn bộ văn bản hay toàn bộ ô bảng.

| Tài liệu | Parser | Tổng | CPU | RAM đỉnh | Nội dung và metadata |
|---|---|---:|---:|---:|---|
| Thông báo đăng ký học phần HK I 2026–2027 | PDFParse, lớp chữ | 5,76 s | 3,00 s | 532 MiB | 3/3 mốc, đủ 4 số trang |
| Cùng PDF | MarkItDown 0.1.10 | 19,43 s | 7,94 s | 155 MiB | 3/3 mốc trong Markdown, kết quả thử không có chỉ số trang riêng |
| Bảng học phí K29 | PDFParse, lớp chữ | 4,17 s | 2,09 s | 512 MiB | 5 trang, hầu như trống vì tài liệu dạng ảnh |
| Cùng PDF | MarkItDown 0.1.10 | 2,58 s | 2,41 s | 154 MiB | Markdown không có văn bản |
| Lịch thi KTHP tuần 19–20 | ExcelJS qua code DTU | 2,53 s | 0,70 s | 231 MiB | 740 vị trí sheet/hàng, giữ mã, khối và ngày dạng nguồn |
| Cùng XLSX | MarkItDown 0.1.10 | 8,96 s | 12,05 s | 271 MiB | 747 dòng Markdown gồm header/divider, thiếu định vị hàng gốc |
| Cùng XLSX | Docling 2.156.0 | 22,07 s | 17,33 s | 650 MiB | 752 dòng Markdown, có mã và khối nhưng thiếu định vị hàng |
| Test Plan DOCX của dự án | Mammoth qua code DTU | 2,57 s | 0,59 s | 216 MiB | 2/2 mốc văn bản, nội dung dạng chữ |
| Cùng DOCX | MarkItDown 0.1.10 | 5,66 s | 8,55 s | 194 MiB | 2/2 mốc, 125 dòng Markdown của bảng |
| Cùng DOCX | Docling 2.156.0 | 12,59 s | 8,50 s | 499 MiB | 2/2 mốc, 121 dòng Markdown của bảng |

Hai PDF là tài liệu trong kho dự án. DOCX là tài liệu thử nghiệm của nhóm. Số đo trên PDF học phí chỉ áp dụng cho lớp chữ, do benchmark này chưa chạy Tesseract tiếng Việt hoặc khôi phục bảng ảnh. Backend PDF của Docling, wheel docling.rs 2.100.1 và PyMuPDF4LLM 2.2 bị Windows Application Control chặn khi import thư viện native. Docker Desktop chưa có Linux engine hoạt động, nên RAGFlow mới được đối chiếu code.

Có thể tái hiện bằng [script benchmark parser](../scripts/benchmark-document-parsers.py). Chạy script bằng Python có psutil, truyền PDF, DOCX, XLSX thật và Python riêng của Docling hoặc docling.rs nếu có. Cột thời gian, CPU, RAM, số trang và vị trí sheet/hàng được ghi ra JSON.

## Đo câu hỏi thực tế

- Với XLSX tuần 19–20, chỉ mục chứa **723 dòng lịch hợp lệ**. Cùng mã môn và khối, trung vị 24 lần đo sau làm nóng giảm **25,47 ms xuống 1,82 ms**. Lịch và đoạn nguồn khớp với cách đọc cũ. Khi chạy thêm các suite đồng thời, phép lặp khác cho **50,82 ms xuống 2,28 ms**. [Công bố và file lịch thi của Trung tâm Khảo thí DTU](https://khaothi.duytan.edu.vn/Home/ArticleDetail/vn/148/3682/lich-thi-kthp-hk-i-20262027-tuan-1920-chinh-thuc)
- Hội thoại thực tế tra CMU-SE 403, hỏi riêng khối QIS rồi mở lại nguồn mất **106 ms, 41 ms và 12 ms** qua backend local. Cả ba lượt giữ nguyên nguồn **DL · Hàng 548**, ca **15h30 ngày 22/12/2026**. Số này chưa gồm mạng và thời gian hiển thị ở trình duyệt. [Nguồn DTU](https://khaothi.duytan.edu.vn/Home/ArticleDetail/vn/148/3682/lich-thi-kthp-hk-i-20262027-tuan-1920-chinh-thuc)
- Bản chụp có **499 dòng học phí** đã lập chỉ mục. Tra mã 410(CMU) của K29 vẫn khớp nguyên dòng và trang 5. Trung vị truy vấn SQL **1,70 ms trước và 1,78 ms sau** trên bản chụp nhỏ. Lợi ích được kiểm tra ở đây là exact match và bảo toàn nội dung, chưa thấy cải thiện thời gian đáng kể. [PDF học phí K29](https://files01.duytan.edu.vn/svruploads/cmp-duytan/639201529348748991-tb-muc-thu-hoc-phi-trinh-do-dai-hoc-doi-voi-khoa-k29-nam-hoc-20262027.pdf#page=5)
- Với bộ dữ liệu cục bộ đã có vector, đo hybrid trên bốn câu hỏi. Query embedding đầu tiên mất **2,88 s** do nạp model. Các lượt tiếp mất khoảng **18–31 ms** cho embedding, **62–211 ms** cho kho vector, tổng truy xuất ấm khoảng **132–292 ms**. Đây là thời gian truy xuất, tách riêng khỏi suy luận.
- Một lượt đọc thông báo lấy bằng chứng trong **53,80 ms**, sinh bản nháp **8,88 s**, rồi kiểm chứng Xkiro hết hạn sau **6,43 s** và SaveGate trả 503 trong **0,31 s**. Hệ thống giữ câu trả lời ở trạng thái thiếu xác minh. Hai lần đo khác ghi nhận 429 hoặc 503 ở SaveGate. Một lượt Điều 21 dẫn đúng trang 19–20 nhưng vẫn hết hạn khi kiểm chứng. [Thông báo đăng ký học phần](https://files01.duytan.edu.vn/svruploads/ktienghan-duytan/uploads/files/639224660457890797-Thong-bao-ve-viec-dang-ky-hoc-phan-HK-I-NH-26-27.pdf)
- Khi tắt các cổng AI để kiểm tra đường dự phòng, truy vấn về sĩ số mở đúng nguyên văn ở trang 2 của thông báo. Truy vấn về học hai chương trình mở Điều 21 trang 19–20. Hệ thống ghi rõ đây là phần nguồn để đối chiếu, chưa phải bản tổng hợp đã được kiểm chứng.
- Tool calling Mastra được chạy qua giao thức Chat Completions với một cổng fixture, xác nhận có lượt tool rồi lượt trả kế hoạch đúng schema. Đây là kiểm thử tích hợp giao thức. Kết quả trên model thật được ghi riêng và phụ thuộc độ ổn định của cổng AI.

### So sánh với cùng cấu hình model Railway

Chạy backend local trên bản chụp có tám phiên bản tài liệu ở trạng thái công bố, lấy thông số gateway từ cấu hình Railway. Đây là phép gọi model thật qua Xkiro và SaveGate, còn truy xuất địa phương dùng cùng chế độ từ khóa. Bảng lịch XLSX chính thức thuộc phép thử riêng bên trên.

| Lượt hỏi | Trước | Sau | Kết quả quan sát |
|---|---:|---:|---|
| Thiếu sĩ số, cần làm gì | 12,16 s | 10,16 s | Sau thay đổi, phần đối chiếu dẫn đúng trang 2. Các cổng hết hạn hoặc trả 503 trước khi có bản tổng hợp. |
| Điều 21 và thời gian học hai chương trình | 16,76 s | 9,49 s | Đã xác định đoạn nguồn trang 19–20. Lượt sau vẫn không có bản tổng hợp đã kiểm chứng. |
| Lịch thi viết tắt, bản dữ liệu không có đúng tuần | 6,93 s | 0,012 s | Sau thay đổi, backend báo thiếu lịch của tuần được yêu cầu ngay. |
| Mở nguồn sau lượt thiếu lịch | 0,45 s | 0,006 s | Sau thay đổi, mở trích dẫn của lượt trước hoặc thông báo lượt đó chưa gắn tài liệu. |
| Soạn email về lớp tự chọn bị trùng | 4,53 s | 4,54 s | Chỉ có mẫu dự phòng sau khi model hết hạn. |
| Đổi email sang tin Zalo | 1,44 s | 1,32 s | Lượt đo này cả hai nhánh không hoàn tất do cổng. Một phép lặp khác tạo được bản nhắn trong 13,14 s. |

Cổng có dao động, nên thời gian của một lần chạy không chứng minh model đã nhanh hơn. Một bản nháp thành công ghi 4.644 token đầu vào và 268 token đầu ra. Các lượt mất kết nối có thể thiếu usage, và chưa có số tiền chính xác từ gateway.

Đã bổ sung ba kịch bản độc lập vào [bộ đánh giá holdout](../scripts/assistant-holdout.json) để kiểm tra điều khoản, ngoại lệ sĩ số và trích dẫn qua nhiều lượt. Bộ kiểm thử dùng lại pipeline thật, cùng kiểm tra bằng từ khóa bắt buộc, trang nguồn và tính nguyên vẹn của trích dẫn. Mục tiêu 3–8 giây và tỷ lệ chất lượng của khối câu cần tổng hợp nhiều nguồn vẫn cần kết quả đánh giá với model hoạt động ổn định.

## Kiểm thử trên bản build

- Build production Next.js 16.4.6 thành công. Bộ hồi quy dự án có **361 đạt, 0 lỗi, 1 bỏ qua**. Lượt bỏ qua yêu cầu bộ trọng số embedding được chuẩn bị trong môi trường riêng. Chạy lại 39 kiểm thử frontend dưới bản vá Next.js đều đạt. Bộ kiểm thử 9 câu có nguồn đã duyệt đều đạt.
- Kiểm thử HTTP qua frontend production local và backend. Tạo sinh viên thử, mở trang Hỏi đáp, gửi ba lượt trong cùng hội thoại và nhận sự kiện SSE `answer`, `finished`. Cả ba lượt giữ đúng URL đã phát hành, sheet DL và hàng 548. Thời gian tổng HTTP gồm lượt đầu làm nóng trang API, còn backend được đo riêng.

| Lượt | HTTP local | Backend |
|---|---:|---:|
| Lịch thi CMU-SE 403 đúng tuần | 3,888 s | 634 ms |
| Hỏi riêng khối QIS | 180 ms | 26 ms |
| Mở lại đúng nguồn | 140 ms | 10 ms |

## Áp dụng lên dữ liệu hiện có

SQLite tạo bảng và index khi mở database. Với PostgreSQL đang hoạt động, áp dụng [migration 007](../migrations/007_document_indexes.sql). Sau đó có thể chạy `node --import tsx scripts/backfill-document-indexes.ts` trong môi trường có database đã xác định. Backfill đọc snapshot đã công bố, thêm bản ghi trang, lịch và học phí còn thiếu, không tải lại tệp gốc hay tạo lại vector. Trên bản dữ liệu thử có 8 phiên bản đang công bố, lượt đầu tạo 8 chỉ mục trang, lượt tiếp tạo 0.

Bản thay đổi đang ở workspace. Chưa chạy migration PostgreSQL trên Railway hay thay đổi dịch vụ công khai. Truy xuất SQL hiện hỗ trợ lịch thi và học phí cho các kiểu bảng có cột đã nhận diện được. Các bảng PDF scan và những mẫu bảng khác vẫn cần quy tắc nhận diện và benchmark riêng.
