# Thử nghiệm model cho trợ lý DTU — 07/12/2026

Đây là thử nghiệm cục bộ; không thay đổi cấu hình hoặc triển khai production. Không lựa chọn model chỉ dựa vào tên hoặc danh sách quảng cáo.

## Cách chạy lại

Chạy `node --import tsx scripts/benchmark-model-capabilities.ts` với `APP_DATA_DIR` trỏ đến bản sao kho tài liệu đã lập chỉ mục, `RAG_LEXICAL_ONLY=true`, và biến khóa provider được cấu hình ở môi trường. Không đưa khóa vào file hay Git. Có thể giới hạn model bằng `BENCHMARK_MODELS` (các tên phân tách bằng dấu phẩy), và đặt đường dẫn đầu ra bằng `BENCHMARK_REPORT`. Mặc định kết quả được lưu vào `test-results/model-capabilities.json`.

Script đọc danh sách model, chọn tối đa năm đoạn nguồn từ kho cục bộ, đưa cùng một hội thoại ngắn cho từng model, rồi thử JSON, gọi công cụ, streaming và tham số reasoning nếu lượt học vụ thành công. Mỗi phép thử được ghi kèm trạng thái và thời gian; không thực thi công cụ hay phát nội dung suy luận. Việc bỏ qua phép thử sau lỗi phải được hiểu là **chưa biết**, không phải không hỗ trợ. Response 200 cho `reasoning_effort` không chứng minh gateway đã chuyển tiếp hoặc model đã suy luận sâu hơn. Không có phép thử vision, parallel tool calling, token tối đa hay rate limit; `/models` chỉ là metadata nhà cung cấp tự công bố. Script lưu câu trả lời và đoạn tài liệu, do đó chỉ dùng với dữ liệu được phép gửi tới provider và kiểm soát quyền truy cập file báo cáo.

## Kết quả quan sát ban đầu

- Xkiro `/v1/models` liệt kê đủ sáu model Qwen được yêu cầu, mỗi model khai báo context 1.000.000 token. Một lần gọi học vụ đối với từng model đều trả HTTP 503 sau khoảng 2,9–3,5 giây. Các tính năng khác và chất lượng của chúng chưa xác minh được.
- SaveGate liệt kê `gpt-5.4` và `gpt-4.1-mini`. GPT-5.4 trả HTTP 429 trong phép thử học vụ (9,54 giây), nên chưa có kết quả chất lượng.
- GPT-4.1-mini trả HTTP 200 cho câu hỏi học vụ (9,09 giây), một lời gọi công cụ, streaming và JSON object. Một lần thử `reasoning_effort=medium` được chấp nhận nhưng không có bằng chứng nó có tác dụng. Thử JSON đầu tiên thiếu chỉ dẫn trả JSON và trả 400; sau khi sửa yêu cầu, trả 200 với JSON hợp lệ.
- Câu trả lời học vụ trực tiếp của GPT-4.1-mini diễn đạt sai hoặc thiếu điều kiện trong nguồn. Đây là phép thử model thô không có verifier; không dùng làm câu trả lời học vụ và không bỏ bước kiểm chứng.
- Đây chỉ là một lượt cho mỗi model, không đủ tính độ ổn định, P50/P95 đáng tin cậy, tính năng đa lượt hay chọn model production. Chưa có giá API được xác minh nên không ước tính chi phí.

## Đo pipeline thực tế trên bản sao dữ liệu

Hai hội thoại holdout (6 lượt) với GPT-4.1-mini qua SaveGate: trước và sau thay đổi phân loại nguồn đều đạt 5/6 kiểm tra tự động, có một lượt rút ngắn văn bản không đạt. P95 tương ứng 8,66 giây và 1,83 giây; số mẫu quá nhỏ, có khả năng cache provider, không kết luận cải thiện tốc độ. Chỉ bốn bước có usage, tổng 4.053 token đầu vào và 504 token đầu ra ở mỗi lượt chạy; chưa có giá để tính chi phí.

Một hội thoại khác về học hai chương trình sau thay đổi: 19,43 giây có trả lời; 26,07 giây không qua kiểm chứng; 10,08 giây chỉ có trích đoạn. Chưa đạt mục tiêu. Dữ liệu cục bộ và production khác nhau, không so sánh trực tiếp thời gian giữa chúng. Mọi kết luận về nguồn và tính đầy đủ cần được con người đối chiếu với văn bản gốc.

## Tham khảo

- [xKiro: Reasoning](https://docs.xkiro.com/guides/reasoning/) nói các model có thể bỏ qua hoặc diễn giải khác nhau tham số mức suy luận.
- [QwenCloud: Thinking](https://docs.qwencloud.com/developer-guides/text-generation/thinking) phân biệt model có thể bật/tắt và model luôn thinking; không khẳng định gateway khác chuyển tiếp tham số.
- [OpenAI: Reasoning](https://developers.openai.com/api/docs/guides/reasoning) mô tả khả năng ở API OpenAI; không mặc định áp dụng cho gateway tương thích.
