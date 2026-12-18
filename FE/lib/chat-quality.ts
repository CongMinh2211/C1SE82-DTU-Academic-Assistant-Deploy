export const qualityAxes = {
  intent: "Hiểu ý định",
  context: "Giữ ngữ cảnh",
  accuracy: "Độ chính xác",
  completeness: "Độ đầy đủ",
  style: "Cách trình bày",
  citations: "Chất lượng nguồn",
  tools: "Lựa chọn công cụ",
} as const;

export const qualityStages = {
  memory: "Bộ nhớ hội thoại",
  intent: "Hiểu ý định",
  retrieval: "Truy xuất nguồn",
  tool: "Gọi công cụ",
  generation: "Tạo câu trả lời",
  verification: "Kiểm chứng",
  provider: "Dịch vụ mô hình",
} as const;

export type QualityAxis = keyof typeof qualityAxes;
export type QualityStage = keyof typeof qualityStages;
export type QualityReview = {
  scores: Partial<Record<QualityAxis, "pass" | "fail">>;
  failureStage?: QualityStage;
};
export type RetrievalDiagnostics = {
  queryCount: number;
  matchedPublished: { title: string; page: number; pageEnd?: number; section?: string; score: number; named?: boolean }[];
  filteredReasons: Record<string, number>;
  unpublishedMatches: { title: string; status: string }[];
  outcome?: "found_published" | "unpublished_pending" | "no_matching_source" | "found_doc_missing_passage";
  fetchedPages?: { title: string; pages: number[]; revisionId?: string }[];
  availableScopes?: string[];
  missingScope?: string;
};
export type ChatQualityTrace = {
  spans: { stage: string; step: string; ms: number; failed: boolean; error?: string }[];
  usage: { provider: string; model: string; inputTokens: number | null; outputTokens: number | null }[];
  routing?: { mode: string; relation?: string; tool?: string; recentTurns: number; facets: number; correctedContext: boolean };
  correction?: "recovered" | "no_new_source" | "unresolved" | "deadline";
  retrievalDiagnostics?: RetrievalDiagnostics;
  validationErrors?: string[];
  reviewFailed?: { index: number; reason: string }[];
  citations?: number;
  verified?: boolean;
  suspectedStage?: QualityStage;
};
export const failureCauseLabels = {
  document_not_found: "không tìm được tài liệu",
  right_file_missing_pages: "tìm đúng file nhưng thiếu trang",
  sufficient_sources_wrong_draft: "có đủ nguồn nhưng bản nháp sai",
  model_call_error: "lỗi gọi model",
} as const;
export type FailureCauseCode = keyof typeof failureCauseLabels;
export type FailureCauseLabel = (typeof failureCauseLabels)[FailureCauseCode];
export type FailureDiagnosis = {
  cause: FailureCauseCode;
  label: FailureCauseLabel;
  summary: string;
  retrievedDocuments: { title: string; pages: number[]; score?: number }[];
  fetchedPages: { title: string; pages: number[] }[];
  stageTimings: {
    searchMs: number;
    aiMs: number;
    verifyMs: number;
    totalMs: number;
    steps: { stage: "search" | "ai" | "verify"; step: string; ms: number; failed: boolean; error?: string }[];
  };
};
export type QualitySummary = {
  considered: number; sampled: boolean; measured: number; p50Ms: number | null; p95Ms: number | null;
  errors: number; insufficient: number; timeout: number; providerTimeout: number;
  cited: number; reviewed: number; helpful: number; ratings: number;
  axis: Record<QualityAxis, { pass: number; total: number }>;
  failureStages: { stage: QualityStage; count: number }[];
  inputTokens: number; outputTokens: number; reportedSteps: number; pricedSteps: number; estimatedUsd: number | null;
};
