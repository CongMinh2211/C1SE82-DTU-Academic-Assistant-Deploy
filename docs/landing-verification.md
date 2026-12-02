# Kiểm chứng Landing Page DTU Academic Assistant

Ngày thực hiện: 02/12/2026. Mã nguồn được kiểm tra tại checkout railway-clarification; bản production build được khởi động cục bộ cùng backend thật và SQLite tạm.

## Kết quả thực tế

| Kiểm tra | Kết quả | Phạm vi và quan sát |
| --- | --- | --- |
| npm run lint | Pass | Không lỗi và không cảnh báo sau khi sửa reset ngôn ngữ theo tài khoản, cấu hình đường dẫn FE và một biểu thức dọn môi trường trong test email. |
| npm run typecheck | Pass | Next typegen và TypeScript noEmit. |
| npm run build | Pass | Production build hoàn tất; `/` và `/tiep-tuc` là route động. Next.js có cảnh báo bảo mật phiên bản 16.4.3, cần xử lý cập nhật riêng. |
| Frontend tests | 39/39 Pass | Bao gồm lưu/đọc/lấy một lần câu hỏi chờ, hết hạn, dữ liệu hỏng và storage bị chặn. |
| Auth backend tests | 7/7 Pass | google-config, google-link-recovery, google-password-setup với SQLite tạm, không gửi email thật. |
| Browser tests | 10/10 nhóm Pass | Chrome headless trên production build; tên nhóm và kết quả bên dưới. |

## Các nhóm trình duyệt

1. Landing công khai tại `/`: desktop 1440 px, tablet 820 px, mobile 390 px và 320 px. Không sidebar, không hồ sơ cá nhân, không gọi `/api/app/*`, không tràn ngang, không có lỗi JavaScript được ghi nhận trên Landing.
2. Session storage bị chặn: hiển thị lỗi, giữ câu hỏi trong ô nhập, không điều hướng hoặc gọi AI.
3. Chọn chủ đề: giữ đúng câu hỏi qua lần tải lại trang đăng nhập; câu hỏi không nằm trong URL.
4. Khách truy cập trang Student, Admin hoặc `/tiep-tuc` bị yêu cầu đăng nhập; POST chat trực tiếp trả 401.
5. Câu hỏi chứa dữ liệu cá nhân giả được giữ khi chuyển đăng nhập → đăng ký → đăng nhập. Sai mật khẩu không gọi chat. Đúng mật khẩu gọi chat đúng một lần; tải lại không gọi thêm.
6. Đăng ký tài khoản mới thật trong SQLite tạm giữ câu hỏi gợi ý và chuyển tiếp một lần tới chat.
7. Google OAuth: backend sinh yêu cầu OAuth với callback `/tiep-tuc`, không kèm câu hỏi. Mô phỏng bước hoàn tất Google bằng phiên đăng nhập kiểm thử hợp lệ; câu hỏi được chuyển tiếp một lần.
8. Lỗi/hủy Google giữ câu hỏi; callback với code/state giả không tạo phiên đăng nhập.
9. Student/Admin đăng nhập giữ điều hướng theo vai trò khi không có câu hỏi chờ; mở `/` sau đăng nhập đi tới hỏi đáp. Student không được vào quản trị, Admin vẫn vào được.
10. Chat trả 503: hiển thị lỗi và khôi phục câu hỏi; sau tải lại bản nháp vẫn có, không tự gửi lại.

## Giới hạn kiểm chứng

- Chat API được giả lập ở trình duyệt để kiểm tra giữ câu hỏi, response và số lần gọi. Không dùng test này làm bằng chứng chất lượng câu trả lời AI/RAG thật.
- Google OAuth chỉ kiểm chứng yêu cầu thật do backend sinh và bước quay về được mô phỏng; chưa đăng nhập Google thật bằng tài khoản bên ngoài, chưa kiểm tra Safari/iOS thật.
- Chưa cấu hình tên miền mới vì người dùng chưa cung cấp tên miền đã cấp. Đã giữ URL tương đối, cookie cùng origin và cấu hình HTTPS/Better Auth hiện tại. Hướng dẫn cấu hình tên miền nằm trong README.
- Không thay schema, dữ liệu production hoặc thuật toán RAG. Không chỉnh cấu hình Railway/Google Cloud trong phần triển khai Landing.
- Cảnh báo bảo mật Next.js là thông báo thực từ lệnh build, không phải kết quả kiểm thử chức năng; cần đánh giá và nâng phiên bản phù hợp.

## Bằng chứng và chạy lại

- Script: `tests/landing.e2e.mjs`; lệnh `npm.cmd run test:landing` sau `npm.cmd ci` và `npm.cmd run build`.
- Chạy thực tế lưu ảnh desktop/tablet/mobile và `results.json` tại `D:\documents\Capstone 1\_work\landing-qa-final`.
- Log frontend, xác thực, lint, typecheck và build nằm trong `_work/landing-*.log`.
- Script mặc định ghi kết quả vào `test-results/landing`; vị trí này được loại khỏi Git. Mọi tài khoản và dữ liệu kiểm thử nằm trong SQLite tạm, không phải dữ liệu người dùng.
