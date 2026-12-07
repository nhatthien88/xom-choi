// Hình ảnh của trò "Sàn sập". Toàn bộ ảnh là SVG tự vẽ trong client/public/sansap/ (xem CREDITS.md).
//
// Căn chỉnh ô (mọi chủ đề, mọi tầng, mọi trạng thái dùng chung khung):
// - Lưới lục giác flat-top, bán kính 48 đv (tâm–đỉnh): tâm cột q, hàng r ở
//   x = q*72, y = r*83.14 + (q lẻ ? 41.57 : 0).
// - Ảnh ô `tileSize` = [120, 150] đv, vẽ 1 đv = 1 px của SVG. Tâm mặt trên ở `tileAnchor` = (60, 48):
//   drawImage(img, cx - 60, cy - 48, 120, 150).
// - Mặt trên là lục giác thật (không bẹp), bán kính 47 + viền 2,5 nên các ô liền nhau chạm khít.
//   Thành bên dày 22 đv lòi xuống dưới mép dưới mặt trên.
// - Thứ tự vẽ: ô có tâm y nhỏ vẽ trước (cùng y thì x nhỏ trước) để mặt trên ô dưới che thành bên ô trên;
//   thành bên chỉ lộ ra ở mép bàn và cạnh lỗ.
// - `crumble[0..2]` cùng khung, các mảnh rơi dần xuống (tới ~y=148) và mờ dần; phát lần lượt rồi xóa ô.
// - `layers[0]` là tầng trên cùng (sáng nhất), `layers[2]` là tầng dưới cùng.
import type { SkinId } from "./bom-art.ts";

export type ThemeId = "banhkem" | "keo" | "bang";

export interface TileArt {
  normal: string;
  /** Nứt, viền đỏ, sáng lên: sắp sập. */
  warn: string;
  /** 3 khung vỡ vụn, phát theo thứ tự. */
  crumble: [string, string, string];
}

export interface ThemeArt {
  name: string;
  /** Nền 1600×900. */
  bg: string;
  /** [tầng trên, tầng giữa, tầng dưới]. */
  layers: [TileArt, TileArt, TileArt];
  /** Kích thước vẽ ô [rộng, cao] theo đơn vị thế giới. */
  tileSize: [number, number];
  /** Tâm mặt trên của ô trong ảnh. */
  tileAnchor: [number, number];
}

const BASE = `${import.meta.env.BASE_URL}sansap/`;

function layer(theme: ThemeId, i: number): TileArt {
  const p = `${BASE}themes/${theme}/l${i}-`;
  return {
    normal: `${p}normal.svg`,
    warn: `${p}warn.svg`,
    crumble: [`${p}crumble-0.svg`, `${p}crumble-1.svg`, `${p}crumble-2.svg`],
  };
}

function theme(id: ThemeId, name: string): ThemeArt {
  return {
    name,
    bg: `${BASE}themes/${id}/bg.svg`,
    layers: [layer(id, 0), layer(id, 1), layer(id, 2)],
    tileSize: [120, 150],
    tileAnchor: [60, 48],
  };
}

export const THEME_ART: Record<ThemeId, ThemeArt> = {
  banhkem: theme("banhkem", "Bánh kem"),
  keo: theme("keo", "Kẹo ngọt"),
  bang: theme("bang", "Băng tuyết"),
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
