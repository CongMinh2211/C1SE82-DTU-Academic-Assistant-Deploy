export const starterHtmlPage = [
  "Lưu ví dụ này thành `index.html` rồi mở bằng trình duyệt. Thẻ `<h1>` tạo tiêu đề và `<p>` tạo đoạn văn.",
  "",
  "```html",
  "<!doctype html>",
  '<html lang="vi">',
  '<meta charset="utf-8">',
  "<title>Trang đầu tiên</title>",
  "<h1>Xin chào!</h1>",
  "<p>Đây là trang HTML đầu tiên của mình.</p>",
  "</html>",
  "```",
].join("\n");

export const courseRegistrationFormDetails = [
  "Mở **trang 1** của PDF để điền Phiếu đăng ký học phần [1].",
  "",
  "1. Ghi học kỳ, năm học, thông tin sinh viên, ngành, chuyên ngành và số tín chỉ đã đăng ký.",
  "2. Ghi lý do và điền mỗi học phần vào một dòng. Ví dụ, một dòng có dạng `[Mã học phần] | [Tên học phần] | [Số tín chỉ] | [Mã lớp]`.",
  "3. Ký ở ô Sinh viên rồi nộp tại **Phòng Tổng hợp của trường đào tạo**, theo ghi chú trên mẫu [1].",
].join("\n");

export function registrationFormHtml(course: boolean) {
  const title = course ? "Phiếu đăng ký học phần" : "Biểu mẫu đăng ký";
  const fields = course ? [
    ["student-id", "Mã số sinh viên"], ["name", "Họ và tên"],
    ["term", "Học kỳ và năm học"], ["course", "Mã và tên học phần"],
    ["credits", "Số tín chỉ"], ["group", "Mã lớp"],
  ] : [["name", "Họ và tên"], ["email", "Email"]];
  const opening = course
    ? "Đây là bản HTML minh họa dựa trên mẫu DTU [1]. Dùng PDF gốc khi làm thủ tục."
    : "Đây là biểu mẫu HTML mẫu. Bạn có thể lưu thành `dang-ky.html` rồi mở bằng trình duyệt.";
  return [
    opening,
    "Các ô nhập chỉ chạy trên trang này. Nút Đặt lại xóa dữ liệu đã nhập.",
    "",
    "```html",
    "<!doctype html>",
    '<html lang="vi">',
    '<meta charset="utf-8">',
    `<title>${title}</title>`,
    "<form>",
    `  <h1>${title}</h1>`,
    ...fields.flatMap(([id, label]) => [
      `  <label for="${id}">${label}</label>`,
      `  <input id="${id}" name="${id}" type="${id === "email" ? "email" : "text"}"><br>`,
    ]),
    '  <label for="notes">Lý do hoặc ghi chú</label>',
    '  <textarea id="notes" name="notes"></textarea><br>',
    '  <button type="reset">Đặt lại</button>',
    "</form>",
    "</html>",
    "```",
  ].join("\n");
}
