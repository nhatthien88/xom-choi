// Chuyền bom: bản đồ, chướng ngại vật và chuyển động. Server và client cùng dùng file này,
// để client tự đoán chuyển động của mình giống hệt server.

export type SkinId = "meo" | "cun" | "tho" | "gautruc" | "vit" | "heo";
export type MapId = "santruong" | "chotet" | "baibien";

export const SKIN_IDS: SkinId[] = ["meo", "cun", "tho", "gautruc", "vit", "heo"];
export const MAP_IDS: MapId[] = ["santruong", "chotet", "baibien"];

export const WORLD_W = 1600;
export const WORLD_H = 900;
/** Bán kính va chạm ở chân nhân vật. */
export const PLAYER_R = 24;
/** Hai người cách nhau dưới khoảng này là chạm nhau. */
export const TAG_DIST = PLAYER_R * 2 + 6;
export const SHOE_R = 22;

export const TICK_HZ = 30;
export const TICK_MS = 1000 / TICK_HZ;

export const SPEED = 270;
export const HOLDER_MUL = 1.15;
export const SHOE_MUL = 1.35;
export const SHOE_MS = 3000;
export const DASH_SPEED = 900;
export const DASH_MS = 170;
export const DASH_CD = 4000;

/**
 * Chướng ngại vật: hình tròn khi có `r`, còn lại là hình chữ nhật `w`×`h` có tâm ở (x, y). Đây là phần chân, chỗ va chạm.
 * Sprite vẽ theo `MAP_ART.propSize`: tâm ngang trùng x, đáy sprite trùng mép dưới vùng va chạm (`footBottom`).
 */
export interface Obstacle {
  kind: string;
  x: number;
  y: number;
  r?: number;
  w?: number;
  h?: number;
}

export function footBottom(o: Obstacle) {
  return o.y + (o.r ?? (o.h ?? 0) / 2);
}

export interface BomMap {
  name: string;
  obstacles: Obstacle[];
  /** Điểm xuất phát, theo thứ tự người ngồi. */
  spawns: [number, number][];
  /** Chỗ giày có thể hiện ra. */
  shoeSpots: [number, number][];
  /** Mép trên đi được (dưới đó là biển...). */
  minY?: number;
}

const c = (kind: string, x: number, y: number, r: number): Obstacle => ({ kind, x, y, r });
const b = (kind: string, x: number, y: number, w: number, h: number): Obstacle => ({ kind, x, y, w, h });

export const BOM_MAPS: Record<MapId, BomMap> = {
  santruong: {
    name: "Sân trường",
    obstacles: [
      c("flagpole", 800, 450, 22),
      c("tree", 260, 190, 36),
      c("tree", 1340, 190, 36),
      c("tree", 260, 720, 36),
      c("tree", 1340, 720, 36),
      c("tree", 620, 690, 36),
      c("tree", 980, 230, 36),
      b("bench", 800, 205, 136, 40),
      b("bench", 800, 700, 136, 40),
      b("bench", 150, 450, 136, 40),
      b("bench", 1450, 450, 136, 40),
      b("flowerbed", 520, 400, 160, 64),
      b("flowerbed", 1080, 500, 160, 64),
    ],
    spawns: [
      [330, 450],
      [1270, 450],
      [800, 90],
      [800, 815],
      [560, 140],
    ],
    shoeSpots: [
      [800, 330],
      [800, 580],
      [420, 590],
      [1180, 310],
      [1150, 790],
      [450, 110],
      [1250, 610],
    ],
  },
  chotet: {
    name: "Chợ Tết",
    obstacles: [
      b("stall", 380, 240, 216, 80),
      b("stall", 1220, 240, 216, 80),
      b("stall", 380, 660, 216, 80),
      b("stall", 1220, 660, 216, 80),
      b("stall", 800, 450, 216, 80),
      c("peachtree", 800, 175, 38),
      c("peachtree", 800, 725, 38),
      c("basket", 590, 410, 30),
      c("basket", 1010, 490, 30),
      c("basket", 170, 450, 30),
      c("basket", 1430, 450, 30),
      c("lantern", 590, 170, 16),
      c("lantern", 1010, 170, 16),
      c("lantern", 590, 730, 16),
      c("lantern", 1010, 730, 16),
    ],
    spawns: [
      [140, 160],
      [1460, 740],
      [1460, 160],
      [140, 740],
      [800, 590],
    ],
    shoeSpots: [
      [800, 320],
      [600, 560],
      [1000, 340],
      [380, 450],
      [1220, 450],
      [800, 860],
    ],
  },
  baibien: {
    name: "Bãi biển",
    // Dải trên cùng là biển và mép sóng.
    minY: 120,
    obstacles: [
      c("palm", 230, 220, 24),
      c("palm", 1370, 220, 24),
      c("palm", 300, 740, 24),
      c("palm", 1300, 730, 24),
      b("sandcastle", 800, 320, 124, 56),
      b("sandcastle", 520, 610, 124, 56),
      b("sandcastle", 1100, 630, 124, 56),
      c("umbrella", 560, 250, 16),
      c("umbrella", 1040, 200, 16),
      c("umbrella", 800, 770, 16),
      b("rock", 1170, 410, 108, 48),
      b("rock", 420, 430, 108, 48),
      b("rock", 800, 520, 108, 48),
    ],
    spawns: [
      [140, 460],
      [1460, 460],
      [800, 190],
      [800, 860],
      [640, 430],
    ],
    shoeSpots: [
      [960, 430],
      [660, 770],
      [940, 770],
      [300, 560],
      [1300, 540],
      [1240, 300],
    ],
  },
};

/** Phần chuyển động của một người, đủ để server và client tính giống nhau. */
export interface MoveState {
  x: number;
  y: number;
  face: 1 | -1;
  /** Thời gian còn lại của cú lướt đang diễn ra (ms). */
  dashT: number;
  dashX: number;
  dashY: number;
  /** Hồi chiêu lướt còn lại (ms). */
  dashCd: number;
  /** Tăng tốc từ giày còn lại (ms). */
  boost: number;
}

export interface MoveInput {
  dx: number;
  dy: number;
  /** Lướt ở bước này nếu đã hồi chiêu. Người gọi tự xóa sau khi dùng. */
  dash?: boolean;
}

/** Hướng đã chuẩn hóa: độ dài 0 hoặc 1. */
export function normDir(dx: number, dy: number): [number, number] {
  const l = Math.hypot(dx, dy);
  if (!(l > 0.05)) return [0, 0];
  return [dx / l, dy / l];
}

/** Đẩy nhân vật ra khỏi chướng ngại vật và giữ trong biên. */
export function collide(s: { x: number; y: number }, map: BomMap) {
  for (let pass = 0; pass < 2; pass++) {
    for (const o of map.obstacles) {
      if (o.r != null) {
        const dx = s.x - o.x;
        const dy = s.y - o.y;
        const min = o.r + PLAYER_R;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-6) {
          s.y = o.y + min;
          continue;
        }
        s.x = o.x + (dx / d) * min;
        s.y = o.y + (dy / d) * min;
      } else {
        const hw = (o.w ?? 0) / 2;
        const hh = (o.h ?? 0) / 2;
        const cx = Math.max(o.x - hw, Math.min(o.x + hw, s.x));
        const cy = Math.max(o.y - hh, Math.min(o.y + hh, s.y));
        const dx = s.x - cx;
        const dy = s.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= PLAYER_R * PLAYER_R) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          s.x = cx + (dx / d) * PLAYER_R;
          s.y = cy + (dy / d) * PLAYER_R;
        } else {
          // Tâm đã lọt vào trong: đẩy ra mép gần nhất.
          const out = [o.x - hw - PLAYER_R - s.x, o.x + hw + PLAYER_R - s.x, o.y - hh - PLAYER_R - s.y, o.y + hh + PLAYER_R - s.y];
          const i = out.map(Math.abs).reduce((bi, v, j, arr) => (v < arr[bi] ? j : bi), 0);
          if (i < 2) s.x += out[i];
          else s.y += out[i];
        }
      }
    }
    s.x = Math.max(PLAYER_R, Math.min(WORLD_W - PLAYER_R, s.x));
    s.y = Math.max((map.minY ?? 0) + PLAYER_R, Math.min(WORLD_H - PLAYER_R, s.y));
  }
}

export function speedOf(s: MoveState, holder: boolean) {
  return SPEED * (holder ? HOLDER_MUL : 1) * (s.boost > 0 ? SHOE_MUL : 1);
}

/** Một bước mô phỏng `dt` ms. Trả về true nếu cú lướt bắt đầu ở bước này. */
export function stepMove(s: MoveState, inp: MoveInput, dt: number, holder: boolean, map: BomMap): boolean {
  const [dx, dy] = normDir(inp.dx, inp.dy);
  let dashed = false;
  if (inp.dash && s.dashCd <= 0) {
    const [ddx, ddy] = dx || dy ? [dx, dy] : [s.face, 0];
    s.dashX = ddx;
    s.dashY = ddy;
    s.dashT = DASH_MS;
    s.dashCd = DASH_CD;
    dashed = true;
  }
  let vx: number;
  let vy: number;
  if (s.dashT > 0) {
    vx = s.dashX * DASH_SPEED;
    vy = s.dashY * DASH_SPEED;
    s.dashT = Math.max(0, s.dashT - dt);
  } else {
    const sp = speedOf(s, holder);
    vx = dx * sp;
    vy = dy * sp;
  }
  if (vx > 1) s.face = 1;
  else if (vx < -1) s.face = -1;
  // Hai bước nhỏ để cú lướt không xuyên qua vật mỏng.
  for (let i = 0; i < 2; i++) {
    s.x += (vx * dt) / 2000;
    s.y += (vy * dt) / 2000;
    collide(s, map);
  }
  s.dashCd = Math.max(0, s.dashCd - dt);
  s.boost = Math.max(0, s.boost - dt);
  return dashed;
}

/** Ngòi tối đa: ngắn dần theo số người đã bị loại và theo thời gian trong vòng. */
export function fuseMs(eliminated: number, roundElapsedMs: number) {
  return Math.max(4000, 10_000 - 1500 * eliminated - 1000 * Math.floor(Math.max(0, roundElapsedMs) / 20_000));
}
