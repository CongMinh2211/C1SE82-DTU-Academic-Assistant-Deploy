import type { UiLanguage } from "@/lib/language";

type ModalCopy = {
  title: string;
  heroTitle: string;
  heroDesc: string;
  badges: [string, string, string];
  cards: Array<{ icon: string; title: string; body: string }>;
  tipsHeading: string;
  tips: string[];
  noteTitle: string;
  noteBody: string;
  adminNote: string;
};

const COPY: Record<UiLanguage, ModalCopy> = {
  vi: {
    title: "Thông tin & Hướng dẫn trợ lý DTU",
    heroTitle: "DTU Academic Assistant",
    heroDesc:
      "Trợ lý học vụ thông minh hỗ trợ sinh viên Đại học Duy Tân tra cứu quy chế, học phần, học phí, thủ tục và soạn thảo nội dung học tập.",
    badges: ["Đa ngôn ngữ VI / EN", "Trích dẫn nguồn gốc", "Nhớ ngữ cảnh"],
    cards: [
      {
        icon: "📘",
        title: "Tra cứu học vụ & quy chế",
        body: "Giải đáp điều kiện đăng ký học phần, học đồng thời, tín chỉ, điểm số, tốt nghiệp, lịch thi, học phí và hướng dẫn sử dụng myDTU.",
      },
      {
        icon: "🧠",
        title: "Hội thoại nhớ ngữ cảnh",
        body: "Ghi nhớ khóa học (K28–K31), ngành, điểm GPA và môn học bạn đã nêu để hiểu các câu hỏi tiếp theo như “em 2,6 thì sao?”, tự cập nhật khi đổi thông tin hoặc chuyển chủ đề.",
      },
      {
        icon: "🔎",
        title: "Đối chiếu & mở nguồn gốc",
        body: "Ưu tiên tài liệu PDF, bảng biểu và thông báo chính thức của DTU; mỗi nhận định quan trọng đều kèm thẻ [1], [2] mở đúng trang gốc và cho phép bật tìm thêm trên toàn web.",
      },
      {
        icon: "🎙️",
        title: "Soạn thảo & giọng nói",
        body: "Hỗ trợ soạn hoặc rút gọn email/tin nhắn gửi giảng viên, tóm tắt hay giải thích dễ hiểu hơn; nhận giọng nói song ngữ Việt – Anh và đọc lại câu trả lời.",
      },
    ],
    tipsHeading: "Mẹo hỏi nhanh & chính xác",
    tips: [
      "Nêu rõ khóa (ví dụ K29, K30), ngành học và năm học để trợ lý lọc đúng quy chế áp dụng.",
      "Có thể hỏi ngắn tiếp nối hội thoại (“môn tự chọn á”, “vậy 2,8 thì sao?”, “nguồn đâu?”).",
      "Bấm vào thẻ trích dẫn [1], [2] hoặc bảng Nguồn tham khảo bên phải để kiểm tra trang tài liệu gốc.",
      "Bật “Tìm trên toàn web” khi cần tra cứu thông báo mới hoặc nội dung ngoài kho tài liệu nội bộ.",
    ],
    noteTitle: "Nguyên tắc kiểm chứng & lưu ý",
    noteBody:
      "Trợ lý tự động đối chiếu câu trả lời với bằng chứng trước khi hiển thị; khi thiếu dữ liệu sẽ nêu rõ phần đã xác minh và phần chưa thể kết luận. Với các thủ tục chính thức hoặc thời hạn gấp, vui lòng kiểm tra thêm trên cổng mydtu.duytan.edu.vn hoặc liên hệ Phòng Đào tạo / Khoa.",
    adminNote:
      "Chế độ Quản trị viên: bạn có thể quản lý, lập chỉ mục, kiểm duyệt tài liệu nguồn và theo dõi chất lượng phản hồi từ người dùng.",
  },
  en: {
    title: "Assistant Information & Guide",
    heroTitle: "DTU Academic Assistant",
    heroDesc:
      "An academic assistant helping Duy Tan University students look up regulations, courses, tuition, procedures, and draft academic communications.",
    badges: ["Bilingual VI / EN", "Verified Citations", "Context Memory"],
    cards: [
      {
        icon: "📘",
        title: "Regulations & Academic Lookup",
        body: "Covers course registration, concurrent study, credits, grading rules, graduation criteria, exam schedules, tuition fees, and myDTU guides.",
      },
      {
        icon: "🧠",
        title: "Multi-turn Context Memory",
        body: "Remembers your cohort (K28–K31), major, GPA, and course details for short follow-ups and updates smoothly when you revise details or switch topics.",
      },
      {
        icon: "🔎",
        title: "Evidence & Source Verification",
        body: "Prioritizes official DTU PDFs, tables, and announcements with clickable citations ([1], [2]) linking to source pages, plus optional web search.",
      },
      {
        icon: "🎙️",
        title: "Drafting & Voice Mode",
        body: "Drafts or shortens emails to lecturers, summarizes threads, and supports bilingual VI/EN voice input alongside adjustable text-to-speech playback.",
      },
    ],
    tipsHeading: "Tips for Better Answers",
    tips: [
      "Include your cohort (e.g. K29, K30), major, and academic year for cohort-specific rules.",
      "Follow up naturally with short questions (“what about 2.6 GPA?”, “where is the source?”).",
      "Click [1], [2] badges or the Sources panel on the right to inspect the exact reference page.",
      "Keep “Search the web” enabled when looking up newer announcements beyond uploaded files.",
    ],
    noteTitle: "Verification Policy & Disclaimer",
    noteBody:
      "Answers are checked against retrieved evidence before display, and unverified parts are stated clearly. For official deadlines or binding decisions, please confirm on mydtu.duytan.edu.vn or with the Academic Affairs Office / Faculty.",
    adminNote:
      "Admin workspace: you can manage, index, review official source documents, and inspect user feedback.",
  },
  hi: {
    title: "सहायक जानकारी और मार्गदर्शन",
    heroTitle: "DTU Academic Assistant",
    heroDesc:
      "दुय तान विश्वविद्यालय (DTU) के छात्रों के लिए नियम, पाठ्यक्रम, शुल्क, प्रक्रियाएँ खोजने और शैक्षणिक संदेश तैयार करने वाला सहायक।",
    badges: ["द्विभाषी VI / EN", "स्रोत उद्धरण", "संदर्भ स्मृति"],
    cards: [
      {
        icon: "📘",
        title: "नियम और शैक्षणिक खोज",
        body: "कोर्स पंजीकरण, समवर्ती अध्ययन, क्रेडिट, ग्रेडिंग, स्नातक शर्तें, परीक्षा समय, शुल्क और myDTU गाइड की जानकारी।",
      },
      {
        icon: "🧠",
        title: "संदर्भ याद रखने वाला संवाद",
        body: "आपका बैच (K28–K31), विषय, GPA और पिछले प्रश्न याद रखता है ताकि छोटे अनुवर्ती प्रश्न भी सही समझे जाएँ।",
      },
      {
        icon: "🔎",
        title: "स्रोत सत्यापन",
        body: "आधिकारिक DTU PDF व तालिकाओं को प्राथमिकता देता है, [1], [2] लिंक से मूल पृष्ठ खोलता है और वेब खोज का विकल्प भी देता है।",
      },
      {
        icon: "🎙️",
        title: "लेखन और वॉइस मोड",
        body: "ईमेल/संदेश ड्राफ्ट करने, सारांश बनाने तथा द्विभाषी वॉइस इनपुट और उत्तर सुनने की सुविधा देता है।",
      },
    ],
    tipsHeading: "बेहतर उत्तर के सुझाव",
    tips: [
      "सटीक नियम पाने के लिए अपना बैच (जैसे K29, K30), विभाग और वर्ष बताएं।",
      "संवाद के बीच छोटे अनुवर्ती प्रश्न पूछें (“2.6 पर क्या होगा?”, “स्रोत कहाँ है?”)।",
      "मूल पृष्ठ देखने के लिए [1], [2] या दाईं ओर संदर्भ पैनल पर क्लिक करें।",
      "आधिकारिक और अंतिम पुष्टि के लिए mydtu.duytan.edu.vn या शैक्षणिक कार्यालय से भी जाँच करें।",
    ],
    noteTitle: "सत्यापन नीति",
    noteBody:
      "उत्तर प्रदर्शित करने से पहले स्रोतों से मिलाए जाते हैं; अपूर्ण जानकारी स्पष्ट रूप से बताई जाती है।",
    adminNote:
      "एडमिन मोड: आप स्रोत दस्तावेज़ प्रबंधित कर सकते हैं और उपयोगकर्ता प्रतिक्रिया की समीक्षा कर सकते हैं।",
  },
};

export function assistantInfoTitle(language: UiLanguage = "vi"): string {
  return COPY[language].title;
}

export function AssistantInfoModal({
  language = "vi",
  admin = false,
}: {
  language?: UiLanguage;
  admin?: boolean;
}) {
  const copy = COPY[language];
  return (
    <div className="assistant-info-modal">
      <div className="assistant-info-hero">
        <strong>{copy.heroTitle}</strong>
        <p>{copy.heroDesc}</p>
        <div className="assistant-info-badges">
          {copy.badges.map((badge) => (
            <span key={badge} className="badge tone-blue">
              {badge}
            </span>
          ))}
        </div>
      </div>

      <div className="assistant-info-grid">
        {copy.cards.map((card) => (
          <section key={card.title} className="assistant-info-card">
            <strong>
              <span aria-hidden="true">{card.icon}</span> {card.title}
            </strong>
            <p>{card.body}</p>
          </section>
        ))}
      </div>

      <section className="assistant-info-tips">
        <strong>{copy.tipsHeading}</strong>
        <ul>
          {copy.tips.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>

      <div className="assistant-info-note">
        <strong>{copy.noteTitle}</strong>
        <p>{copy.noteBody}</p>
        {admin && <p className="assistant-info-admin">{copy.adminNote}</p>}
      </div>
    </div>
  );
}
