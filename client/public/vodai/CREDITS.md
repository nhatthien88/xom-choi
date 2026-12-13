# Nguồn hình ảnh "Võ đài" (`vodai`)

Toàn bộ file trong thư mục này là SVG do dự án Xóm Chơi tự vẽ (sinh bằng script viết tay), phong cách bóng đen (silhouette) viền sáng. Không dùng asset bên thứ ba, không sao chép hình hay tên thương mại từ trò chơi nào.

- `manifest.json` — quy ước khung xương (`conventions`), từng bộ phận (file, size, pivot, attach, z, drawOrder), dáng thủ (`poses.guard`), sàn đấu và hiệu ứng.
- `chars/<id>/` — 4 nhân vật (kiemkhach, quyensu, thuongthu, ninja) tách bộ phận; `guard.svg` là ảnh ghép dáng thủ để kiểm tra khớp.
- `portraits/<id>.svg` — chân dung màn chọn nhân vật (300×400).
- `stages/<id>/{far,mid,near}.svg` — 3 sàn đấu 1600×900 (voduong, rungtruc, benthuyen), `near` vẽ trước nhân vật.
- `fx/` — hit-spark (3 khung), đỡ đòn, bụi tiếp đất (2 khung), vệt chém + sóng tuyệt chiêu theo màu nhân vật, chữ K.O.
- `tools/vodai-gallery/gallery.html` (ngoài thư mục public) — xem toàn bộ art, ráp rig trực tiếp từ manifest. Chạy `npx serve .` ở gốc repo rồi mở `/tools/vodai-gallery/gallery.html`.
