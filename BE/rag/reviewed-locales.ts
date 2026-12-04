// Các cách hỏi thông dụng và bản trả lời đã đối chiếu với cùng nguồn.
export function reviewedIntent(question: string) {
  const text = question.normalize("NFC").trim().replace(/[.!?।！？。]+$/u, "").trim();
  if (/^where (?:is|can i find) (?:the )?(?:dtu )?library$/i.test(text)
      || /^(?:DTU\s*(?:का\s*)?)?(?:पुस्तकालय|लाइब्रेरी) कहाँ (?:है|स्थित है)$/iu.test(text)
      || /^(?:DTU\s*)?도서관(?:은|이)?\s*어디(?:에)?\s*(?:있나요|있습니까|인가요|예요)$/iu.test(text)
      || /^(?:DTU\s*(?:的\s*)?)?图书馆\s*(?:在)?(?:哪里|哪儿)$/iu.test(text)) return "library";
  if (/^how (?:do|can) i (?:register|enroll|enrol) (?:for|in) (?:dtu )?courses(?: at dtu)?$/i.test(text)
      || /^(?:DTU में )?पाठ्यक्रमों? के लिए पंजीकरण कैसे करूँ$/iu.test(text)
      || /^(?:DTU\s*)?수강\s*신청(?:은|을)?\s*어떻게\s*(?:하나요|합니까|해요)$/iu.test(text)
      || /^(?:在\s*)?(?:DTU\s*)?(?:怎么|如何)(?:选课|注册课程)$/iu.test(text)) return "registration";
  if (/^(?:आप|तुम) क्या कर सकते हैं$/u.test(text)
      || /^(?:어떤 기능이 있나요|무엇을 할 수 있나요|어떻게 도와줄 수 있나요)$/u.test(text)
      || /^(?:你有什么功能|你能做什么|你能帮我做什么)$/u.test(text)) return "capabilities";
  if (/^(?:फिर से समझाइए|कृपया फिर से समझाएँ|और विस्तार से बताइए|पिछला उत्तर आसान शब्दों में समझाइए)$/u.test(text)
      || /^(?:다시 설명해 주세요|좀 더 자세히 설명해 주세요|방금 답변을 더 쉽게 설명해 주세요)$/u.test(text)
      || /^(?:请再解释一下|请详细解释一下|再解释一下|请把刚才的回答解释得更简单一点)$/u.test(text)) return "explanation";
  return null;
}

export const libraryLocales = {
  en: "DTU’s School of Business and Economics lists three library locations [1]: room 607 at 254 Nguyễn Văn Linh, room 601 at 3 Quang Trung, and building F at Hòa Khánh Nam, Đà Nẵng.\n\nThe page is undated. Check https://elib.duytan.edu.vn/ or contact the library before visiting.",
  hi: "DTU के अर्थशास्त्र और व्यवसाय स्कूल ने पुस्तकालय के तीन स्थान दिए हैं [1]। 254 Nguyễn Văn Linh में कक्ष 607, 3 Quang Trung में कक्ष 601 और Hòa Khánh Nam, Đà Nẵng में भवन F।\n\nपेज पर अपडेट की तारीख नहीं है। जाने से पहले https://elib.duytan.edu.vn/ देखें या पुस्तकालय से संपर्क करें।",
  ko: "DTU 경제경영대학은 도서관 위치를 세 곳으로 안내합니다 [1]. 254 Nguyễn Văn Linh의 607호, 3 Quang Trung의 601호, Hòa Khánh Nam, Đà Nẵng의 F동입니다.\n\n안내 페이지에는 업데이트 날짜가 없습니다. 방문 전에 https://elib.duytan.edu.vn/ 에서 확인하거나 도서관에 문의하세요.",
  zh: "DTU 经济与商学院公布了三个图书馆地点 [1]。分别是 254 Nguyễn Văn Linh 的 607 室、3 Quang Trung 的 601 室，以及 Hòa Khánh Nam, Đà Nẵng 的 F 楼。\n\n该页面未注明更新日期。出发前请查看 https://elib.duytan.edu.vn/ 或联系图书馆确认。",
};

export const registrationLocales = {
  en: "Register for courses on myDTU during the university’s announced registration period [1].\n\n1. Sign in at https://mydtu.duytan.edu.vn and pick classes that meet your programme, prerequisites and credit limit.\n2. Once registration closes, fill in the course registration form in the study registration handbook and send it to your academic adviser for review.\n3. Follow your timetable and announcements on myDTU [1].",
  hi: "विश्वविद्यालय की घोषित अवधि में myDTU पर पाठ्यक्रम पंजीकरण करें [1]।\n\n1. https://mydtu.duytan.edu.vn पर साइन इन करें और अपने कार्यक्रम, पूर्वापेक्षाओं और क्रेडिट सीमा के अनुसार कक्षाएँ चुनें।\n2. पंजीकरण बंद होने पर पुस्तिका में दिया गया पाठ्यक्रम पंजीकरण फ़ॉर्म भरें और समीक्षा के लिए शैक्षणिक सलाहकार को भेजें।\n3. myDTU पर समय-सारणी और सूचनाएँ देखें [1]।",
  ko: "학교가 공지한 신청 기간에 myDTU에서 수강 신청을 하세요 [1].\n\n1. https://mydtu.duytan.edu.vn 에 로그인해 교육과정, 선수 과목 요건, 학점 한도에 맞는 분반을 선택하세요.\n2. 신청 기간이 끝나면 수강 신청 안내서의 신청서를 작성해 지도교수에게 검토를 요청하세요.\n3. myDTU에서 시간표와 공지사항을 확인하세요 [1].",
  zh: "请在学校公布的选课期间通过 myDTU 选课 [1]。\n\n1. 登录 https://mydtu.duytan.edu.vn ，选择符合培养方案、先修要求和学分上限的教学班。\n2. 选课结束后，填写选课手册中的课程注册表，交给学业导师审核。\n3. 在 myDTU 查看课表和通知 [1]。",
};

export const capabilityLocales = {
  hi: "मैं शैक्षणिक जानकारी, जैसे फीस, पाठ्यक्रम पंजीकरण और स्नातक की शर्तें, स्रोतों के साथ समझा सकता हूँ। मैं DTU की सार्वजनिक जानकारी ढूँढ सकता हूँ, पढ़ाई की योजना या ईमेल का मसौदा बना सकता हूँ और उसी बातचीत के अगले सवाल समझ सकता हूँ। निजी myDTU रिकॉर्ड देखने और आपके लिए आवेदन जमा करने की सुविधा उपलब्ध नहीं है।",
  ko: "학사 정보, 등록금, 수강 신청, 졸업 요건을 출처와 함께 설명할 수 있어요. DTU의 공개 정보를 찾아보고, 학습 계획이나 이메일 초안도 작성할 수 있습니다. 같은 대화에서는 앞 질문을 바탕으로 이어서 답변해요. 개인 myDTU 기록 조회와 서류 대리 제출은 지원하지 않습니다.",
  zh: "我可以查找并解释学费、选课和毕业要求等教务信息，同时提供来源。我也能检索 DTU 的公开信息、协助制定学习计划或起草邮件，并根据同一对话的上下文回答追问。我无法查看你的私人 myDTU 记录或代替你提交申请。",
};

export const capabilityExplanationLocales = {
  vi: "Ví dụ, nếu bạn hỏi cách đăng ký học phần, mình sẽ hướng dẫn từng bước và dẫn tài liệu DTU. Nếu bạn cần gửi email cho giảng viên, mình có thể soạn bản nháp để bạn xem lại rồi tự gửi. Bạn có thể hỏi tiếp trong cùng cuộc trò chuyện mà không cần nhắc lại chủ đề.",
  en: "For example, if you ask how to register for courses, I can explain the steps and link to DTU’s instructions. If you need to write to a lecturer, I can draft an email for you to review and send. You can ask a follow-up in the same chat without repeating the topic.",
  hi: "उदाहरण के लिए, पाठ्यक्रम पंजीकरण का सवाल पूछें तो मैं शैक्षणिक निर्देश का स्रोत और हर चरण बताऊँगा। शिक्षक को संदेश भेजना हो तो मैं ईमेल का मसौदा बनाऊँगा, जिसे आप देखकर खुद भेज सकते हैं। इसी बातचीत में आप विषय दोहराए बिना अगला सवाल पूछ सकते हैं।",
  ko: "예를 들어 수강 신청 방법을 물으면 학사 안내 출처와 함께 절차를 설명해 드려요. 교수님께 연락할 때는 검토 후 직접 보낼 수 있는 이메일 초안을 작성해 드릴 수 있습니다. 같은 대화에서 주제를 반복하지 않고 이어서 질문해 보세요.",
  zh: "例如，你问如何选课时，我可以根据 DTU 的教务资料说明步骤并附上来源。你要联系老师时，我可以起草邮件，供你核对后自行发送。你可以在同一对话里继续追问，无需重复主题。",
};

// Thông báo 1411/TB-ĐHDT, đợt tháng 12/2026. Các bản trình bày dùng cùng trích dẫn trang 6.
export function decemberGraduationLocales(explain: boolean) {
  return {
    ko: [
      explain ? "쉽게 말하면 2026년 12월 졸업 요건은 세 가지로 나뉩니다 [1]." : "DTU 2026년 12월 학부 졸업 인정 요건입니다 [1].",
      "1. 학업: 교육과정의 과목을 모두 이수하고 누적 평점 2.00/4.00 이상, 전체 재학 기간의 생활 평가 ‘보통’ 이상이어야 합니다. 해당 졸업 평가에서 5.5점 이상을 받아야 하며, 졸업 프로젝트나 논문을 하는 경우 심사위원회 평균도 5.5점 이상이어야 합니다.",
      "2. 필수 기준: 국방·안보교육 이수 증명서를 갖추고 체육 과목을 마치며, 외국어와 정보기술 졸업 기준을 충족해야 합니다.",
      "3. 심사 시점: 형사 소추 대상이 아니고 정학 중이 아니어야 합니다. 필요한 서류를 제출하고 미납 등록금과 해당되는 심사비를 납부해야 합니다.",
      "다른 졸업 회차는 해당 공지를 확인하세요.",
    ].join("\n\n"),
    zh: [
      explain ? "简单说，DTU 2026 年 12 月的毕业认定可以分成三项 [1]。" : "DTU 2026 年 12 月本科毕业认定要求如下 [1]。",
      "1. 学业。修完培养方案中的课程，累计绩点达到 2.00/4.00，全程综合表现评定达到中等或以上。适用的毕业考核须达到 5.5 分，做毕业设计或论文的学生还须让评审委员会的平均评分达到 5.5 分。",
      "2. 必修标准。取得国防与安全教育证书，完成体育课程，并达到外语和信息技术毕业标准。",
      "3. 审核时。未被追究刑事责任，且未处于停学处分期间。按要求补齐材料，结清欠缴学费和适用的答辩费。",
      "其他毕业批次以对应通知为准。",
    ].join("\n\n"),
    hi: [
      explain ? "आसान शब्दों में, दिसंबर 2026 की स्नातक मान्यता की तीन ज़रूरतें हैं [1]।" : "DTU के दिसंबर 2026 के स्नातक मान्यता दौर की शर्तें ये हैं [1]।",
      "1. पढ़ाई। कार्यक्रम के सभी पाठ्यक्रम पूरे हों, संचयी GPA कम से कम 2.00/4.00 और पूरे अध्ययन काल की आचरण रेटिंग कम से कम ‘औसत’ हो। लागू अंतिम मूल्यांकन में कम से कम 5.5 अंक हों। परियोजना या शोधप्रबंध करने पर समिति का औसत भी कम से कम 5.5 हो।",
      "2. अनिवार्य मानक। राष्ट्रीय रक्षा और सुरक्षा शिक्षा का प्रमाणपत्र हो, शारीरिक शिक्षा पूरी हो और विदेशी भाषा व सूचना प्रौद्योगिकी के मानक पूरे हों।",
      "3. समीक्षा के समय। आपराधिक अभियोजन या पढ़ाई से निलंबन की स्थिति न हो। आवश्यक दस्तावेज़ पूरे करें और बकाया फीस व लागू मौखिक परीक्षा शुल्क जमा करें।",
      "दूसरे स्नातक दौर के लिए उसी दौर की सूचना देखें।",
    ].join("\n\n"),
  };
}
