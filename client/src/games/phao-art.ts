// Hình ảnh của trò "Bắn pháo". Toàn bộ ảnh là SVG tự vẽ trong client/public/phao/ (xem CREDITS.md).
export type CharId = "phaothu" | "muaten" | "thaythuoc" | "thomo" | "ninja" | "banggia";
export type MapId = "rungtre" | "samac" | "nuituyet" | "daohaitac";

export interface CharArt {
  name: string;
  /** Màu chủ đạo (thanh máu, viền). */
  color: string;
  /** Thân, hướng mặt sang phải, khung 128×128, chân ở (64,120). */
  body: string;
  /** Lúc trúng đạn, cùng khung với `body`. */
  hurt: string;
  /** Tay + súng trong khung 128×128 trùng khung `body`, xoay quanh `pivot`, nòng chĩa sang phải ở góc 0. */
  arm: string;
  pivot: [number, number];
  /** Mặt tròn 64×64. */
  avatar: string;
  /** Đạn 32×32, mũi hướng phải. */
  shell: string;
}

export interface MapArt {
  name: string;
  /** Nền xa 1600×900. */
  sky: string;
  /** Lớp giữa 1600×900 nền trong suốt, lát liền theo chiều ngang để cuộn parallax. */
  far: string;
  /** Texture đất 256×256 lát liền. */
  ground: string;
  /** Màu viền/cỏ trên mép địa hình. */
  edge: string;
  /** Màu nước nếu map có biển. */
  water?: string;
}

const BASE = `${import.meta.env.BASE_URL}phao/`;

function char(id: CharId, name: string, color: string): CharArt {
  const p = `${BASE}chars/${id}/`;
  return { name, color, body: `${p}body.svg`, hurt: `${p}hurt.svg`, arm: `${p}arm.svg`, pivot: [62, 88], avatar: `${p}avatar.svg`, shell: `${p}shell.svg` };
}

export const CHAR_ART: Record<CharId, CharArt> = {
  phaothu: char("phaothu", "Pháo Thủ", "#ff5a4e"),
  muaten: char("muaten", "Cung Mưa", "#7a5cff"),
  thaythuoc: char("thaythuoc", "Thầy Lang", "#17a673"),
  thomo: char("thomo", "Thợ Mỏ", "#f08a24"),
  ninja: char("ninja", "Ninja", "#e63946"),
  banggia: char("banggia", "Băng Cơ", "#4cc9f0"),
};

function map(id: MapId, name: string, edge: string, water?: string): MapArt {
  const p = `${BASE}maps/${id}/`;
  return { name, sky: `${p}sky.svg`, far: `${p}far.svg`, ground: `${p}ground.svg`, edge, ...(water ? { water } : {}) };
}

export const MAP_ART: Record<MapId, MapArt> = {
  rungtre: map("rungtre", "Rừng tre", "#5cbf4a"),
  samac: map("samac", "Sa mạc", "#f6cf86"),
  nuituyet: map("nuituyet", "Núi tuyết", "#f4fbff"),
  daohaitac: map("daohaitac", "Đảo hải tặc", "#4fae5e", "#1f4f8a"),
};

export const FX: {
  /** 8 khung 128×128, tâm nổ ở (64,64), phát lần lượt từ khung 0. */
  explosion: string[];
  /** Thiên thạch 64×64, mũi hướng phải như đạn (xoay theo hướng bay). */
  meteor: string;
  /** Lớp băng 128×128 phủ lên khung nhân vật. */
  ice: string;
  /** Hồi máu 128×128 phủ lên khung nhân vật. */
  heal: string;
  /** Cụm khói 32×32 cho đuôi đạn. */
  smoke: string;
} = {
  explosion: Array.from({ length: 8 }, (_, i) => `${BASE}fx/explosion-${i}.svg`),
  meteor: `${BASE}fx/meteor.svg`,
  ice: `${BASE}fx/ice.svg`,
  heal: `${BASE}fx/heal.svg`,
  smoke: `${BASE}fx/smoke.svg`,
};
