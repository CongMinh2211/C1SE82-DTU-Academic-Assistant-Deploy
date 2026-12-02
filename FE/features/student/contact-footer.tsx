export function ContactFooter() { return (
      <footer className="student-contact-footer" aria-label="Thông tin liên hệ Đại học Duy Tân">
        <div className="student-contact-intro">
          <span>HỖ TRỢ SINH VIÊN</span>
          <h2>Cần thêm sự hỗ trợ?</h2>
          <p>Liên hệ trực tiếp đơn vị phù hợp để được hướng dẫn cụ thể.</p>
          <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noopener noreferrer">Xem danh bạ chính thức DTU ↗</a>
        </div>
        <div className="student-contact-grid">
          <div><strong>Ban Đào tạo</strong><span>K7/25 Quang Trung, Đà Nẵng</span><a href="tel:02362243775">0236 224 3775</a><a href="mailto:bandaotao@duytan.edu.vn">bandaotao@duytan.edu.vn</a></div>
          <div><strong>Văn phòng Đại học Duy Tân</strong><span>03 Quang Trung, Đà Nẵng</span><a href="tel:02363827111">0236 382 7111</a></div>
          <div><strong>Khoa Đào tạo Quốc tế</strong><span>Thông tin văn phòng theo trang liên hệ của khoa</span><a href="tel:02367109922">0236 710 9922 · máy lẻ 137</a><a href="https://is.duytan.edu.vn/contact" target="_blank" rel="noopener noreferrer">Xem thông tin khoa ↗</a></div>
          <div><strong>Tư vấn tuyển sinh</strong><span>Trung tâm Tuyển sinh DTU</span><a href="tel:19002252">1900 2252</a><a href="tel:0905294390">0905 294 390</a></div>
        </div>
        <details className="faculty-contacts">
          <summary>Danh bạ khoa và văn phòng theo cơ sở <span aria-hidden="true">↓</span></summary>
          <p>Thông tin được trích từ trang chính thức của từng đơn vị. Vui lòng gọi xác nhận trước khi đến.</p>
          <div className="faculty-contact-grid">
            {[
              ["Khoa Đào tạo Quốc tế", "P.601 - 254 Nguyễn Văn Linh; P.204–205 nhà G - 120 Hoàng Minh Thảo", "0236 710 9922 · máy lẻ 137", "02367109922", "https://is.duytan.edu.vn/contact"],
              ["Khoa Kinh tế - Tài chính", "P.301 - 254 Nguyễn Văn Linh", "0236 365 0403 · máy lẻ 129/405", "02363650403", "https://kkttc.duytan.edu.vn/contact"],
              ["Khoa Quản trị Kinh doanh", "P.201 - 254 Nguyễn Văn Linh", "0236 365 0403 · máy lẻ 128", "02363650403", "https://kqtkd.duytan.edu.vn/lien-he"],
              ["Khoa Tiếng Trung", "P.702, tầng 7 - 254 Nguyễn Văn Linh", "0236 365 0403 · máy lẻ 621", "02363650403", "https://ktiengtrung.duytan.edu.vn/contact"],
              ["Khoa Mỹ thuật Ứng dụng", "P.101C, khu B - 120 Hoàng Minh Thảo", "0236 710 9922 · máy lẻ 142", "02367109922", "https://khoamtud.duytan.edu.vn/lien-he"],
              ["Khoa Kiến trúc", "P.405D - 120 Hoàng Minh Thảo", "0236 382 7111 · máy lẻ 203", "02363827111", "https://kkientruc.duytan.edu.vn/lien-he/"],
              ["Khoa Dược", "P.201, nhà C - 120 Hoàng Minh Thảo", "0236 710 9922 · máy lẻ 302", "02367109922", "https://cmp.duytan.edu.vn/khoa-duoc-1ea/gioi-thieu-khoa-duoc-x2s"],
              ["Khoa Y", "P.402, nhà F - 120 Hoàng Minh Thảo", "0236 382 7111 · máy lẻ 402", "02363827111", "https://med.duytan.edu.vn/tong-quan-j57/khoa-y-truong-dai-hoc-duy-tanbht9i"],
              ["Khoa Răng - Hàm - Mặt", "P.412, nhà F - 120 Hoàng Minh Thảo", "0236 382 7111 · máy lẻ 412", "02363827111", "https://cmp.duytan.edu.vn/khoa-rang-ham-mat-32m/gioi-thieu-ve-khoa-rang-ham-mat-truong-dai-ho"],
              ["Trung tâm Tư vấn tuyển sinh Khoa Đào tạo Quốc tế", "P.111 - 209 Phan Thanh", "0236 710 9922 · máy lẻ 137", "02367109922", "https://is.duytan.edu.vn/contact"],
            ].map(([name, address, phone, number, source]) => <div className="faculty-contact-card" key={name}>
              <strong>{name}</strong><span>{address}, Đà Nẵng</span><a href={`tel:${number}`}>{phone}</a><a href={source} target="_blank" rel="noopener noreferrer">Xem nguồn chính thức ↗</a>
            </div>)}
          </div>
          <p>Chưa có số riêng được xác minh cho mọi cơ sở. Tổng đài DTU: <a href="tel:02363650403">0236 365 0403</a>. Các ngành hoặc đơn vị khác: <a href="https://duytan.edu.vn/ContactUs" target="_blank" rel="noopener noreferrer">xem danh bạ DTU ↗</a>.</p>
        </details>
        <div className="student-social-links"><strong>Kênh cộng đồng</strong><a href="https://www.facebook.com/DTU.InternationalSchool" target="_blank" rel="noopener noreferrer">Khoa Đào tạo Quốc tế trên Facebook ↗</a><a href="https://www.facebook.com/groups/goctintucdtu" target="_blank" rel="noopener noreferrer">Nhóm Góc tin tức DTU ↗</a><small>Nội dung Facebook có thể yêu cầu đăng nhập; hãy đối chiếu thông báo quan trọng với trang chính thức DTU.</small></div>
      </footer>
);}
