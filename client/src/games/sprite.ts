/**
 * Ảnh SVG cho canvas, rasterize sẵn thành bitmap một lần.
 * Vẽ thẳng SVG bằng drawImage khiến nhiều trình duyệt điện thoại rasterize lại mỗi khung hình (rất chậm).
 */
const imgs = new Map<string, HTMLImageElement>();
const bitmaps = new Map<string, { scale: number; cv: HTMLCanvasElement }>();

function load(src: string): HTMLImageElement | null {
  let i = imgs.get(src);
  if (!i) {
    i = new Image();
    i.src = src;
    imgs.set(src, i);
  }
  return i.complete && i.naturalWidth > 0 ? i : null;
}

/** Ảnh đã rasterize ở `scale` lần kích thước gốc. Mỗi ảnh chỉ giữ một bản; không truyền `scale` thì dùng bản đang có (lần đầu: 2 với ảnh nhỏ, 1 với ảnh nền). */
export function img(src: string, scale?: number): HTMLCanvasElement | null {
  const im = load(src);
  if (!im) return null;
  const b = bitmaps.get(src);
  if (b && (scale === undefined || b.scale === scale)) return b.cv;
  const s = scale ?? (im.naturalWidth > 400 ? 1 : 2);
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(im.naturalWidth * s));
  cv.height = Math.max(1, Math.round(im.naturalHeight * s));
  cv.getContext("2d")!.drawImage(im, 0, 0, cv.width, cv.height);
  bitmaps.set(src, { scale: s, cv });
  return cv;
}

/** Tỉ lệ rasterize cho ảnh nền theo số pixel thật trên màn, làm tròn lên 0,25 để ít phải vẽ lại. */
export function bgScale(px: number): number {
  return Math.min(2, Math.max(0.5, Math.ceil(px * 4) / 4));
}

/** Độ nét canvas: điện thoại (cảm ứng) tối đa 1,5 cho nhẹ, máy tính tối đa 2. */
let coarse: MediaQueryList | undefined;
export function renderDpr(): number {
  coarse ??= window.matchMedia?.("(pointer: coarse)");
  return Math.min(window.devicePixelRatio || 1, coarse?.matches ? 1.5 : 2);
}

/** Gọi `cb` một lần khi ảnh tải xong (nếu chưa xong). */
export function whenLoaded(src: string, cb: () => void) {
  load(src);
  const i = imgs.get(src)!;
  if (!(i.complete && i.naturalWidth > 0)) i.addEventListener("load", cb, { once: true });
}
