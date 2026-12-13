import {
  CHAR_CENTER_Y,
  CHAR_IDS,
  CHARS,
  type CharId,
  GRAVITY,
  isSolid,
  MAP_IDS,
  type MapId,
  WIND_ACCEL,
} from "./phao-maps.ts";
import { PhaoGame, type PhaoView } from "./phao.ts";
import type { Host } from "./types.ts";

export function hasLineOfSight(grid: Uint8Array, x0: number, y0: number, x1: number, y1: number): boolean {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(4, Math.ceil(dist / 8));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    if (y >= 0 && isSolid(grid, x, y)) return false;
  }
  return true;
}

/** Deterministic PRNG (Mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Analytic ballistic solver with human-like Gaussian-ish noise.
 * Solves for speed v given launch angle `deg`, displacement (dx, dy), gravity g, wind accel ax.
 */
export function solveBotShot(
  shooterX: number,
  shooterY: number,
  targetX: number,
  targetY: number,
  wind: number,
  charId: CharId,
  straightUlt: boolean,
  rng: () => number,
): { facing: -1 | 1; angle: number; power: number } {
  const spec = CHARS[charId];
  const dx = targetX - shooterX;
  const facing: -1 | 1 = dx >= 0 ? 1 : -1;
  const absDx = Math.max(20, Math.abs(dx));
  const dy = targetY - shooterY; // positive if target is lower

  // Noise helper: approximate normal(-1..1)
  const noise = () => (rng() + rng() + rng() - 1.5) / 1.5;

  if (straightUlt) {
    // Direct line of sight for Ninja's Phi tiêu bóng (no gravity, no wind)
    const rawDeg = (Math.atan2(-dy, absDx) * 180) / Math.PI;
    const angle = Math.max(spec.minAngle, Math.min(spec.maxAngle, rawDeg + noise() * 2.2));
    return { facing, angle: Math.round(angle), power: 90 };
  }

  // Pick a reasonable lob angle (higher for mountains / close-ish, moderate for far)
  let baseAngle = absDx < 350 ? 58 : absDx < 750 ? 50 : 45;
  if (dy < -120) baseAngle = Math.min(spec.maxAngle - 5, baseAngle + 12);
  baseAngle = Math.max(spec.minAngle + 5, Math.min(spec.maxAngle - 5, baseAngle));

  const ax = wind * WIND_ACCEL * spec.windFactor;
  const rad = (baseAngle * Math.PI) / 180;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);

  // Iterate a few times to solve:
  // x(t) = facing * v * cosA * t + 0.5 * ax * t^2 = dx
  // y(t) = -v * sinA * t + 0.5 * g * t^2 = dy
  // Approximate flight time t from no-wind first, then refine with wind.
  let power = 65;
  let bestErr = Infinity;
  let bestPower = 65;

  // Coarse + fine search over power 15..100 (fast, 18 evaluations)
  for (let p = 15; p <= 100; p += 5) {
    const v = (p / 100) * spec.maxSpeed;
    const err = evalTrajectoryError(v, facing, cosA, sinA, ax, dx, dy);
    if (err < bestErr) {
      bestErr = err;
      bestPower = p;
    }
  }
  for (let p = Math.max(10, bestPower - 5); p <= Math.min(100, bestPower + 5); p += 1) {
    const v = (p / 100) * spec.maxSpeed;
    const err = evalTrajectoryError(v, facing, cosA, sinA, ax, dx, dy);
    if (err < bestErr) {
      bestErr = err;
      bestPower = p;
    }
  }
  power = bestPower;

  // Add realistic aim jitter so matches have misses, partial hits, and skill expression
  const noisyAngle = Math.max(spec.minAngle, Math.min(spec.maxAngle, baseAngle + noise() * 2.6));
  const noisyPower = Math.max(10, Math.min(100, power + noise() * 5.0));

  return {
    facing,
    angle: Math.round(noisyAngle),
    power: Math.round(noisyPower),
  };
}

function evalTrajectoryError(
  v: number,
  facing: -1 | 1,
  cosA: number,
  sinA: number,
  ax: number,
  dx: number,
  dy: number,
): number {
  // Solve 0.5 * GRAVITY * t^2 - v * sinA * t - dy = 0 for positive t (descending branch)
  const a = 0.5 * GRAVITY;
  const b = -v * sinA;
  const c = -dy;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return 1e9;
  const t = (-b + Math.sqrt(disc)) / (2 * a);
  if (t <= 0.05) return 1e9;
  const xAtT = facing * v * cosA * t + 0.5 * ax * t * t;
  return Math.abs(xAtT - dx);
}

/** Run one fast synchronous headless 1v1 match between charA and charB on mapId. */
export function simulateMatch(
  charA: CharId,
  charB: CharId,
  mapId: MapId,
  seed: number,
): { winner: "A" | "B"; turns: number } {
  const rng = mulberry32(seed);
  const botRng = mulberry32(seed ^ 0x9e3779b9);

  let finished: { id: string; points: number }[] | null = null;
  const host: Host = {
    update() {},
    emit() {},
    say() {},
    online: () => true,
    isHost: (id) => id === "p0",
    finish: (r) => {
      finished = r;
    },
    rng,
  };

  const game = new PhaoGame(
    [
      { id: "p0", name: "BotA" },
      { id: "p1", name: "BotB" },
    ],
    host,
  );

  // Setup phase
  game.act("p0", { k: "map", map: mapId });
  game.act("p0", { k: "char", charId: charA });
  game.act("p1", { k: "char", charId: charB });
  game.act("p0", { k: "begin" });

  let safety = 0;
  while (!finished && safety < 200) {
    safety++;
    const v = game.view("p0") as PhaoView;
    if (v.phase === "over") break;
    if (v.phase === "anim") {
      // Advance internal timer directly by invoking private nextTurn via fake?
      // Better: we run without real waiting by using a tiny helper or vi.useFakeTimers in tests.
      break;
    }

    const me = v.players.find((p) => p.id === v.turn)!;
    const foe = v.players.find((p) => p.id !== v.turn && p.alive);
    if (!foe) break;

    // Bot movement: occasionally reposition slightly
    if (me.stamina >= 20 && botRng() < 0.45) {
      const dir: -1 | 1 = botRng() < 0.5 ? -1 : 1;
      try {
        game.act(me.id, { k: "move", dir, steps: 16 });
      } catch {
        // ignore
      }
    }

    // Re-read position after move
    const v2 = game.view("p0") as PhaoView;
    if (v2.phase !== "turn" || v2.turn !== me.id) break;
    const me2 = v2.players.find((p) => p.id === me.id)!;

    // Bot ultimate usage
    let straightUlt = false;
    if (me2.rage >= 100) {
      if (me2.charId === "thaythuoc") {
        if (me2.hp <= me2.maxHp * 0.78) {
          game.act(me2.id, { k: "ult" });
        }
      } else {
        game.act(me2.id, { k: "ult" });
        if (me2.charId === "ninja") straightUlt = true;
      }
    }

    // Bot item usage (at most 1 per turn)
    if (me2.hp <= me2.maxHp * 0.58 && me2.cooldowns.heal === 0) {
      game.act(me2.id, { k: "item", item: "heal" });
    } else if (!straightUlt && me2.cooldowns.power === 0 && botRng() < 0.55) {
      game.act(me2.id, { k: "item", item: "power" });
    } else if (!straightUlt && me2.cooldowns.triple === 0 && botRng() < 0.4) {
      game.act(me2.id, { k: "item", item: "triple" });
    } else if (!straightUlt && me2.cooldowns.double === 0 && botRng() < 0.35) {
      game.act(me2.id, { k: "item", item: "double" });
    }

    const shot = solveBotShot(
      me2.x,
      me2.y - CHAR_CENTER_Y,
      foe.x,
      foe.y - CHAR_CENTER_Y,
      v2.wind,
      me2.charId!,
      straightUlt,
      botRng,
    );
    game.act(me2.id, { k: "fire", angle: shot.angle, power: shot.power, facing: shot.facing });
  }

  game.dispose();
  const res = finished as { id: string; points: number }[] | null;
  const winId = res ? res[0].id : "p0";
  return { winner: winId === "p0" ? "A" : "B", turns: safety };
}

export interface BalanceReport {
  gamesPerPair: number;
  /** winRate[a][b] = fraction of games a won against b (0..1). */
  matrix: Record<CharId, Record<CharId, number>>;
  overall: Record<CharId, number>;
  minPairRate: number;
  maxPairRate: number;
  worstPair: [CharId, CharId, number];
}

/**
 * Run a round-robin simulation across all 6 characters.
 * Pass `advanceTimers` (e.g. `() => vi.advanceTimersByTime(5000)` or a synchronous hook)
 * or use `runRoundRobin` which uses a synchronous instant-timer subclass.
 */
export function runRoundRobin(gamesPerPair = 40, baseSeed = 1337): BalanceReport {
  const matrix = {} as Record<CharId, Record<CharId, number>>;
  const totalWins = {} as Record<CharId, number>;
  const totalGames = {} as Record<CharId, number>;

  for (const a of CHAR_IDS) {
    matrix[a] = {} as Record<CharId, number>;
    totalWins[a] = 0;
    totalGames[a] = 0;
    for (const b of CHAR_IDS) matrix[a][b] = 0.5;
  }

  let seed = baseSeed;
  let minPairRate = 1;
  let maxPairRate = 0;
  let worstPair: [CharId, CharId, number] = [CHAR_IDS[0], CHAR_IDS[1], 0.5];

  for (let i = 0; i < CHAR_IDS.length; i++) {
    for (let j = i + 1; j < CHAR_IDS.length; j++) {
      const a = CHAR_IDS[i];
      const b = CHAR_IDS[j];
      let winsA = 0;
      for (let g = 0; g < gamesPerPair; g++) {
        const mapId = MAP_IDS[g % MAP_IDS.length];
        // Swap sides half the time for symmetry
        const swap = g % 2 === 1;
        const res = simulateMatchSync(swap ? b : a, swap ? a : b, mapId, seed++);
        const aWon = swap ? res.winner === "B" : res.winner === "A";
        if (aWon) winsA++;
      }
      const rateA = winsA / gamesPerPair;
      const rateB = 1 - rateA;
      matrix[a][b] = rateA;
      matrix[b][a] = rateB;
      totalWins[a] += winsA;
      totalWins[b] += gamesPerPair - winsA;
      totalGames[a] += gamesPerPair;
      totalGames[b] += gamesPerPair;

      if (rateA < minPairRate) minPairRate = rateA;
      if (rateB < minPairRate) minPairRate = rateB;
      if (rateA > maxPairRate) maxPairRate = rateA;
      if (rateB > maxPairRate) maxPairRate = rateB;
      if (Math.abs(rateA - 0.5) > Math.abs(worstPair[2] - 0.5)) {
        worstPair = [a, b, rateA];
      }
    }
  }

  const overall = {} as Record<CharId, number>;
  for (const a of CHAR_IDS) {
    overall[a] = totalGames[a] ? totalWins[a] / totalGames[a] : 0.5;
  }

  return { gamesPerPair, matrix, overall, minPairRate, maxPairRate, worstPair };
}

/**
 * Synchronous match runner: monkey-patches the game's internal anim timer callback
 * by stepping `advanceAnim()` via a tiny wrapper so simulations run at full CPU speed.
 */
export function simulateMatchSync(
  charA: CharId,
  charB: CharId,
  mapId: MapId,
  seed: number,
): { winner: "A" | "B"; turns: number } {
  const rng = mulberry32(seed);
  const botRng = mulberry32(seed ^ 0x9e3779b9);

  let finished: { id: string; points: number }[] | null = null;
  const host: Host = {
    update() {},
    emit() {},
    say() {},
    online: () => true,
    isHost: (id) => id === "p0",
    finish: (r) => {
      finished = r;
    },
    rng,
  };

  const game = new PhaoGame(
    [
      { id: "p0", name: "BotA" },
      { id: "p1", name: "BotB" },
    ],
    host,
  );

  game.act("p0", { k: "map", map: mapId });
  game.act("p0", { k: "char", charId: charA });
  game.act("p1", { k: "char", charId: charB });
  game.act("p0", { k: "begin" });

  let turns = 0;
  while (!finished && turns < 60) {
    const v = game.view("p0") as PhaoView;
    if (v.phase === "over") break;
    if (v.phase === "anim") {
      (game as any).nextTurn();
      continue;
    }

    turns++;
    const me = v.players.find((p) => p.id === v.turn)!;
    const foe = v.players.find((p) => p.id !== v.turn && p.alive);
    if (!foe) break;

    if (me.stamina >= 20 && botRng() < 0.4) {
      const dir: -1 | 1 = botRng() < 0.5 ? -1 : 1;
      try {
        game.act(me.id, { k: "move", dir, steps: 16 });
      } catch {
        // ignore
      }
    }

    const v2 = game.view("p0") as PhaoView;
    if (v2.phase !== "turn" || v2.turn !== me.id) continue;
    const me2 = v2.players.find((p) => p.id === me.id)!;

    let straightUlt = false;
    if (me2.rage >= 100) {
      if (me2.charId === "thaythuoc") {
        if (me2.hp <= me2.maxHp * 0.8) game.act(me2.id, { k: "ult" });
      } else if (me2.charId === "ninja") {
        // Only fire straight shuriken when line of sight is not blocked by terrain
        const grid: Uint8Array = (game as any).grid;
        if (hasLineOfSight(grid, me2.x, me2.y - CHAR_CENTER_Y - 4, foe.x, foe.y - CHAR_CENTER_Y)) {
          game.act(me2.id, { k: "ult" });
          straightUlt = true;
        }
      } else {
        game.act(me2.id, { k: "ult" });
      }
    }

    if (me2.hp <= me2.maxHp * 0.58 && me2.cooldowns.heal === 0) {
      game.act(me2.id, { k: "item", item: "heal" });
    } else if (!straightUlt && me2.cooldowns.power === 0 && botRng() < 0.55) {
      game.act(me2.id, { k: "item", item: "power" });
    } else if (!straightUlt && me2.cooldowns.triple === 0 && botRng() < 0.4) {
      game.act(me2.id, { k: "item", item: "triple" });
    } else if (!straightUlt && me2.cooldowns.double === 0 && botRng() < 0.35) {
      game.act(me2.id, { k: "item", item: "double" });
    }

    const shot = solveBotShot(
      me2.x,
      me2.y - CHAR_CENTER_Y,
      foe.x,
      foe.y - CHAR_CENTER_Y,
      v2.wind,
      me2.charId!,
      straightUlt,
      botRng,
    );
    game.act(me2.id, { k: "fire", angle: shot.angle, power: shot.power, facing: shot.facing });
  }

  game.dispose();
  const res = finished as { id: string; points: number }[] | null;
  const winId = res ? res[0].id : "p0";
  return { winner: winId === "p0" ? "A" : "B", turns };
}
