// Hình ảnh của trò "Bóng đá mini" (`bong`). Toàn bộ ảnh là SVG tự vẽ trong client/public/bong/ (xem CREDITS.md).
import type { SkinId } from "./bom-art.ts";

export type TeamId = "do" | "xanh";
export type PitchId = "co" | "dem" | "cat";

export interface PlayerArt {
  /** Khung 96×96, quay mặt phải, chân ở (48,88), mặc áo đội. Lật ngang khi sang trái. */
  idle: string;
  /** 2 khung chạy, cùng khung 96×96 và điểm neo chân (48,88) với `idle`. */
  run: [string, string];
  /** Khung sút (chân phải vung ra trước), cùng khung 96×96 và điểm neo chân (48,88). */
  kick: string;
}

const BASE = `${import.meta.env.BASE_URL}bong/`;

function player(skin: SkinId, team: TeamId): PlayerArt {
  const p = `${BASE}chars/${skin}/${team}/`;
  return {
    idle: `${p}idle.svg`,
    run: [`${p}run-0.svg`, `${p}run-1.svg`],
    kick: `${p}kick.svg`,
  };
}

function skinTeams(skin: SkinId): Record<TeamId, PlayerArt> {
  return {
    do: player(skin, "do"),
    xanh: player(skin, "xanh"),
  };
}

export const PLAYER_ART: Record<SkinId, Record<TeamId, PlayerArt>> = {
  meo: skinTeams("meo"),
  cun: skinTeams("cun"),
  tho: skinTeams("tho"),
  gautruc: skinTeams("gautruc"),
  vit: skinTeams("vit"),
  heo: skinTeams("heo"),
};

/** Huy hiệu đội 64×64 (tâm 32,32) cùng màu chủ đạo của 2 đội. */
export const TEAM_ART: Record<TeamId, { name: string; color: string; badge: string }> = {
  do: { name: "Đội Đỏ", color: "#ef3b4c", badge: `${BASE}teams/do.svg` },
  xanh: { name: "Đội Xanh", color: "#2575fc", badge: `${BASE}teams/xanh.svg` },
};

export interface PitchArt {
  name: string;
  /**
   * Nền sân 1600×1000. Vạch mặt sân đúng tọa độ thế giới:
   * - Trong vạch: x 100..1500, y 100..900.
   * - Vòng tròn giữa sân bán kính 110 tại (800,500).
   * - Vòng cấm 180×440 (x 100..280 & 1320..1500, y 280..720).
   * - Vùng 5m50 70×260 (x 100..170 & 1430..1500, y 370..630).
   * - Chấm phạt đền tại (230,500) và (1370,500).
   */
  bg: string;
  /** Lớp lưới sau của khung thành trái, vẽ DƯỚI cầu thủ và bóng tại `goalPos` với kích thước `goalSize`. */
  goalBack: string;
  /**
   * Lớp lưới trên + xà ngang + 2 cột dọc (bán kính 8 tại (100,390) và (100,610)) của khung thành trái,
   * vẽ TRÊN cầu thủ và bóng tại `goalPos` với kích thước `goalSize`.
   * Khung phải: lật ngang sprite và đặt tại x = 1600 - goalPos[0] - goalSize[0] (= 1486), y = goalPos[1] (= 376),
   * khi đó 2 cột dọc khớp đúng (1500,390) và (1500,610), đáy lưới tại x = 1560.
   */
  goalFront: string;
  /** Kích thước vẽ [rộng, cao] của sprite khung thành theo đơn vị thế giới: [84, 248]. */
  goalSize: [number, number];
  /** Góc trên-trái [x, y] đặt khung thành trái trong thế giới: [30, 376]. */
  goalPos: [number, number];
}

function pitch(id: PitchId, name: string): PitchArt {
  const p = `${BASE}pitches/${id}/`;
  return {
    name,
    bg: `${p}bg.svg`,
    goalBack: `${p}goal-back.svg`,
    goalFront: `${p}goal-front.svg`,
    goalSize: [84, 248],
    goalPos: [30, 376],
  };
}

export const PITCH_ART: Record<PitchId, PitchArt> = {
  co: pitch("co", "Sân cỏ ban ngày"),
  dem: pitch("dem", "Sân đêm đèn pha"),
  cat: pitch("cat", "Sân cát bãi biển"),
};

/**
 * Bóng 48×48, hình cầu tâm (24,24) bán kính 20 (tỉ lệ vẽ gợi ý 36×36 để khớp bóng bán kính vật lý 15).
 * `spin` gồm 4 khung xoay mượt; `shadow` 48×48 đặt ngay dưới bóng (tâm bóng đổ ở 24,28).
 */
export const BALL: { ball: string; spin: string[]; shadow: string } = {
  ball: `${BASE}ball/ball.svg`,
  spin: Array.from({ length: 4 }, (_, i) => `${BASE}ball/spin-${i}.svg`),
  shadow: `${BASE}ball/shadow.svg`,
};

export const FX: {
  /** 4 khung pháo giấy 128×128, tâm (64,64), phát khi ghi bàn. */
  confetti: string[];
  /** Vòng sóng sút 96×96, tâm (48,48), hiện tại vị trí sút bóng. */
  kickRing: string;
  /** Biểu ngữ "VÀOOO!" 640×200, tâm (320,100), hiện giữa màn hình khi ghi bàn. */
  goal: string;
  /** Cụm bụi 32×32, tâm (16,16), hiện sau chân khi chạy/lướt. */
  dust: string;
} = {
  confetti: Array.from({ length: 4 }, (_, i) => `${BASE}fx/confetti-${i}.svg`),
  kickRing: `${BASE}fx/kick-ring.svg`,
  goal: `${BASE}fx/goal.svg`,
  dust: `${BASE}fx/dust.svg`,
};
