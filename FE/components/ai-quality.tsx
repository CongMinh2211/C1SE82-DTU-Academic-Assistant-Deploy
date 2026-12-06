"use client";
import { useResource } from "@/lib/api-client";
import { qualityAxes, qualityStages, type QualitySummary } from "@/lib/chat-quality";
import { ResourceState } from "./live-shared";
import { Card } from "./ui";

const percentage = (count: number, total: number) =>
  total ? (count * 100 / total).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "%" : "Chưa có mẫu";
const seconds = (ms: number | null) => ms === null ? "Chưa có dữ liệu" : (ms / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " giây";

export function AiQuality({ days }: { days: string }) {
  const resource = useResource<QualitySummary>("admin/ai-quality?days=" + days);
  const data = resource.data;
  return <Card>
    <h2>Chất lượng AI</h2>
    <ResourceState {...resource} retry={resource.refresh} />
    {data && <>
      <p className="muted">{data.considered} lượt hỏi{data.sampled ? " gần nhất trong khoảng đã chọn" : " trong khoảng đã chọn"} · {data.reviewed} phản hồi có đánh giá của quản trị</p>
      <div className="table-scroll"><table>
        <caption>Chỉ số vận hành</caption>
        <tbody>
          <tr><th scope="row">Thời gian xử lý p50 / p95</th><td>{seconds(data.p50Ms)} / {seconds(data.p95Ms)} ({data.measured} lượt)</td></tr>
          <tr><th scope="row">Lỗi / trả lời chưa đầy đủ</th><td>{percentage(data.errors, data.considered)} / {percentage(data.insufficient, data.considered)}</td></tr>
          <tr><th scope="row">Hết giờ toàn yêu cầu / ở bước gọi AI</th><td>{data.timeout} / {data.providerTimeout} lượt</td></tr>
          <tr><th scope="row">Câu trả lời có trích dẫn</th><td>{data.cited}/{data.considered}</td></tr>
          <tr><th scope="row">Sinh viên đánh giá hữu ích</th><td>{percentage(data.helpful, data.ratings)} ({data.helpful}/{data.ratings})</td></tr>
          <tr><th scope="row">Token API vào / ra</th><td>{data.reportedSteps ? data.inputTokens.toLocaleString("vi-VN") + " / " + data.outputTokens.toLocaleString("vi-VN") : "Chưa có usage"} · {data.reportedSteps} bước có usage</td></tr>
          <tr><th scope="row">Chi phí API ước tính</th><td>{data.estimatedUsd === null ? "Chưa đủ usage hoặc đơn giá" : data.estimatedUsd.toLocaleString("vi-VN", { maximumFractionDigits: 6 }) + " USD cho " + data.pricedSteps + " bước có đơn giá"}</td></tr>
        </tbody>
      </table></div>
      <div className="table-scroll"><table>
        <caption>Đánh giá của quản trị theo tiêu chí</caption>
        <tbody>{Object.entries(qualityAxes).map(([key, label]) => {
          const score = data.axis[key as keyof typeof data.axis];
          return <tr key={key}><th scope="row">{label}</th><td>{percentage(score.pass, score.total)}{score.total > 0 && " (" + score.pass + "/" + score.total + ")"}</td></tr>;
        })}</tbody>
      </table></div>
      {data.failureStages.length > 0 && <>
        <h3>Khâu lỗi đã được quản trị xác nhận</h3>
        <ul>{data.failureStages.map(({ stage, count }) => <li key={stage}>{qualityStages[stage]} · {count} phản hồi</li>)}</ul>
      </>}
    </>}
  </Card>;
}
