// Tùy chọn ngôn ngữ được lưu theo tài khoản; khóa cũ hỗ trợ chuyển dữ liệu trình duyệt.
export type UiLanguage = "vi" | "en" | "hi";
export function languageKey(userId?: string | null) { return `dtu:language:${userId || "guest"}`; }
export function parseLanguage(value: string | null): UiLanguage { return value === "en" || value === "hi" ? value : "vi"; }
export const languageNames = {vi:"Tiếng Việt",en:"English",hi:"हिन्दी"} as const;
export const languageText = {
  vi: {settings:"Cài đặt", description:"Quản lý tài khoản, phương thức đăng nhập và phiên hoạt động.", navigation:"TÙY CHỈNH TÀI KHOẢN",account:"Tài khoản",security:"Bảo mật",appearance:"Giao diện",language:"Ngôn ngữ",notifications:"Thông báo",data:"Dữ liệu & quyền riêng tư", languageIntro:"Chọn ngôn ngữ cho khu vực điều hướng và cài đặt.", appLanguage:"Ngôn ngữ giao diện", languageHelp:"Áp dụng cho các phần đã được dịch.", aiLanguage:"Ngôn ngữ trả lời của AI", aiHelp:"Nếu dịch không kiểm chứng được, hệ thống sẽ giữ câu trả lời gốc.", auto:"Theo câu hỏi", scope:"Đã dịch một phần giao diện sinh viên. Một số trang, tài liệu và nội dung trả lời có thể vẫn dùng tiếng Việt. Lựa chọn được lưu theo tài khoản.",saved:"Đã lưu ngôn ngữ vào tài khoản.", error:"Không thể lưu cài đặt ngôn ngữ."},
  en: {settings:"Settings",description:"Manage your account, sign-in and active sessions.",navigation:"ACCOUNT SETTINGS",account:"Account",security:"Security",appearance:"Appearance",language:"Language",notifications:"Notifications",data:"Data & privacy",languageIntro:"Choose the language for navigation and settings.",appLanguage:"Interface language",languageHelp:"Applies to translated areas.",aiLanguage:"AI response language",aiHelp:"If translation cannot be verified, the original answer is retained.",auto:"Follow question",scope:"Parts of the student interface are translated. Some pages, source documents and answers may still be in Vietnamese. This choice is saved to your account.",saved:"Language saved to your account.",error:"Could not save the language setting."},
  hi: {settings:"सेटिंग्स",description:"अपना खाता, साइन-इन और सक्रिय सत्र प्रबंधित करें।",navigation:"खाता सेटिंग्स",account:"खाता",security:"सुरक्षा",appearance:"दिखावट",language:"भाषा",notifications:"सूचनाएँ",data:"डेटा और गोपनीयता",languageIntro:"नेविगेशन और सेटिंग्स के लिए भाषा चुनें।",appLanguage:"इंटरफ़ेस की भाषा",languageHelp:"अनुवादित भागों पर लागू होता है।",aiLanguage:"AI के उत्तर की भाषा",aiHelp:"अनुवाद सत्यापित न होने पर मूल उत्तर दिखाया जाएगा।",auto:"प्रश्न की भाषा",scope:"छात्र इंटरफ़ेस के कुछ भागों का अनुवाद किया गया है। कुछ पृष्ठ, स्रोत और उत्तर अभी वियतनामी में हो सकते हैं। चयन आपके खाते में सहेजा जाता है।",saved:"भाषा आपके खाते में सहेजी गई।",error:"भाषा सेटिंग सहेजी नहीं जा सकी।"},
} as const;
export const navigationText: Record<string, Record<UiLanguage,string>> = {
 "Trang chủ":{vi:"Trang chủ",en:"Home",hi:"मुखपृष्ठ"},"Hỏi đáp học vụ":{vi:"Hỏi đáp học vụ",en:"Academic chat",hi:"शैक्षणिक चैट"},"FAQ & thủ tục":{vi:"FAQ & thủ tục",en:"FAQs & procedures",hi:"प्रश्न और प्रक्रियाएँ"},"Lịch sử hỏi đáp":{vi:"Lịch sử hỏi đáp",en:"Chat history",hi:"चैट इतिहास"},"Gửi góp ý":{vi:"Gửi góp ý",en:"Send feedback",hi:"प्रतिक्रिया भेजें"},"Tài khoản":{vi:"Tài khoản",en:"Account",hi:"खाता"},"Cài đặt":{vi:"Cài đặt",en:"Settings",hi:"सेटिंग्स"},"Tổng quan":{vi:"Tổng quan",en:"Overview",hi:"अवलोकन"},"Tài liệu & nguồn":{vi:"Tài liệu & nguồn",en:"Documents & sources",hi:"दस्तावेज़ और स्रोत"},"Xử lý tài liệu":{vi:"Xử lý tài liệu",en:"Document processing",hi:"दस्तावेज़ प्रसंस्करण"},"Quản lý FAQ":{vi:"Quản lý FAQ",en:"Manage FAQs",hi:"प्रश्न प्रबंधित करें"},"Phản hồi":{vi:"Phản hồi",en:"Feedback",hi:"प्रतिक्रिया"},"Thống kê":{vi:"Thống kê",en:"Statistics",hi:"आँकड़े"},"Lịch sử & nhật ký":{vi:"Lịch sử & nhật ký",en:"History & audit",hi:"इतिहास और लॉग"}
};

export const answerLanguageNames = {
  ...languageNames,
  "en-GB": "English (UK)",
  "en-AU": "English (Australia)",
  th: "ไทย",
  ja: "日本語",
  lo: "ລາວ",
  ko: "한국어",
  zh: "简体中文",
} as const;
export type AnswerLanguage = "auto" | keyof typeof answerLanguageNames;
export function answerLanguageKey(userId?: string | null) { return `dtu:answer-language:${userId || "guest"}`; }
export function parseAnswerLanguage(value: string | null): AnswerLanguage { return value && Object.hasOwn(answerLanguageNames, value) ? value as keyof typeof answerLanguageNames : "auto"; }
