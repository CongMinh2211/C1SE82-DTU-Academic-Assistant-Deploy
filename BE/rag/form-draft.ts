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
