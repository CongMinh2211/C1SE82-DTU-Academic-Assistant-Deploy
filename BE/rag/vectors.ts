// Mục đích file: Quản lý chỉ mục vector phục vụ tìm các đoạn tài liệu gần với câu hỏi.
import { LibSQLVector } from "@mastra/libsql";
import { PgVector } from "@mastra/pg";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { dataDir, embeddingDimension } from "../config";
import { postgresConnectionUrl } from "../postgres-connection";

const globalVector = globalThis as unknown as {
  dtuVectors?: LibSQLVector | PgVector;
  dtuVectorReady?: Promise<void>;
};
export const vectorIndex = "academic_e5_v1";
// LibSQL trên Windows không xử lý đúng URL dạng file:///D:/... và có thể ghép thành D:\\D:\\...
// Dùng file:D:/... để giữ nguyên ổ đĩa, đồng thời vẫn tương thích với đường dẫn local của LibSQL.
const localVectorUrl = () =>
  `file:${path.join(dataDir, "vectors.sqlite").replaceAll("\\", "/")}`;
function verifiedConnection(value: string) {
  return postgresConnectionUrl(value);
}
export async function vectors() {
  // Local dùng LibSQL; khi có DATABASE_URL, dùng pgvector qua kết nối TLS.
  if (!process.env.DATABASE_URL)
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (!globalVector.dtuVectors)
    globalVector.dtuVectors = process.env.DATABASE_URL
      ? new PgVector({
          id: "academic-knowledge",
          connectionString: verifiedConnection(process.env.DATABASE_URL),
          max: 3,
        })
      : new LibSQLVector({
          id: "academic-knowledge",
          url: localVectorUrl(),
        });
  // Chia sẻ promise tạo chỉ mục; xóa promise lỗi để lần sau có thể thử lại.
  if (!globalVector.dtuVectorReady)
    globalVector.dtuVectorReady = globalVector.dtuVectors
      .createIndex({
        indexName: vectorIndex,
        dimension: embeddingDimension,
        metric: "cosine",
      })
      .catch((e) => {
        globalVector.dtuVectorReady = undefined;
        throw e;
      });
  await globalVector.dtuVectorReady;
  return globalVector.dtuVectors;
}

export async function closePostgresVectorStore() {
  if (!(globalVector.dtuVectors instanceof PgVector)) return;
  const store = globalVector.dtuVectors;
  globalVector.dtuVectors = undefined;
  globalVector.dtuVectorReady = undefined;
  await store.disconnect();
}
