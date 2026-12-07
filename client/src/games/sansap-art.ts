// Hình ảnh của trò "Sàn sập". Nền và nhân vật là SVG tự vẽ trong client/public/sansap/ (xem CREDITS.md).
//
// Ô sàn vẽ thẳng bằng canvas (lục giác phẳng, viền đậm) theo bảng màu từng tầng bên dưới,
// nên dễ nhìn và cache được cả tầng vào một canvas.
import type { SkinId } from "./bom-art.ts";

export type ThemeId = "banhkem" | "keo" | "bang";

export interface ThemeArt {
  name: string;
  /** Nền 1600×900, thấy ở dưới cùng qua các lỗ. */
  bg: string;
  /** Màu mặt ô từng tầng, [0] là tầng trên cùng. Đủ 5 tầng, mỗi tầng một màu khác hẳn. */
  floors: [string, string, string, string, string];
}

const BASE = `${import.meta.env.BASE_URL}sansap/`;

function theme(id: ThemeId, name: string, floors: ThemeArt["floors"]): ThemeArt {
  return { name, bg: `${BASE}themes/${id}/bg.svg`, floors };
}

export const THEME_ART: Record<ThemeId, ThemeArt> = {
  banhkem: theme("banhkem", "Bánh kem", ["#ffd43b", "#ff6fa8", "#4dabf7", "#69db7c", "#b197fc"]),
  keo: theme("keo", "Kẹo ngọt", ["#ff6b6b", "#ffa94d", "#3bc9db", "#748ffc", "#da77f2"]),
  bang: theme("bang", "Băng tuyết", ["#66d9e8", "#4c6ef5", "#b197fc", "#38d9a9", "#faa2c1"]),
};

function poses(id: SkinId) {
  const p = `${BASE}chars/${id}/`;
  return { jump: `${p}jump.svg`, fall: `${p}fall.svg`, win: `${p}win.svg` };
}

/**
 * Khung thêm cho 6 nhân vật Chuyền bom: cùng khung 96×96, quay mặt phải, chân ở (48,88) như SKIN_ART.
 * - `jump`: co chân, giơ tay, có vệt gió dưới chân; KHÔNG có bóng đổ, GAME tự vẽ bóng ở mặt sàn
 *   và tự nâng sprite theo độ cao nhảy.
 * - `fall`: mặt hoảng, người nghiêng, tay chân quơ, vệt gió phía trên; KHÔNG có bóng đổ.
 * - `win`: mắt cười, hai tay giơ cao, lấp lánh; có bóng đổ như `idle`.
 */
export const EXTRA_POSE: Record<SkinId, { jump: string; fall: string; win: string }> = {
  meo: poses("meo"),
  cun: poses("cun"),
  tho: poses("tho"),
  gautruc: poses("gautruc"),
  vit: poses("vit"),
  heo: poses("heo"),
};

export const FX: {
  /** Cụm bụi 32×32, tâm (16,20), khi chạy/đáp đất. */
  dust: string;
  /** Mây "poof" 64×64, tâm (32,32), khi rơi khỏi tầng cuối. */
  poof: string;
  /** Vương miện 48×48, đáy giữa ở (24,42): đặt (24,42) lên đỉnh đầu (khoảng (49,14) trong khung nhân vật). */
  crown: string;
} = {
  dust: `${BASE}fx/dust.svg`,
  poof: `${BASE}fx/poof.svg`,
  crown: `${BASE}fx/crown.svg`,
};
