// Hình ảnh của trò "Chuyền bom". Toàn bộ ảnh là SVG tự vẽ trong client/public/bom/ (xem CREDITS.md).
export type SkinId = "meo" | "cun" | "tho" | "gautruc" | "vit" | "heo";
export type MapId = "santruong" | "chotet" | "baibien";

export interface SkinArt {
  name: string;
  /** Màu chủ đạo (tên, viền, vòng ngòi). */
  color: string;
  /** Khung 96×96, quay mặt sang phải, chân ở (48,88). Lật ngang khi chạy sang trái. */
  idle: string;
  /** 2 khung chạy, cùng khung hình với `idle`. */
  walk: [string, string];
  /** Mặt hoảng (mắt xoắn, mồ hôi) khi đang cầm bom. */
  scared: string;
  /** Ma nhỏ bay lơ lửng khi bị loại, cùng khung 96×96. */
  dead: string;
  /** Mặt tròn 64×64. */
  avatar: string;
}

export interface MapArt {
  name: string;
  /** Nền sàn 1600×900, chưa có chướng ngại vật. */
  floor: string;
  /**
   * kind -> sprite góc 3/4 từ trên xuống. Vẽ sprite với kích thước `propSize[kind]`,
   * tâm ngang trùng tâm vùng va chạm, đáy sprite trùng mép dưới vùng va chạm.
   * Phần chân (bóng đổ) ở đáy sprite là phần va chạm; phần trên được vẽ đè lên người đứng sau.
   */
  props: Record<string, string>;
  /** Kích thước vẽ gợi ý [rộng, cao] theo đơn vị thế giới. */
  propSize: Record<string, [number, number]>;
  /** Màu viền/tường biên. */
  border: string;
}

const BASE = `${import.meta.env.BASE_URL}bom/`;

function skin(id: SkinId, name: string, color: string): SkinArt {
  const p = `${BASE}chars/${id}/`;
  return {
    name,
    color,
    idle: `${p}idle.svg`,
    walk: [`${p}walk-0.svg`, `${p}walk-1.svg`],
    scared: `${p}scared.svg`,
    dead: `${p}dead.svg`,
    avatar: `${p}avatar.svg`,
  };
}

export const SKIN_ART: Record<SkinId, SkinArt> = {
  meo: skin("meo", "Mèo Cam", "#ff9a2e"),
  cun: skin("cun", "Cún Shiba", "#c8692a"),
  tho: skin("tho", "Thỏ Bông", "#ff7eb6"),
  gautruc: skin("gautruc", "Gấu Trúc", "#3a3646"),
  vit: skin("vit", "Vịt Vàng", "#ffc61a"),
  heo: skin("heo", "Heo Hồng", "#ff7aa2"),
};

function map(id: MapId, name: string, border: string, propSize: Record<string, [number, number]>): MapArt {
  const p = `${BASE}maps/${id}/`;
  const props = Object.fromEntries(Object.keys(propSize).map((k) => [k, `${p}${k}.svg`]));
  return { name, floor: `${p}floor.svg`, props, propSize, border };
}

export const MAP_ART: Record<MapId, MapArt> = {
  santruong: map("santruong", "Sân trường", "#4a8a3c", {
    tree: [200, 220],
    bench: [150, 90],
    flowerbed: [170, 110],
    flagpole: [70, 240],
  }),
  chotet: map("chotet", "Chợ Tết", "#7a1f12", {
    stall: [230, 180],
    basket: [90, 80],
    lantern: [70, 170],
    peachtree: [180, 200],
  }),
  baibien: map("baibien", "Bãi biển", "#2a7fb8", {
    palm: [190, 240],
    sandcastle: [140, 120],
    umbrella: [170, 180],
    rock: [120, 85],
  }),
};

export const FX: {
  /** Bom 64×64, tâm quả bom ở (30,38), đầu ngòi ở (50,9) để đặt tia lửa và vòng đếm ngòi. */
  bomb: string;
  /** 4 khung tia lửa 32×32, tâm (16,16), phát lặp ở đầu ngòi. */
  spark: string[];
  /** 8 khung nổ 128×128, tâm nổ (64,64), phát lần lượt từ khung 0. */
  explosion: string[];
  /** Cụm bụi 32×32 khi lướt. */
  dust: string;
  /** Giày tăng tốc 48×48, chân ở (24,43). */
  shoe: string;
} = {
  bomb: `${BASE}fx/bomb.svg`,
  spark: Array.from({ length: 4 }, (_, i) => `${BASE}fx/spark-${i}.svg`),
  explosion: Array.from({ length: 8 }, (_, i) => `${BASE}fx/explosion-${i}.svg`),
  dust: `${BASE}fx/dust.svg`,
  shoe: `${BASE}fx/shoe.svg`,
};
