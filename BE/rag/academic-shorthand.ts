// Chỉ mở rộng cách viết tắt khi cụm từ xác định được nghĩa học vụ.
export function expandAcademicShorthand(question: string) {
  return question.normalize("NFC")
    .replace(/(^|[^\p{L}\p{N}])(?:đc|dc)(?=\s+(?:gì|gi|j)(?![\p{L}\p{N}]))/giu, "$1được")
    .replace(/(^|[^\p{L}\p{N}])(?:đk|dk|điều kiện|dieu kien)\s+(?:t[\s.-]*n|tốt nghiệp|tot nghiep)(?![\p{L}\p{N}])/giu, "$1điều kiện tốt nghiệp")
    .replace(/(^|[^\p{L}\p{N}])((?:xét|xet|công nhận|cong nhan|chuẩn đầu ra|chuan dau ra|đồ án|do an|khóa luận|khoa luan)\s+)t[\s.-]*n(?![\p{L}\p{N}])/giu, "$1$2tốt nghiệp")
    .replace(/(^|[^\p{L}\p{N}])(?:(?:đk|dk)\s*hp|(?:đk|dk|đăng ký|đăng kí|dang ky|dang ki)\s+(?:hp|học phần|hoc phan|môn(?:\s+học)?|mon(?:\s+hoc)?))(?![\p{L}\p{N}])/giu, "$1đăng ký học phần")
    .replace(/(^|[^\p{L}\p{N}])gdtc(?![\p{L}\p{N}]|\s*\d)/giu, "$1giáo dục thể chất")
    .replace(/(^|[^\p{L}\p{N}])g[dđ]qp(?:[\s-]*an)?(?![\p{L}\p{N}])/giu, "$1giáo dục quốc phòng – an ninh")
    .replace(/(^|[^\p{L}\p{N}])nvqs(?![\p{L}\p{N}])/giu, "$1nvqs nghĩa vụ quân sự")
    .replace(/(^|[^\p{L}\p{N}])(?<!nghĩa vụ |nghia vu )(?:quân sự|quan su)(?![\p{L}\p{N}])/giu, "$1quân sự giáo dục quốc phòng – an ninh")
    .replace(/\bcapstone(?=[12]\b)/gi, "Capstone ")
    .replace(/(^|[^\p{L}\p{N}])cvht(?![\p{L}\p{N}])/giu, "$1cố vấn học tập")
    .replace(/\bpk(?=\s+(?:điểm|diem|bài thi|bai thi|kthp)\b)/giu, "phúc khảo");
}
