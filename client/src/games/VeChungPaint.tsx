import type { Part, Stroke } from "../../../server/games/vechung.ts";

/** Outline brown first, then ten pastels. The server only knows the index. */
export const PALETTE = ["#5b4636", "#ff9ec4", "#ff8f8f", "#ffb38a", "#ffd95e", "#a8e08f", "#86dcae", "#8cc2ff", "#b9a6ff", "#d9c9b8", "#ffffff"];
export const COLOR_NAMES = ["Nâu viền", "Hồng", "Đỏ san hô", "Đào", "Vàng bơ", "Xanh lá non", "Bạc hà", "Xanh trời", "Tím oải hương", "Be", "Trắng"];
/** Pen widths in picture units; the whole picture is BASE units wide. */
export const SIZES = [5, 11, 24];
export const ERASER = -1;
export const BASE = 600;
export const GRID = 1000;
export const PAPER = "#fffdf8";
export const INK = "#5b4636";

/** Join the pieces a stroke was sent in back into whole strokes. */
export function merge(segs: Stroke[]): Stroke[] {
  const out: Stroke[] = [];
  for (const g of segs) {
    const last = out[out.length - 1];
    if (!last || last.s !== g.s || last.c !== g.c || last.w !== g.w) {
      out.push({ ...g, p: [...g.p] });
      continue;
    }
    const p = last.p;
    for (let i = 0; i < g.p.length; i += 2) {
      if (p[p.length - 2] !== g.p[i] || p[p.length - 1] !== g.p[i + 1]) p.push(g.p[i], g.p[i + 1]);
    }
  }
  return out;
}

export function setPen(ctx: CanvasRenderingContext2D, c: number, w: number, unit: number) {
  const erase = c === ERASER;
  ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
  ctx.strokeStyle = ctx.fillStyle = erase ? "#000" : PALETTE[c] ?? INK;
  ctx.lineWidth = SIZES[w] * unit * (erase ? 2 : 1);
  ctx.lineCap = ctx.lineJoin = "round";
}

/**
 * Paint points `from`..end of one stroke as a curve through the midpoints, so it can be drawn
 * a point at a time while the pen moves and comes out the same when painted whole.
 */
export function paintStroke(ctx: CanvasRenderingContext2D, g: Stroke, w: number, h: number, unit: number, from = 0, finish = true) {
  const n = g.p.length / 2;
  const x = (i: number) => (g.p[i * 2] / GRID) * w;
  const y = (i: number) => (g.p[i * 2 + 1] / GRID) * h;
  setPen(ctx, g.c, g.w, unit);
  if (n === 1) {
    if (!finish) return;
    ctx.beginPath();
    ctx.arc(x(0), y(0), ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  for (let i = Math.max(1, from); i < n; i++) {
    const mx = (x(i - 1) + x(i)) / 2;
    const my = (y(i - 1) + y(i)) / 2;
    if (i === 1) {
      ctx.moveTo(x(0), y(0));
      ctx.lineTo(mx, my);
    } else {
      ctx.moveTo((x(i - 2) + x(i - 1)) / 2, (y(i - 2) + y(i - 1)) / 2);
      ctx.quadraticCurveTo(x(i - 1), y(i - 1), mx, my);
    }
  }
  if (finish) {
    ctx.moveTo((x(n - 2) + x(n - 1)) / 2, (y(n - 2) + y(n - 1)) / 2);
    ctx.lineTo(x(n - 1), y(n - 1));
  }
  ctx.stroke();
}

/** Paint one part onto a canvas of its own (the eraser must only rub out that part). */
export function paintPart(canvas: HTMLCanvasElement, segs: Stroke[]) {
  const ctx = canvas.getContext("2d")!;
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const unit = canvas.width / BASE;
  for (const g of merge(segs)) paintStroke(ctx, g, canvas.width, canvas.height, unit);
  ctx.globalCompositeOperation = "source-over";
}

/** The whole picture on paper, parts in place, with a caption strip underneath. */
export function compose(parts: Part[], art: Stroke[][], aspect: number, caption: string): HTMLCanvasElement {
  const W = 900;
  const H = Math.round(W * aspect);
  const pad = 36;
  const foot = 110;
  const out = document.createElement("canvas");
  out.width = W + pad * 2;
  out.height = H + pad * 2 + foot;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#e9b98a";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, out.width - 8, out.height - 8);
  ctx.fillStyle = PAPER;
  ctx.fillRect(pad, pad, W, H);
  const order = parts.map((p, i) => ({ p, i })).sort((a, b) => Number(b.p.back) - Number(a.p.back));
  for (const { p, i } of order) {
    const layer = document.createElement("canvas");
    layer.width = W;
    layer.height = Math.round(H * (p.y1 - p.y0));
    paintPart(layer, art[i] ?? []);
    ctx.drawImage(layer, pad, pad + Math.round(H * p.y0));
  }
  ctx.lineWidth = 5;
  ctx.strokeRect(pad, pad, W, H);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.font = '800 46px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(caption, out.width / 2, H + pad + 68, W);
  ctx.font = '600 22px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText("Vẽ chung ở Xóm Chơi", out.width / 2, H + pad + 104, W);
  return out;
}

export function download(canvas: HTMLCanvasElement, name: string) {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}.png`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, "image/png");
}

/** A file name without accents or spaces. */
export const slug = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
