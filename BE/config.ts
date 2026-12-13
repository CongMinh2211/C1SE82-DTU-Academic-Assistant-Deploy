// Mục đích file: Tập trung các đường dẫn và biến cấu hình chạy ứng dụng; thông tin bí mật lấy từ môi trường.
import path from "node:path";

// Data is mounted at runtime, never traced into the build output.
export const dataDir = path.resolve(
  /* turbopackIgnore: true */ process.env.APP_DATA_DIR ||
    (process.env.VERCEL ? "/tmp/dtu-runtime" : "./data"),
);
export const appUrl =
  process.env.BETTER_AUTH_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "https://c1se82-dtu-academic-assistant-deploy.onrender.com";

export const railwayOrigin = "https://dtu-academic-assistant.up.railway.app";
export const customAppOrigin = "https://app.dtu-academic-assistant.ap.vn";
const railwayOrigins = [
  railwayOrigin,
  "https://dtu-academic-assistant.ap.vn",
  customAppOrigin,
];
const primaryOrigin = new URL(appUrl).origin;
export const railwayAuthHosts = railwayOrigins.includes(primaryOrigin)
  ? railwayOrigins.map((origin) => new URL(origin).host)
  : [];
export const appOrigins = Array.from(
  new Set([
    new URL(appUrl).origin,
    "https://c1se82-dtu-academic-assistant-deploy.onrender.com",
    "https://c1-se-82-dtu-academic-assistant-dep.vercel.app",
    ...railwayOrigins,
    "http://localhost:3000",
    "http://localhost:10000",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:10000",
    ...(process.env.RENDER_EXTERNAL_URL
      ? [new URL(process.env.RENDER_EXTERNAL_URL).origin]
      : []),
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
  ]),
);
export const databasePath = path.join(dataDir, "academic.sqlite");
export const embeddingModel = "Xenova/multilingual-e5-small";
export const embeddingDimension = 384;
export const maxUploadBytes = 30 * 1024 * 1024;
export function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}
