export type CharId = "phaothu" | "muaten" | "thaythuoc" | "thomo" | "ninja" | "banggia";
export type MapId = "rungtre" | "samac" | "nuituyet" | "daohaitac";
export type ItemId = "triple" | "double" | "power" | "fly" | "heal";
export type PhaoMode = "solo" | "duo";

export const WORLD_W = 1600;
export const WORLD_H = 900;
export const CELL = 2;
export const GRID_W = WORLD_W / CELL; // 800
export const GRID_H = WORLD_H / CELL; // 450

/** Character hitbox radius and vertical center offset above feet. */
export const CHAR_RADIUS = 20;
export const CHAR_CENTER_Y = 26;
export const MAX_CLIMB = 16;

export const GRAVITY = 560;
export const WIND_ACCEL = 22; // horizontal acceleration per unit of wind (-10..10)
export const MIN_WIND = -10;
export const MAX_WIND = 10;

export const CHAR_IDS: CharId[] = ["phaothu", "muaten", "thaythuoc", "thomo", "ninja", "banggia"];
export const MAP_IDS: MapId[] = ["rungtre", "samac", "nuituyet", "daohaitac"];
export const ITEM_IDS: ItemId[] = ["triple", "double", "power", "fly", "heal"];

export interface CharSpec {
  id: CharId;
  name: string;
  role: string;
  ultName: string;
  ultDesc: string;
  maxHp: number;
  atk: number;
  blastRadius: number;
  craterRadius: number;
  maxSpeed: number;
  stamina: number;
  windFactor: number;
  passiveHeal: number;
  baseDelay: number;
  ultDelay: number;
  minAngle: number;
  maxAngle: number;
}

export const CHARS: Record<CharId, CharSpec> = {
  phaothu: {
    id: "phaothu",
    name: "Pháo Thủ",
    role: "Cân bằng",
    ultName: "Đại pháo",
    ultDesc: "Nổ to: bán kính ×1.8, sát thương ×1.6",
    maxHp: 1045,
    atk: 235,
    blastRadius: 54,
    craterRadius: 42,
    maxSpeed: 940,
    stamina: 120,
    windFactor: 1.0,
    passiveHeal: 0,
    baseDelay: 100,
    ultDelay: 45,
    minAngle: -20,
    maxAngle: 80,
  },
  muaten: {
    id: "muaten",
    name: "Cung Mưa",
    role: "Tầm xa, máu mỏng",
    ultName: "Mưa thiên thạch",
    ultDesc: "5 thiên thạch rơi thẳng từ trời quanh điểm chạm",
    maxHp: 960,
    atk: 251,
    blastRadius: 53,
    craterRadius: 36,
    maxSpeed: 1020,
    stamina: 130,
    windFactor: 0.95,
    passiveHeal: 0,
    baseDelay: 96,
    ultDelay: 42,
    minAngle: -20,
    maxAngle: 85,
  },
  thaythuoc: {
    id: "thaythuoc",
    name: "Thầy Lang",
    role: "Hỗ trợ, tự hồi máu",
    ultName: "Hồi xuân",
    ultDesc: "Hồi máu cho mình & đồng đội, vẫn bắn bình thường",
    maxHp: 970,
    atk: 206,
    blastRadius: 50,
    craterRadius: 36,
    maxSpeed: 930,
    stamina: 120,
    windFactor: 1.0,
    passiveHeal: 21,
    baseDelay: 102,
    ultDelay: 48,
    minAngle: -20,
    maxAngle: 80,
  },
  thomo: {
    id: "thomo",
    name: "Thợ Mỏ",
    role: "Trâu bò, phá đất",
    ultName: "Khoan đất",
    ultDesc: "Đạn xuyên đất một đoạn rồi nổ, phá hố cực lớn",
    maxHp: 1135,
    atk: 222,
    blastRadius: 54,
    craterRadius: 50,
    maxSpeed: 900,
    stamina: 85,
    windFactor: 1.0,
    passiveHeal: 0,
    baseDelay: 105,
    ultDelay: 45,
    minAngle: -25,
    maxAngle: 78,
  },
  ninja: {
    id: "ninja",
    name: "Ninja",
    role: "Cơ động, ít bị gió",
    ultName: "Phi tiêu bóng",
    ultDesc: "Đạn bay thẳng, bỏ qua trọng lực và gió",
    maxHp: 1010,
    atk: 239,
    blastRadius: 50,
    craterRadius: 34,
    maxSpeed: 980,
    stamina: 175,
    windFactor: 0.35,
    passiveHeal: 0,
    baseDelay: 95,
    ultDelay: 35,
    minAngle: -25,
    maxAngle: 85,
  },
  banggia: {
    id: "banggia",
    name: "Băng Cơ",
    role: "Khống chế lượt",
    ultName: "Đóng băng",
    ultDesc: "Địch trúng nổ bị cộng delay lớn (mất lượt)",
    maxHp: 995,
    atk: 220,
    blastRadius: 52,
    craterRadius: 36,
    maxSpeed: 940,
    stamina: 120,
    windFactor: 0.95,
    passiveHeal: 0,
    baseDelay: 101,
    ultDelay: 44,
    minAngle: -20,
    maxAngle: 82,
  },
};

export interface ItemSpec {
  id: ItemId;
  name: string;
  short: string;
  desc: string;
  cooldown: number;
  delay: number;
}

export const ITEMS: Record<ItemId, ItemSpec> = {
  triple: {
    id: "triple",
    name: "Ba tia",
    short: "3 tia",
    desc: "Bắn 3 viên tỏa ±5°, mỗi viên yếu hơn",
    cooldown: 3,
    delay: 35,
  },
  double: {
    id: "double",
    name: "Bắn 2 lần",
    short: "×2 phát",
    desc: "Bắn hai phát liên tiếp cùng góc và lực",
    cooldown: 3,
    delay: 45,
  },
  power: {
    id: "power",
    name: "+30% sát thương",
    short: "+30%",
    desc: "Tăng 30% sát thương cho lượt bắn này",
    cooldown: 2,
    delay: 20,
  },
  fly: {
    id: "fly",
    name: "Bay",
    short: "Bay",
    desc: "Dịch chuyển tới điểm đạn chạm đất, không gây sát thương",
    cooldown: 3,
    delay: 30,
  },
  heal: {
    id: "heal",
    name: "Hồi 300 máu",
    short: "+300 HP",
    desc: "Hồi ngay 300 máu, vẫn bắn bình thường",
    cooldown: 3,
    delay: 25,
  },
};

export interface MapSpec {
  id: MapId;
  name: string;
  desc: string;
  waterY: number | null;
  /** Candidate horizontal spawn positions (left to right). */
  spawns: number[];
}

export const MAPS: Record<MapId, MapSpec> = {
  rungtre: {
    id: "rungtre",
    name: "Rừng tre",
    desc: "Đồi thoải thoáng đãng, trời trong.",
    waterY: null,
    spawns: [220, 580, 1020, 1380],
  },
  samac: {
    id: "samac",
    name: "Sa mạc",
    desc: "Hai cao nguyên đối diện qua thung lũng giữa.",
    waterY: null,
    spawns: [200, 440, 1160, 1400],
  },
  nuituyet: {
    id: "nuituyet",
    name: "Núi tuyết",
    desc: "Đỉnh núi cao chắn giữa, cần góc bắn bổng.",
    waterY: null,
    spawns: [190, 460, 1140, 1410],
  },
  daohaitac: {
    id: "daohaitac",
    name: "Đảo hải tặc",
    desc: "Bốn hòn đảo nổi trên biển đêm — rơi xuống nước là thua!",
    waterY: 810,
    spawns: [220, 595, 1005, 1380],
  },
};

export interface Crater {
  x: number;
  y: number;
  r: number;
}

/** Deterministic terrain column top/bottom bounds in world coordinates. */
function columnBounds(mapId: MapId, wx: number): [number, number] | null {
  switch (mapId) {
    case "rungtre": {
      const y =
        565 +
        58 * Math.sin((wx / WORLD_W) * Math.PI * 2.5 - 0.6) +
        24 * Math.sin((wx / WORLD_W) * Math.PI * 6 + 0.8) +
        10 * Math.cos((wx / WORLD_W) * Math.PI * 11);
      return [y, WORLD_H];
    }
    case "samac": {
      // Two plateaus at left/right (~470) with a wide valley in the middle (~680)
      const norm = (wx - WORLD_W / 2) / 360;
      const valley = 215 * Math.exp(-norm * norm * 1.35);
      const dune = 18 * Math.sin((wx / WORLD_W) * Math.PI * 7 + 0.3) + 8 * Math.cos((wx / WORLD_W) * Math.PI * 15);
      return [475 + valley + dune, WORLD_H];
    }
    case "nuituyet": {
      // High peak in the center (~300), sloping down to ~620 on the flanks
      const norm = (wx - WORLD_W / 2) / 290;
      const peak = 325 * Math.exp(-norm * norm * 1.1);
      const ridge = 20 * Math.sin((wx / WORLD_W) * Math.PI * 8) + 10 * Math.cos((wx / WORLD_W) * Math.PI * 14);
      return [625 - peak + ridge, WORLD_H];
    }
    case "daohaitac": {
      // Four rocky floating islands over sea (waterY = 810)
      const islands = [
        { cx: 220, rx: 145, topY: 545, depth: 175 },
        { cx: 595, rx: 140, topY: 485, depth: 185 },
        { cx: 1005, rx: 140, topY: 495, depth: 180 },
        { cx: 1380, rx: 145, topY: 540, depth: 175 },
      ];
      for (const isl of islands) {
        const dx = (wx - isl.cx) / isl.rx;
        if (Math.abs(dx) <= 1) {
          const curve = Math.sqrt(Math.max(0, 1 - dx * dx));
          const top = isl.topY + 26 * (1 - curve) + 10 * Math.sin(wx * 0.045);
          const bottom = isl.topY + isl.depth * Math.pow(curve, 0.72) + 12 * Math.cos(wx * 0.06);
          if (bottom > top) return [top, Math.min(bottom, 800)];
        }
      }
      return null;
    }
  }
}

/** Build the deterministic 800×450 terrain bitmap for a map (1 = solid, 0 = air). */
export function buildTerrain(mapId: MapId): Uint8Array {
  const grid = new Uint8Array(GRID_W * GRID_H);
  for (let gx = 0; gx < GRID_W; gx++) {
    const wx = gx * CELL + CELL * 0.5;
    const bounds = columnBounds(mapId, wx);
    if (!bounds) continue;
    const y0 = Math.max(0, Math.floor(bounds[0] / CELL));
    const y1 = Math.min(GRID_H - 1, Math.floor(bounds[1] / CELL));
    for (let gy = y0; gy <= y1; gy++) {
      grid[gy * GRID_W + gx] = 1;
    }
  }
  return grid;
}

/** Carve a circular crater out of the terrain bitmap. */
export function carveCrater(grid: Uint8Array, cx: number, cy: number, radius: number): void {
  if (radius <= 0) return;
  const gx0 = Math.max(0, Math.floor((cx - radius) / CELL));
  const gx1 = Math.min(GRID_W - 1, Math.ceil((cx + radius) / CELL));
  const gy0 = Math.max(0, Math.floor((cy - radius) / CELL));
  const gy1 = Math.min(GRID_H - 1, Math.ceil((cy + radius) / CELL));
  const r2 = radius * radius;
  for (let gy = gy0; gy <= gy1; gy++) {
    const wy = gy * CELL + CELL * 0.5;
    const dy = wy - cy;
    const dy2 = dy * dy;
    const row = gy * GRID_W;
    for (let gx = gx0; gx <= gx1; gx++) {
      const wx = gx * CELL + CELL * 0.5;
      const dx = wx - cx;
      if (dx * dx + dy2 <= r2) grid[row + gx] = 0;
    }
  }
}

/** Reconstruct terrain from mapId + crater list (used by client and tests). */
export function buildTerrainWithCraters(mapId: MapId, craters: readonly Crater[]): Uint8Array {
  const grid = buildTerrain(mapId);
  for (const c of craters) carveCrater(grid, c.x, c.y, c.r);
  return grid;
}

/** Check if a world point is inside solid terrain. */
export function isSolid(grid: Uint8Array, wx: number, wy: number): boolean {
  const gx = Math.floor(wx / CELL);
  const gy = Math.floor(wy / CELL);
  if (gx < 0 || gx >= GRID_W || gy < 0 || gy >= GRID_H) return false;
  return grid[gy * GRID_W + gx] === 1;
}

/** Find the first solid ground y at column `wx` searching downward from `fromY`. */
export function surfaceY(grid: Uint8Array, wx: number, fromY = 0): number | null {
  const gx = Math.max(0, Math.min(GRID_W - 1, Math.floor(wx / CELL)));
  const startGy = Math.max(0, Math.floor(fromY / CELL));
  for (let gy = startGy; gy < GRID_H; gy++) {
    if (grid[gy * GRID_W + gx] === 1) return gy * CELL;
  }
  return null;
}

/** Fall straight down from `(wx, wy)` until hitting ground or dying in water/abyss. */
export function settlePosition(
  grid: Uint8Array,
  wx: number,
  wy: number,
  waterY: number | null,
): { y: number; dead: boolean } {
  const limitY = waterY ?? WORLD_H;
  if (wy >= limitY) return { y: limitY, dead: true };
  // If feet are already inside ground (rare), lift slightly up to MAX_CLIMB
  let y = wy;
  if (isSolid(grid, wx, y - 1)) {
    for (let lift = 1; lift <= MAX_CLIMB; lift++) {
      if (!isSolid(grid, wx, y - lift)) {
        return { y: y - lift + 1, dead: false };
      }
    }
  }
  const hit = surfaceY(grid, wx, Math.max(0, y));
  if (hit === null || hit >= limitY) {
    return { y: limitY, dead: true };
  }
  return { y: hit, dead: false };
}

/** Try to walk one step horizontally (dx units) climbing up to MAX_CLIMB or stepping down. */
export function walkStep(
  grid: Uint8Array,
  wx: number,
  wy: number,
  dx: number,
  waterY: number | null,
): { x: number; y: number; dead: boolean } | null {
  const nx = Math.max(CHAR_RADIUS, Math.min(WORLD_W - CHAR_RADIUS, wx + dx));
  if (Math.abs(nx - wx) < 0.01) return null;
  // Find surface near current wy: check upward up to MAX_CLIMB
  let groundY: number | null = null;
  if (isSolid(grid, nx, wy - 1)) {
    // Stepping up a slope
    for (let up = 1; up <= MAX_CLIMB; up++) {
      if (!isSolid(grid, nx, wy - up)) {
        groundY = wy - up + 1;
        break;
      }
    }
    if (groundY === null) return null; // Too steep to climb
  } else {
    // Stepping flat or downward (drop down to ground)
    const settled = settlePosition(grid, nx, wy, waterY);
    return { x: nx, y: settled.y, dead: settled.dead };
  }
  // Check headroom so we don't clip through an overhang
  if (isSolid(grid, nx, groundY - CHAR_CENTER_Y)) return null;
  const limitY = waterY ?? WORLD_H;
  if (groundY >= limitY) return { x: nx, y: limitY, dead: true };
  return { x: nx, y: groundY, dead: false };
}
