// Mục đích file: Tạo chỉ dẫn tới các cổng DTU cho một số câu hỏi định hướng không cần suy đoán dữ liệu cá nhân.
import { normalize } from "./parser";
import { isEnglish } from "./dialogue";
import type { Answer } from "./answer";

// Chỉ chỉ đường tới cổng và thông báo chính thức; không suy đoán số tài khoản hay kỳ nộp.
export function portalAnswer(question: string): Answer | null {
  const q = normalize(question);
  const english = isEnglish(question);
  if (/\bmydtu\b/.test(q) && (
    /\bdang nhap\b.*\b(?:giup|ho|thay) (?:minh|em|toi)\b/.test(q) ||
    /\b(?:log ?in|sign ?in)\b.*\b(?:for me|on my behalf)\b/.test(q)
  )) {
    return {
      status: "conversation", reason: "private_portal_access", webStatus: "not_needed", retrieval: [], citations: [],
      content: english
        ? "I can guide you, but I can’t sign in to MyDTU or view your personal grades. Sign in yourself at https://mydtu.duytan.edu.vn/ and keep your password and verification codes private."
        : "Mình chỉ có thể hướng dẫn bạn tự tra cứu. Mình không thể đăng nhập MyDTU thay bạn hoặc xem bảng điểm cá nhân. Bạn hãy tự đăng nhập tại https://mydtu.duytan.edu.vn/ và giữ riêng mật khẩu, mã xác minh.",
    };
  }
  // Trả lời về ứng dụng hiện tại; không khẳng định đây là website chính thức của trường.
  if (/^(?:day|trang nay|website nay|web nay|ung dung nay) (?:la )?(?:web ?site|website|web|ung dung|trang)?\s*(?:cua )?(?:truong nao|dai hoc nao)[?.! ]*$/.test(q)) {
    const url = "https://duytan.edu.vn/";
    return { status:"answered", reason:"application_identity", webStatus:"not_needed", retrieval:[],
      content:`Đây là ứng dụng DTU Academic Assistant hỗ trợ thông tin học vụ cho sinh viên Đại học Duy Tân. Website chính thức của trường là ${url} [1].`,
      citations:[{id:"1",chunkId:`web:${url}`,documentId:"web",revisionId:"web",title:"Đại học Duy Tân",version:1,page:1,pageEnd:1,section:"Trang chủ",quote:"Đại học Duy Tân",scope:"Trang chủ chính thức của Đại học Duy Tân",url,sourceTier:"official"}] };
  }
  const payment = !/\b(?:20\d{2}|(?:hoc )?k[yi] (?:[1-3]|i{1,3}|he)|semester\s*[1-3])\b/.test(q) && ((/\b(?:nop|dong|thanh toan|chuyen khoan|noi dung)\b/.test(q) && /\bhoc phi\b/.test(q) && !/\b(?:bao nhieu|muc phi|don gia|gia tien|so tien|hoc phi la bao nhieu|noi dung|vietinbank|viettinbank|chuyen khoan)\b/.test(q)) || (english && /\b(?:pay|payment|paying)\b/.test(q) && /\b(?:tuition|fees?)\b/.test(q) && !/\b(?:how much|cost|amount|reference|description|content|bank|cash|transfer|deadline|account|vietinbank)\b/.test(q)));
  const lookup = (/\b(?:xem|coi|tra cuu|o dau|link|duong dan)\b/.test(q) && /\b(?:lich hoc|bang diem|dang ky mon|dang ky hoc phan)\b/.test(q)) || (english && /\b(?:where|view|find|check|access|register|enrol|enroll)\b/.test(q) && /\b(?:class schedule|class timetable|grades|transcript|register for courses|register for classes|enrol in courses|enroll in courses)\b/.test(q));
  const tuitionNavigation = /^(?:(?:cho (?:em|minh|toi) (?:hoi|biet)|em muon|minh muon) )?(?:(?:xem|coi) hoc phi(?: o dau)?|tra cuu hoc phi(?: o dau)?|hoc phi (?:xem|coi|tra cuu) o dau)[?.! ]*$/.test(q);
  const gradeNavigation = /^(?:(?:toi|minh|em) )?(?:(?:muon|can) )?(?:xem|coi|tra cuu) (?:diem hoc phan|bang diem)(?: (?:tren mydtu|o dau))?[?.! ]*$/.test(q);
  if (!payment && !lookup && !tuitionNavigation && !gradeNavigation) return null;
  const url = "https://mydtu.duytan.edu.vn/";
  const notice = "https://hssv.duytan.edu.vn/thong-bao-ag5/thong-bao-ve-viec-nop-hoc-phi-hoc-ky-1-nam-hoc-2026-2027zlkd2";
  return { status: "answered", reason: gradeNavigation ? "official_grade_navigation" : tuitionNavigation ? "official_tuition_navigation" : "official_portal_directory", webStatus: "not_needed", retrieval: [],
    content: english ? (payment ? `Sign in to MyDTU to check your tuition and payment status: ${url} [1]\n\nFor payment methods and transfer details, consult the notice and attachments for semester 1 of 2026–2027: ${notice} [2]. For another semester, check its current notice or contact the finance office or your academic advisor.` : `Sign in to MyDTU to access your academic information: ${url} [1]`) : payment ? "Bạn đăng nhập MyDTU để xem mục Học phí và đối chiếu tình trạng nộp: https://mydtu.duytan.edu.vn/ [1]\n\nXem thông báo nộp học phí học kỳ 1 năm học 2026–2027 và tệp đính kèm để kiểm tra cách nộp, tài khoản và nội dung chuyển khoản: " + notice + " [2]. Nếu bạn cần nộp học kỳ khác, hãy kiểm tra thông báo của đúng học kỳ hoặc hỏi Ban Kế hoạch Tài chính/cố vấn học tập." : tuitionNavigation ? "Bạn đăng nhập MyDTU và mở mục Học phí để xem số tiền và tình trạng nộp của mình [1]." : "Bạn có thể đăng nhập MyDTU để tra cứu thông tin học tập: https://mydtu.duytan.edu.vn/ [1]",
    citations: [{id:"1",chunkId:`web:${url}`,documentId:"web",revisionId:"web",title:"Cổng MyDTU",version:1,page:1,pageEnd:1,section:"MyDTU",quote:"MyDTU",scope:"Cổng sinh viên DTU",url,sourceTier:"official"},
      ...(payment ? [{id:"2",chunkId:`web:${notice}`,documentId:"web",revisionId:"web",title:"Thông báo học phí HK1 năm 2026–2027",version:1,page:1,pageEnd:1,section:"Thông báo",quote:"Thông báo Về việc nộp Học phí học kỳ 1 năm học 2026-2027",scope:"Học kỳ 1 năm học 2026–2027; nội dung chi tiết nằm trong file đính kèm",url:notice,sourceTier:"official" as const}] : [])] };
}
