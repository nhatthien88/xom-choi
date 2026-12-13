// Khung xương + dáng (pose) của Võ đài, vẽ trên canvas.
// Quy ước giống manifest art (client/public/vodai/manifest.json): đơn vị px ảnh gốc (người cao ~305), y hướng xuống,
// nhân vật quay mặt sang phải. Dáng lưu GÓC TUYỆT ĐỐI (độ, dương = theo chiều kim đồng hồ trên màn):
// thân/đầu 0 = thẳng đứng, tay/chân 0 = buông thẳng xuống, vũ khí 0 = chĩa ngang về phía trước.
// Có art thì vẽ ảnh từng bộ phận, chưa có thì vẽ khối bóng đen tạm.
import { CHARS, type CharId, type Fighter, moveLen, moveOf, THROW_HIT } from "../../../server/games/vodai-sim.ts";
import { img } from "./sprite.ts";

export const POSE_KEYS = ["rx", "ry", "rot", "hip", "torso", "head", "uaL", "faL", "uaR", "faR", "thL", "shL", "thR", "shR", "wL", "wR", "ik"] as const;
export type PoseKey = (typeof POSE_KEYS)[number];
export type Pose = Record<PoseKey, number>;
type PP = Partial<Pose>;

/** Tỉ lệ đơn vị mô phỏng / px art (người cao 305 px ≈ 183 đv). */
export const ART_SCALE = 0.6;

export const ART_ID: Record<CharId, string> = { kiem: "kiemkhach", quyen: "quyensu", thuong: "thuongthu", ninja: "ninja" };

export interface CharLook {
  color: string;
  /** Màu phụ (khi hai người chọn cùng nhân vật). */
  alt: string;
  glow: string;
}

export const LOOK: Record<CharId, CharLook> = {
  kiem: { color: "#ff3b4f", alt: "#ff8fd0", glow: "rgba(255,59,79," },
  quyen: { color: "#ffa424", alt: "#fff066", glow: "rgba(255,164,36," },
  thuong: { color: "#33d6ff", alt: "#7dffb0", glow: "rgba(51,214,255," },
  ninja: { color: "#b06bff", alt: "#6b8bff", glow: "rgba(176,107,255," },
};

interface Part {
  parent: string | null;
  attach: [number, number];
  length?: number;
  size?: [number, number];
  pivot?: [number, number];
  file?: string;
  points?: Record<string, [number, number]>;
}

interface Skel {
  parts: Record<string, Part>;
  order: string[];
  /** Vải bay (áo choàng, đai, khăn, dải mũ): tên bộ phận và góc nghỉ so với xương cha. */
  cloth: { id: string; rest: number } | null;
}

const BODY: Record<string, Part> = {
  hip: { parent: null, attach: [0, -153] },
  torso: { parent: "hip", attach: [0, -10], length: 86 },
  head: { parent: "torso", attach: [3, -81], length: 55 },
  upperArmL: { parent: "torso", attach: [7, -77], length: 56 },
  upperArmR: { parent: "torso", attach: [-12, -79], length: 56 },
  forearmL: { parent: "upperArmL", attach: [0, 56], length: 57 },
  forearmR: { parent: "upperArmR", attach: [0, 56], length: 57 },
  thighL: { parent: "hip", attach: [6, 12], length: 70 },
  thighR: { parent: "hip", attach: [-6, 10], length: 70 },
  shinL: { parent: "thighL", attach: [0, 70], length: 62 },
  shinR: { parent: "thighR", attach: [0, 70], length: 62 },
};

const KATANA: Part = { parent: "forearmL", attach: [1, 56], points: { grip: [0, 0], grip2: [-11, 0], tip: [172, -12.8] } };
const SPEAR: Part = { parent: "forearmL", attach: [1, 56], points: { grip: [0, 0], grip2: [-62, 0], tip: [168, 0], butt: [-156, 0] } };
const DAO_L: Part = { parent: "forearmL", attach: [1, 56], points: { grip: [0, 0], tip: [86, 0] } };
const DAO_R: Part = { parent: "forearmR", attach: [1, 56], points: { grip: [0, 0], tip: [86, 0] } };

const BACK = ["upperArmR", "forearmR", "thighR", "shinR", "torso", "hip", "thighL", "shinL", "head", "upperArmL"];

const SKELS: Record<CharId, Skel> = {
  kiem: { parts: { ...BODY, weapon: KATANA, cape: { parent: "torso", attach: [-10, -80] } }, order: ["cape", ...BACK, "weapon", "forearmL"], cloth: { id: "cape", rest: 12 } },
  quyen: { parts: { ...BODY, sash: { parent: "hip", attach: [-16, -8] } }, order: ["sash", ...BACK, "forearmL"], cloth: { id: "sash", rest: 14 } },
  thuong: { parts: { ...BODY, weapon: SPEAR, scarf: { parent: "torso", attach: [-4, -84] } }, order: ["scarf", ...BACK, "weapon", "forearmL"], cloth: { id: "scarf", rest: -6 } },
  ninja: {
    parts: { ...BODY, weaponL: DAO_L, weaponR: DAO_R, tails: { parent: "head", attach: [-20, -40] } },
    order: ["tails", "upperArmR", "weaponR", "forearmR", "thighR", "shinR", "torso", "hip", "thighL", "shinL", "head", "upperArmL", "weaponL", "forearmL"],
    cloth: { id: "tails", rest: 10 },
  },
};

const PART_KEY: Record<string, PoseKey> = {
  hip: "hip",
  torso: "torso",
  head: "head",
  upperArmL: "uaL",
  forearmL: "faL",
  upperArmR: "uaR",
  forearmR: "faR",
  thighL: "thL",
  shinL: "shL",
  thighR: "thR",
  shinR: "shR",
  weapon: "wL",
  weaponL: "wL",
  weaponR: "wR",
};

let artReady = false;
let artBase = "/vodai/";

export interface StageArt {
  name: string;
  size: [number, number];
  groundY: number;
  layers: { file: string; parallax: number; front: boolean }[];
}

export interface FxArt {
  file?: string;
  frames?: string[];
  size: [number, number];
  anchor: [number, number];
}

/** Phần art ngoài nhân vật (sàn đấu, hiệu ứng, chân dung), đường dẫn đã kèm thư mục gốc. */
export const ART: {
  stages: Record<string, StageArt>;
  fx: Record<string, FxArt>;
  charFx: Partial<Record<CharId, { slash?: string; wave?: string }>>;
  portrait: Partial<Record<CharId, string>>;
} = { stages: {}, fx: {}, charFx: {}, portrait: {} };

/** Tải manifest art (nếu có) để vẽ bằng ảnh thay cho khối tạm. */
let artPromise: Promise<void> | null = null;

/** Tải manifest + ảnh một lần; gọi lại trả về cùng promise. */
export function loadArt(base = "/vodai/"): Promise<void> {
  if (artPromise) return artPromise;
  artBase = base;
  artPromise = fetch(`${base}manifest.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((m) => {
      if (!m?.characters) return;
      const url = (f: string) => base + f;
      for (const [id, st] of Object.entries<any>(m.stages ?? {})) {
        if (!Array.isArray(st?.layers)) continue;
        ART.stages[id] = { name: st.name, size: st.size, groundY: st.groundY, layers: st.layers.map((l: any) => ({ ...l, file: url(l.file) })) };
      }
      for (const [id, fx] of Object.entries<any>(m.fx ?? {})) {
        if (!fx?.size) continue;
        ART.fx[id] = { size: fx.size, anchor: fx.anchor, file: fx.file ? url(fx.file) : undefined, frames: fx.frames?.map(url) };
        for (const f of [fx.file, ...(fx.frames ?? [])]) if (f) img(url(f), 1.5);
      }
      for (const c of Object.keys(SKELS) as CharId[]) {
        const mc = m.characters[ART_ID[c]];
        if (!mc?.parts) continue;
        const sk = SKELS[c];
        if (mc.portrait) ART.portrait[c] = url(mc.portrait);
        ART.charFx[c] = { slash: mc.fx?.slash ? url(mc.fx.slash) : undefined, wave: mc.fx?.wave ? url(mc.fx.wave) : undefined };
        for (const [id, p] of Object.entries<any>(mc.parts)) {
          if (!p?.file || !Array.isArray(p.size) || !Array.isArray(p.pivot)) continue;
          sk.parts[id] = { parent: p.parent ?? null, attach: p.attach ?? [0, 0], length: p.length, size: p.size, pivot: p.pivot, file: p.file, points: p.points ?? sk.parts[id]?.points };
        }
        if (Array.isArray(mc.drawOrder) && mc.drawOrder.every((id: string) => sk.parts[id])) sk.order = mc.drawOrder;
        for (const id of sk.order) if (sk.parts[id]?.file) img(base + sk.parts[id].file!, 2);
      }
      artReady = true;
    })
    .catch(() => {});
  return artPromise;
}

// ---------- Dáng ----------

const Z: Pose = { rx: 0, ry: 0, rot: 0, hip: 0, torso: 0, head: 0, uaL: 0, faL: 0, uaR: 0, faR: 0, thL: 0, shL: 0, thR: 0, shR: 0, wL: 0, wR: 0, ik: 0 };
const P = (...ps: PP[]): Pose => Object.assign({ ...Z }, ...ps);

/** Dáng thủ của từng nhân vật (đổi từ góc tương đối trong manifest sang góc tuyệt đối). */
const GUARD: Record<CharId, Pose> = {
  kiem: P({ hip: 4, torso: 12, head: 0, uaL: -14, faL: -84, wL: -26, thL: -34, shL: 4, thR: 30, shR: 32, uaR: -27, faR: -68, ik: 1 }),
  quyen: P({ hip: 4, torso: 12, head: 2, uaL: -32, faL: -132, uaR: -16, faR: -134, thL: -34, shL: 2, thR: 31, shR: 32 }),
  thuong: P({ hip: 4, torso: 10, head: 2, uaL: -20, faL: -76, wL: -6, thL: -32, shL: 2, thR: 30, shR: 30, uaR: 21, faR: -63, ik: 1 }),
  ninja: P({ hip: 6, torso: 20, head: 4, uaL: -30, faL: -90, wL: -20, uaR: 26, faR: -86, wR: -54, thL: -38, shL: 8, thR: 32, shR: 32 }),
};

const LEGS = {
  crouch: { hip: 22, torso: 34, head: 10, thL: -92, shL: 4, thR: -8, shR: 92 },
  jump: { hip: -4, torso: 6, thL: -80, shL: 20, thR: -24, shR: 70 },
  fall: { hip: 0, torso: 10, thL: -46, shL: 6, thR: 14, shR: 44 },
  dash: { hip: 12, torso: 32, head: 14, thL: -64, shL: 6, thR: 50, shR: 80 },
  back: { hip: -8, torso: -8, thL: -14, shL: 26, thR: 38, shR: 22 },
  lunge: { hip: 8, torso: 22, head: 10, thL: -58, shL: 0, thR: 42, shR: 42 },
  deep: { hip: 10, torso: 30, head: 14, thL: -72, shL: -4, thR: 56, shR: 60 },
  block: { hip: 0, torso: 0, head: -6, thL: -26, shL: 2, thR: 26, shR: 24 },
  hit: { hip: -14, torso: -28, head: -26, thL: -18, shL: 8, thR: 24, shR: 18 },
  kneel: { hip: 10, torso: 10, head: 0, thL: -90, shL: 0, thR: -4, shR: 90 },
};

type MovePoses = { w: PP; s: PP; s2?: PP; base?: "crouch" | "air"; spin?: number; wspin?: number };
type CharPoses = { block: PP; cblock: PP; hit: PP; win: PP; grab: PP; toss: PP; moves: Record<string, MovePoses> };

const POSES: Record<CharId, CharPoses> = {
  kiem: {
    block: { ...LEGS.block, uaL: -48, faL: -118, wL: -84, ik: 1 },
    cblock: { ...LEGS.crouch, uaL: -60, faL: -120, wL: -70, ik: 1 },
    hit: { ...LEGS.hit, uaL: 30, faL: -20, wL: 40, uaR: 40, faR: 10, ik: 0 },
    win: { hip: 0, torso: -4, head: -8, thL: -10, shL: 0, thR: 12, shR: 12, uaL: -100, faL: -170, wL: -90, uaR: 20, faR: 10, ik: 0 },
    grab: { ...LEGS.lunge, uaL: -40, faL: -60, wL: 70, uaR: -85, faR: -95, ik: 0 },
    toss: { ...LEGS.back, torso: -25, uaL: 20, faL: 0, wL: 90, uaR: 150, faR: 170, ik: 0 },
    moves: {
      l1: { w: { ...LEGS.block, torso: 0, uaL: 25, faL: -60, wL: -160, ik: 0 }, s: { ...LEGS.lunge, uaL: -88, faL: -96, wL: 6, ik: 0, rx: 10 } },
      l2: { w: { ...LEGS.lunge, uaL: -10, faL: -20, wL: 140, ik: 0 }, s: { ...LEGS.lunge, torso: 4, uaL: -150, faL: -160, wL: -70, ik: 0 } },
      h3: { w: { ...LEGS.back, torso: -10, uaL: 150, faL: 190, wL: -140, ik: 1 }, s: { ...LEGS.deep, uaL: -62, faL: -62, wL: 52, ik: 1, rx: 14 } },
      h: { w: { ...LEGS.block, torso: -6, uaL: 165, faL: 200, wL: -110, ik: 1 }, s: { ...LEGS.deep, uaL: -72, faL: -76, wL: 36, ik: 1, rx: 12 } },
      cl: { base: "crouch", w: { ...LEGS.crouch, uaL: 10, faL: -20, wL: 160 }, s: { ...LEGS.crouch, torso: 40, uaL: -72, faL: -80, wL: 26 } },
      ch: { base: "crouch", w: { ...LEGS.crouch, uaL: 20, faL: -10, wL: 170 }, s: { ...LEGS.crouch, torso: 48, thL: -100, shL: -40, uaL: -84, faL: -86, wL: 16 } },
      jl: { base: "air", w: { ...LEGS.jump, uaL: 100, faL: 140, wL: -150 }, s: { ...LEGS.jump, uaL: -82, faL: -72, wL: 30 } },
      jh: { base: "air", w: { ...LEGS.jump, torso: -6, uaL: 170, faL: 200, wL: -100, ik: 1 }, s: { ...LEGS.fall, torso: 26, uaL: -40, faL: -44, wL: 70, ik: 1 } },
      s1: { w: { ...LEGS.dash, uaL: 40, faL: 0, wL: 170, uaR: -60, faR: -80 }, s: { ...LEGS.deep, torso: 36, uaL: -96, faL: -100, wL: -4, uaR: 60, faR: 40, rx: 20 } },
      s2: { w: { ...LEGS.crouch, uaL: 0, faL: 10, wL: 120, ik: 1 }, s: { ...LEGS.jump, torso: -6, uaL: -170, faL: -178, wL: -92, ik: 1 } },
      ult: { w: { ...LEGS.dash, uaL: 40, faL: 0, wL: 170 }, s: { ...LEGS.deep, uaL: -88, faL: -96, wL: 6, rx: 14 }, s2: { ...LEGS.lunge, torso: 4, uaL: -150, faL: -160, wL: -70 } },
    },
  },
  quyen: {
    block: { ...LEGS.block, uaL: -70, faL: -170, uaR: -60, faR: -165 },
    cblock: { ...LEGS.crouch, uaL: -80, faL: -170, uaR: -70, faR: -165 },
    hit: { ...LEGS.hit, uaL: 40, faL: 10, uaR: 50, faR: 20 },
    win: { hip: 0, torso: -2, head: -6, thL: -14, shL: 0, thR: 14, shR: 14, uaL: -170, faL: -180, uaR: 30, faR: -100 },
    grab: { ...LEGS.lunge, uaL: -85, faL: -95, uaR: -80, faR: -90 },
    toss: { ...LEGS.back, torso: -30, uaL: 150, faL: 170, uaR: 140, faR: 160 },
    moves: {
      l1: { w: { uaL: -20, faL: -140 }, s: { ...LEGS.lunge, torso: 16, uaL: -86, faL: -90, rx: 6 } },
      l2: { w: { torso: 0, uaR: 10, faR: -120 }, s: { ...LEGS.lunge, torso: 24, uaR: -92, faR: -96, uaL: -20, faL: -150, rx: 10 } },
      l3: { w: { torso: 0, uaL: 0, faL: 90 }, s: { ...LEGS.lunge, torso: 26, uaL: -96, faL: 70, rx: 10 } },
      l4: { w: { torso: -6, thL: -60, shL: 30 }, s: { hip: -10, torso: -24, head: -10, thL: -104, shL: -96, thR: 12, shR: 12, uaL: -10, faL: -150, uaR: 40, faR: -40 } },
      h3: { w: { ...LEGS.crouch, uaL: 10, faL: -60 }, s: { hip: 0, torso: 8, thL: -16, shL: 0, thR: 20, shR: 30, uaL: -172, faL: -178, uaR: 30, faR: -60, ry: -10 } },
      h: { w: { torso: -10, uaR: 30, faR: -60, uaL: -50, faL: -150 }, s: { ...LEGS.deep, uaR: -92, faR: -92, uaL: -10, faL: -140, rx: 16 } },
      cl: { base: "crouch", w: { ...LEGS.crouch, thL: -70, shL: 40 }, s: { ...LEGS.crouch, thL: -100, shL: -88, uaL: -40, faL: -150 } },
      ch: { base: "crouch", w: { ...LEGS.crouch }, s: { ...LEGS.crouch, hip: 30, torso: 50, thL: -96, shL: -92, thR: 10, shR: 100, uaL: 30, faL: 60, uaR: 40, faR: 60 } },
      jl: { base: "air", w: { ...LEGS.jump }, s: { hip: -6, torso: -12, thL: -100, shL: -94, thR: 20, shR: 74, uaL: -40, faL: -150 } },
      jh: { base: "air", w: { ...LEGS.jump }, s: { torso: 12, thL: -112, shL: 10, thR: 10, shR: 60, uaL: -40, faL: -150 } },
      s1: { w: { torso: 0, uaL: -10, faL: -130, uaR: 0, faR: -130 }, s: { ...LEGS.lunge, uaL: -88, faL: -92, uaR: 10, faR: -140 }, s2: { ...LEGS.lunge, uaR: -92, faR: -94, uaL: 0, faL: -140 } },
      s2: { w: { ...LEGS.crouch, uaL: 20, faL: -40 }, s: { hip: -14, torso: -14, thL: -170, shL: -176, thR: 10, shR: 14, uaL: -150, faL: -170, uaR: 40, faR: -20, ry: -20 } },
      ult: { w: { ...LEGS.crouch, uaL: 30, faL: -60, uaR: 30, faR: -60 }, s: { ...LEGS.deep, uaL: -88, faL: -92, uaR: 10, faR: -140 }, s2: { hip: -10, torso: -24, thL: -104, shL: -96, thR: 12, shR: 12, uaL: -10, faL: -150, uaR: 40, faR: -40 } },
    },
  },
  thuong: {
    block: { ...LEGS.block, uaL: -60, faL: -130, wL: -78, ik: 1 },
    cblock: { ...LEGS.crouch, uaL: -70, faL: -130, wL: -70, ik: 1 },
    hit: { ...LEGS.hit, uaL: 30, faL: -20, wL: 30, uaR: 40, faR: 10, ik: 0 },
    win: { hip: 0, torso: -2, head: -6, thL: -10, shL: 0, thR: 12, shR: 12, uaL: -40, faL: -150, wL: -90, uaR: 10, faR: -40, ik: 0 },
    grab: { ...LEGS.lunge, uaL: -40, faL: -70, wL: -60, uaR: -85, faR: -95, ik: 0 },
    toss: { ...LEGS.back, torso: -25, uaL: 20, faL: -30, wL: -80, uaR: 150, faR: 170, ik: 0 },
    moves: {
      l1: { w: { torso: 0, uaL: 10, faL: -40, wL: 0 }, s: { ...LEGS.lunge, uaL: -86, faL: -90, wL: 0, rx: 14 } },
      l2: { w: { ...LEGS.lunge, uaL: -10, faL: -40, wL: 32 }, s: { ...LEGS.lunge, uaL: -112, faL: -122, wL: -42 } },
      h3: { w: { ...LEGS.back, uaL: 120, faL: 150, wL: -150 }, s: { ...LEGS.deep, uaL: -72, faL: -80, wL: 14, rx: 10 } },
      h: { w: { ...LEGS.back, torso: -12, uaL: 30, faL: -30, wL: -3 }, s: { ...LEGS.deep, uaL: -90, faL: -90, wL: 0, rx: 22 } },
      cl: { base: "crouch", w: { ...LEGS.crouch, uaL: 0, faL: -50, wL: 18 }, s: { ...LEGS.crouch, torso: 40, uaL: -72, faL: -80, wL: 24 } },
      ch: { base: "crouch", w: { ...LEGS.crouch, uaL: 30, faL: 0, wL: 160 }, s: { ...LEGS.crouch, torso: 48, uaL: -80, faL: -84, wL: 8 } },
      jl: { base: "air", w: { ...LEGS.jump, uaL: -20, faL: -60, wL: 10 }, s: { ...LEGS.jump, uaL: -60, faL: -70, wL: 40 } },
      jh: { base: "air", w: { ...LEGS.jump, uaL: 160, faL: 190, wL: -120 }, s: { ...LEGS.fall, torso: 24, uaL: -60, faL: -60, wL: 50 } },
      s1: { w: { ...LEGS.back, torso: -16, uaL: 40, faL: -10, wL: -5 }, s: { ...LEGS.deep, torso: 34, uaL: -96, faL: -96, wL: 0, rx: 26 } },
      s2: { base: "crouch", w: { ...LEGS.crouch, uaL: -60, faL: -90, wL: 170 }, s: { ...LEGS.crouch, uaL: -70, faL: -90, wL: 10 }, wspin: 360 },
      ult: { w: { ...LEGS.crouch, torso: 0, uaL: 170, faL: 180, wL: -90 }, s: { ...LEGS.deep, torso: 34, uaL: -96, faL: -96, wL: 0, rx: 26 } },
    },
  },
  ninja: {
    block: { ...LEGS.block, uaL: -60, faL: -140, wL: -60, uaR: -50, faR: -150, wR: -40 },
    cblock: { ...LEGS.crouch, uaL: -70, faL: -140, wL: -50, uaR: -60, faR: -150, wR: -40 },
    hit: { ...LEGS.hit, uaL: 30, faL: -10, wL: 30, uaR: 40, faR: 20, wR: 60 },
    win: { hip: 0, torso: 6, head: 0, thL: -60, shL: 0, thR: -4, shR: 88, uaL: -60, faL: -60, wL: 90, uaR: 20, faR: -90, wR: -90 },
    grab: { ...LEGS.lunge, uaL: -85, faL: -95, wL: -90, uaR: -80, faR: -90, wR: -90 },
    toss: { ...LEGS.back, torso: -25, uaL: 150, faL: 170, wL: 90, uaR: 150, faR: 170, wR: 90 },
    moves: {
      l1: { w: { uaL: -10, faL: -60, wL: 0 }, s: { ...LEGS.lunge, uaL: -86, faL: -90, wL: 0, rx: 8 } },
      l2: { w: { uaR: -40, faR: -150, wR: -120 }, s: { ...LEGS.lunge, uaR: -92, faR: -60, wR: 40, uaL: -10, faL: -100, wL: -40 } },
      l3: { w: { uaL: 20, faL: -150, wL: -150, uaR: 30, faR: -150, wR: -150 }, s: { ...LEGS.lunge, uaL: -100, faL: -64, wL: 40, uaR: -80, faR: -110, wR: -30, rx: 10 } },
      h3: { w: { ...LEGS.crouch }, s: { hip: 0, torso: 0, thL: -40, shL: 0, thR: 30, shR: 30, uaL: -90, faL: -90, wL: 0, uaR: 90, faR: 90, wR: 180 }, spin: 360 },
      h: { w: { torso: -6, thL: -70, shL: 30 }, s: { hip: -10, torso: -28, head: -10, thL: -106, shL: -96, thR: 12, shR: 12, uaL: 20, faL: -80, wL: 60, uaR: 50, faR: -40, wR: 60 } },
      cl: { base: "crouch", w: { ...LEGS.crouch, uaL: 10, faL: -30, wL: 150 }, s: { ...LEGS.crouch, torso: 44, uaL: -70, faL: -76, wL: 34 } },
      ch: { base: "crouch", w: { ...LEGS.crouch }, s: { rot: -30, hip: 0, torso: -30, head: -20, thL: -96, shL: -92, thR: -60, shR: 30, uaL: 60, faL: 30, wL: 60, uaR: 50, faR: 20, wR: 40 } },
      jl: { base: "air", w: { ...LEGS.jump, uaL: 100, faL: 140, wL: -150 }, s: { ...LEGS.jump, uaL: -82, faL: -72, wL: 30 } },
      jh: { base: "air", w: { ...LEGS.jump }, s: { rot: 24, torso: 10, thL: -48, shL: -44, thR: 6, shR: 60, uaL: 40, faL: -40, wL: 60, uaR: 60, faR: -20, wR: 60 } },
      s1: { w: { uaL: 150, faL: 170, wL: -170 }, s: { ...LEGS.lunge, uaL: -90, faL: -96, wL: -10 }, s2: { ...LEGS.lunge, uaR: -90, faR: -96, wR: -10, uaL: 20, faL: -120 } },
      s2: { w: { ...LEGS.crouch, uaL: 20, faL: -40, wL: 120, uaR: 30, faR: -40, wR: 120 }, s: { ...LEGS.deep, uaL: -100, faL: -64, wL: 40, uaR: -80, faR: -110, wR: -30, rx: 10 } },
      ult: { w: { ...LEGS.crouch, uaL: 20, faL: -150, wL: -150, uaR: 30, faR: -150, wR: -150 }, s: { ...LEGS.deep, uaL: -100, faL: -64, wL: 40, uaR: -80, faR: -110, wR: -30 }, s2: { hip: 0, torso: 0, thL: -40, shL: 0, thR: 30, shR: 30, uaL: -90, faL: -90, wL: 0, uaR: 90, faR: 90, wR: 180 } },
    },
  },
};

export function guardPose(c: CharId): Pose {
  return { ...GUARD[c] };
}

function lerpPose(a: Pose, b: Pose, t: number): Pose {
  const o = { ...a };
  for (const k of POSE_KEYS) o[k] = a[k] + (b[k] - a[k]) * t;
  return o;
}

const ease = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

function crouchBase(c: CharId) {
  return P(GUARD[c], LEGS.crouch, POSES[c].cblock, { uaL: GUARD[c].uaL - 20, faL: GUARD[c].faL - 20 });
}

function airBase(c: CharId, vy: number) {
  return P(GUARD[c], vy > 0 ? LEGS.jump : LEGS.fall);
}

/** Dáng mục tiêu của võ sĩ ở bước `t` (có phần lẻ để vẽ mượt). */
export function targetPose(f: Fighter, t: number, now: number, walkPhase: number): Pose {
  const c = f.c;
  const G = GUARD[c];
  const cp = POSES[c];
  const breathe = Math.sin(now / 520);
  switch (f.s) {
    case "idle":
    case "land":
      return P(G, { torso: G.torso + breathe * 1.6, head: G.head - breathe, uaL: G.uaL + breathe * 2, uaR: G.uaR + breathe * 2 }, f.s === "land" ? { ...LEGS.crouch, torso: G.torso + 10 } : {});
    case "walk": {
      const s = Math.sin(walkPhase);
      const k = Math.cos(walkPhase);
      return P(G, {
        thL: G.thL * 0.55 + 24 * s,
        shL: G.thL * 0.55 + 24 * s + 10 + 34 * Math.max(0, -k),
        thR: G.thR * 0.55 - 24 * s,
        shR: G.thR * 0.55 - 24 * s + 10 + 34 * Math.max(0, k),
        torso: G.torso + 2 * Math.abs(k),
      });
    }
    case "crouch":
      return P(crouchBase(c), { torso: LEGS.crouch.torso + breathe });
    case "block":
      return f.cr ? P(G, cp.cblock) : P(G, cp.block);
    case "jump":
      return airBase(c, f.vy);
    case "dash":
      return f.dd === f.f ? P(G, LEGS.dash, { uaL: G.uaL + 30, uaR: G.uaR + 40 }) : P(G, LEGS.back);
    case "hit":
      return P(G, cp.hit, f.cr ? { ...LEGS.crouch, torso: 0 } : {});
    case "stun": {
      const wob = Math.sin(now / 90) * 6;
      return P(G, LEGS.block, { torso: -12 + wob, head: -24 - wob, uaL: 20, faL: 0, uaR: 30, faR: 10, wL: 80, wR: 80, ik: 0 });
    }
    case "air":
    case "thrown": {
      const tumble = f.s === "air" ? -30 - Math.min(60, t * 2.2) : -50;
      return P(G, cp.hit, { rot: tumble, thL: -40, shL: -10, thR: -10, shR: 30, ik: 0 });
    }
    case "down":
    case "ko":
      if (f.y > 0 || f.vy > 0) return P(G, cp.hit, { rot: -40 - Math.min(50, t * 2), thL: -40, shL: -10, thR: -10, shR: 30, ik: 0 });
      return P(G, { rot: -90, hip: 0, torso: 0, head: -10, uaL: 160, faL: 150, wL: 120, uaR: 130, faR: 120, wR: 90, thL: -10, shL: -4, thR: 8, shR: 20, ik: 0 });
    case "getup": {
      const k = clamp01(t / 22);
      const lying = P(G, { rot: -90, torso: 0, head: -10, uaL: 160, faL: 150, wL: 120, uaR: 130, faR: 120, thL: -10, shL: -4, thR: 8, shR: 20, ik: 0 });
      const kneel = P(G, LEGS.kneel);
      return k < 0.5 ? lerpPose(lying, kneel, ease(k * 2)) : lerpPose(kneel, G, ease(k * 2 - 1));
    }
    case "win": {
      const k = clamp01(t / 30);
      return lerpPose(G, P(G, cp.win, { torso: (cp.win.torso ?? 0) + breathe }), ease(k));
    }
    case "throw": {
      if (t < THROW_HIT - 6) return P(G, cp.grab);
      return lerpPose(P(G, cp.grab), P(G, cp.toss), easeOut(clamp01((t - THROW_HIT + 6) / 8)));
    }
    case "atk":
      return attackPose(f, t);
  }
  return { ...G };
}

function attackPose(f: Fighter, t: number): Pose {
  const c = f.c;
  const mv = moveOf(f)!;
  const mp = POSES[c].moves[f.mv];
  const G = GUARD[c];
  if (!mp) return { ...G };
  const base = mp.base === "crouch" ? crouchBase(c) : mp.base === "air" ? airBase(c, f.vy) : G;
  const W = P(base, mp.w);
  const S = P(base, mp.s);
  const su = mv.su;
  const ac = mv.ac;
  const len = moveLen(mv);
  let pose: Pose;
  if (t <= su) {
    const a = clamp01(t / Math.max(1, su * 0.75));
    pose = lerpPose(base, W, easeOut(a));
  } else if (t <= su + ac) {
    const k = t - su;
    const n = mv.hits ?? (mv.pj ? mv.pj.length : 1);
    if (n > 1 && mp.s2) {
      // Đòn nhiều nhịp: đổi qua lại giữa hai dáng đánh.
      const per = ac / n;
      const i = Math.floor(k / per);
      const u = clamp01((k - i * per) / Math.max(1, per * 0.5));
      const A = i % 2 ? P(base, mp.s2) : S;
      const B = i % 2 ? S : P(base, mp.s2);
      pose = lerpPose(B, A, easeOut(u));
    } else pose = lerpPose(W, S, easeOut(clamp01(k / Math.min(3, ac))));
    if (mp.spin) pose.rot += mp.spin * clamp01(k / ac);
    if (mp.wspin) pose.wL += mp.wspin * clamp01(k / ac);
  } else {
    const r = t - su - ac;
    const re = len - su - ac;
    const hold = re * 0.35;
    pose = r < hold ? { ...S } : lerpPose(S, f.y > 0 ? airBase(c, f.vy) : G, ease(clamp01((r - hold) / Math.max(1, re - hold))));
    if (mp.wspin) pose.wL += mp.wspin;
  }
  return pose;
}

/** Phần dùng để vẽ vệt chém của đòn: đầu vũ khí, nắm tay hay bàn chân. */
export function trailSource(c: CharId, mv: string): "wL" | "wR" | "fistL" | "fistR" | "footL" | null {
  if (c === "quyen") {
    if (["l4", "cl", "ch", "jl", "jh", "s2"].includes(mv)) return "footL";
    if (["l2", "h"].includes(mv)) return "fistR";
    return "fistL";
  }
  if (c === "ninja" && ["h", "ch", "jh"].includes(mv)) return "footL";
  if (c === "ninja" && mv === "l2") return "wR";
  return "wL";
}

// ---------- Tính toạ độ & vẽ ----------

export interface Xf {
  x: number;
  y: number;
  a: number;
}

export interface Rig {
  xf: Record<string, Xf>;
  /** Đầu và chuôi vũ khí, nắm tay, bàn chân (toạ độ art, trước khi lật). */
  pts: Record<string, [number, number]>;
}

const D2R = Math.PI / 180;

function apply(p: Xf, lx: number, ly: number): [number, number] {
  const c = Math.cos(p.a);
  const s = Math.sin(p.a);
  return [p.x + lx * c - ly * s, p.y + lx * s + ly * c];
}

/** Góc của xương (0 = buông xuống) chĩa từ (x0,y0) về (x1,y1). */
function boneAngle(x0: number, y0: number, x1: number, y1: number) {
  return Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2;
}

/** Đặt toạ độ từng khớp theo dáng. Dáng tuyệt đối nên chỉ cần vị trí khớp của xương cha. */
export function solve(c: CharId, pose: Pose, cloth: number, grounded: boolean, lying: boolean): Rig {
  const sk = SKELS[c];
  const xf: Record<string, Xf> = {};
  const rot = pose.rot * D2R;
  const ang = (id: string): number => {
    const k = PART_KEY[id];
    if (k) return pose[k] * D2R + rot;
    if (sk.cloth?.id === id) {
      const par = sk.parts[id].parent!;
      return ang(par) + (sk.cloth.rest + cloth) * D2R;
    }
    return rot;
  };
  const place = (id: string): Xf => {
    if (xf[id]) return xf[id];
    const p = sk.parts[id];
    let r: Xf;
    if (!p.parent) r = { x: p.attach[0] + pose.rx, y: p.attach[1] + pose.ry, a: ang(id) };
    else {
      const par = place(p.parent);
      const [x, y] = apply(par, p.attach[0], p.attach[1]);
      r = { x, y, a: ang(id) };
    }
    xf[id] = r;
    return r;
  };
  for (const id of Object.keys(sk.parts)) place(id);
  // Vũ khí hai tay: tay sau nắm vào chuôi (IK hai đoạn).
  const wpn = sk.parts.weapon;
  if (pose.ik > 0.5 && wpn?.points?.grip2 && xf.weapon) {
    const [tx, ty] = apply(xf.weapon, wpn.points.grip2[0], wpn.points.grip2[1]);
    const sh = xf.upperArmR;
    const a = sk.parts.forearmR.attach[1];
    const b = 56;
    const dx = tx - sh.x;
    const dy = ty - sh.y;
    const d = Math.max(1, Math.min(a + b - 0.5, Math.hypot(dx, dy)));
    const phi = Math.atan2(dy, dx);
    const al = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
    const up = phi + al;
    const ex = sh.x + Math.cos(up) * a;
    const ey = sh.y + Math.sin(up) * a;
    sh.a = up - Math.PI / 2;
    xf.forearmR = { x: ex, y: ey, a: boneAngle(ex, ey, tx, ty) };
    if (xf.weaponR) {
      const [wx, wy] = apply(xf.forearmR, 1, 56);
      xf.weaponR = { ...xf.weaponR, x: wx, y: wy };
    }
  }
  const pts: Record<string, [number, number]> = {};
  const tipOf = (id: string) => {
    const p = sk.parts[id];
    if (!p || !xf[id]) return;
    const tip = p.points?.tip ?? [80, 0];
    const grip = p.points?.butt ?? p.points?.grip2 ?? [0, 0];
    pts[id === "weaponR" ? "wR" : "wL"] = apply(xf[id], tip[0], tip[1]);
    pts[id === "weaponR" ? "wRb" : "wLb"] = apply(xf[id], grip[0] * 0.3, grip[1]);
  };
  tipOf(sk.parts.weapon ? "weapon" : "weaponL");
  tipOf("weaponR");
  pts.fistL = apply(xf.forearmL, 0, 60);
  pts.fistR = apply(xf.forearmR, 0, 60);
  pts.footL = apply(xf.shinL, 10, 70);
  pts.footR = apply(xf.shinR, 10, 70);
  pts.head = apply(xf.head, 0, -30);
  if (grounded) {
    // Đặt chân xuống sàn (hoặc phần thấp nhất của người khi nằm).
    let low = Math.max(pts.footL[1], pts.footR[1]);
    if (lying) for (const id of Object.keys(xf)) low = Math.max(low, xf[id].y + 10);
    const dy = -low;
    for (const id of Object.keys(xf)) xf[id].y += dy;
    for (const k of Object.keys(pts)) pts[k][1] += dy;
  }
  return { xf, pts };
}

/** Vẽ khung xương. `ctx` đã được dời tới chân võ sĩ, lật theo hướng và scale về px art. */
export function drawRig(ctx: CanvasRenderingContext2D, c: CharId, rig: Rig, color: string, flash = 0) {
  const sk = SKELS[c];
  for (const id of sk.order) {
    const p = sk.parts[id];
    const x = rig.xf[id];
    if (!p || !x) continue;
    ctx.save();
    ctx.translate(x.x, x.y);
    ctx.rotate(x.a);
    const im = artReady && p.file ? img(artBase + p.file) : null;
    if (im && p.size && p.pivot) ctx.drawImage(im, -p.pivot[0], -p.pivot[1], p.size[0], p.size[1]);
    else drawBlock(ctx, c, id, p, color);
    ctx.restore();
  }
  if (flash > 0) {
    // Nháy trắng khi trúng đòn.
    ctx.save();
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = flash;
    ctx.fillStyle = "#fff";
    ctx.fillRect(-400, -500, 800, 560);
    ctx.restore();
  }
}

const DARK = "#0b0d14";
const RIM = "#2a3040";

function capsule(ctx: CanvasRenderingContext2D, len: number, w0: number, w1: number) {
  ctx.beginPath();
  ctx.arc(0, 0, w0 / 2, Math.PI, 0, false);
  ctx.lineTo(w1 / 2, len);
  ctx.arc(0, len, w1 / 2, 0, Math.PI, false);
  ctx.closePath();
}

function fillRim(ctx: CanvasRenderingContext2D, color: string, back: boolean) {
  ctx.fillStyle = back ? "#06070b" : DARK;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = back ? RIM : color;
  ctx.globalAlpha = back ? 0.7 : 0.75;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Khối tạm thay cho art. */
function drawBlock(ctx: CanvasRenderingContext2D, c: CharId, id: string, p: Part, color: string) {
  const back = id.endsWith("R") && id !== "weaponR";
  const len = p.length ?? 0;
  switch (id) {
    case "hip":
      ctx.beginPath();
      ctx.ellipse(0, 6, c === "quyen" ? 28 : 25, 20, 0, 0, Math.PI * 2);
      fillRim(ctx, color, false);
      return;
    case "torso": {
      const sh = c === "quyen" ? 34 : c === "ninja" ? 26 : 29;
      ctx.beginPath();
      ctx.moveTo(-17, 4);
      ctx.bezierCurveTo(-22, -30, -sh - 2, -55, -sh + 2, -78);
      ctx.quadraticCurveTo(-sh + 6, -90, -6, -90);
      ctx.lineTo(10, -90);
      ctx.quadraticCurveTo(sh + 2, -88, sh, -74);
      ctx.bezierCurveTo(sh - 2, -50, 22, -30, 17, 4);
      ctx.closePath();
      fillRim(ctx, color, false);
      ctx.beginPath();
      ctx.moveTo(-18, -8);
      ctx.lineTo(18, -10);
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }
    case "head": {
      ctx.beginPath();
      ctx.moveTo(-7, 2);
      ctx.lineTo(-6, -14);
      ctx.lineTo(8, -14);
      ctx.lineTo(9, 2);
      ctx.closePath();
      fillRim(ctx, color, false);
      ctx.beginPath();
      ctx.ellipse(2, -36, 19, 23, 0.1, 0, Math.PI * 2);
      fillRim(ctx, color, false);
      ctx.fillStyle = color;
      if (c === "kiem") {
        ctx.beginPath();
        ctx.ellipse(-12, -58, 9, 6, -0.5, 0, Math.PI * 2);
        ctx.fillStyle = DARK;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.stroke();
      } else if (c === "quyen") {
        ctx.fillRect(-17, -45, 38, 6);
      } else if (c === "thuong") {
        ctx.beginPath();
        ctx.moveTo(-34, -46);
        ctx.lineTo(4, -72);
        ctx.lineTo(40, -46);
        ctx.closePath();
        ctx.fillStyle = DARK;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      // Mắt sáng.
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.95;
      ctx.fillRect(10, -40, 9, 2.5);
      ctx.globalAlpha = 1;
      return;
    }
    case "upperArmL":
    case "upperArmR":
      capsule(ctx, len, c === "quyen" ? 22 : 18, c === "quyen" ? 17 : 13);
      fillRim(ctx, color, back);
      return;
    case "forearmL":
    case "forearmR":
      capsule(ctx, len, c === "quyen" ? 16 : 13, 10);
      fillRim(ctx, color, back);
      ctx.beginPath();
      ctx.arc(0, len + 4, c === "quyen" ? 9 : 7, 0, Math.PI * 2);
      fillRim(ctx, c === "quyen" ? color : color, back);
      return;
    case "thighL":
    case "thighR":
      capsule(ctx, len, 27, 18);
      fillRim(ctx, color, back);
      return;
    case "shinL":
    case "shinR":
      capsule(ctx, len, 18, 11);
      fillRim(ctx, color, back);
      ctx.beginPath();
      ctx.moveTo(-7, len - 4);
      ctx.lineTo(24, len + 4);
      ctx.lineTo(22, len + 10);
      ctx.lineTo(-8, len + 10);
      ctx.closePath();
      fillRim(ctx, color, back);
      return;
    case "weapon":
    case "weaponL":
    case "weaponR": {
      const tip = p.points?.tip ?? [86, 0];
      ctx.lineCap = "round";
      if (c === "thuong") {
        ctx.strokeStyle = "#1a1d26";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-156, 0);
        ctx.lineTo(140, 0);
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(136, -7);
        ctx.lineTo(tip[0], 0);
        ctx.lineTo(136, 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#c22";
        ctx.fillRect(126, -3, 8, 14);
        return;
      }
      ctx.strokeStyle = "#151821";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(c === "kiem" ? -22 : -14, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = c === "kiem" ? 4.5 : 4;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.quadraticCurveTo(tip[0] * 0.6, tip[1] * 0.2, tip[0], tip[1]);
      ctx.stroke();
      ctx.strokeStyle = "#fff";
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
      return;
    }
    case "cape":
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.quadraticCurveTo(-26, 80, -14, 150);
      ctx.lineTo(10, 140);
      ctx.quadraticCurveTo(4, 70, 8, 0);
      ctx.closePath();
      fillRim(ctx, color, true);
      return;
    case "sash":
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(-14, 40, -8, 80);
      ctx.lineTo(4, 78);
      ctx.quadraticCurveTo(0, 40, 6, 0);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    case "scarf":
    case "tails":
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.quadraticCurveTo(-60, -10, id === "scarf" ? -150 : -90, 6);
      ctx.quadraticCurveTo(-60, 4, 0, 6);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85;
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
  }
}

/** Độ dài chuyển động mỗi bước của từng nhân vật (cho chu kỳ bước đi). */
export function strideOf(c: CharId) {
  return CHARS[c].walk * 7.5;
}
