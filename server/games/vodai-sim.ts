// Võ đài: mô phỏng đối kháng 1v1 nhìn ngang. Server và client cùng chạy file này,
// để client tự đoán chính mình giống hệt server (60 bước/giây, không dùng số ngẫu nhiên).
// Toạ độ: x theo chiều ngang sàn, y là độ cao tính từ mặt sàn (lên trên là dương).

export type CharId = "kiem" | "quyen" | "thuong" | "ninja";
export const CHAR_IDS: CharId[] = ["kiem", "quyen", "thuong", "ninja"];
export type StageId = "voduong" | "rungtruc" | "benthuyen";
export const STAGE_IDS: StageId[] = ["voduong", "rungtruc", "benthuyen"];

export const TICK_HZ = 60;
export const TICK_MS = 1000 / TICK_HZ;

export const STAGE_W = 1600;
export const WALL_L = 80;
export const WALL_R = 1520;
/** Hai người không được cách nhau xa hơn (để camera luôn thấy cả hai). */
export const MAX_GAP = 720;
/** Nửa bề ngang thân (đẩy nhau). */
export const HALF_W = 24;
export const GRAVITY = 1.15;
export const JUMP_VY = 21;
export const JUMP_VX = 4.6;
export const MAX_HP = 1000;
export const MAX_MP = 100;
/** Nội lực tự hồi mỗi bước. */
export const MP_REGEN = 0.025;
/** Bấm đỡ đúng lúc: đòn trúng trong chừng này bước (~150 ms) sau khi bấm thì phản đòn. */
export const PARRY_WIN = 9;
/** Bấm đỡ liên tục thì không được tính phản đòn. */
export const PARRY_CD = 30;
export const PARRY_STUN = 40;
/** Số đòn tối đa một combo; tới mức này đối thủ bị hất ngã và miễn đòn cho tới khi chạm đất. */
export const COMBO_CAP = 10;
/** Số lần tối đa bị tung hứng trên không. */
export const JUGGLE_MAX = 3;
export const MIN_SCALE = 0.3;
export const ULT_MIN_SCALE = 0.5;
export const BUF_FRAMES = 8;
export const DASH_FRAMES = 14;
export const DASH_CD = 22;
export const BACKDASH_INV = 7;
export const DOWN_FRAMES = 40;
export const GETUP_FRAMES = 22;
export const LAND_LAG = 4;
export const THROW_RANGE = 92;
export const THROW_STARTUP = 4;
export const THROW_HIT = 22;
export const THROW_END = 34;
export const THROW_WHIFF = 24;
export const THROW_DMG = 100;

export const B_L = 1;
export const B_H = 2;
export const B_BLOCK = 4;
export const B_DASH = 8;
export const B_S1 = 16;
export const B_S2 = 32;
export const B_ULT = 64;
export const B_UP = 128;
export const B_DOWN = 256;
export const B_LEFT = 512;
export const B_RIGHT = 1024;
export const B_ALL = 2047;

/** `h`: các nút đang giữ, `p`: các nút vừa bấm xuống (kể từ lần trước). */
export interface Input {
  h: number;
  p: number;
}
export const NO_INPUT: Input = { h: 0, p: 0 };

/** Hộp [x0, y0, x1, y1] tính từ chân nhân vật; x dương là phía trước mặt. */
export type Box = [number, number, number, number];
export type Guard = "mid" | "low" | "high";

export interface ProjDef {
  at: number;
  kind: string;
  /** Độ cao tâm, cách thân về phía trước. */
  y: number;
  dx: number;
  w: number;
  h: number;
  vx: number;
  dmg: number;
  hits?: number;
  gap?: number;
  life: number;
  hst: number;
  bst: number;
  kb: number;
  kd?: boolean;
}

export interface Move {
  name: string;
  su: number;
  ac: number;
  re: number;
  dmg: number;
  box?: Box;
  hst: number;
  bst: number;
  kb: number;
  g: Guard;
  /** Hất tung đối thủ (vận tốc lên). */
  up?: number;
  kd?: boolean;
  stop?: number;
  hits?: number;
  /** Tự lướt: [từ bước, tới bước, vận tốc về phía trước]. */
  mv?: [number, number, number][];
  /** Tự bật lên ở bước này với vận tốc này. */
  vy?: [number, number];
  inv?: [number, number];
  armor?: [number, number];
  pj?: ProjDef[];
  /** Dịch chuyển ra sau lưng đối thủ ở bước này. */
  tp?: number;
  next?: string;
  fin?: string;
  air?: boolean;
  cr?: boolean;
  chip?: number;
  /** 0 hoặc 1: kỹ năng thứ mấy; 2: tuyệt chiêu. */
  sk?: 0 | 1 | 2;
  cost?: number;
  cd?: number;
  fx?: string;
}

export interface CharDef {
  id: CharId;
  name: string;
  weapon: string;
  desc: string;
  walk: number;
  back: number;
  dash: number;
  moves: Record<string, Move>;
  skills: [string, string, string];
}

export type FState = "idle" | "walk" | "crouch" | "jump" | "land" | "dash" | "atk" | "throw" | "thrown" | "hit" | "air" | "block" | "down" | "getup" | "stun" | "ko" | "win";

export interface Fighter {
  c: CharId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  f: 1 | -1;
  hp: number;
  mp: number;
  s: FState;
  /** Số bước đã ở trạng thái hiện tại. */
  t: number;
  mv: string;
  /** Đòn hiện tại đã trúng (hoặc bị đỡ) bao nhiêu lần, bước trúng gần nhất, 2 = trúng người, 1 = bị đỡ. */
  hn: number;
  hl: number;
  con: number;
  /** Bước choáng còn lại (trúng đòn, đỡ đòn, bị phản). */
  hs: number;
  /** Đang bay: 1 sẽ ngã khi chạm đất, 2 ngã và miễn đòn tới khi chạm đất. */
  kd: number;
  cr: number;
  cmb: number;
  jug: number;
  cdmg: number;
  cd: [number, number];
  buf: number;
  bt: number;
  air: number;
  dc: number;
  dd: number;
  inv: number;
  /** Số bước kể từ lần bấm đỡ (để phản đòn). */
  bk: number;
  pc: number;
  arm: number;
  dealt: number;
}

export interface Proj {
  o: 0 | 1;
  k: string;
  x: number;
  y: number;
  vx: number;
  w: number;
  h: number;
  dmg: number;
  hits: number;
  gap: number;
  life: number;
  hst: number;
  bst: number;
  kb: number;
  kd: number;
  /** Chiêu đã phóng ra đạn (khóa trong `moves`). */
  m: string;
  n: number;
  lt: number;
  t: number;
}

export interface World {
  t: number;
  f: [Fighter, Fighter];
  pr: Proj[];
  /** Khựng hình khi trúng đòn (mọi thứ đứng yên). */
  stop: number;
  /** Quay chậm sau đòn kết liễu: chỉ chạy 1/3 số bước. */
  slow: number;
  /** -1 chưa ai gục, 0/1 người bị hạ, 2 cả hai cùng gục. */
  ko: -1 | 0 | 1 | 2;
  lock: 0 | 1;
  /** Màn hình tối khi tung tuyệt chiêu: còn bao nhiêu bước, của ai. */
  sf: number;
  sfo: -1 | 0 | 1;
}

export type SimEventKind = "hit" | "block" | "parry" | "armor" | "ko" | "throw" | "clash" | "skill" | "ult" | "tele" | "land" | "dash" | "proj";

export interface SimEvent {
  k: SimEventKind;
  a: 0 | 1;
  x: number;
  y: number;
  t: number;
  p?: number;
  fx?: string;
  mv?: string;
  /** Combo hiện tại của người bị đánh. */
  c?: number;
}

const m = (o: Move): Move => o;

export const CHARS: Record<CharId, CharDef> = {
  kiem: {
    id: "kiem",
    name: "Kiếm khách",
    weapon: "Katana",
    desc: "Tầm trung, đòn chém lướt áp sát nhanh, cân bằng công thủ.",
    walk: 4.2,
    back: 3.3,
    dash: 14,
    skills: ["s1", "s2", "ult"],
    moves: {
      l1: m({ name: "Chém ngang", su: 6, ac: 3, re: 11, dmg: 40, box: [20, 95, 132, 150], hst: 17, bst: 11, kb: 3.5, g: "mid", next: "l2", fin: "h3" }),
      l2: m({ name: "Chém hất", su: 6, ac: 3, re: 13, dmg: 45, box: [20, 70, 136, 145], hst: 18, bst: 12, kb: 4, g: "mid", fin: "h3" }),
      h3: m({ name: "Hồi mã trảm", su: 10, ac: 4, re: 20, dmg: 85, box: [10, 40, 150, 178], hst: 24, bst: 16, kb: 9, g: "mid", kd: true, stop: 10 }),
      h: m({ name: "Bổ dọc", su: 13, ac: 4, re: 22, dmg: 95, box: [20, 60, 150, 195], hst: 26, bst: 16, kb: 7, g: "mid", mv: [[1, 13, 2.5]] }),
      cl: m({ name: "Quét kiếm thấp", su: 7, ac: 3, re: 13, dmg: 38, box: [15, 0, 136, 55], hst: 16, bst: 11, kb: 3, g: "low", cr: true, fin: "ch" }),
      ch: m({ name: "Trảm chân", su: 11, ac: 4, re: 22, dmg: 70, box: [10, 0, 150, 50], hst: 20, bst: 14, kb: 6, g: "low", kd: true, cr: true }),
      jl: m({ name: "Phi chém", su: 5, ac: 6, re: 8, dmg: 45, box: [0, 30, 122, 120], hst: 17, bst: 11, kb: 3, g: "high", air: true }),
      jh: m({ name: "Bổ trời", su: 8, ac: 6, re: 12, dmg: 70, box: [10, -20, 136, 110], hst: 21, bst: 14, kb: 5, g: "high", air: true }),
      s1: m({ name: "Phong Trảm", su: 9, ac: 12, re: 20, dmg: 110, box: [-10, 40, 112, 165], hst: 24, bst: 18, kb: 9, g: "mid", kd: true, mv: [[9, 21, 17]], chip: 0.15, sk: 0, cost: 20, cd: 240, fx: "dash" }),
      s2: m({ name: "Nguyệt Luân Trảm", su: 4, ac: 8, re: 26, dmg: 100, box: [0, 60, 128, 245], hst: 30, bst: 16, kb: 3, up: 17, g: "mid", inv: [1, 10], vy: [4, 12], chip: 0.15, sk: 1, cost: 25, cd: 300, fx: "crescent" }),
      ult: m({ name: "Thiên Kiếm Loạn Vũ", su: 8, ac: 30, re: 26, dmg: 52, hits: 7, box: [-20, 20, 175, 205], hst: 30, bst: 20, kb: 12, g: "mid", kd: true, inv: [1, 40], mv: [[8, 15, 20]], chip: 0.2, sk: 2, cost: 100, fx: "ult" }),
    },
  },
  quyen: {
    id: "quyen",
    name: "Quyền sư",
    weapon: "Tay không",
    desc: "Đòn rất nhanh, tầm ngắn, combo dài 5 đòn, hất tung đối thủ.",
    walk: 4.6,
    back: 3.6,
    dash: 15,
    skills: ["s1", "s2", "ult"],
    moves: {
      l1: m({ name: "Trực quyền", su: 4, ac: 2, re: 8, dmg: 28, box: [15, 115, 94, 152], hst: 15, bst: 10, kb: 2.5, g: "mid", next: "l2", fin: "h3" }),
      l2: m({ name: "Móc quyền", su: 4, ac: 2, re: 9, dmg: 30, box: [15, 105, 92, 152], hst: 15, bst: 10, kb: 2.5, g: "mid", next: "l3", fin: "h3" }),
      l3: m({ name: "Thiết chỏ", su: 5, ac: 3, re: 10, dmg: 32, box: [10, 100, 84, 152], hst: 16, bst: 10, kb: 2.5, g: "mid", next: "l4", fin: "h3" }),
      l4: m({ name: "Đá tạt", su: 6, ac: 3, re: 12, dmg: 36, box: [10, 60, 112, 135], hst: 17, bst: 11, kb: 3, g: "mid", fin: "h3" }),
      h3: m({ name: "Hổ trảo thăng thiên", su: 9, ac: 4, re: 18, dmg: 70, box: [10, 80, 112, 175], hst: 26, bst: 14, kb: 2.5, up: 16, g: "mid", stop: 10 }),
      h: m({ name: "Trọng quyền", su: 10, ac: 4, re: 18, dmg: 80, box: [15, 100, 108, 158], hst: 23, bst: 14, kb: 9, g: "mid", mv: [[1, 10, 2]] }),
      cl: m({ name: "Đá thấp", su: 4, ac: 3, re: 9, dmg: 26, box: [10, 0, 102, 45], hst: 14, bst: 9, kb: 2.5, g: "low", cr: true, fin: "ch" }),
      ch: m({ name: "Tảo đường cước", su: 8, ac: 4, re: 18, dmg: 60, box: [0, 0, 126, 40], hst: 20, bst: 13, kb: 5, g: "low", kd: true, cr: true }),
      jl: m({ name: "Phi cước", su: 4, ac: 6, re: 7, dmg: 35, box: [0, 20, 96, 100], hst: 16, bst: 10, kb: 3, g: "high", air: true }),
      jh: m({ name: "Thiết tất", su: 6, ac: 7, re: 10, dmg: 60, box: [0, -10, 96, 90], hst: 20, bst: 13, kb: 4, g: "high", air: true }),
      s1: m({ name: "Liên Hoàn Quyền", su: 6, ac: 26, re: 16, dmg: 20, hits: 6, box: [10, 90, 118, 162], hst: 22, bst: 12, kb: 10, g: "mid", kd: true, mv: [[6, 32, 2.2]], chip: 0.15, sk: 0, cost: 20, cd: 240, fx: "fist" }),
      s2: m({ name: "Thăng Long Cước", su: 3, ac: 10, re: 24, dmg: 95, box: [0, 70, 92, 255], hst: 30, bst: 16, kb: 3, up: 19, g: "mid", inv: [1, 9], vy: [3, 15], chip: 0.15, sk: 1, cost: 25, cd: 300, fx: "rising" }),
      ult: m({ name: "Bá Vương Chấn Thiên", su: 10, ac: 28, re: 30, dmg: 45, hits: 8, box: [0, 30, 135, 205], hst: 30, bst: 20, kb: 14, g: "mid", kd: true, inv: [1, 40], mv: [[10, 15, 18]], chip: 0.2, sk: 2, cost: 100, fx: "ult" }),
    },
  },
  thuong: {
    id: "thuong",
    name: "Thương thủ",
    weapon: "Trường thương",
    desc: "Tầm với xa nhất, đòn chậm nhưng nặng, giữ khoảng cách rất giỏi.",
    walk: 3.5,
    back: 3,
    dash: 12,
    skills: ["s1", "s2", "ult"],
    moves: {
      l1: m({ name: "Đâm thương", su: 8, ac: 3, re: 14, dmg: 45, box: [60, 110, 208, 148], hst: 18, bst: 12, kb: 4, g: "mid", next: "l2", fin: "h3" }),
      l2: m({ name: "Quét cán", su: 9, ac: 4, re: 15, dmg: 50, box: [20, 60, 192, 150], hst: 18, bst: 12, kb: 4.5, g: "mid", fin: "h3" }),
      h3: m({ name: "Hồi mã thương", su: 13, ac: 4, re: 22, dmg: 95, box: [40, 80, 232, 165], hst: 24, bst: 16, kb: 10, g: "mid", kd: true, stop: 10 }),
      h: m({ name: "Trường thương đột", su: 15, ac: 4, re: 24, dmg: 105, box: [80, 100, 248, 148], hst: 24, bst: 16, kb: 9, g: "mid", mv: [[1, 15, 1.5]] }),
      cl: m({ name: "Đâm chân", su: 9, ac: 3, re: 14, dmg: 42, box: [50, 0, 218, 42], hst: 16, bst: 11, kb: 3.5, g: "low", cr: true, fin: "ch" }),
      ch: m({ name: "Tảo thương", su: 13, ac: 5, re: 24, dmg: 75, box: [20, 0, 222, 45], hst: 20, bst: 14, kb: 6, g: "low", kd: true, cr: true }),
      jl: m({ name: "Đâm chéo", su: 7, ac: 6, re: 10, dmg: 48, box: [30, -20, 172, 80], hst: 17, bst: 11, kb: 3, g: "high", air: true }),
      jh: m({ name: "Bổ thương", su: 10, ac: 6, re: 14, dmg: 75, box: [20, -30, 192, 140], hst: 21, bst: 14, kb: 5, g: "high", air: true }),
      s1: m({ name: "Xà Thương Đột", su: 14, ac: 6, re: 24, dmg: 120, box: [40, 90, 262, 152], hst: 26, bst: 18, kb: 12, g: "mid", kd: true, armor: [1, 14], mv: [[8, 20, 14]], chip: 0.15, sk: 0, cost: 20, cd: 270, fx: "thrust" }),
      s2: m({ name: "Hoành Tảo Thiên Quân", su: 10, ac: 10, re: 22, dmg: 90, box: [-195, 0, 212, 125], hst: 24, bst: 16, kb: 8, g: "low", kd: true, chip: 0.15, sk: 1, cost: 25, cd: 300, fx: "spin" }),
      ult: m({
        name: "Long Thương Phá Thiên",
        su: 22,
        ac: 4,
        re: 34,
        dmg: 0,
        hst: 0,
        bst: 0,
        kb: 0,
        g: "mid",
        inv: [1, 26],
        pj: [{ at: 22, kind: "dragon", y: 110, dx: 90, w: 220, h: 130, vx: 15, dmg: 62, hits: 5, gap: 5, life: 90, hst: 30, bst: 18, kb: 13, kd: true }],
        sk: 2,
        cost: 100,
        fx: "ult",
      }),
    },
  },
  ninja: {
    id: "ninja",
    name: "Ninja song đao",
    weapon: "Song đao",
    desc: "Nhanh nhất, phi tiêu từ xa, dịch chuyển ra sau lưng đối thủ.",
    walk: 5,
    back: 4,
    dash: 17,
    skills: ["s1", "s2", "ult"],
    moves: {
      l1: m({ name: "Đâm nhanh", su: 3, ac: 2, re: 8, dmg: 25, box: [10, 105, 92, 148], hst: 14, bst: 9, kb: 2, g: "mid", next: "l2", fin: "h3" }),
      l2: m({ name: "Chém chéo", su: 4, ac: 2, re: 8, dmg: 27, box: [10, 85, 96, 152], hst: 14, bst: 9, kb: 2, g: "mid", next: "l3", fin: "h3" }),
      l3: m({ name: "Song đao liên trảm", su: 4, ac: 3, re: 10, dmg: 30, box: [5, 70, 102, 158], hst: 15, bst: 10, kb: 2.5, g: "mid", fin: "h3" }),
      h3: m({ name: "Xoáy đao", su: 8, ac: 6, re: 16, dmg: 65, box: [-30, 50, 112, 172], hst: 24, bst: 14, kb: 8, g: "mid", kd: true, hits: 2 }),
      h: m({ name: "Đá xoay", su: 9, ac: 4, re: 17, dmg: 72, box: [10, 70, 116, 152], hst: 23, bst: 14, kb: 8, g: "mid" }),
      cl: m({ name: "Cắt gân", su: 4, ac: 2, re: 9, dmg: 24, box: [10, 0, 96, 45], hst: 14, bst: 9, kb: 2, g: "low", cr: true, fin: "ch" }),
      ch: m({ name: "Trượt chân", su: 8, ac: 8, re: 16, dmg: 55, box: [0, 0, 112, 40], hst: 20, bst: 13, kb: 5, g: "low", kd: true, cr: true, mv: [[4, 16, 7]] }),
      jl: m({ name: "Phi đao", su: 3, ac: 6, re: 6, dmg: 30, box: [0, 30, 92, 110], hst: 15, bst: 10, kb: 2.5, g: "high", air: true }),
      jh: m({ name: "Ưng trảo", su: 6, ac: 8, re: 10, dmg: 58, box: [0, -30, 92, 90], hst: 20, bst: 13, kb: 4, g: "high", air: true, vy: [6, -14], mv: [[6, 14, 8]] }),
      s1: m({
        name: "Phi Tiêu",
        su: 10,
        ac: 12,
        re: 14,
        dmg: 0,
        hst: 0,
        bst: 0,
        kb: 0,
        g: "mid",
        pj: [
          { at: 10, kind: "star", y: 128, dx: 50, w: 34, h: 30, vx: 17, dmg: 32, life: 70, hst: 16, bst: 10, kb: 3 },
          { at: 15, kind: "star", y: 100, dx: 50, w: 34, h: 30, vx: 17, dmg: 32, life: 70, hst: 16, bst: 10, kb: 3 },
          { at: 20, kind: "star", y: 145, dx: 50, w: 34, h: 30, vx: 17, dmg: 32, life: 70, hst: 18, bst: 10, kb: 5 },
        ],
        sk: 0,
        cost: 15,
        cd: 180,
        fx: "star",
      }),
      s2: m({ name: "Ảnh Bộ", su: 9, ac: 4, re: 14, dmg: 70, box: [10, 60, 108, 162], hst: 24, bst: 14, kb: 7, g: "mid", inv: [1, 10], tp: 8, chip: 0.15, sk: 1, cost: 20, cd: 240, fx: "smoke" }),
      ult: m({ name: "Ảnh Sát Phân Thân", su: 10, ac: 32, re: 26, dmg: 42, hits: 8, box: [-140, 0, 140, 205], hst: 30, bst: 20, kb: 12, g: "mid", kd: true, inv: [1, 44], tp: 10, chip: 0.2, sk: 2, cost: 100, fx: "ult" }),
    },
  },
};

export const THROW_MOVE: Move = { name: "Quật ngã", su: THROW_STARTUP, ac: 1, re: THROW_END, dmg: THROW_DMG, hst: 0, bst: 0, kb: 7, g: "mid", kd: true };

export function newFighter(c: CharId, x: number, f: 1 | -1, mp = 0): Fighter {
  return {
    c,
    x,
    y: 0,
    vx: 0,
    vy: 0,
    f,
    hp: MAX_HP,
    mp,
    s: "idle",
    t: 0,
    mv: "",
    hn: 0,
    hl: 0,
    con: 0,
    hs: 0,
    kd: 0,
    cr: 0,
    cmb: 0,
    jug: 0,
    cdmg: 0,
    cd: [0, 0],
    buf: 0,
    bt: 0,
    air: 0,
    dc: 0,
    dd: 0,
    inv: 0,
    bk: 99,
    pc: 0,
    arm: 0,
    dealt: 0,
  };
}

export function newWorld(c0: CharId, c1: CharId, mp: [number, number] = [0, 0]): World {
  return { t: 0, f: [newFighter(c0, STAGE_W / 2 - 180, 1, mp[0]), newFighter(c1, STAGE_W / 2 + 180, -1, mp[1])], pr: [], stop: 0, slow: 0, ko: -1, lock: 1, sf: 0, sfo: -1 };
}

export function cloneWorld(w: World): World {
  return { ...w, f: [{ ...w.f[0], cd: [...w.f[0].cd] }, { ...w.f[1], cd: [...w.f[1].cd] }], pr: w.pr.map((p) => ({ ...p })) };
}

export function moveOf(f: Fighter): Move | null {
  if (f.s === "throw") return THROW_MOVE;
  if (f.s !== "atk") return null;
  return CHARS[f.c].moves[f.mv] ?? null;
}

const inRange = (r: [number, number] | undefined, t: number) => !!r && t >= r[0] && t <= r[1];

export function invulnerable(f: Fighter): boolean {
  if (f.inv > 0) return true;
  if (f.s === "down" || f.s === "getup" || f.s === "ko") return true;
  if (f.s === "air" && f.kd === 2) return true;
  if (f.s === "dash" && f.dd !== f.f && f.t <= BACKDASH_INV) return true;
  const mv = moveOf(f);
  return !!mv && f.s === "atk" && inRange(mv.inv, f.t);
}

const crouching = (f: Fighter) => f.cr === 1 && f.y <= 0;

/** Hộp nhận đòn trong toạ độ thế giới, hoặc null khi đang miễn đòn. */
export function hurtBox(f: Fighter): Box | null {
  if (invulnerable(f)) return null;
  let b: Box;
  if (f.s === "air" || f.s === "thrown") b = [-40, 20, 40, 110];
  else if (crouching(f)) b = [-30, 0, 30, 108];
  else b = [-24, 0, 24, 178];
  // Đang ra đòn thì tay / vũ khí vươn ra cũng bị đánh trúng (đánh hụt sẽ bị phạt).
  const mv = moveOf(f);
  if (mv?.box && f.s === "atk" && f.t > mv.su && mv.box[2] > 0) {
    const reach = Math.min(mv.box[2] * 0.55, 110);
    b = [b[0], b[1], Math.max(b[2], reach), b[3]];
  }
  return toWorld(f, b);
}

export function toWorld(f: Fighter, b: Box): Box {
  const xa = f.x + f.f * b[0];
  const xb = f.x + f.f * b[2];
  return [Math.min(xa, xb), f.y + b[1], Math.max(xa, xb), f.y + b[3]];
}

const overlap = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** Hộp đòn đang có hiệu lực ở bước này, hoặc null. */
export function hitBox(f: Fighter): Box | null {
  const mv = moveOf(f);
  if (!mv || f.s !== "atk" || !mv.box) return null;
  const t = f.t;
  if (t <= mv.su || t > mv.su + mv.ac) return null;
  const n = mv.hits ?? 1;
  if (f.hn >= n) return null;
  const gap = Math.max(1, Math.floor(mv.ac / n));
  if (f.hn > 0 && t - f.hl < gap) return null;
  return toWorld(f, mv.box);
}

export function moveLen(mv: Move) {
  return mv.su + mv.ac + mv.re;
}

/** Hệ số sát thương theo số đòn đã trúng trong combo. */
export function comboScale(hitsBefore: number, ult = false) {
  return Math.max(ult ? ULT_MIN_SCALE : MIN_SCALE, 1 - 0.1 * hitsBefore);
}

/** Thời gian choáng giảm dần trong combo dài, để combo không kéo dài vô hạn. */
export function comboStun(base: number, hitsBefore: number) {
  return Math.max(4, Math.round(base * Math.max(0.5, 1 - 0.06 * hitsBefore)));
}

function actionable(f: Fighter) {
  if (f.s === "idle" || f.s === "walk" || f.s === "crouch") return true;
  if (f.s === "block") return f.hs <= 0;
  if (f.s === "land") return f.t > LAND_LAG;
  return false;
}

function dirOf(h: number) {
  return (h & B_RIGHT ? 1 : 0) - (h & B_LEFT ? 1 : 0);
}

function canSkill(f: Fighter, k: 0 | 1 | 2) {
  const mv = CHARS[f.c].moves[CHARS[f.c].skills[k]];
  if (!mv) return false;
  if (k !== 2 && f.cd[k] > 0) return false;
  return f.mp >= (mv.cost ?? 0);
}

function enter(f: Fighter, s: FState) {
  f.s = s;
  f.t = 0;
}

function startMove(w: World, i: 0 | 1, id: string, ev: SimEvent[]) {
  const f = w.f[i];
  const mv = CHARS[f.c].moves[id];
  if (!mv) return false;
  enter(f, "atk");
  f.mv = id;
  f.hn = 0;
  f.hl = 0;
  f.con = 0;
  f.arm = 0;
  f.buf = 0;
  f.bt = 0;
  f.cr = mv.cr ? 1 : 0;
  if (mv.air) f.air = 1;
  if (mv.sk !== undefined) {
    f.mp -= mv.cost ?? 0;
    if (mv.sk !== 2) f.cd[mv.sk] = mv.cd ?? 0;
    if (mv.sk === 2) {
      w.stop = Math.max(w.stop, 28);
      w.sf = 28;
      w.sfo = i;
      ev.push({ k: "ult", a: i, x: f.x, y: f.y + 120, t: w.t, mv: id });
    } else ev.push({ k: "skill", a: i, x: f.x, y: f.y + 120, t: w.t, mv: id });
  }
  return true;
}

/** Thử ra đòn từ các nút vừa bấm. Trả về true nếu đã ra đòn. */
function tryAttack(w: World, i: 0 | 1, press: number, h: number, ev: SimEvent[], grounded: boolean) {
  const f = w.f[i];
  const o = w.f[i ? 0 : 1];
  const sk = CHARS[f.c].skills;
  const face = () => {
    if (grounded) f.f = o.x >= f.x ? 1 : -1;
  };
  if (press & B_ULT && canSkill(f, 2)) return face(), startMove(w, i, sk[2], ev);
  if (press & B_S2 && canSkill(f, 1)) return face(), startMove(w, i, sk[1], ev);
  if (press & B_S1 && canSkill(f, 0)) return face(), startMove(w, i, sk[0], ev);
  if (!grounded) {
    if (f.air) return false;
    if (press & B_H) return startMove(w, i, "jh", ev);
    if (press & B_L) return startMove(w, i, "jl", ev);
    return false;
  }
  const down = !!(h & B_DOWN);
  if (press & B_H) {
    face();
    const toward = dirOf(h) * f.f > 0;
    if (!down && (toward || press & B_L) && Math.abs(o.x - f.x) <= THROW_RANGE && o.y <= 0) {
      enter(f, "throw");
      f.mv = "throw";
      f.hn = 0;
      f.con = 0;
      f.buf = 0;
      f.bt = 0;
      f.cr = 0;
      return true;
    }
    return startMove(w, i, down ? "ch" : "h", ev);
  }
  if (press & B_L) {
    face();
    return startMove(w, i, down ? "cl" : "l1", ev);
  }
  return false;
}

function neutral(w: World, i: 0 | 1, press: number, h: number, ev: SimEvent[]) {
  const f = w.f[i];
  const def = CHARS[f.c];
  if (f.cmb) {
    f.cmb = 0;
    f.jug = 0;
    f.cdmg = 0;
  }
  if (tryAttack(w, i, press, h, ev, true)) return;
  const dir = dirOf(h);
  if (press & B_DASH && f.dc <= 0) {
    enter(f, "dash");
    f.dd = dir === 0 ? f.f : dir > 0 ? 1 : -1;
    f.dc = DASH_CD;
    f.cr = 0;
    f.buf = 0;
    f.bt = 0;
    ev.push({ k: "dash", a: i, x: f.x, y: 0, t: w.t });
    return;
  }
  if (h & B_UP) {
    enter(f, "jump");
    f.vy = JUMP_VY;
    f.vx = dir * JUMP_VX;
    f.y = 0.01;
    f.air = 0;
    f.cr = 0;
    return;
  }
  f.cr = h & B_DOWN ? 1 : 0;
  if (h & B_BLOCK) {
    if (f.s !== "block") enter(f, "block");
    f.hs = 0;
    f.vx = 0;
    return;
  }
  if (f.cr) {
    if (f.s !== "crouch") enter(f, "crouch");
    f.vx = 0;
    return;
  }
  if (dir) {
    if (f.s !== "walk") enter(f, "walk");
    f.vx = dir * (dir === f.f ? def.walk : def.back);
  } else {
    if (f.s !== "idle") enter(f, "idle");
    f.vx = 0;
  }
}

function airPhysics(f: Fighter) {
  f.vy -= GRAVITY;
  f.y += f.vy;
  f.x += f.vx;
  if (f.y <= 0) {
    f.y = 0;
    return true;
  }
  return false;
}

function updateFighter(w: World, i: 0 | 1, inp: Input, ev: SimEvent[]) {
  const f = w.f[i];
  const o = w.f[i ? 0 : 1];
  f.t++;
  if (f.cd[0] > 0) f.cd[0]--;
  if (f.cd[1] > 0) f.cd[1]--;
  if (f.dc > 0) f.dc--;
  if (f.inv > 0) f.inv--;
  if (f.pc > 0) f.pc--;
  if (f.bk < 99) f.bk++;
  if (f.s !== "ko") f.mp = Math.min(MAX_MP, f.mp + MP_REGEN);
  if (inp.p & B_BLOCK) {
    if (f.pc <= 0) f.bk = 0;
    f.pc = PARRY_CD;
  }
  const press = inp.p | (f.bt > 0 ? f.buf : 0);
  if (f.bt > 0) f.bt--;
  if (f.bt <= 0) f.buf = 0;
  if (inp.p & ~(B_UP | B_DOWN | B_LEFT | B_RIGHT | B_BLOCK)) {
    f.buf = inp.p;
    f.bt = BUF_FRAMES;
  }
  const h = inp.h;
  // Trận đã có người gục: người còn lại đứng thủ thế rồi ăn mừng.
  if (w.ko >= 0 && w.ko !== i && w.ko !== 2 && actionable(f)) {
    enter(f, "win");
    f.vx = 0;
  }
  switch (f.s) {
    case "idle":
    case "walk":
    case "crouch":
      f.x += f.vx;
      neutral(w, i, press, h, ev);
      break;
    case "block":
      if (f.hs > 0) {
        f.hs--;
        f.x += f.vx;
        f.vx *= 0.82;
        if (f.hs <= 0) neutral(w, i, press, h, ev);
      } else neutral(w, i, press, h, ev);
      break;
    case "land":
      f.vx = 0;
      if (f.t > LAND_LAG) neutral(w, i, press, h, ev);
      break;
    case "jump": {
      if (tryAttack(w, i, press, h, ev, false)) {
        airPhysics(f);
        break;
      }
      if (airPhysics(f)) {
        enter(f, "land");
        f.vy = 0;
        f.vx = 0;
        ev.push({ k: "land", a: i, x: f.x, y: 0, t: w.t });
      }
      break;
    }
    case "dash": {
      const def = CHARS[f.c];
      const back = f.dd !== f.f;
      f.vx = f.dd * def.dash * (back ? 0.85 : 1) * (1 - (0.6 * f.t) / DASH_FRAMES);
      f.x += f.vx;
      if (f.t >= 7 && !back && tryAttack(w, i, press, h, ev, true)) break;
      if (f.t >= DASH_FRAMES) {
        f.vx = 0;
        neutral(w, i, press, h, ev);
      }
      break;
    }
    case "atk":
      updateAttack(w, i, press, h, ev);
      break;
    case "throw": {
      f.vx = 0;
      const end = f.con ? THROW_END : THROW_WHIFF;
      if (f.con && f.t === THROW_HIT && o.s === "thrown") {
        const dmg = Math.round(THROW_DMG * comboScale(o.cmb));
        o.hp = Math.max(0, o.hp - dmg);
        f.dealt += dmg;
        o.cmb++;
        o.cdmg += dmg;
        f.mp = Math.min(MAX_MP, f.mp + 8);
        o.mp = Math.min(MAX_MP, o.mp + 5);
        enter(o, "air");
        o.kd = 1;
        o.vx = f.f * 7;
        o.vy = 12;
        o.y = 1;
        w.stop = Math.max(w.stop, 10);
        ev.push({ k: "throw", a: i, x: o.x, y: 90, t: w.t, p: dmg, c: o.cmb });
        if (o.hp <= 0) koHit(w, i ? 0 : 1, f.f, ev);
      }
      if (f.t >= end) neutral(w, i, press, h, ev);
      break;
    }
    case "thrown":
      f.vx = 0;
      f.x = o.x + o.f * 62;
      if (o.s !== "throw") {
        enter(f, "air");
        f.kd = 1;
        f.vy = 4;
      }
      break;
    case "hit":
      f.hs--;
      f.x += f.vx;
      f.vx *= 0.86;
      if (f.hs <= 0) neutral(w, i, press, h, ev);
      break;
    case "stun":
      f.hs--;
      f.x += f.vx;
      f.vx *= 0.85;
      if (f.hs <= 0) neutral(w, i, press, h, ev);
      break;
    case "air":
      if (airPhysics(f)) {
        enter(f, "down");
        f.vy = 0;
        f.vx *= 0.4;
        f.kd = 0;
        f.hs = DOWN_FRAMES;
        ev.push({ k: "land", a: i, x: f.x, y: 0, t: w.t, p: 1 });
      }
      break;
    case "down":
      f.x += f.vx;
      f.vx *= 0.8;
      if (--f.hs <= 0) {
        enter(f, "getup");
        f.hs = GETUP_FRAMES;
        // Giữ hướng lúc đang nằm thì lăn về hướng đó khi dậy.
        const d = dirOf(h);
        f.vx = d * 5;
      }
      break;
    case "getup":
      f.x += f.vx;
      f.vx *= 0.9;
      if (--f.hs <= 0) {
        f.vx = 0;
        f.cmb = 0;
        f.jug = 0;
        f.cdmg = 0;
        neutral(w, i, press, h, ev);
      }
      break;
    case "ko":
      if (f.y > 0 || f.vy > 0) {
        if (airPhysics(f)) {
          f.vy = 0;
          ev.push({ k: "land", a: i, x: f.x, y: 0, t: w.t, p: 1 });
        }
      } else {
        f.x += f.vx;
        f.vx *= 0.85;
      }
      break;
    case "win":
      f.vx = 0;
      break;
  }
}

function updateAttack(w: World, i: 0 | 1, press: number, h: number, ev: SimEvent[]) {
  const f = w.f[i];
  const o = w.f[i ? 0 : 1];
  const mv = moveOf(f)!;
  const t = f.t;
  // Nối đòn: đòn trúng hoặc bị đỡ thì được nối sang đòn kế tiếp trong chuỗi.
  if (f.con && t > mv.su) {
    if (press & B_L && mv.next) return void startMove(w, i, mv.next, ev);
    if (press & B_H && mv.fin) return void startMove(w, i, mv.fin, ev);
    // Đòn thường trúng người thì được nối thẳng vào kỹ năng.
    if (f.con === 2 && mv.sk === undefined && press & (B_S1 | B_S2 | B_ULT)) {
      const sk = CHARS[f.c].skills;
      const k: number = press & B_ULT && canSkill(f, 2) ? 2 : press & B_S2 && canSkill(f, 1) ? 1 : press & B_S1 && canSkill(f, 0) ? 0 : -1;
      if (k >= 0) return void startMove(w, i, sk[k as 0 | 1 | 2], ev);
    }
  }
  let moving = false;
  for (const [a, b, v] of mv.mv ?? []) {
    if (t >= a && t <= b) {
      f.vx = v * f.f;
      moving = true;
    }
  }
  if (mv.vy && t === mv.vy[0]) {
    f.vy = mv.vy[1];
    if (f.y <= 0 && f.vy > 0) f.y = 0.01;
  }
  if (mv.tp === t) {
    const side = f.x < o.x ? 1 : -1;
    const from = f.x;
    f.x = Math.max(WALL_L + HALF_W, Math.min(WALL_R - HALF_W, o.x + side * 72));
    f.f = o.x >= f.x ? 1 : -1;
    ev.push({ k: "tele", a: i, x: from, y: f.x, t: w.t });
  }
  for (const pd of mv.pj ?? []) {
    if (pd.at !== t) continue;
    w.pr.push({
      o: i,
      k: pd.kind,
      x: f.x + f.f * pd.dx,
      y: f.y + pd.y,
      vx: pd.vx * f.f,
      w: pd.w,
      h: pd.h,
      dmg: pd.dmg,
      hits: pd.hits ?? 1,
      gap: pd.gap ?? 6,
      life: pd.life,
      hst: pd.hst,
      bst: pd.bst,
      kb: pd.kb,
      kd: pd.kd ? 1 : 0,
      m: f.mv,
      n: 0,
      lt: 99,
      t: 0,
    });
    ev.push({ k: "proj", a: i, x: f.x + f.f * pd.dx, y: f.y + pd.y, t: w.t, fx: pd.kind });
  }
  const airborne = f.y > 0 || f.vy > 0;
  if (airborne) {
    if (!moving && !mv.air) f.vx *= 0.95;
    if (airPhysics(f)) {
      f.vy = 0;
      if (mv.air) {
        enter(f, "land");
        f.vx = 0;
        ev.push({ k: "land", a: i, x: f.x, y: 0, t: w.t });
        return;
      }
    }
  } else {
    f.x += f.vx;
    if (!moving) f.vx *= 0.75;
  }
  if (t >= moveLen(mv)) {
    if (f.y > 0) {
      enter(f, "jump");
      f.air = 1;
      f.vx = 0;
    } else {
      f.vx = 0;
      neutral(w, i, press, h, ev);
    }
  }
}

function koHit(w: World, d: 0 | 1, dir: number, ev: SimEvent[]) {
  const f = w.f[d];
  enter(f, "ko");
  f.vx = dir * 6;
  f.vy = 13;
  f.y = Math.max(f.y, 1);
  f.hs = 0;
  w.ko = w.ko === -1 || w.ko === d ? d : 2;
  w.slow = 90;
  w.stop = Math.max(w.stop, 16);
  ev.push({ k: "ko", a: d ? 0 : 1, x: f.x, y: f.y + 100, t: w.t });
}

interface HitSrc {
  a: 0 | 1;
  mv: Move;
  dmg: number;
  hst: number;
  bst: number;
  kb: number;
  up?: number;
  kd: boolean;
  g: Guard;
  chip: number;
  ult: boolean;
  last: boolean;
  /** Hướng đòn đến (theo chiều x). */
  dir: number;
  proj?: Proj;
  x: number;
  y: number;
}

/** Áp một đòn trúng lên đối thủ: phản đòn, đỡ, giáp, hoặc trúng. */
function applyHit(w: World, src: HitSrc, ev: SimEvent[]) {
  const a = w.f[src.a];
  const di = src.a ? 0 : 1;
  const d = w.f[di];
  const fromFront = -src.dir === d.f;
  const canGuard = (d.s === "idle" || d.s === "walk" || d.s === "crouch" || d.s === "block" || d.s === "land") && d.y <= 0;
  const markCon = (c: number) => {
    if (src.proj) return;
    a.hn++;
    a.hl = a.t;
    a.con = Math.max(a.con, c);
  };
  // Phản đòn: bấm đỡ ngay trước khi đòn tới.
  if (canGuard && fromFront && d.bk <= PARRY_WIN) {
    d.bk = 99;
    d.mp = Math.min(MAX_MP, d.mp + 12);
    if (src.proj) src.proj.life = 0;
    else if (a.y > 0) {
      enter(a, "air");
      a.kd = 1;
      a.vy = 0;
      a.vx = src.dir * -3;
    } else {
      enter(a, "stun");
      a.hs = PARRY_STUN;
      a.vx = src.dir * -3;
      a.cr = 0;
    }
    if (d.s !== "block") enter(d, "block");
    d.hs = 6;
    d.vx = 0;
    w.stop = Math.max(w.stop, 14);
    ev.push({ k: "parry", a: di as 0 | 1, x: src.x, y: src.y, t: w.t });
    return;
  }
  const blocking = canGuard && fromFront && d.s === "block" && (src.g === "mid" || (src.g === "low" ? crouching(d) : !crouching(d)));
  if (blocking) {
    markCon(1);
    const chip = Math.round(src.dmg * src.chip);
    if (chip) {
      d.hp = Math.max(1, d.hp - chip);
      a.dealt += chip;
    }
    d.hs = src.bst;
    d.t = 0;
    d.vx = src.dir * src.kb * 0.7;
    if (!src.proj && nearWall(d, src.dir)) a.vx = -src.dir * src.kb * 0.6;
    a.mp = Math.min(MAX_MP, a.mp + 2);
    d.mp = Math.min(MAX_MP, d.mp + 3);
    w.stop = Math.max(w.stop, 5);
    ev.push({ k: "block", a: src.a, x: src.x, y: src.y, t: w.t, p: src.dmg });
    return;
  }
  // Giáp: đòn đầu tiên trúng lúc đang có giáp chỉ mất nửa máu, không bị choáng.
  const dm = moveOf(d);
  if (d.s === "atk" && dm && inRange(dm.armor, d.t) && d.arm < 1) {
    markCon(2);
    const dmg = Math.round(src.dmg * 0.5);
    d.hp = Math.max(1, d.hp - dmg);
    a.dealt += dmg;
    d.arm++;
    w.stop = Math.max(w.stop, 6);
    ev.push({ k: "armor", a: src.a, x: src.x, y: src.y, t: w.t, p: dmg });
    return;
  }
  markCon(2);
  const k = d.cmb;
  const dmg = Math.max(1, Math.round(src.dmg * comboScale(k, src.ult)));
  d.hp = Math.max(0, d.hp - dmg);
  a.dealt += dmg;
  d.cmb++;
  d.cdmg += dmg;
  a.mp = Math.min(MAX_MP, a.mp + (src.mv.sk === 2 ? 0 : 3 + dmg * 0.06));
  d.mp = Math.min(MAX_MP, d.mp + 1 + dmg * 0.05);
  const heavy = src.dmg >= 80 || src.last;
  w.stop = Math.max(w.stop, src.mv.stop ?? (heavy ? 10 : src.dmg >= 45 ? 7 : 5));
  ev.push({ k: "hit", a: src.a, x: src.x, y: src.y, t: w.t, p: dmg, fx: src.mv.fx, mv: src.mv.name, c: d.cmb });
  if (d.hp <= 0) return koHit(w, di as 0 | 1, src.dir, ev);
  const airborne = d.y > 0 || d.s === "air";
  // Tuyệt chiêu giữ đối thủ cho tới đòn cuối.
  const holdUlt = src.ult && !src.last;
  const capped = !holdUlt && (d.cmb >= COMBO_CAP || (airborne && d.jug + 1 >= JUGGLE_MAX));
  const stun = comboStun(src.hst, k);
  d.cr = 0;
  if (holdUlt) {
    enter(d, d.y > 0 ? "air" : "hit");
    d.hs = stun;
    d.vx = src.dir * 1.2;
    if (d.y > 0) d.vy = Math.max(d.vy, 3);
    if (nearWall(d, src.dir) && !src.proj) a.vx = -src.dir * 1;
    return;
  }
  if (airborne || src.up || src.kd || capped) {
    if (airborne) d.jug++;
    enter(d, "air");
    d.kd = capped ? 2 : 1;
    d.vx = src.dir * (src.kd ? src.kb : src.kb * 0.6);
    d.vy = src.up ?? (src.kd ? 9 : airborne ? 7 : 5);
    d.y = Math.max(d.y, 1);
  } else {
    enter(d, "hit");
    d.hs = stun;
    d.vx = src.dir * src.kb;
  }
  if (!src.proj && nearWall(d, src.dir)) a.vx = -src.dir * src.kb * 0.6;
}

function nearWall(f: Fighter, dir: number) {
  return dir > 0 ? f.x >= WALL_R - HALF_W - 30 : f.x <= WALL_L + HALF_W + 30;
}

function throwable(f: Fighter) {
  if (f.y > 0 || invulnerable(f)) return false;
  return f.s === "idle" || f.s === "walk" || f.s === "crouch" || f.s === "block" || f.s === "land" || f.s === "stun" || f.s === "dash";
}

function resolve(w: World, ev: SimEvent[]) {
  const srcs: HitSrc[] = [];
  for (const i of [0, 1] as const) {
    const a = w.f[i];
    const d = w.f[i ? 0 : 1];
    const box = hitBox(a);
    if (!box) continue;
    const hb = hurtBox(d);
    if (!hb || !overlap(box, hb)) continue;
    const mv = moveOf(a)!;
    const n = mv.hits ?? 1;
    const last = a.hn + 1 >= n;
    const multi = n > 1 && !last;
    srcs.push({
      a: i,
      mv,
      dmg: mv.dmg,
      hst: mv.hst,
      bst: mv.bst,
      kb: multi ? 1.5 : mv.kb,
      up: multi ? undefined : mv.up,
      kd: multi ? false : !!mv.kd,
      g: mv.g,
      chip: mv.chip ?? 0,
      ult: mv.sk === 2,
      last: n > 1 && last,
      dir: d.x >= a.x ? 1 : -1,
      x: (Math.max(box[0], hb[0]) + Math.min(box[2], hb[2])) / 2,
      y: (Math.max(box[1], hb[1]) + Math.min(box[3], hb[3])) / 2,
    });
  }
  // Ném: chỉ ném được người đang đứng, cúi, đỡ hoặc choáng ở gần.
  for (const i of [0, 1] as const) {
    const a = w.f[i];
    const d = w.f[i ? 0 : 1];
    if (a.s !== "throw" || a.t !== THROW_STARTUP) continue;
    if (Math.abs(d.x - a.x) <= THROW_RANGE + 8 && throwable(d) && !(d.s === "throw" && d.t <= THROW_STARTUP)) {
      a.con = 2;
      enter(d, "thrown");
      d.cr = 0;
      d.vx = 0;
    }
  }
  // Đạn: chạm nhau thì triệt tiêu.
  for (let x = 0; x < w.pr.length; x++) {
    for (let y = x + 1; y < w.pr.length; y++) {
      const p = w.pr[x];
      const q = w.pr[y];
      if (p.o === q.o || p.life <= 0 || q.life <= 0) continue;
      if (overlap(projBox(p), projBox(q))) {
        p.life = 0;
        q.life = 0;
        ev.push({ k: "clash", a: p.o, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, t: w.t });
      }
    }
  }
  for (const p of w.pr) {
    if (p.life <= 0 || p.n >= p.hits || p.lt < p.gap) continue;
    const d = w.f[p.o ? 0 : 1];
    const hb = hurtBox(d);
    if (!hb) continue;
    const pb = projBox(p);
    if (!overlap(pb, hb)) continue;
    p.n++;
    p.lt = 0;
    const last = p.n >= p.hits;
    const mv = CHARS[w.f[p.o].c].moves[p.m] ?? CHARS[w.f[p.o].c].moves.s1;
    srcs.push({
      a: p.o,
      mv: { ...mv, name: mv.name, fx: p.k },
      dmg: p.dmg,
      hst: p.hst,
      bst: p.bst,
      kb: last ? p.kb : 1.5,
      kd: last && !!p.kd,
      g: "mid",
      chip: 0.12,
      ult: p.k === "dragon",
      last: p.hits > 1 && last,
      dir: p.vx >= 0 ? 1 : -1,
      proj: p,
      x: (Math.max(pb[0], hb[0]) + Math.min(pb[2], hb[2])) / 2,
      y: (Math.max(pb[1], hb[1]) + Math.min(pb[3], hb[3])) / 2,
    });
    if (last) p.life = 0;
  }
  for (const s of srcs) applyHit(w, s, ev);
}

export function projBox(p: Proj): Box {
  return [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2];
}

function separate(w: World) {
  const [a, b] = w.f;
  const lying = (f: Fighter) => f.s === "down" || f.s === "ko" || f.s === "getup";
  if (!lying(a) && !lying(b) && a.s !== "thrown" && b.s !== "thrown" && Math.abs(a.y - b.y) < 130) {
    const dx = b.x - a.x;
    const ov = HALF_W * 2 - Math.abs(dx);
    if (ov > 0) {
      const s = dx > 0 ? 1 : dx < 0 ? -1 : a.f;
      a.x -= (s * ov) / 2;
      b.x += (s * ov) / 2;
    }
  }
  for (const f of w.f) f.x = Math.max(WALL_L + HALF_W, Math.min(WALL_R - HALF_W, f.x));
  const dx = b.x - a.x;
  const ov = HALF_W * 2 - Math.abs(dx);
  if (ov > 0 && !lying(a) && !lying(b) && Math.abs(a.y - b.y) < 130) {
    // Bị dồn vào tường: người ngoài bị đẩy ra.
    const s = dx > 0 ? 1 : dx < 0 ? -1 : a.f;
    if (a.x <= WALL_L + HALF_W + 0.01 || a.x >= WALL_R - HALF_W - 0.01) b.x = a.x + s * HALF_W * 2;
    else a.x = b.x - s * HALF_W * 2;
  }
  const gap = Math.abs(b.x - a.x);
  if (gap > MAX_GAP) {
    const ex = (gap - MAX_GAP) / 2;
    const s = b.x > a.x ? 1 : -1;
    a.x += s * ex;
    b.x -= s * ex;
  }
  for (const f of w.f) f.x = Math.max(WALL_L + HALF_W, Math.min(WALL_R - HALF_W, f.x));
}

function faceEachOther(w: World) {
  for (const i of [0, 1] as const) {
    const f = w.f[i];
    const o = w.f[i ? 0 : 1];
    if ((actionable(f) || f.s === "win") && f.y <= 0 && o.x !== f.x) f.f = o.x > f.x ? 1 : -1;
  }
}

function bufferOnly(w: World, inp: Input[]) {
  for (const i of [0, 1] as const) {
    const f = w.f[i];
    const p = inp[i]?.p ?? 0;
    if (p & B_BLOCK) {
      if (f.pc <= 0) f.bk = 0;
      f.pc = PARRY_CD;
    }
    if (p & ~(B_UP | B_DOWN | B_LEFT | B_RIGHT | B_BLOCK)) {
      f.buf = p;
      f.bt = BUF_FRAMES;
    }
  }
}

/** Một bước mô phỏng. Trả về các sự kiện (trúng đòn, đỡ, phản…) để client vẽ hiệu ứng. */
export function stepWorld(w: World, inp: Input[]): SimEvent[] {
  const ev: SimEvent[] = [];
  w.t++;
  if (w.sf > 0) w.sf--;
  if (w.stop > 0) {
    w.stop--;
    if (!w.lock && w.ko < 0) bufferOnly(w, inp);
    return ev;
  }
  if (w.slow > 0) {
    w.slow--;
    if (w.slow % 3 !== 0) return ev;
  }
  const live = !w.lock && w.ko < 0;
  for (const i of [0, 1] as const) updateFighter(w, i, live ? (inp[i] ?? NO_INPUT) : NO_INPUT, ev);
  for (const p of w.pr) {
    p.x += p.vx;
    p.t++;
    p.lt++;
    p.life--;
    if (p.x < WALL_L - 100 || p.x > WALL_R + 100) p.life = 0;
  }
  separate(w);
  if (!w.lock) resolve(w, ev);
  w.pr = w.pr.filter((p) => p.life > 0);
  faceEachOther(w);
  return ev;
}

/** Ai nhiều máu hơn (theo phần trăm) khi hết giờ: 0, 1, hoặc -1 nếu bằng nhau. */
export function timeoutWinner(w: World): -1 | 0 | 1 {
  const [a, b] = w.f;
  if (a.hp === b.hp) return -1;
  return a.hp > b.hp ? 0 : 1;
}
