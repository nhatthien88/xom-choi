/** Địa điểm cho trò Gián điệp: mỗi nơi kèm các vai phụ chia cho người không phải gián điệp. */
export interface Place {
  name: string;
  roles: string[];
}

export const PLACES: Place[] = [
  { name: "Quán phở", roles: ["Chủ quán", "Khách quen", "Người chạy bàn", "Đầu bếp nấu nước dùng", "Shipper lấy đơn", "Khách du lịch", "Bà bán quẩy"] },
  { name: "Chợ Bến Thành", roles: ["Tiểu thương bán vải", "Khách Tây", "Bảo vệ chợ", "Người trả giá", "Cô bán chè", "Người khuân hàng", "Hướng dẫn viên"] },
  { name: "Tiệm net", roles: ["Chủ tiệm", "Game thủ cày rank", "Học sinh trốn học", "Phụ huynh đi tìm con", "Người bán mì tôm", "Kỹ thuật viên", "Streamer"] },
  { name: "Đám cưới", roles: ["Cô dâu", "Chú rể", "MC", "Khách mời bàn cuối", "Phù dâu", "Thợ chụp ảnh", "Ca sĩ hát tặng"] },
  { name: "Bến xe", roles: ["Tài xế xe khách", "Lơ xe", "Người bán vé", "Hành khách say xe", "Xe ôm mời khách", "Bà bán bánh mì", "Sinh viên về quê"] },
  { name: "Lớp học", roles: ["Giáo viên chủ nhiệm", "Lớp trưởng", "Học sinh ngủ gật", "Học sinh bàn đầu", "Bác bảo vệ", "Học sinh mới chuyển", "Thầy giám thị"] },
  { name: "Bệnh viện", roles: ["Bác sĩ trực", "Y tá", "Bệnh nhân", "Người nhà bệnh nhân", "Bảo vệ", "Thực tập sinh", "Người bán cơm hộp"] },
  { name: "Quán cà phê vỉa hè", roles: ["Chủ quán", "Ông chú đọc báo", "Sinh viên chạy deadline", "Người bán vé số", "Anh xe ôm", "Khách đánh cờ tướng", "Cô bán hướng dương"] },
  { name: "Quán karaoke", roles: ["Nhân viên phục vụ", "Người giữ micro", "Người hát lạc tông", "Lễ tân", "Người chỉ ngồi ăn", "Người chọn bài", "Bảo vệ"] },
  { name: "Tiệm cắt tóc", roles: ["Thợ cắt", "Khách cạo râu", "Thợ gội đầu", "Khách chờ lượt", "Chủ tiệm", "Cậu bé sợ kéo", "Khách nhuộm tóc"] },
  { name: "Siêu thị", roles: ["Thu ngân", "Nhân viên xếp hàng", "Bảo vệ", "Khách mua đồ giảm giá", "Bà nội trợ", "Nhân viên mời dùng thử", "Đứa trẻ đi lạc"] },
  { name: "Bãi biển Vũng Tàu", roles: ["Cứu hộ", "Người bán ốc", "Khách tắm biển", "Người cho thuê phao", "Thợ chụp ảnh dạo", "Cặp đôi hẹn hò", "Người bán dừa"] },
  { name: "Sân bay", roles: ["Phi công", "Tiếp viên", "Nhân viên an ninh", "Hành khách trễ chuyến", "Nhân viên check-in", "Người đón người thân", "Tài xế taxi"] },
  { name: "Ga tàu Thống Nhất", roles: ["Trưởng tàu", "Nhân viên soát vé", "Hành khách giường nằm", "Người bán đồ ăn trên tàu", "Sinh viên đi xa", "Ông cụ về quê", "Nhân viên nhà ga"] },
  { name: "Đám giỗ", roles: ["Chủ nhà", "Bác cả", "Cháu nhỏ", "Họ hàng xa", "Người nấu cỗ", "Ông thầy cúng", "Hàng xóm sang giúp"] },
  { name: "Chùa ngày rằm", roles: ["Sư thầy", "Phật tử", "Người bán nhang", "Khách thắp hương", "Người giữ xe", "Bà cụ đi lễ", "Người xin xăm"] },
  { name: "Quán nhậu bình dân", roles: ["Chủ quán", "Người bán đậu phộng", "Dân văn phòng", "Người hô dô", "Người phục vụ", "Người lái xe hộ", "Ông chú kể chuyện"] },
  { name: "Tiệm sửa xe máy", roles: ["Thợ sửa xe", "Khách bể bánh", "Người học việc", "Chủ tiệm", "Người bán phụ tùng", "Shipper gấp", "Người đứng xem"] },
  { name: "Công viên buổi sáng", roles: ["Người tập dưỡng sinh", "Người chạy bộ", "Ông cụ chơi cầu lông", "Người bán bánh bao", "Bảo vệ công viên", "Người dắt chó", "Nhóm nhảy aerobic"] },
  { name: "Rạp chiếu phim", roles: ["Nhân viên soát vé", "Người bán bắp rang", "Cặp đôi hẹn hò", "Khán giả đến trễ", "Người quay lén", "Nhân viên dọn dẹp", "Fan cuồng"] },
  { name: "Phòng gym", roles: ["Huấn luyện viên", "Người mới tập", "Người chụp ảnh sống ảo", "Lễ tân", "Người tập tạ", "Người bán whey", "Người chỉ chạy bộ"] },
  { name: "Ngân hàng", roles: ["Giao dịch viên", "Bảo vệ", "Khách rút tiền", "Giám đốc chi nhánh", "Người chờ số", "Nhân viên tư vấn vay", "Người đếm tiền"] },
  { name: "Trường mầm non", roles: ["Cô giáo", "Bé khóc nhè", "Phụ huynh đưa đón", "Cô nấu ăn", "Bác bảo vệ", "Bé ngoan", "Hiệu trưởng"] },
  { name: "Lễ hội đầu năm", roles: ["Người xin chữ", "Ông đồ", "Người bán bóng bay", "Khách du xuân", "Người múa lân", "Cảnh sát giao thông", "Người bán bánh chưng"] },
  { name: "Chợ nổi Cái Răng", roles: ["Người bán trái cây trên ghe", "Khách du lịch", "Người chèo xuồng", "Người bán hủ tiếu", "Thương lái", "Hướng dẫn viên", "Thợ chụp ảnh"] },
  { name: "Phố đi bộ", roles: ["Nghệ sĩ đường phố", "Người bán kẹo bông", "Khách du lịch", "Bảo vệ trật tự", "Người vẽ chân dung", "Nhóm bạn đi chơi", "Người bán đồ chơi"] },
  { name: "Ký túc xá", roles: ["Trưởng phòng", "Sinh viên năm nhất", "Cô quản lý", "Người nấu mì đêm", "Bạn cùng phòng ngáy", "Sinh viên ôn thi", "Bác bảo vệ"] },
  { name: "Văn phòng công ty", roles: ["Sếp", "Nhân viên mới", "Kế toán", "Nhân viên IT", "Lễ tân", "Người pha cà phê", "Thực tập sinh"] },
  { name: "Tiệm trà sữa", roles: ["Nhân viên pha chế", "Học sinh tan trường", "Shipper", "Chủ tiệm", "Khách gọi ít đá", "Người chờ đơn", "Thu ngân"] },
  { name: "Sân bóng đá mini", roles: ["Thủ môn", "Tiền đạo", "Trọng tài", "Chủ sân", "Người bán nước", "Cổ động viên", "Cầu thủ dự bị"] },
  { name: "Trạm xăng", roles: ["Nhân viên bơm xăng", "Tài xế xe tải", "Người đổ xăng xe máy", "Quản lý trạm", "Người hỏi đường", "Shipper", "Người rửa xe"] },
  { name: "Nhà sách", roles: ["Nhân viên thu ngân", "Học sinh mua vở", "Người đọc ké", "Tác giả ký tặng", "Nhân viên xếp sách", "Phụ huynh", "Bảo vệ"] },
];
