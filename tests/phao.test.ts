import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import {
  buildTerrain,
  buildTerrainWithCraters,
  carveCrater,
  CHAR_CENTER_Y,
  CHAR_IDS,
  CHARS,
  type CharId,
  isSolid,
  MAP_IDS,
  MAPS,
  type MapId,
  settlePosition,
  surfaceY,
} from "../server/games/phao-maps.ts";
import {
  calcBlastDamage,
  createPhao,
  FREEZE_DELAY,
  HEAL_ITEM_AMOUNT,
  MAX_TURNS,
  PHAO_TURN_MS,
  type PhaoView,
  SETUP_MS,
  THAYTHUOC_ULT_HEAL,
} from "../server/games/phao.ts";
import { mulberry32, runRoundRobin, solveBotShot } from "../server/games/phao-sim.ts";
import { AWAY_MS, type Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function makeGame(
  n: number,
  opts: { seed?: number; map?: MapId; mode?: "solo" | "duo"; chars?: CharId[]; autoBegin?: boolean } = {},
) {
  const rng = mulberry32(opts.seed ?? 42);
  const said: string[] = [];
  let finished: { id: string; points: number; note?: string }[] | null = null;
  const away = new Set<string>();
  const ids = [...Array(n)].map((_, i) => `p${i}`);
  const host: Host = {
    update() {},
    emit() {},
    say: (t) => void said.push(t),
    online: (id) => !away.has(id),
    isHost: (id) => id === ids[0],
    finish: (r) => void (finished = r),
    rng,
  };
  const game = createPhao(
    ids.map((id) => ({ id, name: id.toUpperCase() })),
    host,
  );
  const view = () => game.view(ids[0]) as PhaoView;

  if (opts.autoBegin !== false) {
    if (opts.mode) game.act(ids[0], { k: "mode", mode: opts.mode });
    if (opts.map) game.act(ids[0], { k: "map", map: opts.map });
    for (let i = 0; i < n; i++) {
      game.act(ids[i], { k: "char", charId: opts.chars?.[i] ?? CHAR_IDS[i % CHAR_IDS.length] });
    }
    game.act(ids[0], { k: "begin" });
  }

  return { game, ids, view, said, away, result: () => finished };
}

describe("Bắn pháo — địa hình & vật lý", () => {
  it("builds all 4 maps deterministically, carves craters, and kills on water/abyss", () => {
    for (const mid of MAP_IDS) {
      const g1 = buildTerrain(mid);
      const g2 = buildTerrain(mid);
      expect(g1).toEqual(g2);
      for (const sx of MAPS[mid].spawns) {
        const sy = surfaceY(g1, sx, 0);
        expect(sy).not.toBeNull();
        expect(sy!).toBeGreaterThan(100);
        expect(sy!).toBeLessThan(800);
      }
    }

    // Carve crater and verify reconstruction matches
    const grid = buildTerrain("rungtre");
    const sx = 500;
    const sy = surfaceY(grid, sx, 0)!;
    expect(isSolid(grid, sx, sy + 10)).toBe(true);
    carveCrater(grid, sx, sy + 10, 40);
    expect(isSolid(grid, sx, sy + 10)).toBe(false);

    const rebuilt = buildTerrainWithCraters("rungtre", [{ x: sx, y: sy + 10, r: 40 }]);
    expect(rebuilt).toEqual(grid);

    // Falling into water gap on daohaitac kills player
    const sea = buildTerrain("daohaitac");
    const settled = settlePosition(sea, 410, 400, MAPS.daohaitac.waterY);
    expect(settled.dead).toBe(true);
    expect(settled.y).toBe(MAPS.daohaitac.waterY);
  });

  it("is 100% deterministic for identical seed and inputs", () => {
    const g1 = makeGame(2, { seed: 999, map: "rungtre", chars: ["phaothu", "muaten"] });
    const g2 = makeGame(2, { seed: 999, map: "rungtre", chars: ["phaothu", "muaten"] });

    expect(g1.view().turn).toBe(g2.view().turn);
    expect(g1.view().wind).toBe(g2.view().wind);

    const shooter = g1.view().turn;
    g1.game.act(shooter, { k: "fire", angle: 45, power: 68 });
    g2.game.act(shooter, { k: "fire", angle: 45, power: 68 });

    expect(g1.view().shot).toEqual(g2.view().shot);
    expect(g1.view().craters).toEqual(g2.view().craters);
    expect(g1.view().players).toEqual(g2.view().players);

    g1.game.dispose();
    g2.game.dispose();
  });

  it("reduces blast damage with distance and halves self/friendly fire", () => {
    const center = calcBlastDamage(200, 60, 500, 500 - CHAR_CENTER_Y, 500, 500, false);
    const mid = calcBlastDamage(200, 60, 535, 500 - CHAR_CENTER_Y, 500, 500, false);
    const far = calcBlastDamage(200, 60, 620, 500 - CHAR_CENTER_Y, 500, 500, false);
    const self = calcBlastDamage(200, 60, 500, 500 - CHAR_CENTER_Y, 500, 500, true);

    expect(center).toBe(200);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(center);
    expect(far).toBe(0);
    expect(self).toBe(100);
  });
});

describe("Bắn pháo — pha setup, lượt delay, hết giờ & chống gian lận", () => {
  it("enforces setup rules and auto-starts after 45s timeout", () => {
    const g = makeGame(4, { autoBegin: false, seed: 7 });
    expect(g.view().phase).toBe("setup");

    // Non-host cannot change mode/map/begin
    expect(() => g.game.act("p1", { k: "mode", mode: "duo" })).toThrow();
    expect(() => g.game.act("p1", { k: "map", map: "samac" })).toThrow();
    expect(() => g.game.act("p1", { k: "begin" })).toThrow();

    // Host switches to duo & samac
    g.game.act("p0", { k: "mode", mode: "duo" });
    g.game.act("p0", { k: "map", map: "samac" });
    expect(() => g.game.act("p0", { k: "begin" })).toThrow("Chờ mọi người chọn xong nhân vật.");

    // Unbalance teams: put 3 in A -> timeout should auto-balance and assign random chars
    g.game.act("p1", { k: "team", team: "A" });
    vi.advanceTimersByTime(SETUP_MS + 100);

    const v = g.view();
    expect(v.phase).toBe("turn");
    expect(v.mapId).toBe("samac");
    expect(v.players.every((p) => p.charId !== null)).toBe(true);
    expect(v.players.filter((p) => p.team === "A")).toHaveLength(2);
    expect(v.players.filter((p) => p.team === "B")).toHaveLength(2);
    g.game.dispose();
  });

  it("rejects duo mode with != 4 players and validates inputs / wrong turn", () => {
    const g = makeGame(2, { autoBegin: false });
    expect(() => g.game.act("p0", { k: "mode", mode: "duo" })).toThrow("4 người");
    g.game.act("p0", { k: "char", charId: "phaothu" });
    g.game.act("p1", { k: "char", charId: "ninja" });
    g.game.act("p0", { k: "begin" });

    const cur = g.view().turn;
    const other = cur === "p0" ? "p1" : "p0";
    expect(() => g.game.act(other, { k: "fire", angle: 45, power: 50 })).toThrow("Chưa tới lượt");
    expect(() => g.game.act(cur, { k: "fire", angle: 120, power: 50 })).toThrow();
    expect(() => g.game.act(cur, { k: "fire", angle: 45, power: 150 })).toThrow();
    expect(() => g.game.act(cur, { k: "fire", angle: 45, power: 1 })).toThrow();
    expect(() => g.game.act(cur, { k: "item", item: "bogus" })).toThrow();
    expect(() => g.game.act(cur, { k: "move", dir: 0 })).toThrow();
    g.game.dispose();
  });

  it("orders turns by lowest delay and skips after TURN_MS or AWAY_MS", () => {
    const g = makeGame(2, { seed: 11, map: "rungtre", chars: ["ninja", "thomo"] });
    const first = g.view().turn;
    // Use heavy item + fire -> big delay
    g.game.act(first, { k: "item", item: "double" });
    g.game.act(first, { k: "fire", angle: 45, power: 30 });
    vi.advanceTimersByTime(5000);

    const second = g.view().turn;
    expect(second).not.toBe(first);
    const dFirst = g.view().players.find((p) => p.id === first)!.delay;
    const dSecond = g.view().players.find((p) => p.id === second)!.delay;
    expect(dFirst).toBeGreaterThan(dSecond);

    // Timeout skips turn after PHAO_TURN_MS
    vi.advanceTimersByTime(PHAO_TURN_MS + 100);
    expect(g.view().players.find((p) => p.id === second)!.delay).toBeGreaterThan(0);

    // Offline player skips after AWAY_MS
    const cur = g.view().turn;
    const beforeTurns = g.view().turnCount;
    g.away.add(cur);
    g.game.presence?.();
    vi.advanceTimersByTime(AWAY_MS + 100);
    expect(g.view().turnCount).toBe(beforeTurns + 1);
    g.game.dispose();
  });
});

describe("Bắn pháo — vật phẩm & 6 chiêu đặc biệt", () => {
  it("supports all 5 items, cooldowns, and max 1 item per turn", () => {
    const g = makeGame(2, { seed: 5, map: "rungtre", chars: ["phaothu", "phaothu"] });
    const p = () => g.view().turn;

    // 1. Triple shot -> 3 projectile paths
    const s1 = p();
    g.game.act(s1, { k: "item", item: "triple" });
    expect(() => g.game.act(s1, { k: "item", item: "power" })).toThrow("1 vật phẩm");
    g.game.act(s1, { k: "fire", angle: 45, power: 40 });
    expect(g.view().shot!.paths).toHaveLength(3);
    vi.advanceTimersByTime(5000);

    // 2. Double shot -> 2 sequential paths
    const s2 = p();
    g.game.act(s2, { k: "item", item: "double" });
    g.game.act(s2, { k: "fire", angle: 45, power: 40 });
    expect(g.view().shot!.paths).toHaveLength(2);
    expect(g.view().shot!.paths[1].startMs).toBeGreaterThan(0);
    vi.advanceTimersByTime(5000);

    // 3. Fly item -> teleports shooter, 0 craters added, 0 damage
    const s3 = p();
    const cratersBefore = g.view().craters.length;
    const oldX = g.view().players.find((pl) => pl.id === s3)!.x;
    g.game.act(s3, { k: "item", item: "fly" });
    g.game.act(s3, { k: "fire", angle: 50, power: 35 });
    expect(g.view().shot!.teleport).toBeDefined();
    expect(g.view().craters.length).toBe(cratersBefore);
    expect(g.view().shot!.damages).toHaveLength(0);
    expect(g.view().players.find((pl) => pl.id === s3)!.x).not.toBe(oldX);
    vi.advanceTimersByTime(5000);

    // 4. Heal item -> restores up to 300 HP immediately
    const s4 = p();
    (g.game as any).players.find((pl: any) => pl.id === s4).hp = 500;
    g.game.act(s4, { k: "item", item: "heal" });
    expect(g.view().players.find((pl) => pl.id === s4)!.hp).toBe(500 + HEAL_ITEM_AMOUNT);
    // Cooldown prevents immediate reuse on next turn
    g.game.act(s4, { k: "pass" });
    vi.advanceTimersByTime(5000);
    // Advance until s4's turn again
    while (g.view().turn !== s4) {
      g.game.act(g.view().turn, { k: "pass" });
    }
    expect(() => g.game.act(s4, { k: "item", item: "heal" })).toThrow("hồi");

    // 5. Power item -> +30% damage
    g.game.act(s4, { k: "item", item: "power" });
    expect(g.view().activeItem).toBe("power");
    g.game.dispose();
  });

  it("verifies all 6 character ultimates", () => {
    // 1. Pháo Thủ: Đại pháo (big blast & crater)
    {
      const g = makeGame(2, { seed: 1, map: "rungtre", chars: ["phaothu", "phaothu"] });
      const s = g.view().turn;
      (g.game as any).players.find((pl: any) => pl.id === s).rage = 100;
      g.game.act(s, { k: "ult" });
      g.game.act(s, { k: "fire", angle: 45, power: 40 });
      const hit = g.view().shot!.paths[0].hit!;
      expect(hit.blastR).toBe(Math.round(CHARS.phaothu.blastRadius * 1.8));
      expect(g.view().players.find((pl) => pl.id === s)!.rage).toBe(0);
      g.game.dispose();
    }

    // 2. Cung Mưa: Mưa thiên thạch (1 main + 5 vertical meteors = 6 paths)
    {
      const g = makeGame(2, { seed: 2, map: "rungtre", chars: ["muaten", "muaten"] });
      const s = g.view().turn;
      (g.game as any).players.find((pl: any) => pl.id === s).rage = 100;
      g.game.act(s, { k: "ult" });
      g.game.act(s, { k: "fire", angle: 45, power: 45 });
      const meteors = g.view().shot!.paths.filter((pt) => pt.kind === "meteor");
      expect(meteors).toHaveLength(5);
      g.game.dispose();
    }

    // 3. Thầy Lang: Hồi xuân (heals self & teammate in duo, still fires)
    {
      const g = makeGame(4, {
        seed: 3,
        map: "rungtre",
        mode: "duo",
        chars: ["thaythuoc", "phaothu", "thaythuoc", "phaothu"],
      });
      const s = g.view().turn;
      const shooter = (g.game as any).players.find((pl: any) => pl.id === s);
      shooter.charId = "thaythuoc";
      shooter.rage = 100;
      shooter.hp = 500;
      const mate = (g.game as any).players.find((pl: any) => pl.id !== s && pl.team === shooter.team);
      mate.hp = 400;
      g.game.act(s, { k: "ult" });
      expect(shooter.hp).toBe(500 + THAYTHUOC_ULT_HEAL);
      expect(mate.hp).toBe(400 + THAYTHUOC_ULT_HEAL);
      expect(g.view().phase).toBe("turn"); // Can still fire normally!
      g.game.act(s, { k: "fire", angle: 45, power: 40 });
      expect(g.view().phase).toBe("anim");
      g.game.dispose();
    }

    // 4. Thợ Mỏ: Khoan đất (drills into terrain & huge crater)
    {
      const g = makeGame(2, { seed: 4, map: "rungtre", chars: ["thomo", "thomo"] });
      const s = g.view().turn;
      (g.game as any).players.find((pl: any) => pl.id === s).rage = 100;
      g.game.act(s, { k: "ult" });
      g.game.act(s, { k: "fire", angle: 25, power: 35 });
      const path = g.view().shot!.paths[0];
      expect(path.kind).toBe("drill");
      expect(path.hit!.craterR).toBe(Math.round(CHARS.thomo.craterRadius * 1.85));
      g.game.dispose();
    }

    // 5. Ninja: Phi tiêu bóng (flies straight with 0 gravity/wind)
    {
      const g = makeGame(2, { seed: 5, map: "rungtre", chars: ["ninja", "ninja"] });
      const s = g.view().turn;
      (g.game as any).players.find((pl: any) => pl.id === s).rage = 100;
      g.game.act(s, { k: "ult" });
      g.game.act(s, { k: "fire", angle: 0, power: 80 });
      const pts = g.view().shot!.paths[0].pts;
      expect(pts.length).toBeGreaterThan(2);
      // Every point has identical Y (no gravity drop!)
      for (const [, y] of pts) {
        expect(Math.abs(y - pts[0][1])).toBeLessThan(0.2);
      }
      g.game.dispose();
    }

    // 6. Băng Cơ: Đóng băng (adds FREEZE_DELAY & frozen=true to hit enemy)
    {
      const g = makeGame(2, { seed: 6, map: "rungtre", chars: ["banggia", "phaothu"] });
      const s = g.view().turn;
      const shooter = (g.game as any).players.find((pl: any) => pl.id === s);
      const enemy = (g.game as any).players.find((pl: any) => pl.id !== s);
      shooter.charId = "banggia";
      shooter.rage = 100;
      // Place enemy right in front of shooter so blast hits reliably
      enemy.x = shooter.x + shooter.facing * 90;
      enemy.y = surfaceY((g.game as any).grid, enemy.x, 0)!;
      const delayBefore = enemy.delay;
      g.game.act(s, { k: "ult" });
      g.game.act(s, { k: "fire", angle: 15, power: 25 });
      expect(enemy.frozen).toBe(true);
      expect(enemy.delay).toBe(delayBefore + FREEZE_DELAY);
      g.game.dispose();
    }
  });
});

describe("Bắn pháo — điều kiện thắng đơn, đôi, 40 lượt & Lobby", () => {
  it("ranks solo and duo victories correctly and ends after 40 turns by HP", () => {
    // 40-turn limit in duo mode
    const g = makeGame(4, { seed: 10, map: "rungtre", mode: "duo" });
    (g.game as any).players.find((p: any) => p.team === "B").hp = 200;
    for (let t = 0; t < MAX_TURNS; t++) {
      if (g.view().phase === "over") break;
      g.game.act(g.view().turn, { k: "pass" });
    }
    expect(g.view().phase).toBe("over");
    const res = g.result()!;
    expect(res).toHaveLength(4);
    // Team A had higher total HP -> both Team A players get 2 points, Team B gets 0
    const teamAIds = new Set(g.view().players.filter((p) => p.team === "A").map((p) => p.id));
    for (const r of res) {
      expect(r.points).toBe(teamAIds.has(r.id) ? 2 : 0);
    }
    g.game.dispose();
  });

  it("plays a full bot match end-to-end through Lobby", () => {
    const lobby = new Lobby();
    const clients = ["An", "Bình"].map((name, i) => {
      let room: RoomInfo | null = null;
      let view: PhaoView | null = null;
      const session = lobby.connect(
        {
          send(m: S2C) {
            if (m.t === "room") room = m.room;
            if (m.t === "state" && m.game === "phao") view = m.view;
          },
          close() {},
        },
        `10.0.0.${i + 1}`,
      );
      return {
        name,
        token: `token-player-${i}-0000`,
        send: (m: C2S) => session.message(m),
        room: () => room!,
        view: () => view!,
      };
    });

    clients[0].send({ t: "create", name: clients[0].name, token: clients[0].token });
    const code = clients[0].room().code;
    clients[1].send({ t: "join", name: clients[1].name, token: clients[1].token, code });
    clients[0].send({ t: "pick", game: "phao" });
    clients[0].send({ t: "start" });

    expect(clients[0].view().phase).toBe("setup");
    clients[0].send({ t: "act", a: { k: "map", map: "rungtre" } });
    clients[0].send({ t: "act", a: { k: "char", charId: "phaothu" } });
    clients[1].send({ t: "act", a: { k: "char", charId: "muaten" } });
    clients[0].send({ t: "act", a: { k: "begin" } });

    const botRng = mulberry32(888);
    let steps = 0;
    while (clients[0].room().playing && steps < 60) {
      steps++;
      const v = clients[0].view();
      if (v.phase === "anim") {
        vi.advanceTimersByTime(5000);
        continue;
      }
      if (v.phase !== "turn") break;
      const actingIdx = clients.findIndex((c) => c.room().you === v.turn);
      const me = v.players.find((p) => p.id === v.turn)!;
      const foe = v.players.find((p) => p.id !== v.turn && p.alive)!;
      const shot = solveBotShot(me.x, me.y - CHAR_CENTER_Y, foe.x, foe.y - CHAR_CENTER_Y, v.wind, me.charId!, false, botRng);
      clients[actingIdx].send({ t: "act", a: { k: "fire", angle: shot.angle, power: shot.power, facing: shot.facing } });
      vi.advanceTimersByTime(5000);
    }

    expect(clients[0].room().playing).toBe(false);
    expect(clients[0].view().phase).toBe("over");
    expect(clients[0].view().result).toHaveLength(2);
    expect(clients[0].view().result![0].points).toBe(1);
    expect(clients[0].view().result![1].points).toBe(0);
  });

  it("passes a fast mini round-robin balance check across all 6 characters", () => {
    vi.useRealTimers();
    const report = runRoundRobin(6, 2026);
    for (const c of CHAR_IDS) {
      expect(report.overall[c]).toBeGreaterThan(0.2);
      expect(report.overall[c]).toBeLessThan(0.8);
    }
  });
});

describe("Bắn pháo — người máy", () => {
  it("lets only the host add/remove bots in setup, caps seats and names bots by level", () => {
    const g = makeGame(2, { autoBegin: false });
    expect(() => g.game.act("p1", { k: "addBot", level: "hard" })).toThrow();
    expect(() => g.game.act("p0", { k: "addBot", level: "boss" })).toThrow();
    g.game.act("p0", { k: "addBot", level: "hard" });
    g.game.act("p0", { k: "addBot", level: "hard" });
    expect(() => g.game.act("p0", { k: "addBot", level: "easy" })).toThrow(/4 ghế/);
    const bots = g.view().players.filter((p) => p.bot);
    expect(bots.map((b) => b.name)).toEqual(["Máy (khó)", "Máy (khó) 2"]);
    expect(bots.every((b) => b.bot === "hard" && b.charId && b.id.startsWith("bot:"))).toBe(true);

    g.game.act("p0", { k: "mode", mode: "duo" });
    g.game.act("p0", { k: "removeBot", id: bots[1].id });
    expect(g.view().mode).toBe("solo");
    expect(g.view().players).toHaveLength(3);
    expect(() => g.game.act("p1", { k: "removeBot", id: bots[0].id })).toThrow();
    expect(() => g.game.act("p0", { k: "removeBot", id: "p1" })).toThrow();
  });

  it("moves bots between teams when a person switches side, without chat spam", () => {
    const g = makeGame(2, { autoBegin: false });
    g.game.act("p0", { k: "addBot", level: "easy" });
    g.game.act("p0", { k: "addBot", level: "normal" });
    g.game.act("p0", { k: "removeBot", id: g.view().players[3].id });
    g.game.act("p0", { k: "addBot", level: "normal" });
    expect(g.said).toEqual([]);
    g.game.act("p0", { k: "mode", mode: "duo" });
    const teams = () => Object.fromEntries(g.view().players.map((p) => [p.id, p.team]));
    expect(teams()).toMatchObject({ p0: "A", p1: "B" });
    g.game.act("p1", { k: "team", team: "A" });
    const t = teams();
    expect(t.p0).toBe("A");
    expect(t.p1).toBe("A");
    expect(Object.values(t).filter((x) => x === "A")).toHaveLength(2);
    expect(Object.values(t).filter((x) => x === "B")).toHaveLength(2);
  });

  it("needs 2 players to begin; alone the setup timeout brings in a bot", () => {
    const g = makeGame(1, { autoBegin: false });
    g.game.act("p0", { k: "char", charId: "phaothu" });
    expect(() => g.game.act("p0", { k: "begin" })).toThrow(/thêm máy/);
    vi.advanceTimersByTime(SETUP_MS + 10);
    expect(g.view().phase).not.toBe("setup");
    expect(g.view().players.filter((p) => p.bot)).toHaveLength(1);
  });

  it("bots fire on their own after 1–2 s and play a solo match to the end", () => {
    const g = makeGame(1, { autoBegin: false, seed: 7 });
    g.game.act("p0", { k: "map", map: "rungtre" });
    g.game.act("p0", { k: "char", charId: "phaothu" });
    g.game.act("p0", { k: "addBot", level: "hard" });
    g.game.act("p0", { k: "addBot", level: "easy" });
    g.game.act("p0", { k: "begin" });

    let botShots = 0;
    let lastSeq = 0;
    for (let i = 0; i < 5000 && g.view().phase !== "over"; i++) {
      const v = g.view();
      if (v.phase === "turn" && v.turn === "p0") {
        g.game.act("p0", { k: "pass" });
        continue;
      }
      if (v.phase === "turn") {
        // The loop steps 50 ms at a time, so the bot turn began at most 50 ms ago.
        vi.advanceTimersByTime(900);
        expect(g.view().turn).toBe(v.turn);
        expect(g.view().phase).toBe("turn");
        vi.advanceTimersByTime(1100);
        const after = g.view();
        expect(after.phase === "anim" || after.phase === "over" || after.turn !== v.turn).toBe(true);
        if (after.shot && after.shot.seq !== lastSeq) {
          lastSeq = after.shot.seq;
          expect(after.shot.shooterId).toBe(v.turn);
          botShots++;
        }
        continue;
      }
      vi.advanceTimersByTime(50);
    }
    expect(g.view().phase).toBe("over");
    expect(botShots).toBeGreaterThan(3);
    expect(g.result()).toHaveLength(3);
  });

  it("hard bots hit far more often than easy ones", () => {
    const hitRate = (level: "easy" | "hard") => {
      let hits = 0;
      let shots = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const g = makeGame(1, { autoBegin: false, seed });
        g.game.act("p0", { k: "map", map: "rungtre" });
        g.game.act("p0", { k: "char", charId: "phaothu" });
        g.game.act("p0", { k: "addBot", level });
        g.game.act("p0", { k: "begin" });
        for (let i = 0; i < 40 && g.view().phase !== "over"; i++) {
          const v = g.view();
          if (v.phase === "turn" && v.turn === "p0") g.game.act("p0", { k: "pass" });
          else if (v.phase === "turn") {
            vi.advanceTimersByTime(2000);
            const s = g.view().shot;
            if (s && s.shooterId !== "p0") {
              shots++;
              if (s.damages.some((d) => d.targetId === "p0")) hits++;
            }
          } else vi.advanceTimersByTime(5000);
        }
      }
      return hits / Math.max(1, shots);
    };
    expect(hitRate("hard")).toBeGreaterThan(hitRate("easy") + 0.15);
  });

  it("through Lobby: one person can start, bots stay out of the room list and come back next round", () => {
    const lobby = new Lobby();
    let room: RoomInfo | null = null;
    let view: PhaoView | null = null;
    const errs: string[] = [];
    const s = lobby.connect({
      send(m: S2C) {
        if (m.t === "room") room = m.room;
        if (m.t === "state" && m.game === "phao") view = m.view;
        if (m.t === "err") errs.push(m.msg);
      },
      close() {},
    });
    s.message({ t: "create", name: "An", token: "token-solo-000000" });
    s.message({ t: "start" });
    expect(errs.at(-1)).toMatch(/ít nhất 2/);
    s.message({ t: "pick", game: "phao" });
    s.message({ t: "start" });
    expect(view!.phase).toBe("setup");
    s.message({ t: "act", a: { k: "addBot", level: "normal" } });
    s.message({ t: "act", a: { k: "char", charId: "phaothu" } });
    s.message({ t: "act", a: { k: "begin" } });
    expect(room!.players).toHaveLength(1);
    expect(view!.players).toHaveLength(2);

    for (let i = 0; i < 200 && room!.playing; i++) {
      if (view!.phase === "turn" && view!.turn === room!.you) s.message({ t: "act", a: { k: "pass" } });
      else vi.advanceTimersByTime(2500);
    }
    expect(room!.playing).toBe(false);
    expect(view!.result![0].id.startsWith("bot:")).toBe(true);
    expect(room!.players.map((p) => p.score)).toEqual([0]);

    s.message({ t: "start" });
    expect(view!.phase).toBe("setup");
    expect(view!.players.filter((p) => p.bot).map((p) => p.name)).toEqual(["Máy (thường)"]);
  });
});
