"use client";
import Link from "next/link";
import Image from "next/image";
import {useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {HomeHero} from "@/features/student/home-hero";
import {ContactFooter} from "@/features/student/contact-footer";
import {savePendingQuestion,sessionStore} from "@/lib/pending-question";
import {routes} from "@/lib/routes";
import {Icon} from "@/components/ui";

const topics=[
  ["Đăng ký học phần","Tìm hiểu điều kiện và các bước đăng ký.","Đăng ký học phần tại DTU như thế nào?","tone-blue"],
  ["Học phí","Tra cứu học phí và hướng dẫn thanh toán.","Tôi muốn tìm hiểu học phí tại DTU.","tone-teal"],
  ["Điểm số","Hiểu quy định đánh giá và kết quả học tập.","Quy định đánh giá điểm học phần tại DTU là gì?","topic-purple"],
  ["Tốt nghiệp","Tìm điều kiện và các đợt xét tốt nghiệp.","Điều kiện tốt nghiệp tại DTU là gì?","tone-amber"],
];

export function LandingPage() {
 const router=useRouter(),moving=useRef(false);const [error,setError]=useState("");
 function ask(question:string) {
   if(moving.current || !question.trim()) return;
   // sessionStorage ở cùng tab giữ câu hỏi qua đăng nhập/đăng ký và Google OAuth.
   if(!savePendingQuestion(sessionStore(),question)) {setError("Trình duyệt đang chặn lưu phiên. Hãy cho phép lưu phiên trước khi tiếp tục để giữ câu hỏi của bạn.");return;}
   moving.current=true;router.push(routes.authContinue);
 }
 return <div className="landing-page" id="trang-chu">
   <a className="landing-skip" href="#noi-dung">Đến nội dung chính</a>
   <header className="landing-header">
    <Link href="/" className="landing-logo" aria-label="DTU Academic Assistant Trang chủ"><Image className="dtu-logo" src="/figma/dtu-logo.png" alt="Đại học Duy Tân" width={122} height={60} priority unoptimized /><span>Academic<br/><b>Assistant</b></span></Link>
    <nav aria-label="Điều hướng chính"><a href="#trang-chu">Trang chủ</a><a href="#tinh-nang">Tính năng</a><a href="#gioi-thieu">Giới thiệu</a></nav>
    <div className="landing-auth"><Link className="btn btn-outline" href={routes.login}>Đăng nhập</Link><Link className="btn btn-primary" href={routes.register}>Đăng ký</Link></div>
   </header>
   <main id="noi-dung">
    <div className="landing-intro"><span>HỌC VỤ DỄ HIỂU · TỰ TIN MỖI NGÀY</span><p>Một nơi để hỏi, tìm nguồn và hiểu hơn về hành trình học tập tại DTU.</p></div>
    <HomeHero publicView ask={ask}/>
    {error && <p role="alert" className="form-error">{error}</p>}
    <p className="landing-privacy">Nhập câu hỏi để bắt đầu. Bạn sẽ đăng nhập trước khi trợ lý trả lời và lưu hội thoại.</p>
    <section className="landing-section" aria-labelledby="topics-title">
      <div className="landing-section-heading"><span>BẠN ĐANG QUAN TÂM ĐẾN…</span><h2 id="topics-title">Chuyện học vụ, cùng tìm lời giải</h2><p>Bắt đầu từ chủ đề bạn cần. Trợ lý giúp bạn tìm thông tin và kiểm tra nguồn.</p></div>
      <div className="topic-grid">{topics.map(([title,description,question,tone])=><button type="button" className={`topic-card ${tone}`} key={title} onClick={()=>ask(question)}><strong>{title}</strong><p>{description}</p><span>Khám phá →</span></button>)}</div>
    </section>
    <section className="landing-section landing-features" id="tinh-nang" aria-labelledby="features-title">
      <div className="landing-section-heading"><span>ĐỒNG HÀNH CÙNG SINH VIÊN</span><h2 id="features-title">Hỏi thuận tiện. Hiểu có căn cứ.</h2></div>
      <div className="landing-feature-grid">{[
        ["chat","Hỏi bằng ngôn ngữ tự nhiên","Đặt câu hỏi theo cách của bạn và tiếp tục trao đổi trong cùng cuộc hội thoại."],
        ["file","Nguồn để bạn kiểm tra","Xem trích dẫn, nội dung tài liệu và phạm vi áp dụng của thông tin được sử dụng."],
        ["clock","Tiếp tục khi bạn cần","Sau khi đăng nhập, xem lại lịch sử và gửi góp ý về câu trả lời trong tài khoản của bạn."],
      ].map(([icon,title,description])=><article key={title}><Icon name={icon}/><h3>{title}</h3><p>{description}</p></article>)}</div>
    </section>
    <section className="landing-section landing-about" id="gioi-thieu" aria-labelledby="about-title">
      <div><span className="landing-eyebrow">DTU ACADEMIC ASSISTANT</span><h2 id="about-title">Bớt loay hoay tìm kiếm.<br/>Thêm thời gian cho việc học.</h2><p>Sản phẩm của nhóm C1SE.82 hỗ trợ sinh viên Duy Tân tìm hiểu thông tin học vụ từ tài liệu và nguồn được quản lý. Trợ lý kết hợp hỏi đáp AI với trích dẫn để bạn có thể đối chiếu câu trả lời.</p><p>Thông tin tham khảo cần được kiểm tra theo thông báo áp dụng cho bạn. Với trường hợp cá nhân hoặc quyết định chính thức, hãy liên hệ đơn vị phụ trách.</p><a className="btn btn-primary" href="#trang-chu">Đặt câu hỏi đầu tiên ↑</a></div>
      <Image src="/figma/campus-home.png" alt="Khuôn viên Đại học Duy Tân" width={600} height={420}/>
    </section>
    <section className="landing-section" aria-labelledby="steps-title"><div className="landing-section-heading"><span>BẮT ĐẦU THẬT ĐƠN GIẢN</span><h2 id="steps-title">Từ câu hỏi đến nguồn thông tin</h2></div><ol className="landing-steps">{[
      ["Đặt câu hỏi","Nhập điều bạn muốn biết hoặc chọn một gợi ý có sẵn."],
      ["Đăng nhập và tiếp tục","Câu hỏi được giữ trong phiên trình duyệt để bạn không phải nhập lại."],
      ["Đọc và đối chiếu nguồn","Trợ lý tìm thông tin phù hợp. Khi có nguồn, bạn có thể mở trích dẫn để kiểm tra."],
    ].map(([title,description],i)=><li key={title}><span aria-hidden="true">0{i+1}</span><h3>{title}</h3><p>{description}</p></li>)}</ol></section>
    <ContactFooter/>
   </main>
   <div className="landing-copyright">© 2026 DTU Academic Assistant · Nhóm C1SE.82</div>
 </div>;
}

