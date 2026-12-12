# DTU Academic Assistant

Ứng dụng học vụ của nhóm C1SE.82, gồm giao diện Next.js trong `FE`, backend TypeScript trong `BE`, migration và các script vận hành. Bí mật cấu hình chỉ nằm ở môi trường máy chủ.

## Landing Page và tiếp tục câu hỏi

- `/` là trang công khai, dùng chung `HomeHero` và `ContactFooter` với `/sinh-vien`; không dựng sidebar, hồ sơ hoặc lịch sử trên Landing Page.
- Khách gửi câu hỏi/chọn gợi ý: lưu `{question, id, createdAt}` vào `sessionStorage` với khóa `dtu-pending-question-v1`, rồi đi qua `/tiep-tuc` tới đăng nhập. Câu hỏi không nằm trong URL, cookie hoặc callback OAuth.
- Đăng nhập/đăng ký bằng email: sau khi kiểm tra phiên qua API `me`, tiếp tục tới hỏi đáp nếu có câu hỏi hợp lệ; nếu không, giữ điều hướng theo vai trò hiện có.
- Google vẫn xác thực bằng Better Auth tại `/api/auth/callback/google`. Sau thành công, callback nội bộ đi tới `/tiep-tuc`, đọc câu hỏi trong cùng tab và chuyển tới hỏi đáp. Lỗi/hủy OAuth không xóa câu hỏi.
- Câu hỏi chờ có hiệu lực 30 phút, tối đa 2.500 ký tự. Nếu trình duyệt chặn lưu phiên, Landing hiển thị lỗi và giữ nội dung trong ô nhập.
- Chat chỉ lấy câu hỏi chờ khi đã có người dùng xác thực, lấy một lần và dùng UUID đã lưu làm `requestId`. Backend tiếp tục dùng cơ chế idempotency hiện có. Lỗi AI giữ bản nháp; tải lại không tự gửi thêm lần nữa.
- Người đã đăng nhập mở `/` được chuyển thẳng tới hỏi đáp. Phân quyền Student/Admin, API và luồng RAG giữ nguyên.

## Cài đặt và chạy

Dùng Node.js 24 và npm. Trong PowerShell dùng `npm.cmd` để tránh lỗi execution policy của `npm.ps1`.

```powershell
npm.cmd ci
Copy-Item .env.example .env.local
```

Điền biến môi trường phù hợp trước khi chạy; không chép credential production vào source. Các lệnh vận hành đầy đủ nằm trong `package.json`. Lệnh frontend `npm.cmd run dev`; backend `npm.cmd run start:be` cần cấu hình DB/migration tương ứng. Thư mục dữ liệu, tài liệu RAG, model và backup được cung cấp riêng.

## Railway và tên miền HTTPS

- FE trỏ `BACKEND_INTERNAL_URL` tới backend riêng; backend giữ `BETTER_AUTH_SECRET`, khóa AI, thông tin DB và email.
- Với tên miền riêng, đặt `BETTER_AUTH_URL=https://ten-mien-cua-ban` tại backend. Origin này được cấu hình xác thực cho phép qua `appOrigins`. Giữ HTTPS và cấu hình cookie bảo mật hiện có.
- Đăng ký chính xác URI `https://ten-mien-cua-ban/api/auth/callback/google` trong Google Cloud. `/tiep-tuc` chỉ là route nội bộ sau xác thực, không phải Google callback URI.
- Landing, trang đăng nhập và OAuth phải quay về cùng origin/cùng tab. `sessionStorage` không chia sẻ giữa hai tên miền khác nhau; dùng một tên miền chính thống nhất khi thử luồng giữ câu hỏi.
- Không thay cấu hình Railway hoặc Google Cloud bằng một tên miền ví dụ chưa được cấp.

## Tài liệu và tốc độ hỏi đáp trên Railway

- Dịch vụ backend dùng `RAILWAY_DOCKERFILE_PATH=Dockerfile.render`. Image cài MarkItDown từ commit đã ghim trong `requirements-markitdown.txt`; worker chuyển DOCX bằng dữ liệu cục bộ. Backend chạy ngoài Docker có thể đặt `MARKITDOWN_PYTHON` tới Python đã cài gói.
- Worker chuẩn hóa PDF, DOCX và XLSX thành nội dung Markdown khi lập chỉ mục. PDF giữ trang thật và OCR khi cần, Excel giữ sheet/hàng/ô và bỏ sheet ẩn, Word giữ tiêu đề và bảng. File gốc vẫn phục vụ đối chiếu. Tài liệu cũ có thể dùng **Lập chỉ mục lại**; bản đang công bố tiếp tục được dùng đến khi duyệt bản mới.
- Chat tra các đoạn đã lập chỉ mục và kiểm chứng trích dẫn. Tra cứu lịch có cấu trúc có thể trả ngay từ kho. Với câu cần tổng hợp nguồn, bước soạn nháp có tối đa 60 giây, bước kiểm chứng có tối đa 12 giây và ngân sách toàn lượt là 105 giây. Ngân sách tìm web là 8,5 giây.
- Khi SaveGate dùng `qwen/qwen3.8-max:free`, chatbot mặc định thử `qwen/qwen3.5-flash:free` trước rồi dùng model hiện tại nếu cần và còn thời gian. `SAVEGATE_FAST_MODEL` cho phép đổi model ưu tiên hoặc để trống để tắt lượt thử đó.

## Kiểm thử

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
node --import tsx --test FE/tests/*.test.ts
npm.cmd run test:landing
```

`test:landing` cần Chrome cài trên máy và dependency `playwright`; chạy trên bản đã build. Có thể dùng Chromium của Playwright bằng cách cài trình duyệt (`npx.cmd playwright install chromium`) rồi đặt `BROWSER_CHANNEL=chromium`. Không cần server hoặc tài khoản thật: script tự khởi động FE/BE và tạo SQLite cùng tài khoản giả trong thư mục tạm. Test không gọi nhà cung cấp AI; response chat được giả lập để kiểm tra UI và số lần gửi.

Bộ test bao gồm khách truy cập, responsive, lưu trữ bị chặn, chọn chủ đề, chuyển đăng nhập/đăng ký, đăng ký thật trên SQLite tạm, đăng nhập email, callback Google mô phỏng, callback giả mạo, Student/Admin và lỗi chat. Test Google dùng URL OAuth thật được backend sinh với credential giả, sau đó mô phỏng bước trả về bằng một phiên kiểm thử hợp lệ. Chưa xác nhận đăng nhập Google thật bằng tài khoản bên ngoài hoặc Safari/iOS thật.

Ảnh và kết quả được ghi vào `test-results/landing`, không commit dữ liệu kết quả hoặc tài khoản. Dùng `LANDING_EVIDENCE_DIR` để đổi nơi lưu. `LANDING_CASE` lọc tên một nhóm test nếu cần chẩn đoán.

## Các file thay đổi cho Landing Page

- `FE/app/page.tsx`, `FE/app/tiep-tuc/page.tsx`: route công khai và tiếp tục sau xác thực.
- `FE/features/landing/landing-page.tsx`: header, giới thiệu, chủ đề, tính năng và quy trình.
- `FE/features/student/home-hero.tsx`, `contact-footer.tsx`, `home.tsx`: tách và tái sử dụng nhận diện DTU.
- `FE/lib/pending-question.ts`, `routes.ts`: lưu câu hỏi và route nội bộ.
- `FE/features/auth/login-page.tsx`, `auth-continue.tsx`: email/đăng ký/Google tiếp tục câu hỏi.
- `FE/features/chat/hooks/use-chat-controller.ts`: chỉ nhận câu hỏi sau xác thực, giữ requestId và chống tự gửi lại.
- `FE/lib/server-api.ts`, `FE/components/app-provider.tsx`: khách không có cookie không gọi backend phiên; reset lựa chọn theo tài khoản và giao diện sáng cho trang công khai.
- `FE/app/globals.css`: bố cục responsive, trạng thái bàn phím và kiểu Landing.
- `FE/tests/pending-question.test.ts`, `tests/landing.e2e.mjs`: kiểm thử bộ nhớ phiên và luồng trình duyệt.
- `package.json`, `package-lock.json`, `eslint.config.mjs`: lệnh/dependency test và cấu hình đường dẫn FE cho lint.
- `BE/tests/mail.test.ts`: sửa cách khôi phục biến môi trường trong test để không còn cảnh báo lint; không thay logic email production.

Kết quả kiểm tra thực tế và giới hạn được ghi trong `docs/landing-verification.md`.
