import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TileStore } from "../client/src/games/sansap-net.ts";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { SKIN_IDS } from "../server/games/bom-maps.ts";
import { COUNT_MS, F_ALIVE, SanSapGame, type SanSapEvent, type SanSapSnap, type SanSapView, SCORE_MS, SETUP_MS } from "../server/games/sansap.ts";
import { FALL_MS, HEX_R, JUMP_CD, JUMP_MS, LAYERS, SPEED, SQRT3, T_GONE, T_OK, T_WARN, TICK_MS, WARN_FAST_MS, WARN_MS } from "../server/games/sansap-sim.ts";
import type { Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ticks = (ms: number) => Math.ceil(ms / TICK_MS - 1e-9);
/** Khoảng cách tâm hai ô kề nhau theo chiều dọc. */
const ROW = SQRT3 * HEX_R;

function makeGame(n: number, rounds = 3, seed = 7) {
  const ids = [...Array(n)].map((_, i) => `p${i}`);
  const away = new Set<string>();
  const said: string[] = [];
  const events: SanSapEvent[] = [];
  let result: { id: string; points: number; note?: string }[] | null = null;
  const host: Host = {
    update() {},
    emit: (e) => void events.push(e as SanSapEvent),
    say: (t) => void said.push(t),
    online: (id) => !away.has(id),
    isHost: (id) => id === ids[0],
    finish: (r) => void (result = r),
    rng: rng(seed),
  };
  const game = new SanSapGame(
    ids.map((id) => ({ id, name: id.toUpperCase() })),
    host,
  );
  ids.forEach((id, i) => game.act(id, { k: "skin", skin: SKIN_IDS[i % SKIN_IDS.length] }));
  game.act(ids[0], { k: "rounds", rounds });
  game.act(ids[0], { k: "theme", theme: "keo" });
  game.act(ids[0], { k: "begin" });
  const step = (k: number) => {
    for (let i = 0; i < k; i++) game.step();
  };
  const P = (id: string) => game.players.find((p) => p.id === id)!;
  const toRun = () => {
    for (let i = 0; i < ticks(COUNT_MS + SCORE_MS) + 2 && game.phase !== "run"; i++) game.step();
    expect(game.phase).toBe("run");
  };
  const tile = (x: number, y: number) => game.board.at(x, y);
  /** Đặt người chơi; ai không nêu tên thì đứng rải ở mép trên của bàn. */
  const place = (pos: Record<string, [number, number]>) => {
    const far: [number, number][] = [
      [-288, -166],
      [288, -166],
      [-216, -291],
      [216, -291],
      [0, -332],
      [-144, -332],
      [144, -332],
      [-288, 0],
    ];
    let k = 0;
    for (const p of game.players) {
      const [x, y] = pos[p.id] ?? far[k++];
      p.x = x;
      p.y = y;
    }
  };
  return { game, ids, away, said, events, result: () => result, step, P, toRun, tile, place };
}

describe("Sàn sập — ô và rơi", () => {
  it("đứng lên ô thì ô sắp sập, sập sau 0,8 giây và không hồi lại", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    g.place({ [a]: [0, 0] });
    const i = g.tile(0, 0);
    expect(g.game.tiles[0][i]).toBe(T_OK);
    g.step(1);
    expect(g.game.tiles[0][i]).toBe(T_WARN);
    g.step(ticks(WARN_MS) - 1);
    expect(g.game.tiles[0][i]).toBe(T_WARN);
    g.step(1);
    expect(g.game.tiles[0][i]).toBe(T_GONE);
    // Không ai đứng ở đó nữa, ô vẫn mất.
    g.P(a).x = 0;
    g.P(a).y = 0;
    g.step(ticks(2000));
    expect(g.game.phase).toBe("run");
    expect(g.game.tiles[0][i]).toBe(T_GONE);
    // Snapshot chỉ gửi các ô vừa đổi.
    const ds = g.events.filter((e): e is SanSapSnap => e.k === "snap").map((s) => s.d);
    const changes = ds.flatMap((d) => [...Array(d.length / 3)].map((_, k) => d.slice(k * 3, k * 3 + 3).join(",")));
    expect(changes.filter((c) => c === `0,${i},${T_WARN}`)).toHaveLength(1);
    expect(changes.filter((c) => c === `0,${i},${T_GONE}`)).toHaveLength(1);
    const v = g.game.view(a);
    expect(v.tiles[0][i]).toBe(String(T_GONE));
    expect(v.tiles).toHaveLength(LAYERS);
    g.game.dispose();
  });

  it("đứng trên lỗ thì rơi xuống tầng dưới trong 0,6 giây, đang rơi không kích ô", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    const i = g.tile(0, 0);
    g.game.tiles[0][i] = T_GONE;
    g.place({ [a]: [0, 0] });
    g.step(1);
    expect(g.P(a).fallT).toBeGreaterThan(0);
    expect(g.game.snap(false).p[g.game.players.indexOf(g.P(a))][3] & 8).toBe(8);
    g.step(ticks(FALL_MS) - 2);
    expect(g.P(a).layer).toBe(0);
    expect(g.game.tiles[1][i]).toBe(T_OK);
    // Đang rơi thì không đi được.
    g.game.act(a, { k: "input", dx: 1, dy: 0, seq: 1 });
    g.step(1);
    expect(g.P(a).x).toBe(0);
    g.step(1);
    expect(g.P(a).layer).toBe(1);
    expect(g.P(a).alive).toBe(true);
    expect(g.game.tiles[1][i]).toBe(T_WARN);
    g.game.dispose();
  });

  it("rơi khỏi tầng cuối thì bị loại", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    const i = g.tile(0, 0);
    g.game.tiles[2][i] = T_GONE;
    g.P(a).layer = 2;
    g.place({ [a]: [0, 0] });
    g.step(1 + ticks(FALL_MS));
    expect(g.P(a).alive).toBe(false);
    expect(g.P(a).layer).toBe(LAYERS);
    expect(g.events.some((e) => e.k === "out" && e.id === a)).toBe(true);
    expect(g.game.phase).toBe("run");
    g.game.dispose();
  });
});

describe("Sàn sập — nhảy và va chạm", () => {
  it("nhảy qua lỗ rộng một ô, đang bay không kích ô", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    const A = g.tile(0, 0);
    const B = g.tile(0, ROW);
    const C = g.tile(0, ROW * 2);
    const D = g.tile(0, ROW * 3);
    g.game.tiles[0][B] = T_GONE;
    g.place({ [a]: [0, 32] });
    g.game.act(a, { k: "input", dx: 0, dy: 1, jump: true, seq: 1 });
    g.step(1);
    expect(g.P(a).jumpT).toBeGreaterThan(0);
    g.step(ticks(JUMP_MS) - 1);
    expect(g.P(a).jumpT).toBe(0);
    expect(g.tile(g.P(a).x, g.P(a).y)).toBe(C);
    expect(g.P(a).fallT).toBe(0);
    expect(g.P(a).layer).toBe(0);
    g.game.act(a, { k: "input", dx: 0, dy: 0, seq: 2 });
    g.step(1);
    expect(g.game.tiles[0][C]).toBe(T_WARN);
    // Nhảy ngay bước đầu nên ô xuất phát chưa kịp bị kích.
    expect(g.game.tiles[0][A]).toBe(T_OK);
    // Nhảy ngang qua ô còn nguyên thì ô đó không bị kích.
    g.game.tiles[0].fill(T_OK);
    Object.assign(g.P(a), { jumpCd: 0, fallT: 0, layer: 0 });
    g.place({ [a]: [0, ROW * 2 + 20] });
    g.game.act(a, { k: "input", dx: 0, dy: 1, jump: true, seq: 3 });
    g.step(1);
    expect(g.P(a).jumpT).toBeGreaterThan(0);
    g.step(ticks(JUMP_MS) - 2);
    expect(g.P(a).jumpT).toBeGreaterThan(0);
    expect(g.tile(g.P(a).x, g.P(a).y)).toBe(g.tile(0, ROW * 4));
    expect(g.game.tiles[0][D]).toBe(T_OK);
    g.game.dispose();
  });

  it("hồi nhảy 0,8 giây sau khi đáp", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    g.place({ [a]: [0, 0] });
    let seq = 0;
    const jumps: number[] = [];
    for (let t = 0; t < ticks(JUMP_MS + JUMP_CD) + 3; t++) {
      g.game.act(a, { k: "input", dx: 0, dy: 0, jump: true, seq: ++seq });
      const before = g.P(a).jumpT;
      g.step(1);
      if (before <= 0 && g.P(a).jumpT > 0) jumps.push(g.game.tick);
      // Giữ cho ô dưới chân không sập để chỉ xét hồi nhảy.
      g.game.tiles[0].fill(T_OK);
    }
    expect(jumps).toHaveLength(2);
    expect((jumps[1] - jumps[0]) * TICK_MS).toBeGreaterThanOrEqual(JUMP_MS + JUMP_CD);
    expect((jumps[1] - jumps[0]) * TICK_MS).toBeLessThan(JUMP_MS + JUMP_CD + 3 * TICK_MS);
    g.game.dispose();
  });

  it("va nhau thì đẩy nhau, đẩy được người khác xuống lỗ", () => {
    const g = makeGame(3);
    g.toRun();
    const [a, b] = g.ids;
    g.game.tiles[0][g.tile(0, ROW)] = T_GONE;
    g.place({ [a]: [0, -12], [b]: [0, 30] });
    g.game.act(a, { k: "input", dx: 0, dy: 1, seq: 1 });
    g.step(2);
    expect(g.P(b).y).toBeGreaterThan(30);
    expect(Math.hypot(g.P(a).x - g.P(b).x, g.P(a).y - g.P(b).y)).toBeGreaterThan(39);
    g.step(ticks(300));
    expect(g.P(b).fallT > 0 || g.P(b).layer === 1).toBe(true);
    // Người ở tầng khác không va nhau.
    const c = g.ids[2];
    g.P(c).layer = 1;
    g.place({ [a]: [0, -200], [c]: [0, -200] });
    g.step(1);
    expect(g.P(c).x).toBeCloseTo(0, 6);
    g.game.dispose();
  });
});

describe("Sàn sập — chống kéo dài", () => {
  it("sau 60 giây ô sập sau 0,5 giây và có ô tự nứt", () => {
    const g = makeGame(3);
    g.toRun();
    // Cho mọi người bay mãi để mọi ô đổi trạng thái đều do tự nứt.
    for (const p of g.game.players) p.jumpT = 1e9;
    g.step(ticks(3000));
    const changed = () => g.game.tiles.reduce((s, l) => s + l.filter((v) => v !== T_OK).length, 0);
    expect(changed()).toBe(0);
    g.game.roundStart = g.game.now - 60_000;
    g.game.nextCrack = g.game.now;
    g.step(ticks(3100));
    expect(changed()).toBeGreaterThanOrEqual(2);
    // Đứng lên thì 0,5 giây là sập.
    const [a] = g.ids;
    g.P(a).jumpT = 0;
    g.place({ [a]: [0, 0] });
    const i = g.tile(0, 0);
    g.game.tiles[0][i] = T_OK;
    g.step(1);
    expect(g.game.tiles[0][i]).toBe(T_WARN);
    g.step(ticks(WARN_FAST_MS) - 1);
    expect(g.game.tiles[0][i]).toBe(T_WARN);
    g.step(1);
    expect(g.game.tiles[0][i]).toBe(T_GONE);
    g.game.dispose();
  });
});

describe("Sàn sập — vòng, điểm và xếp hạng", () => {
  it("điểm theo thứ tự bị loại qua 3 vòng, xếp hạng theo tổng điểm", () => {
    const g = makeGame(3, 3);
    const [a, b, c] = g.ids;
    /** Người `first` rơi khỏi tầng cuối trước, `second` sau, `win` trụ lại. */
    const round = (first: string, second: string, win: string) => {
      g.toRun();
      g.place({ [first]: [-216, 41.6], [second]: [216, 41.6], [win]: [0, -166] });
      g.P(first).layer = 2;
      g.P(second).layer = 2;
      g.game.tiles[2][g.tile(-216, 41.6)] = T_GONE;
      for (let i = 0; i < ticks(4000) && g.game.phase === "run"; i++) g.game.step();
      expect(g.game.phase).not.toBe("run");
      expect(g.P(first).last).toBe(0);
      expect(g.P(second).last).toBe(1);
      expect(g.P(win).last).toBe(2);
      expect(g.game.winner).toBe(win);
    };
    round(a, b, c);
    expect(g.game.phase).toBe("score");
    const v = g.game.view(a);
    expect(v.winner).toBe(c);
    expect(v.players.find((p) => p.id === c)!.total).toBe(2);
    round(c, a, b);
    round(a, c, b);
    expect(g.game.phase).toBe("over");
    expect(g.P(a).total).toBe(1);
    expect(g.P(b).total).toBe(5);
    expect(g.P(c).total).toBe(3);
    expect(g.result()!.map((r) => r.id)).toEqual([b, c, a]);
    expect(g.result()!.map((r) => r.points)).toEqual([2, 1, 0]);
    expect(g.result()![0].note).toContain("thắng 2 vòng");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("tất cả cùng rơi thì vòng không có người thắng, cùng điểm", () => {
    const g = makeGame(2, 1);
    g.toRun();
    for (const p of g.game.players) p.layer = 2;
    g.place({});
    for (const p of g.game.players) g.game.tiles[2][g.tile(p.x, p.y)] = T_GONE;
    g.step(ticks(1000));
    expect(g.game.phase).toBe("over");
    expect(g.game.winner).toBeNull();
    expect(g.game.players.map((p) => p.last)).toEqual([0, 0]);
    expect(g.result()!.map((r) => r.points)).toEqual([1, 1]);
  });
});

describe("Sàn sập — input sai, spam và mất kết nối", () => {
  it("từ chối input sai, bỏ gói cũ", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    for (const bad of [
      { k: "input", dx: Number.NaN, dy: 0, seq: 1 },
      { k: "input", dx: 5, dy: 0, seq: 1 },
      { k: "input", dx: "1", dy: 0, seq: 1 },
      { k: "input", dx: 1, dy: 0, seq: -1 },
      { k: "input", dx: 1, dy: 0, seq: 1.5 },
      { k: "input", dx: 1, dy: 0, seq: 1, jump: "có" },
      { k: "bay" },
      null,
    ]) {
      expect(() => g.game.act(a, bad)).toThrow();
    }
    expect(() => g.game.act("khach", { k: "input", dx: 1, dy: 0, seq: 1 })).toThrow();
    expect(() => g.game.act(a, { k: "skin", skin: "meo" })).toThrow();
    g.game.act(a, { k: "input", dx: 1, dy: 1, seq: 5 });
    expect(Math.hypot(g.P(a).dx, g.P(a).dy)).toBeCloseTo(1, 6);
    g.game.act(a, { k: "input", dx: -1, dy: 0, seq: 4 });
    expect(g.P(a).dx).toBeGreaterThan(0);
    expect(g.P(a).ack).toBe(5);
    g.game.dispose();
  });

  it("spam input và nút nhảy không làm chạy nhanh hơn hay nhảy liên tục", () => {
    const g = makeGame(3);
    g.toRun();
    const [a] = g.ids;
    g.place({ [a]: [-300, 0] });
    let seq = 0;
    let jumps = 0;
    for (let t = 0; t < ticks(1000); t++) {
      for (let k = 0; k < 20; k++) g.game.act(a, { k: "input", dx: 1, dy: 0, jump: true, seq: ++seq });
      const before = g.P(a).jumpT;
      g.step(1);
      if (before <= 0 && g.P(a).jumpT > 0) jumps++;
      g.game.tiles[0].fill(T_OK);
    }
    expect(jumps).toBe(1);
    expect(g.P(a).x + 300).toBeLessThan(SPEED + 1);
    g.game.dispose();
  });

  it("mất kết nối thì đứng yên rồi rơi theo ô, vào lại chơi tiếp; không còn ai thì dừng vòng mô phỏng", () => {
    const g = makeGame(3);
    g.toRun();
    const [a, b, c] = g.ids;
    g.place({ [a]: [0, 0] });
    g.game.act(a, { k: "input", dx: 1, dy: 0, seq: 1 });
    g.away.add(a);
    g.game.presence();
    g.step(ticks(WARN_MS));
    expect(g.P(a).x).toBe(0);
    g.step(ticks(FALL_MS) + 3);
    expect(g.P(a).layer).toBe(1);
    expect(g.P(a).alive).toBe(true);
    g.away.delete(a);
    g.game.presence();
    g.game.act(a, { k: "input", dx: 1, dy: 0, seq: 2 });
    g.step(3);
    expect(g.P(a).x).toBeGreaterThan(20);
    expect((g.game as any).loop).not.toBeNull();
    for (const id of [a, b, c]) g.away.add(id);
    g.game.presence();
    expect((g.game as any).loop).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const t = g.game.tick;
    vi.advanceTimersByTime(5000);
    expect(g.game.tick).toBe(t);
    g.away.delete(b);
    g.game.presence();
    vi.advanceTimersByTime(1000);
    expect(g.game.tick).toBeGreaterThanOrEqual(t + 29);
    g.game.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pha chuẩn bị: chọn nhân vật, chủ đề, số vòng; quá 6 người thì cho trùng; hết giờ tự chọn", () => {
    const ids = [...Array(8)].map((_, i) => `s${i}`);
    const host: Host = { update() {}, emit() {}, say() {}, online: () => true, isHost: (id) => id === "s0", finish() {}, rng: rng(3) };
    const game = new SanSapGame(
      ids.map((id) => ({ id, name: id })),
      host,
    );
    game.act("s0", { k: "skin", skin: "meo" });
    game.act("s1", { k: "skin", skin: "meo" });
    expect(() => game.act("s2", { k: "skin", skin: "meo" })).toThrow();
    expect(() => game.act("s2", { k: "skin", skin: "rong" })).toThrow();
    expect(() => game.act("s1", { k: "theme", theme: "bang" })).toThrow();
    expect(() => game.act("s0", { k: "theme", theme: "lava" })).toThrow();
    expect(() => game.act("s0", { k: "rounds", rounds: 4 })).toThrow();
    expect(() => game.act("s0", { k: "begin" })).toThrow();
    game.act("s0", { k: "theme", theme: "bang" });
    game.act("s0", { k: "rounds", rounds: 5 });
    expect(game.view("s0").rounds).toBe(5);
    vi.advanceTimersByTime(SETUP_MS + 10);
    const v = game.view("s0");
    expect(v.phase).toBe("count");
    expect(v.theme).toBe("bang");
    expect(v.board).toBe(6);
    const count = new Map<string, number>();
    for (const p of v.players) count.set(p.skin!, (count.get(p.skin!) ?? 0) + 1);
    expect(Math.max(...count.values())).toBeLessThanOrEqual(2);
    expect(new Set(v.players.map((p) => p.color)).size).toBe(8);
    // Mỗi người xuất phát một ô khác nhau trên tầng trên cùng.
    expect(new Set(game.players.map((p) => game.board.at(p.x, p.y))).size).toBe(8);
    game.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Sàn sập — cả trận qua Lobby", () => {
  function play(n: number, rounds: number) {
    const lobby = new Lobby();
    const clients = [...Array(n)].map((_, i) => {
      let room: RoomInfo | null = null;
      let view: SanSapView | null = null;
      const snaps: { s: SanSapSnap; at: number }[] = [];
      const events: SanSapEvent[] = [];
      const store = new TileStore(1);
      const session = lobby.connect(
        {
          send(m: S2C) {
            if (m.t === "room") room = m.room;
            if (m.t === "state" && m.game === "sansap") {
              view = m.view as SanSapView;
              if (store.size !== view.tiles[0].length) Object.assign(store, new TileStore(view.tiles[0].length));
              store.full(view.round, view.snap.t, view.tiles, Date.now());
            }
            if (m.t === "ev") {
              const e = m.e as SanSapEvent;
              events.push(e);
              if (e.k === "snap") {
                snaps.push({ s: e, at: Date.now() });
                store.delta(e.rd, e.t, e.d, Date.now());
              }
            }
          },
          close() {},
        },
        `10.0.2.${i + 1}`,
      );
      return { send: (m: C2S) => session.message(m), room: () => room!, view: () => view!, snaps, events, store, close: session.close };
    });
    clients[0].send({ t: "create", name: "P0", token: "token-ss-0-0000000" });
    const code = clients[0].room().code;
    for (let i = 1; i < n; i++) clients[i].send({ t: "join", name: `P${i}`, token: `token-ss-${i}-0000000`, code });
    clients[0].send({ t: "pick", game: "sansap" });
    clients[0].send({ t: "start" });
    expect(clients[0].view().phase).toBe("setup");
    clients[0].send({ t: "act", a: { k: "rounds", rounds } });
    clients.forEach((c, i) => c.send({ t: "act", a: { k: "skin", skin: SKIN_IDS[i % SKIN_IDS.length] } }));
    clients[0].send({ t: "act", a: { k: "begin" } });
    expect(clients[0].view().phase).toBe("count");

    // Mỗi người chạy vòng vòng một kiểu, thỉnh thoảng nhảy. Đổi hướng 2 lần/giây cho nhẹ.
    const seq = clients.map(() => 0);
    let elapsed = 0;
    while (clients[0].room().playing && elapsed < 1_200_000) {
      vi.advanceTimersByTime(50);
      elapsed += 50;
      clients.forEach((c, i) => {
        if ((elapsed / 50 + i) % 10 !== 0) return;
        const a = (elapsed / 1000) * (0.5 + 0.15 * i) + i;
        const jump = (elapsed / 500 + i) % 3 === 0;
        c.send({ t: "act", a: { k: "input", dx: Math.round(Math.cos(a) * 1000) / 1000, dy: Math.round(Math.sin(a) * 1000) / 1000, ...(jump ? { jump: true } : {}), seq: ++seq[i] } });
      });
    }
    return clients;
  }

  function check(clients: ReturnType<typeof play>, n: number, rounds: number) {
    const v = clients[0].view();
    expect(clients[0].room().playing).toBe(false);
    expect(v.phase).toBe("over");
    expect(v.round).toBe(rounds);
    expect(v.result).toHaveLength(n);
    expect(v.players.reduce((s, p) => s + p.total, 0)).toBeGreaterThan(0);
    expect(clients[1].events.filter((e) => e.k === "win")).toHaveLength(rounds);
    expect(clients[1].events.filter((e) => e.k === "out").length).toBeGreaterThanOrEqual((n - 1) * rounds);
    // Tầng ô ráp lại từ delta khớp với trạng thái đầy đủ.
    for (const c of clients) {
      const got = c.store.st.map((l) => Array.from(l).join(""));
      expect(got).toEqual(v.tiles);
    }
    const snaps = clients[1].snaps;
    const mid = snaps[Math.floor(snaps.length / 2)].at;
    const inSecond = snaps.filter((x) => x.at >= mid && x.at < mid + 1000).length;
    expect(inSecond).toBeGreaterThanOrEqual(14);
    expect(inSecond).toBeLessThanOrEqual(16);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
    // Cuối trận không còn ai sống quá 1 người.
    const last = snaps.at(-1)!.s;
    expect(last.p.filter((p) => p[3] & F_ALIVE).length).toBeLessThanOrEqual(1);
  }

  it("2 người, 3 vòng: chơi hết trận, có bảng điểm và xếp hạng", () => {
    const clients = play(2, 3);
    check(clients, 2, 3);
    clients.forEach((c) => c.close());
  });

  it("8 người, 1 vòng: chơi hết trận, xếp hạng đủ 8 người", () => {
    const clients = play(8, 1);
    check(clients, 8, 1);
    const scores = clients[0].room().players.map((p) => p.score);
    expect(scores).toHaveLength(8);
    clients[0].send({ t: "start" });
    expect(clients[0].view().phase).toBe("setup");
    clients.forEach((c) => c.close());
  });
});
