# Nâng cấp và kiểm thử AI Chat DTU Academic Assistant

Ngày 06/12/2026. Mốc trước là mã nguồn nhánh main tại commit 15d341e. Kiểm thử tại máy phát triển. Bản sửa chưa triển khai lên Railway.

## Audit luồng xử lý

| Tầng | Vấn đề quan sát | Thay đổi |
|---|---|---|
| Điều phối | Câu hỏi mở lại nguồn đi qua phân loại và truy xuất. Lượt bổ sung ngắn dễ bị xử lý như câu hỏi mới khi phân loại lỗi. | LLM phân biệt lấy nguồn, sửa bản nháp, bổ sung, thay đổi và chuyển chủ đề. Lệnh nguồn trực tiếp lấy trích dẫn đã lưu trong chính hội thoại. Giữ lối xử lý nghiệp vụ đã đối chiếu. |
| Ngữ cảnh | Phản hồi lỗi chiếm bộ nhớ. Dữ kiện ban đầu có thể bị lấn bởi câu gần nhất. | Giữ thứ tự và vai người nói, ưu tiên lượt gần, duy trì thông tin người dùng đã nêu, loại nội dung phản hồi lỗi khỏi prompt. Hạn chế bỏ mất khóa và năm ghi rõ khi viết lại truy vấn. |
| Truy xuất và kiểm chứng | Trang đầu của tài liệu có thể lấn trang được yêu cầu. Hướng dẫn myDTU 2021 thiếu ngày hiệu lực nên bản đã công bố vẫn đi qua tìm kiếm chung. | Ưu tiên đúng trang khi câu hỏi nêu tên tài liệu, dùng phiên bản myDTU công bố để trả các thao tác đã đối chiếu và ghi rõ năm. Câu hỏi về giao diện hiện hành cần kiểm tra nguồn phù hợp. Giữ kiểm chứng các nhận định học vụ. |
| API | Nhà cung cấp chậm gây chờ liên tiếp ở phân loại, soạn và kiểm chứng. Payload gửi lại nhiều ngữ cảnh và bằng chứng. | Bỏ qua tạm thời cổng lỗi lặp khi có cổng khác. Giới hạn ngữ cảnh và đoạn trích gửi mô hình. Giữ cache truy xuất, dùng nhiều truy vấn song song và ưu tiên bằng chứng mới trong lần tìm bổ sung. |
| Giao diện | Luồng sự kiện cũ chỉ báo đang chờ và hoàn tất. | SSE hiển thị giai đoạn thật và gửi câu trả lời sau khi lưu. Markdown hiển thị bảng, danh sách, mã và chữ đậm. Nội dung HTML thô được hiển thị dưới dạng văn bản. |

## Phạm vi đo

- Toàn bộ gồm **102 câu độc lập và 30 kịch bản**, tổng cộng 196 lượt trên mỗi bản. Lịch sử từng kịch bản lấy từ câu trả lời thật của các lượt đã chạy. Hai bản dùng cùng bản sao SQLite có 8 tài liệu công bố và chế độ truy xuất từ khóa. Chạy khi tắt khóa API để đánh giá khả năng xử lý khi dịch vụ mô hình gián đoạn.
- Mẫu SaveGate thật gồm **33 lượt mỗi bản**, 2 câu độc lập và 9 hội thoại. Hai bản dùng cùng dữ liệu và câu hỏi, chạy hai luồng song song, tắt tìm web. Các lượt có thay đổi bổ sung trước khi hoàn tất mã được kiểm tra lại bằng một nhóm tập trung 15 lượt. Các hàng này được đánh dấu trong bảng từng câu.
- Đạt tự động yêu cầu đúng trạng thái, có các ý bắt buộc theo rubric, trích dẫn đúng cấu trúc hoặc đúng nguồn đã lưu. Đây là tỷ lệ qua rubric, không phải kết quả kiểm chứng ngữ nghĩa của mọi nhận định. p50 và p95 là độ trễ trong backend.

## Số đo trước và sau

| Bộ đo | Lượt đạt trước → sau | p50 trước → sau | p95 trước → sau | Lượt có timeout API trước → sau |
|---|---:|---:|---:|---:|
| Toàn bộ, tắt API | 67/196 → 78/196 | 0,075 → 0,040 giây | 0,142 → 0,081 giây | 0 → 0 |
| SaveGate thật, mẫu 33 lượt | 7/33 → 10/33 | 18,119 → 12,156 giây | 30,732 → 25,207 giây | 27 → 19 |
| SaveGate thật, đo lại trên mã cuối | 3/15 → 9/15 | 12,210 → 0,053 giây | 30,732 → 25,804 giây | 13 → 6 |

Toàn bộ số bài qua mọi lượt tăng từ 40/132 lên 46/132. Mẫu thật có 0 lượt hết hạn toàn yêu cầu. Một số bước API trong lượt vẫn hết hạn hoặc dẫn tới kết quả thiếu nguồn.

### Token và chi phí

- Mẫu 33 lượt ghi nhận 130,003 token vào và 2,653 token ra từ 23/58 bước có usage.
- Nhóm đo lại 15 lượt ghi nhận 23,631 token vào và 883 token ra từ 4/18 bước có usage.

Bản 15d341e chưa ghi usage theo lượt. Nhà cung cấp không trả usage cho một số lần gọi lỗi. Chưa có đơn giá theo hợp đồng để đổi sang tiền. ASSISTANT_EVAL_RATES_JSON có thể nhận đơn giá USD trên một triệu token theo khóa provider/model, với thuộc tính input và output. Báo cáo chỉ tính tiền cho những bước có cả usage và đơn giá.

### Đối chiếu nguồn và ngữ cảnh

- PDF myDTU thật có 52 trang. Tra khai báo ngoại trú dẫn trang 41, đánh giá giảng viên dẫn trang 42. Hỏi tên PDF kèm số trang cũng về trang 41. Ba lượt mất 69, 9 và 4 ms tại backend cách ly. Windows thiếu Tesseract nên dùng lớp chữ PyMuPDF để lập chỉ mục đối chiếu. Kiểm thử này không đo OCR.
- Trình duyệt kiểm tra đăng nhập, hỏi cách đăng ký học phần, xin lại nguồn và tải lại hội thoại. Bản sửa giữ URL và trang 5 theo đúng lượt trước. [Sổ tay đăng ký học tập của DTU](https://files01.duytan.edu.vn/svruploads/banctsv-duytan/b91860fe-d29f-4f6d-8963-4c9b25a9e1f6_sotaydangkyhoctapsv.pdf#page=5)
- Lượt báo rớt môn và lượt bổ sung loại môn trả được quy định đã duyệt. Lượt thêm K29 và hỏi ảnh hưởng tốt nghiệp vẫn thiếu kết luận đủ căn cứ trong mẫu thật. DTU công bố chương trình học CMU và thông báo K29, nhưng các trang này chưa xác nhận danh mục môn thay thế hoặc chương trình áp dụng cho cá nhân. [Chương trình học Hệ thống Thông tin Quản lý](https://is.duytan.edu.vn/chuong-trinh-cmu/information-system/chuong-trinh-hoc3alum/chuong-trinh-hoc-469) · [Thông báo K29](https://is.duytan.edu.vn/announcements/danh-sach-sinh-vien-k29-nganh-an-ninh-mang-ch)

## Giới hạn và kiểm thử kỹ thuật

- Một số lượt sửa ngày, bổ sung ngành và so sánh cần AI vẫn lỗi hoặc chậm. Khi AI hết hạn, dự phòng chỉ định dạng lại bản nháp ngắn có sẵn. Một bản nháp chung thiếu chi tiết từ đầu thì cần mô hình để sửa đúng theo ngữ cảnh.
- SSE gửi từng giai đoạn xử lý thật, rồi gửi lời đáp đã lưu theo một sự kiện. Nội dung nháp không được hiển thị. Mẫu SaveGate chưa đo độ trễ trên Railway, tìm web bên thứ ba hoặc Google OAuth thật.
- Regression Node đạt **346/347**, 0 lỗi, 1 bỏ qua vì thiếu embedding ghim phiên bản trong môi trường test. Kiểm tra TypeScript, build và 9/9 câu có nguồn đã duyệt đều đạt. Next.js hiện tại có cảnh báo advisory trong lúc build.

- Playwright đạt **13/13** ca. Có ca đăng nhập, gửi chat qua API thật, giữ lại trích dẫn và tải lại hội thoại. ESLint trên các tệp chính đã sửa cũng đạt.

## Chạy lại

Dùng npm run test:chat:assistant ở repo với cấu hình backend của môi trường kiểm thử. ASSISTANT_EVAL_FILTER lọc theo mã ca hoặc nhóm. ASSISTANT_EVAL_CONCURRENCY mặc định là 2. ASSISTANT_EVAL_REPORT chỉ định JSON đầu ra. ASSISTANT_EVAL_WEB=1 bật tìm web khi kiểm thử. Không cần tạo tài khoản thật.

## Số đo từng lượt với SaveGate

Các dòng có nhãn đo lại dùng kết quả ở bản cuối trong nhóm 15 lượt. Kết quả chung ở trên giữ tách riêng hai nhóm đo.

| Ca | Câu hỏi | Trước | Sau | Đạt trước → sau | Trạng thái sau |
|---|---|---:|---:|---|---|
| capabilities-1/1 (đo lại) | ban lam dc gi | 24,587 s | 0,018 s | Chưa → Đạt | conversation |
| capstone-compare/1 | capstone 1 cmu | 8,623 s | 0,181 s | Chưa → Chưa | insufficient |
| capstone-compare/2 | so với 2 khác gì | 22,098 s | 8,912 s | Chưa → Chưa | error |
| capstone-compare/3 | tài liệu trích ở đâu | 20,633 s | 18,281 s | Chưa → Chưa | insufficient |
| email-correction/1 (đo lại) | Viết email xin nghỉ học thứ Ba vì có lịch khám, môn Toán rời rạc | 4,519 s | 4,544 s | Chưa → Chưa | conversation |
| email-correction/2 (đo lại) | Đổi lại thứ Năm | 30,692 s | 10,220 s | Chưa → Chưa | insufficient |
| email-correction/3 (đo lại) | viết ngắn hơn để gửi Zalo | 30,732 s | 15,397 s | Chưa → Chưa | insufficient |
| graduation-conflict/1 | Lịch thi tốt nghiệp theo thông báo 1411 | 0,025 s | 3,540 s | Đạt → Đạt | answered |
| graduation-conflict/2 | còn ngày bắt đầu học? | 18,119 s | 10,149 s | Chưa → Chưa | insufficient |
| graduation-conflict/3 | hai mốc này giống nhau chứ? | 22,104 s | 12,166 s | Chưa → Chưa | insufficient |
| handbook-page/1 | PDF hướng dẫn sử dụng myDTU năm 2021 chỉ khai báo ngoại trú ở đâu? | 19,300 s | 22,229 s | Chưa → Chưa | insufficient |
| handbook-page/2 | xem nguồn câu vừa rồi | 22,083 s | 5,621 s | Chưa → Đạt | conversation |
| handbook-page/3 | còn đánh giá giảng viên theo cùng PDF? | 30,810 s | 10,531 s | Chưa → Chưa | insufficient |
| math-followup/1 | 12+3*4= | 0,014 s | 0,008 s | Đạt → Đạt | conversation |
| math-followup/2 | thế nếu đổi 3 thành 5 | 26,637 s | 10,002 s | Chưa → Chưa | error |
| math-followup/3 | giải thích thứ tự tính | 12,366 s | 10,300 s | Chưa → Chưa | insufficient |
| registration-scope/1 (đo lại) | Cách đăng ký học phần | 0,004 s | 0,013 s | Đạt → Đạt | answered |
| registration-scope/2 (đo lại) | đường dẫn đâu | 10,293 s | 0,001 s | Chưa → Đạt | conversation |
| registration-scope/3 (đo lại) | tóm tắt đoạn chat | 0,006 s | 0,002 s | Đạt → Đạt | conversation |
| retake-1/1 (đo lại) | tui rot 1 mon roi | 24,627 s | 0,053 s | Chưa → Đạt | answered |
| retake-profile/1 (đo lại) | tôi rớt 1 môn rồi | 12,210 s | 0,037 s | Chưa → Đạt | answered |
| retake-profile/2 (đo lại) | môn tự chọn á | 20,647 s | 0,011 s | Chưa → Đạt | answered |
| retake-profile/3 (đo lại) | k29 hệ thống thông tin quản lý | 12,073 s | 25,804 s | Chưa → Chưa | insufficient |
| retake-profile/4 (đo lại) | vậy có ảnh hưởng tốt nghiệp không | 20,682 s | 19,324 s | Đạt → Đạt | insufficient |
| retake-profile/5 (đo lại) | nguồn đâu | 12,151 s | 0,001 s | Chưa → Đạt | conversation |
| retake-profile/6 (đo lại) | soạn mail hỏi thầy đi | 15,517 s | 17,825 s | Chưa → Chưa | conversation |
| retake-profile/7 (đo lại) | ngắn lại để gửi zalo | 12,169 s | 10,055 s | Chưa → Chưa | conversation |
| study-duration/1 | Ôn cấu trúc dữ liệu ba ngày, mỗi ngày 45 phút, lập kế hoạch | 20,682 s | 18,768 s | Chưa → Chưa | insufficient |
| study-duration/2 | à chỉ còn 2 ngày thôi | 22,095 s | 14,353 s | Chưa → Chưa | insufficient |
| study-duration/3 | làm thành checklist | 20,667 s | 28,344 s | Chưa → Chưa | insufficient |
| tuition-program/1 | học phí K31 mã 102 kỳ I 2026–2027 bao nhiêu | 0,044 s | 0,086 s | Đạt → Đạt | answered |
| tuition-program/2 | nhầm, mã 402 mới đúng | 0,028 s | 0,067 s | Đạt → Đạt | answered |
| tuition-program/3 | cho xin nguồn vừa dùng | 12,208 s | 17,385 s | Chưa → Chưa | insufficient |
