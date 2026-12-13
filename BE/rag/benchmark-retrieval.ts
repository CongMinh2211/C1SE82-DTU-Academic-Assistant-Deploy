import { auditVectorCoverage } from "../queries/source-audit";
import { withChatTiming } from "./chat-timing";
import { normalize } from "./parser";
import { retrieve, type Evidence, type RetrievalMode } from "./retrieve";

// Evaluation fixtures only. Match specific evidence from the published source,
// rather than giving credit for any chunk with the right document title.
const cases = [
  { id: "zoom-invite", question: "Tạo tài khoản ở tên miền Zoom của trường, thư trong hộp DTU Mail cần bấm chỗ nào để gia nhập?", source: /dang ky.*zoom|zoom.*email dtu/, pages: [4, 6], proof: /join the account/ },
  { id: "grade-conversion", question: "bang doi diem chu qua he bon trong quy dinh 3197 o dau", source: /3197/, pages: [5, 5], proof: /thang diem|diem chu/ },
  { id: "graduation-credit", question: "Thiếu tín chỉ thuộc khung chương trình thì vướng điều kiện công nhận ra trường nào theo 3197?", source: /3197/, pages: [27, 27], proof: /tin chi|tich luy/ },
  { id: "term-credit-limit", question: "hk1 26-27 he thuong gioi han may tc neu khong tinh gdtc", source: /639224660457890797/, pages: [1, 3], proof: /19\s*(tin chi|tc)/ },
  { id: "tuition-reduction", question: "Nhà em diện hộ nghèo, văn bản nội bộ 1229 của trường có nhóm được xét giảm tiền học không?", source: /1229/, pages: [3, 4], proof: /ho ngheo/ },
  { id: "review-results", question: "TT khảo thí gửi phản hồi đơn xem lại bài thi kết thúc học phần qua đâu?", source: /f29f4e79-1338-4a8b-8140-a578b02f5311/, proof: /e\s*mail/ },
  { id: "review-deadline", question: "Từ lúc trường công bố điểm tổng kết thì còn mấy ngày để nộp đơn xin chấm lại bài thi theo QĐ 300?", source: /639191203600677601|quyet dinh 300/, pages: [30, 31], proof: /(?:07|7)\s*ngay/ },
  { id: "graduation-exam", question: "Kiếm văn bản khảo thí ghi lịch các học phần thi cuối khóa và đợt khảo sát tin học tháng 12/2026", source: /639310474964172153|a5b4b174-2287-46f2-8131-79e5fdcd92df/, proof: /tin hoc/ },
] satisfies { id: string; question: string; source: RegExp; proof: RegExp; pages?: [number, number] }[];

function matches(item: (typeof cases)[number], entry: Evidence) {
  return item.source.test(normalize(`${entry.title} ${entry.url ?? ""}`)) &&
    (!item.pages || (entry.page <= item.pages[1] && entry.pageEnd >= item.pages[0])) &&
    item.proof.test(normalize(entry.text));
}

export async function benchmarkPublishedRetrieval() {
  const coverage = await auditVectorCoverage();
  if (coverage.status !== "indexed" || !coverage.activeChunks || (coverage.vectorChunks ?? 0) / coverage.activeChunks < 0.95)
    return { status: "coverage_too_low", coverage };

  for (const [i, item] of cases.entries()) {
    const modes: RetrievalMode[] = i % 2 ? ["hybrid", "lexical"] : ["lexical", "hybrid"];
    for (const mode of modes) {
      await withChatTiming(`rag-benchmark-${item.id}-${mode}`, async timing => {
        const started = performance.now();
        const evidence = await retrieve(item.question, mode);
        const rank = evidence.findIndex(entry => matches(item, entry)) + 1;
        const dense = timing.spans.find(span => span.step === "dense_index");
        const embed = timing.spans.find(span => span.step === "query_embedding");
        timing.reason = "retrieval_benchmark";
        console.info("rag_retrieval_benchmark_case", JSON.stringify({
          id: item.id, mode, rank: rank || null, elapsedMs: Math.round(performance.now() - started),
          embeddingMs: embed?.ms, denseMs: dense?.ms, denseRan: dense ? !dense.failed : false,
          top: evidence.slice(0, 3).map(entry => ({ title: entry.title, page: entry.page, pageEnd: entry.pageEnd })),
        }));
      });
    }
  }
  return { status: "complete", cases: cases.length, coverage };
}
