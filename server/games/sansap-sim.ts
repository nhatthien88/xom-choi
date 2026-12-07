// Sàn sập: lưới lục giác và chuyển động. Server và client cùng dùng file này,
// để client tự đoán chuyển động của mình giống hệt server.

export type ThemeId = "banhkem" | "keo" | "bang";
export const THEME_IDS: ThemeId[] = ["banhkem", "keo", "bang"];
export const THEME_NAMES: Record<ThemeId, string> = { banhkem: "Bánh kem", keo: "Kẹo ngọt", bang: "Băng tuyết" };

export const TICK_HZ = 30;
export const TICK_MS = 1000 / TICK_HZ;

/** Bán kính ô lục giác (flat-top), tính từ tâm tới đỉnh. */
export const HEX_R = 48;
export const SQRT3 = Math.sqrt(3);
export const LAYERS = 3;
/** Bán kính va chạm giữa hai người chơi. */
export const PLAYER_R = 20;

export const SPEED = 250;
export const JUMP_MS = 500;
/** Hồi nhảy, tính từ lúc chạm đất. */
export const JUMP_CD = 800;
export const JUMP_H = 56;
/** Rơi từ tầng này xuống tầng dưới. */
export const FALL_MS = 600;
/** Đứng lên ô thì ô sập sau chừng này. */
export const WARN_MS = 800;
/** Sau `FAST_AFTER_MS` trong vòng, ô sập nhanh hơn. */
export const WARN_FAST_MS = 500;
export const FAST_AFTER_MS = 60_000;

export const PLAYER_COLORS = ["#ff5a4e", "#2f80ed", "#f5a623", "#17a673", "#9b51e0", "#e84393", "#00a8b5", "#8d6e63"];

/** Trạng thái ô: còn nguyên, sắp sập, đã sập. */
export const T_OK = 0;
export const T_WARN = 1;
export const T_GONE = 2;

export interface Tile {
  q: number;
  r: number;
  x: number;
  y: number;
}

export interface Board {
  /** Bán kính bàn tính theo số ô từ tâm ra mép. */
  n: number;
  /** Các ô theo thứ tự vẽ (y tăng dần rồi x tăng dần). */
  tiles: Tile[];
  /** Chỉ số ô chứa điểm (x, y), -1 nếu ở ngoài bàn. */
  at(x: number, y: number): number;
  /** Nửa chiều rộng / nửa chiều cao của bàn (đơn vị thế giới). */
  halfW: number;
  halfH: number;
}

/** 2–3 người: bàn bán kính 5 (91 ô); 4–8 người: bán kính 6 (127 ô). */
export function boardRadius(players: number) {
  return players <= 3 ? 5 : 6;
}

export function hexCenter(q: number, r: number): [number, number] {
  return [1.5 * HEX_R * q, SQRT3 * HEX_R * (r + q / 2)];
}

export function hexAt(x: number, y: number): [number, number] {
  const fq = ((2 / 3) * x) / HEX_R;
  const fr = ((-1 / 3) * x + (SQRT3 / 3) * y) / HEX_R;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q + 0, r + 0];
}

const boards = new Map<number, Board>();

export function makeBoard(n: number): Board {
  const cached = boards.get(n);
  if (cached) return cached;
  const tiles: Tile[] = [];
  for (let q = -n; q <= n; q++) {
    for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) {
      const [x, y] = hexCenter(q, r);
      tiles.push({ q, r, x, y });
    }
  }
  tiles.sort((a, b) => a.y - b.y || a.x - b.x);
  const index = new Map<string, number>();
  tiles.forEach((t, i) => index.set(`${t.q},${t.r}`, i));
  const b: Board = {
    n,
    tiles,
    at(x, y) {
      const [q, r] = hexAt(x, y);
      return index.get(`${q},${r}`) ?? -1;
    },
    halfW: 1.5 * HEX_R * n + HEX_R,
    halfH: SQRT3 * HEX_R * (n + 0.5),
  };
  boards.set(n, b);
  return b;
}

export interface MoveState {
  x: number;
  y: number;
  face: number;
  /** Thời gian bay còn lại (ms), 0 là đang chạm đất. */
  jumpT: number;
  /** Hồi nhảy còn lại (ms). */
  jumpCd: number;
}

export interface MoveInput {
  dx: number;
  dy: number;
  /** Nhảy ở bước này nếu được. Người gọi tự xóa sau khi dùng. */
  jump?: boolean;
}

/** Hướng đã chuẩn hóa: độ dài 0 hoặc 1. */
export function normDir(dx: number, dy: number): [number, number] {
  const l = Math.hypot(dx, dy);
  if (!(l > 0.05)) return [0, 0];
  return [dx / l, dy / l];
}

/** Độ cao khi nhảy (đơn vị thế giới). */
export function jumpZ(jumpT: number) {
  if (!(jumpT > 0)) return 0;
  const f = 1 - jumpT / JUMP_MS;
  return JUMP_H * 4 * f * (1 - f);
}

/** Một bước mô phỏng `dt` ms. Trả về true nếu bắt đầu nhảy ở bước này. */
export function stepMove(s: MoveState, inp: MoveInput, dt: number): boolean {
  const [dx, dy] = normDir(inp.dx, inp.dy);
  let jumped = false;
  if (s.jumpT <= 0) {
    if (inp.jump && s.jumpCd <= 1e-6) {
      s.jumpT = JUMP_MS;
      s.jumpCd = 0;
      jumped = true;
    } else s.jumpCd = Math.max(0, s.jumpCd - dt);
  }
  s.x += (dx * SPEED * dt) / 1000;
  s.y += (dy * SPEED * dt) / 1000;
  if (dx > 0.05) s.face = 1;
  else if (dx < -0.05) s.face = -1;
  if (s.jumpT > 0) {
    s.jumpT -= dt;
    if (s.jumpT <= 1e-6) {
      s.jumpT = 0;
      s.jumpCd = JUMP_CD;
    }
  }
  return jumped;
}

export function warnMs(roundElapsedMs: number) {
  return roundElapsedMs >= FAST_AFTER_MS ? WARN_FAST_MS : WARN_MS;
}

/** Sau 60 s, khoảng cách giữa hai lần ô tự nứt: ngắn dần, tối thiểu 300 ms. */
export function crackGapMs(roundElapsedMs: number) {
  return Math.max(300, 1500 - Math.floor(Math.max(0, roundElapsedMs - FAST_AFTER_MS) / 1000) * 20);
}
