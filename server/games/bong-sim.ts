// Bóng đá mini: hình học sân và vật lý. Server và client cùng chạy file này,
// để client tự đoán chính mình (và quả bóng khi đang dắt/sút) giống hệt server.

export type TeamId = "do" | "xanh";
export type PitchId = "co" | "dem" | "cat";
export const TEAM_IDS: TeamId[] = ["do", "xanh"];
export const PITCH_IDS: PitchId[] = ["co", "dem", "cat"];

export const WORLD_W = 1600;
export const WORLD_H = 1000;
/** Mặt sân (phần cỏ trong vạch vôi). */
export const FX0 = 100;
export const FX1 = 1500;
export const FY0 = 100;
export const FY1 = 900;
/** Miệng khung thành. */
export const GOAL_Y0 = 390;
export const GOAL_Y1 = 610;
export const GOAL_DEPTH = 60;
export const POST_R = 8;
export const POSTS: [number, number][] = [
  [FX0, GOAL_Y0],
  [FX0, GOAL_Y1],
  [FX1, GOAL_Y0],
  [FX1, GOAL_Y1],
];
/** Bán kính bo góc sân cho bóng; tâm cung và hướng ra góc. */
export const CORNER_R = 60;
const CORNERS: [number, number, number, number][] = [
  [FX0 + CORNER_R, FY0 + CORNER_R, -1, -1],
  [FX1 - CORNER_R, FY0 + CORNER_R, 1, -1],
  [FX0 + CORNER_R, FY1 - CORNER_R, -1, 1],
  [FX1 - CORNER_R, FY1 - CORNER_R, 1, 1],
];
export const CX = 800;
export const CY = 500;
export const CENTER_R = 110;
export const PLAYER_R = 26;
export const BALL_R = 15;

export const TICK_HZ = 60;
export const TICK_MS = 1000 / TICK_HZ;

/** Tốc độ tối đa (đv/giây). */
export const WALK_SPEED = 255;
export const SPRINT_SPEED = 345;
/** Đang nạp lực sút thì đi chậm lại. */
export const CHARGE_SLOW = 0.7;
/** Vận tốc cầu thủ nhân hệ số này mỗi bước, cộng gia tốc theo hướng điều khiển. */
export const PLAYER_DAMP = 0.9;
/** Bóng lăn chậm dần: nhân hệ số này mỗi bước. */
export const BALL_DAMP = 0.985;
/** Thể lực 0–1: chạy nhanh hết trong 3 giây, hồi đầy trong 6 giây. */
export const STAMINA_DRAIN = 1 / 3;
export const STAMINA_REGEN = 1 / 6;
/** Hết thể lực thì phải hồi tới mức này mới chạy nhanh lại được. */
export const STAMINA_RESUME = 0.2;

/** Khoảng hở tối đa giữa mép cầu thủ và mép bóng để sút trúng. */
export const KICK_REACH = 9;
export const KICK_LIGHT = 560;
export const KICK_STRONG = 1250;
/** Giữ dưới chừng này là sút nhẹ; giữ tới `CHARGE_MAX` là sút mạnh nhất (tự sút). */
export const CHARGE_MIN = 100;
export const CHARGE_MAX = 800;
/** Nhả nút khi bóng chưa tới chân: cú sút còn chờ trong chừng này. */
export const KICK_ARM_MS = 130;
export const KICK_CD_MS = 250;
export const KICK_ANIM_MS = 220;
/** Dắt bóng: bóng sát chân (khoảng hở dưới DRIBBLE_GAP) thì kéo nhẹ theo hướng chạy. */
export const DRIBBLE_GAP = 6;
export const DRIBBLE_PULL = 0.1;

const INV_P = 0.25;
const INV_B = 1;
const REST_PB = 0.5;
const REST_PP = 0.3;
const REST_WALL_B = 0.7;
const REST_NET_B = 0.12;
const REST_POST_B = 0.7;
const REST_WALL_P = 0;

export interface PState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: 0 | 1;
  /** Thể lực 0–1. */
  st: number;
  /** Nạp lực: -1 không giữ, ≥0 số ms đã giữ, -2 đã tự sút khi đầy, chờ nhả nút. */
  ch: number;
  /** Cú sút đang chờ bóng tới (ms) và lực của nó. */
  arm: number;
  armP: number;
  kcd: number;
  /** Còn bao lâu nữa hết dáng sút (ms). */
  kick: number;
  /** Bước vừa rồi có chạy nhanh không. */
  spr: boolean;
}

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface World {
  p: PState[];
  b: BallState;
  /** Đội đang giao bóng (0 Đỏ, 1 Xanh), -1 khi bóng đã được chạm. */
  ko: -1 | 0 | 1;
}

export interface PInput {
  dx: number;
  dy: number;
  kick: boolean;
  sprint: boolean;
}

export interface StepOut {
  /** Cầu thủ chạm bóng ở bước này (va chạm, dắt hoặc sút). */
  touch: number[];
  kicks: { i: number; power: number }[];
}

export const NO_INPUT: PInput = { dx: 0, dy: 0, kick: false, sprint: false };

/** Hướng đã chuẩn hóa: độ dài 0 hoặc 1. */
export function normDir(dx: number, dy: number): [number, number] {
  const l = Math.hypot(dx, dy);
  if (!(l > 0.05)) return [0, 0];
  return [dx / l, dy / l];
}

export function kickPower(holdMs: number) {
  const f = Math.max(0, Math.min(1, (holdMs - CHARGE_MIN) / (CHARGE_MAX - CHARGE_MIN)));
  return KICK_LIGHT + (KICK_STRONG - KICK_LIGHT) * f;
}

export function newPlayer(team: 0 | 1, x: number, y: number): PState {
  return { x, y, vx: 0, vy: 0, team, st: 1, ch: -1, arm: 0, armP: 0, kcd: 0, kick: 0, spr: false };
}

export function cloneWorld(w: World): World {
  return { p: w.p.map((p) => ({ ...p })), b: { ...w.b }, ko: w.ko };
}

/**
 * Vị trí giao bóng theo đội hình, tính cho đội bên trái (Đỏ); đội phải lật quanh x = 800.
 * Người đầu tiên của đội giao bóng đứng ngay sau bóng.
 */
const FORMATION: Record<number, { kick: [number, number][]; def: [number, number][] }> = {
  1: { kick: [[738, 500]], def: [[560, 500]] },
  2: {
    kick: [
      [738, 500],
      [380, 500],
    ],
    def: [
      [580, 360],
      [580, 640],
    ],
  },
  3: {
    kick: [
      [738, 500],
      [560, 270],
      [300, 560],
    ],
    def: [
      [620, 500],
      [470, 280],
      [300, 640],
    ],
  },
};

export function formation(n: number, kicking: boolean, team: 0 | 1): [number, number][] {
  const f = FORMATION[Math.max(1, Math.min(3, n))];
  return (kicking ? f.kick : f.def).map(([x, y]) => [team === 0 ? x : WORLD_W - x, y]);
}

/** Đưa mọi người về đội hình giao bóng, bóng về giữa sân. */
export function resetKickoff(w: World, kickTeam: 0 | 1) {
  for (const team of [0, 1] as const) {
    const mine = w.p.filter((p) => p.team === team);
    const spots = formation(mine.length, team === kickTeam, team);
    mine.forEach((p, k) => {
      const [x, y] = spots[k % spots.length];
      Object.assign(p, { x, y, vx: 0, vy: 0, st: 1, ch: p.ch === -1 ? -1 : -2, arm: 0, kcd: 0, kick: 0, spr: false });
    });
  }
  w.b = { x: CX, y: CY, vx: 0, vy: 0 };
  w.ko = kickTeam;
}

/** Va chạm với cột dọc (hình tròn đứng yên). */
function posts(o: { x: number; y: number; vx: number; vy: number }, r: number, rest: number) {
  for (const [px, py] of POSTS) {
    const dx = o.x - px;
    const dy = o.y - py;
    const min = r + POST_R;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) continue;
    const d = Math.sqrt(d2) || 1e-6;
    const nx = d2 > 1e-12 ? dx / d : px < CX ? 1 : -1;
    const ny = d2 > 1e-12 ? dy / d : 0;
    o.x = px + nx * min;
    o.y = py + ny * min;
    const vn = o.vx * nx + o.vy * ny;
    if (vn < 0) {
      o.vx -= (1 + rest) * vn * nx;
      o.vy -= (1 + rest) * vn * ny;
    }
  }
}

/** Tường bên trái của một nửa sân (bên phải thì lật x trước khi gọi). */
function ballLeft(b: BallState) {
  const inMouth = b.y > GOAL_Y0 && b.y < GOAL_Y1;
  if (b.x < FX0) {
    // Trong lưới: lưới bên hông và lưới sau nảy rất ít.
    if (b.y < GOAL_Y0 + BALL_R) {
      b.y = GOAL_Y0 + BALL_R;
      if (b.vy < 0) b.vy = -b.vy * REST_NET_B;
    } else if (b.y > GOAL_Y1 - BALL_R) {
      b.y = GOAL_Y1 - BALL_R;
      if (b.vy > 0) b.vy = -b.vy * REST_NET_B;
    }
    if (b.x < FX0 - GOAL_DEPTH + BALL_R) {
      b.x = FX0 - GOAL_DEPTH + BALL_R;
      if (b.vx < 0) b.vx = -b.vx * REST_NET_B;
      b.vy *= 0.6;
    }
    // Lưới hãm bóng lại.
    b.vx *= 0.94;
    b.vy *= 0.94;
  } else if (!inMouth && b.x < FX0 + BALL_R) {
    b.x = FX0 + BALL_R;
    if (b.vx < 0) b.vx = -b.vx * REST_WALL_B;
  }
}

function playerLeft(p: PState) {
  // Trong miệng khung thành, tâm cầu thủ được tới vạch vôi (nửa người vào lưới), không sâu hơn.
  const inMouth = p.y > GOAL_Y0 && p.y < GOAL_Y1;
  const min = inMouth ? FX0 : FX0 + PLAYER_R;
  if (p.x < min) {
    p.x = min;
    if (p.vx < 0) p.vx = -p.vx * REST_WALL_P;
  }
}

function mirror(o: { x: number; vx: number }) {
  o.x = WORLD_W - o.x;
  o.vx = -o.vx;
}

function ballWalls(b: BallState) {
  if (b.y < FY0 + BALL_R) {
    b.y = FY0 + BALL_R;
    if (b.vy < 0) b.vy = -b.vy * REST_WALL_B;
  } else if (b.y > FY1 - BALL_R) {
    b.y = FY1 - BALL_R;
    if (b.vy > 0) b.vy = -b.vy * REST_WALL_B;
  }
  if (b.x < CX) ballLeft(b);
  else {
    mirror(b);
    ballLeft(b);
    mirror(b);
  }
  posts(b, BALL_R, REST_POST_B);
  // Góc sân bo tròn (vô hình) để bóng không kẹt cứng ở góc.
  for (const [cx, cy, sx, sy] of CORNERS) {
    const dx = b.x - cx;
    const dy = b.y - cy;
    if (dx * sx <= 0 || dy * sy <= 0) continue;
    const max = CORNER_R - BALL_R;
    const d = Math.hypot(dx, dy);
    if (d <= max) continue;
    const nx = dx / d;
    const ny = dy / d;
    b.x = cx + nx * max;
    b.y = cy + ny * max;
    const vn = b.vx * nx + b.vy * ny;
    if (vn > 0) {
      b.vx -= (1 + REST_WALL_B) * vn * nx;
      b.vy -= (1 + REST_WALL_B) * vn * ny;
    }
  }
  // Chốt an toàn: không bao giờ ra ngoài khung lưới.
  b.x = Math.max(FX0 - GOAL_DEPTH + BALL_R, Math.min(FX1 + GOAL_DEPTH - BALL_R, b.x));
  b.y = Math.max(FY0 + BALL_R, Math.min(FY1 - BALL_R, b.y));
}

function playerWalls(p: PState, ko: number) {
  if (p.y < FY0 + PLAYER_R) {
    p.y = FY0 + PLAYER_R;
    if (p.vy < 0) p.vy = -p.vy * REST_WALL_P;
  } else if (p.y > FY1 - PLAYER_R) {
    p.y = FY1 - PLAYER_R;
    if (p.vy > 0) p.vy = -p.vy * REST_WALL_P;
  }
  if (p.x < CX) playerLeft(p);
  else {
    mirror(p);
    playerLeft(p);
    mirror(p);
  }
  if (ko >= 0) {
    // Giao bóng: ai ở phần sân nhà; đội không giao bóng đứng ngoài vòng tròn giữa sân.
    if (p.team === 0 && p.x > CX - PLAYER_R) {
      p.x = CX - PLAYER_R;
      if (p.vx > 0) p.vx = 0;
    } else if (p.team === 1 && p.x < CX + PLAYER_R) {
      p.x = CX + PLAYER_R;
      if (p.vx < 0) p.vx = 0;
    }
    if (p.team !== ko) {
      const dx = p.x - CX;
      const dy = p.y - CY;
      const min = CENTER_R + PLAYER_R;
      const d = Math.hypot(dx, dy);
      if (d < min) {
        const nx = d > 1e-6 ? dx / d : p.team === 0 ? -1 : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        p.x = CX + nx * min;
        p.y = CY + ny * min;
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) {
          p.vx -= vn * nx;
          p.vy -= vn * ny;
        }
      }
    }
  }
  posts(p, PLAYER_R, REST_WALL_P);
}

function addTouch(out: StepOut, i: number) {
  if (!out.touch.includes(i)) out.touch.push(i);
}

/** Một bước mô phỏng cố định (1/60 giây). `inp[i]` là điều khiển của cầu thủ `i`. */
export function stepWorld(w: World, inp: PInput[]): StepOut {
  const dt = TICK_MS / 1000;
  const out: StepOut = { touch: [], kicks: [] };
  const b = w.b;
  w.p.forEach((p, i) => {
    const q = inp[i] ?? NO_INPUT;
    const [dx, dy] = normDir(q.dx, q.dy);
    const moving = dx !== 0 || dy !== 0;
    p.spr = q.sprint && moving && p.st > (p.spr ? 0 : STAMINA_RESUME);
    p.st = p.spr ? Math.max(0, p.st - STAMINA_DRAIN * dt) : Math.min(1, p.st + STAMINA_REGEN * dt);
    p.kcd = Math.max(0, p.kcd - TICK_MS);
    p.kick = Math.max(0, p.kick - TICK_MS);
    p.arm = Math.max(0, p.arm - TICK_MS);
    // Nạp lực và sút: nhả nút (hoặc giữ đủ lâu) thì sút.
    let fire = -1;
    if (q.kick) {
      if (p.ch === -1) {
        if (p.kcd <= 0) p.ch = 0;
      } else if (p.ch >= 0) {
        p.ch += TICK_MS;
        if (p.ch >= CHARGE_MAX - 1e-6) {
          fire = CHARGE_MAX;
          p.ch = -2;
        }
      }
    } else {
      if (p.ch >= 0) fire = p.ch;
      p.ch = -1;
    }
    if (fire >= 0) {
      p.arm = KICK_ARM_MS;
      p.armP = kickPower(fire);
      p.kick = KICK_ANIM_MS;
    }
    const vmax = (p.spr ? SPRINT_SPEED : WALK_SPEED) * (p.ch >= 0 ? CHARGE_SLOW : 1);
    const acc = vmax * (1 - PLAYER_DAMP);
    p.vx = p.vx * PLAYER_DAMP + dx * acc;
    p.vy = p.vy * PLAYER_DAMP + dy * acc;
  });
  // Hai bước con để bóng nhanh không xuyên qua người hay cột.
  for (let s = 0; s < 2; s++) {
    const h = dt / 2;
    for (const p of w.p) {
      p.x += p.vx * h;
      p.y += p.vy * h;
    }
    b.x += b.vx * h;
    b.y += b.vy * h;
    for (let i = 0; i < w.p.length; i++) {
      for (let j = i + 1; j < w.p.length; j++) {
        const a = w.p[i];
        const c = w.p[j];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const min = PLAYER_R * 2;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        const nx = d > 1e-6 ? dx / d : 1;
        const ny = d > 1e-6 ? dy / d : 0;
        const o = (min - d) / 2;
        a.x -= nx * o;
        a.y -= ny * o;
        c.x += nx * o;
        c.y += ny * o;
        const vr = (c.vx - a.vx) * nx + (c.vy - a.vy) * ny;
        if (vr < 0) {
          const k = (-(1 + REST_PP) * vr) / 2;
          a.vx -= k * nx;
          a.vy -= k * ny;
          c.vx += k * nx;
          c.vy += k * ny;
        }
      }
    }
    w.p.forEach((p, i) => {
      const dx = b.x - p.x;
      const dy = b.y - p.y;
      const min = PLAYER_R + BALL_R;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) return;
      const d = Math.sqrt(d2);
      const nx = d > 1e-6 ? dx / d : p.team === 0 ? 1 : -1;
      const ny = d > 1e-6 ? dy / d : 0;
      const o = min - d;
      p.x -= nx * o * (INV_P / (INV_P + INV_B));
      p.y -= ny * o * (INV_P / (INV_P + INV_B));
      b.x += nx * o * (INV_B / (INV_P + INV_B));
      b.y += ny * o * (INV_B / (INV_P + INV_B));
      const vr = (b.vx - p.vx) * nx + (b.vy - p.vy) * ny;
      if (vr < 0) {
        const k = (-(1 + REST_PB) * vr) / (INV_P + INV_B);
        p.vx -= k * INV_P * nx;
        p.vy -= k * INV_P * ny;
        b.vx += k * INV_B * nx;
        b.vy += k * INV_B * ny;
      }
      addTouch(out, i);
    });
    for (const p of w.p) playerWalls(p, w.ko);
    ballWalls(b);
  }
  // Sút: hướng từ tâm người tới tâm bóng (kiểu Haxball), cộng một phần vận tốc người.
  w.p.forEach((p, i) => {
    const dx = b.x - p.x;
    const dy = b.y - p.y;
    const d = Math.hypot(dx, dy);
    const gap = d - PLAYER_R - BALL_R;
    if (p.arm > 0 && p.kcd <= 0 && gap <= KICK_REACH) {
      const nx = d > 1e-6 ? dx / d : p.team === 0 ? 1 : -1;
      const ny = d > 1e-6 ? dy / d : 0;
      b.vx = nx * p.armP + p.vx * 0.25;
      b.vy = ny * p.armP + p.vy * 0.25;
      out.kicks.push({ i, power: p.armP });
      addTouch(out, i);
      p.arm = 0;
      p.kcd = KICK_CD_MS;
      p.kick = KICK_ANIM_MS;
      return;
    }
    // Dắt bóng: bóng ở trước mặt và sát chân thì kéo nhẹ bóng theo vận tốc người.
    const sp = Math.hypot(p.vx, p.vy);
    if (p.ch < 0 && gap < DRIBBLE_GAP && sp > 40 && dx * p.vx + dy * p.vy > 0) {
      b.vx += (p.vx * 1.08 - b.vx) * DRIBBLE_PULL;
      b.vy += (p.vy * 1.08 - b.vy) * DRIBBLE_PULL;
      addTouch(out, i);
    }
  });
  b.vx *= BALL_DAMP;
  b.vy *= BALL_DAMP;
  if (b.vx * b.vx + b.vy * b.vy < 4) {
    b.vx = 0;
    b.vy = 0;
  }
  if (w.ko >= 0 && out.touch.length) w.ko = -1;
  // Trước khi giao bóng, bóng nằm yên giữa sân.
  if (w.ko >= 0) w.b = { x: CX, y: CY, vx: 0, vy: 0 };
  return out;
}

/** Bóng đã qua hẳn vạch vôi trong khung thành: trả về đội được tính bàn (0 Đỏ, 1 Xanh). */
export function goalFor(b: BallState): -1 | 0 | 1 {
  if (b.y <= GOAL_Y0 || b.y >= GOAL_Y1) return -1;
  if (b.x < FX0 - BALL_R) return 1;
  if (b.x > FX1 + BALL_R) return 0;
  return -1;
}

/** Cú sút có hướng vào khung thành đối phương và đủ lực tới vạch không (bỏ qua người cản). */
export function onTarget(b: BallState, team: 0 | 1): boolean {
  const gx = team === 0 ? FX1 : FX0;
  const vx = b.vx;
  if (team === 0 ? vx <= 0 : vx >= 0) return false;
  const t = (gx - b.x) / vx;
  const y = b.y + b.vy * t;
  // Chạm cột thì không tính trúng đích (bàn thắng vẫn được tính là cú sút riêng).
  if (y <= GOAL_Y0 + POST_R + BALL_R || y >= GOAL_Y1 - POST_R - BALL_R) return false;
  const dist = Math.hypot(gx - b.x, y - b.y);
  const reach = Math.hypot(b.vx, b.vy) * (TICK_MS / 1000) / (1 - BALL_DAMP);
  return reach >= dist;
}
