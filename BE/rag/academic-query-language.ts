// Route only complete, unambiguous queries that the reviewed academic answers support.
const fields = {
  year: String.raw`(?<year>20\d{2}\s*[-–/]\s*20\d{2})`,
  cohort: String.raw`(?<cohort>K\s*\d{2})`,
  code: String.raw`(?<code>\d{3}(?:\s*\([A-Z]+\))?)`,
};
const { year, cohort, code } = fields;

const tuitionQueries = [
  new RegExp(String.raw`^(?:DTU\s+)?${year}\s*학년도\s*${cohort}\s*(?:기\s*)?(?:전공\s*)?코드\s*${code}(?:의)?\s*(?:학기당\s*)?(?:등록금|수업료)(?:과\s*학점당\s*(?:금액|비용))?(?:은|이)?\s*얼마(?:인가요|입니까|예요)?$`, "iu"),
  new RegExp(String.raw`^(?:DTU\s*)?${year}\s*学年\s*${cohort}\s*(?:届\s*)?(?:专业\s*)?代码\s*${code}\s*的?\s*(?:每学期)?学费(?:和每学分(?:费用|学费))?\s*(?:是)?多少$`, "iu"),
  new RegExp(String.raw`^(?:DTU\s*में\s+)?${year}\s*शैक्षणिक वर्ष(?:\s*में)?\s+${cohort}\s*(?:बैच)?\s*[,，]?\s*(?:विशेषज्ञता\s+)?कोड\s+${code}\s+की\s+(?:प्रति सेमेस्टर(?: और प्रति क्रेडिट)?\s+)?(?:फीस|शुल्क)\s+कितन(?:ी है|ा है)$`, "iu"),
];

const cohortFollowUps = [
  /^(?:그럼\s*)?(K\s*\d{2})(?:은요|는요|은 어떻습니까|는 어떤가요|은 어떤가요)(?:\?\s*(?:전공\s*)?코드와 학년도는 같아요)?$/iu,
  /^(?:那\s*)?(K\s*\d{2})\s*呢(?:[？?]\s*(?:专业)?代码和学年不变)?$/iu,
  /^(?:और\s+)?(K\s*\d{2})\s*के लिए(?:\?\s*कोड और शैक्षणिक वर्ष वही रखें)?$/iu,
];

const decemberGraduation = [
  /^(?:DTU\s*)?2026년\s*12월\s*(?:학부\s*)?졸업\s*(?:인정\s*)?(?:요건|조건)(?:은|이)?\s*(?:무엇인가요|뭔가요|무엇입니까)$/iu,
  /^(?:DTU\s*)?2026年\s*12月\s*(?:本科\s*)?毕业\s*(?:认定\s*)?(?:有哪些条件|需要什么条件|条件是什么|要求是什么)$/iu,
  /^(?:DTU\s*में\s+)?दिसंबर\s*2026\s*में\s*स्नातक(?: की डिग्री पाने)?\s*के लिए\s*(?:क्या शर्तें हैं|क्या आवश्यकताएँ हैं)$/iu,
];

export function canonicalAcademicQuestion(question: string) {
  const q = question.normalize("NFKC").replace(/[.!?।！？。]+$/u, "").replace(/\s+/g, " ").trim();
  for (const pattern of tuitionQueries) {
    const match = pattern.exec(q)?.groups;
    if (match) return `Học phí ${match.cohort} mã ${match.code} năm học ${match.year} bao nhiêu?`;
  }
  for (const pattern of cohortFollowUps) {
    const match = pattern.exec(q);
    if (match) return `Còn ${match[1]} thì sao?`;
  }
  if (decemberGraduation.some(pattern => pattern.test(q)))
    return "Điều kiện xét công nhận tốt nghiệp đợt tháng 12/2026";
  return question;
}
