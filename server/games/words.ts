export const WORDS = `con mèo|con chó|con voi|con gà|con vịt|con cá|con rắn|con khỉ|con bò|con trâu|con ngựa|con cua|con ếch|con ong|con bướm|con muỗi|con kiến|con nhện|cá mập|cá sấu|hươu cao cổ|chim cánh cụt|con rùa|con thỏ|con chuột|con dơi|khủng long|con mực|con ốc sên|con công
quả chuối|quả táo|quả cam|quả dưa hấu|quả dừa|quả xoài|quả sầu riêng|quả thanh long|quả khế|quả ớt|củ cà rốt|bắp ngô|cây nấm|bông hoa|hoa sen|cây tre|cây dừa|cây xương rồng
bánh mì|bánh chưng|tô phở|bún chả|trà sữa|cà phê|kem ốc quế|bánh sinh nhật|trứng ốp la|nồi lẩu|đôi đũa|cơm tấm|kẹo mút|bắp rang bơ|bánh xèo|gỏi cuốn
xe máy|xe đạp|xe buýt|máy bay|tàu hỏa|thuyền buồm|xích lô|trực thăng|tên lửa|xe cứu hỏa|tàu ngầm|khinh khí cầu|đèn giao thông|mũ bảo hiểm
nón lá|áo dài|đôi dép|cái ô|cái kéo|cái búa|chìa khóa|đồng hồ|điện thoại|máy tính|tivi|tủ lạnh|quạt máy|bóng đèn|cái ghế|cái giường|cái thang|cái chổi|bàn chải đánh răng|cái lược|cặp sách|bút chì|cục tẩy|cái gương|kính mắt|cái võng|cây đàn ghi ta|cái trống|máy ảnh|tai nghe|cây nến|cái cân|ổ khóa|cái chuông|bao lì xì|đèn lồng|diều giấy|con quay|quả bóng|cầu lông
mặt trời|mặt trăng|ngôi sao|cầu vồng|đám mây|tia sét|ngọn núi|núi lửa|hòn đảo|thác nước|bãi biển|cánh đồng|sa mạc|người tuyết|cơn mưa
ngôi nhà|cây cầu|lâu đài|ngọn hải đăng|cái giếng|chùa một cột|kim tự tháp|cối xay gió|lều trại|sân bóng|trường học|bệnh viện
bác sĩ|cảnh sát|đầu bếp|nông dân|phi hành gia|chú hề|ông già noel|cướp biển|ma cà rồng|người ngoài hành tinh|nàng tiên cá|siêu nhân|ninja|thợ lặn|ảo thuật gia
câu cá|đá bóng|bơi lội|nhảy dây|kéo co|thả diều|đánh răng|ngủ gật|chụp ảnh|leo núi|múa lân|tắm mưa|hát karaoke|trốn tìm|bịt mắt bắt dê|ô ăn quan
trái tim|bộ xương|vương miện|kho báu|bản đồ|la bàn|bom|rô bốt|đĩa bay|bóng bay|pháo hoa|cây thông noel|bù nhìn|mạng nhện|dấu chân`
  .split(/[|\n]/)
  .map((w) => w.trim())
  .filter(Boolean);
