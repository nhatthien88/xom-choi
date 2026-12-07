import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { SKIN_IDS } from "../server/games/bom-maps.ts";
import {
  BALL_R,
  CENTER_R,
  CHARGE_MAX,
  CX,
  CY,
  FX0,
  FX1,
  FY0,
  GOAL_Y0,
  KICK_LIGHT,
  KICK_STRONG,
  newPlayer,
  NO_INPUT,
  onTarget,
  type PInput,
  PLAYER_R,
  POST_R,
  stepWorld,
  TICK_MS,
  WALK_SPEED,
  type World,
} from "../server/games/bong-sim.ts";
import { type BongEvent, BongGame, type BongSnap, type BongView, COUNT_MS, GOAL_MS, KICKOFF_MS } from "../server/games/bong.ts";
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

const ticks = (ms: number) => Math.ceil(ms / TICK_MS);
const inp = (o: Partial<PInput> = {}): PInput => ({ ...NO_INPUT, ...o });

function world(players: [0 | 1, number, number][], ball: [number, number, number?, number?] = [CX, CY]): World {
  return { p: players.map(([t, x, y]) => newPlayer(t, x, y)), b: { x: ball[0], y: ball[1], vx: ball[2] ?? 0, vy: ball[3] ?? 0 }, ko: -1 };
}

function run(w: World, n: number, f: (k: number) => PInput[] = () => []) {
  const touched = new Set<number>();
  for (let k = 0; k < n; k++) for (const i of stepWorld(w, f(k)).touch) touched.add(i);
  return touched;
}

describe("Bóng đá mini — vật lý", () => {
  it("bóng nảy ở biên dọc và biên ngang, lăn chậm dần rồi dừng", () => {
    const w = world([], [800, 200, 0, -900]);
    run(w, 20);
    expect(w.b.vy).toBeGreaterThan(0);
    expect(w.b.y).toBeGreaterThanOrEqual(FY0 + BALL_R);
    const w2 = world([], [300, 200, -900, 0]);
    run(w2, 30);
    expect(w2.b.vx).toBeGreaterThan(0);
    expect(w2.b.x).toBeGreaterThanOrEqual(FX0 + BALL_R);
    run(w2, 600);
    expect(Math.hypot(w2.b.vx, w2.b.vy)).toBe(0);
  });

  it("bóng chạm cột dọc thì bật ra, không lọt vào lưới", () => {
    // Lăn thẳng vào cột (100,390) từ trong sân, hơi lệch ra ngoài miệng khung.
    const w = world([], [300, GOAL_Y0 - 4, -800, 0]);
    run(w, 40);
    expect(w.b.vx).toBeGreaterThan(0);
    expect(w.b.x).toBeGreaterThan(FX0);
    expect(Math.hypot(w.b.x - FX0, w.b.y - GOAL_Y0)).toBeGreaterThanOrEqual(BALL_R + POST_R - 0.01);
  });

  it("bóng vào lưới thì nằm trong lưới, lưới bên hông và lưới sau giữ lại", () => {
    const w = world([], [300, 500, -1200, -300]);
    run(w, 200);
    expect(w.b.x).toBeLessThan(FX0 - BALL_R);
    expect(w.b.y).toBeGreaterThan(GOAL_Y0);
    expect(w.b.x).toBeGreaterThanOrEqual(FX0 - 60 + BALL_R);
  });

  it("cầu thủ chặn bóng: bóng nảy lại, người bị đẩy ít hơn (nặng hơn)", () => {
    const w = world([[0, 600, 500]], [800, 500, -900, 0]);
    const t = run(w, 30);
    expect(t.has(0)).toBe(true);
    expect(w.b.vx).toBeGreaterThan(0);
    expect(Math.hypot(w.b.x - w.p[0].x, w.b.y - w.p[0].y)).toBeGreaterThanOrEqual(PLAYER_R + BALL_R - 0.5);
    expect(w.p[0].x).toBeGreaterThan(560);
  });

  it("cầu thủ chặn nhau, không đi xuyên qua người khác", () => {
    const w = world([
      [0, 500, 500],
      [1, 600, 500],
    ]);
    run(w, 120, () => [inp({ dx: 1 }), inp({ dx: -1 })]);
    expect(w.p[1].x - w.p[0].x).toBeGreaterThanOrEqual(PLAYER_R * 2 - 0.5);
  });

  it("cầu thủ không ra khỏi vạch, chỉ được vào miệng khung thành tới vạch vôi", () => {
    const w = world([[0, 300, 200]]);
    run(w, 200, () => [inp({ dx: -1, dy: -1 })]);
    expect(w.p[0].x).toBeCloseTo(FX0 + PLAYER_R, 3);
    expect(w.p[0].y).toBeCloseTo(FY0 + PLAYER_R, 3);
    const g = world([[1, 300, 500]]);
    run(g, 200, () => [inp({ dx: -1 })]);
    expect(g.p[0].x).toBeCloseTo(FX0, 3);
    const r = world([[0, 1300, 500]]);
    run(r, 200, () => [inp({ dx: 1 })]);
    expect(r.p[0].x).toBeCloseTo(FX1, 3);
  });

  it("chạy nhanh nhanh hơn, tốn thể lực rồi hồi lại", () => {
    const a = world([[0, 300, 300]]);
    const b = world([[0, 300, 600]]);
    run(a, 60, () => [inp({ dx: 1 })]);
    run(b, 60, () => [inp({ dx: 1, sprint: true })]);
    expect(b.p[0].x - a.p[0].x).toBeGreaterThan(50);
    expect(a.p[0].x - 300).toBeLessThan(WALK_SPEED + 1);
    expect(b.p[0].st).toBeLessThan(0.7);
    run(b, 300, () => [inp({ dx: 1, sprint: true })]);
    expect(b.p[0].st).toBeLessThan(0.2 + 1e-9);
    // Hết thể lực: phải hồi một đoạn mới chạy nhanh lại, không nhấp nháy từng bước.
    let flips = 0;
    for (let k = 0; k < 60; k++) {
      const was = b.p[0].spr;
      stepWorld(b, [inp({ dx: -1, sprint: true })]);
      if (was !== b.p[0].spr) flips++;
    }
    expect(flips).toBeLessThanOrEqual(3);
    run(b, 400);
    expect(b.p[0].st).toBe(1);
  });

  it("bấm nhanh là sút nhẹ, giữ lâu sút mạnh hơn, giữ đủ 0,8 giây thì tự sút", () => {
    const speed = (hold: number) => {
      const w = world([[0, 800 - PLAYER_R - BALL_R - 2, 500]], [800, 500]);
      run(w, ticks(hold), () => [inp({ kick: true })]);
      run(w, 1);
      return Math.hypot(w.b.vx, w.b.vy) / 0.985;
    };
    const light = speed(50);
    const mid = speed(450);
    const full = speed(CHARGE_MAX + 50);
    expect(light).toBeCloseTo(KICK_LIGHT, -1);
    expect(mid).toBeGreaterThan(light + 200);
    expect(full).toBeGreaterThan(KICK_STRONG * 0.95);
    // Giữ hoài cũng chỉ sút một lần.
    const w = world([[0, 800 - PLAYER_R - BALL_R - 2, 500]], [800, 500]);
    let kicks = 0;
    for (let k = 0; k < ticks(3000); k++) kicks += stepWorld(w, [inp({ kick: true })]).kicks.length;
    expect(kicks).toBe(1);
  });

  it("nhả nút sớm một chút trước khi bóng tới chân vẫn sút trúng", () => {
    const w = world([[0, 700, 500]], [790, 500, -300, 0]);
    run(w, 2, () => [inp({ kick: true })]);
    let kicked = 0;
    for (let k = 0; k < 15; k++) kicked += stepWorld(w, []).kicks.length;
    expect(kicked).toBe(1);
    expect(w.b.vx).toBeGreaterThan(300);
  });

  it("dắt bóng: bóng đi theo người, không dính chặt, đổi hướng thì bóng tuột dần", () => {
    const w = world([[0, 400, 500]], [400 + PLAYER_R + BALL_R + 1, 500]);
    run(w, 120, () => [inp({ dx: 1 })]);
    const gap = Math.hypot(w.b.x - w.p[0].x, w.b.y - w.p[0].y) - PLAYER_R - BALL_R;
    expect(w.p[0].x).toBeGreaterThan(600);
    expect(gap).toBeLessThan(40);
    expect(w.b.x).toBeGreaterThan(w.p[0].x);
    // Dừng lại: bóng lăn tiếp ra xa (không dính).
    run(w, 40);
    expect(Math.hypot(w.b.x - w.p[0].x, w.b.y - w.p[0].y) - PLAYER_R - BALL_R).toBeGreaterThan(gap + 5);
  });

  it("giao bóng: đội không giao bóng không vào được vòng giữa và phần sân bạn; chạm bóng thì hết hạn chế", () => {
    const w = world([
      [0, 600, 500],
      [1, 1100, 500],
    ]);
    w.ko = 0;
    run(w, 120, () => [NO_INPUT, inp({ dx: -1 })]);
    expect(Math.hypot(w.p[1].x - CX, w.p[1].y - CY)).toBeCloseTo(CENTER_R + PLAYER_R, 1);
    expect(w.b).toEqual({ x: CX, y: CY, vx: 0, vy: 0 });
    expect(w.ko).toBe(0);
    // Đội giao bóng chạm được bóng, sau đó hết giao bóng: đối thủ vào được vòng giữa.
    run(w, 60, () => [inp({ dx: 1 }), inp({ dx: -1 })]);
    expect(w.ko).toBe(-1);
    run(w, 60, () => [NO_INPUT, inp({ dx: -1 })]);
    expect(Math.hypot(w.p[1].x - CX, w.p[1].y - CY)).toBeLessThan(CENTER_R);
    const w2 = world([
      [0, 600, 300],
      [1, 1100, 300],
    ]);
    w2.ko = 1;
    run(w2, 200, () => [inp({ dx: 1 }), inp({ dx: -1 })]);
    expect(w2.p[0].x).toBeLessThanOrEqual(CX - PLAYER_R + 0.01);
    expect(w2.p[1].x).toBeGreaterThanOrEqual(CX + PLAYER_R - 0.01);
    expect(w2.ko).toBe(1);
    expect(w2.b.x).toBe(CX);
  });
});

function makeGame(n: number, seed = 7, opts: { goals?: number; minutes?: number } = {}) {
  const ids = [...Array(n)].map((_, i) => `p${i}`);
  const away = new Set<string>();
  const said: string[] = [];
  const events: BongEvent[] = [];
  let result: { id: string; points: number; note?: string }[] | null = null;
  const host: Host = {
    update() {},
    emit: (e) => void events.push(e as BongEvent),
    say: (t) => void said.push(t),
    online: (id) => !away.has(id),
    isHost: (id) => id === ids[0],
    finish: (r) => void (result = r),
    rng: rng(seed),
  };
  const game = new BongGame(
    ids.map((id) => ({ id, name: id.toUpperCase() })),
    host,
  );
  ids.forEach((id, i) => {
    game.act(id, { k: "skin", skin: SKIN_IDS[i] });
    game.act(id, { k: "team", team: i < n / 2 ? "do" : "xanh" });
  });
  game.act(ids[0], { k: "goals", goals: opts.goals ?? 0 });
  game.act(ids[0], { k: "minutes", minutes: opts.minutes ?? 2 });
  game.act(ids[0], { k: "begin" });
  const step = (k: number) => {
    for (let i = 0; i < k; i++) game.step();
  };
  const idx = (id: string) => game.field.findIndex((f) => f.id === id);
  const P = (id: string) => game.world.p[idx(id)];
  const toPlay = () => {
    for (let i = 0; i < ticks(COUNT_MS) + 2 && game.phase === "count"; i++) game.step();
    expect(game.phase).toBe("play");
  };
  const seqs = new Map<string, number>();
  const input = (id: string, a: Partial<PInput>) => {
    const s = (seqs.get(id) ?? 0) + 1;
    seqs.set(id, s);
    game.act(id, { k: "input", dx: 0, dy: 0, ...a, seq: s });
  };
  return { game, ids, away, said, events, result: () => result, step, P, idx, toPlay, input };
}

/** Đặt bóng và người, bỏ giao bóng. */
function setup(g: ReturnType<typeof makeGame>, ball: [number, number, number?, number?], pos: Record<string, [number, number]>) {
  const w = g.game.world;
  w.ko = -1;
  w.b = { x: ball[0], y: ball[1], vx: ball[2] ?? 0, vy: ball[3] ?? 0 };
  const far: [number, number][] = [
    [200, 150],
    [1400, 150],
    [200, 850],
    [1400, 850],
    [800, 150],
    [800, 850],
  ];
  let k = 0;
  for (const f of g.game.field) {
    const p = g.P(f.id);
    [p.x, p.y] = pos[f.id] ?? far[k++];
    p.vx = p.vy = 0;
  }
}

describe("Bóng đá mini — bàn thắng", () => {
  it("bàn thắng có người ghi, kiến tạo; đội thủng lưới giao bóng lại", () => {
    const g = makeGame(4);
    g.toPlay();
    const [a, b] = g.ids; // Đỏ
    // A chạm bóng trước, rồi B dứt điểm vào khung phải.
    setup(g, [1000, 500], { [a]: [1000 - PLAYER_R - BALL_R - 1, 500], [b]: [1300, 700] });
    g.input(a, { kick: true });
    g.step(2);
    g.input(a, { kick: false });
    g.step(5);
    expect(g.game.touches).toEqual([g.idx(a)]);
    setup(g, [1300, 500], { [b]: [1300 - PLAYER_R - BALL_R - 1, 500], [a]: [1000, 300] });
    g.input(b, { kick: true });
    g.step(2);
    g.input(b, { kick: false });
    g.step(ticks(1200));
    expect(g.game.phase).toBe("goal");
    expect(g.game.score).toEqual([1, 0]);
    const goal = g.game.goals[0];
    expect(goal).toMatchObject({ team: "do", by: b, assist: a, own: false });
    expect(g.game.field[g.idx(b)].goals).toBe(1);
    expect(g.game.field[g.idx(a)].assists).toBe(1);
    expect(g.events.some((e) => e.k === "goal" && e.by === b)).toBe(true);
    expect(g.said.some((t) => t.startsWith("VÀOOO!") && t.includes("kiến tạo: P0"))).toBe(true);
    // Ăn mừng xong thì về đội hình, Xanh giao bóng, đồng hồ không chạy khi ăn mừng.
    const tl = g.game.timeLeft;
    g.step(ticks(GOAL_MS) + 1);
    expect(g.game.phase).toBe("count");
    expect(g.game.timeLeft).toBe(tl);
    expect(g.game.world.ko).toBe(1);
    expect(g.game.world.b).toMatchObject({ x: CX, y: CY });
    g.step(ticks(KICKOFF_MS) + 1);
    expect(g.game.phase).toBe("play");
  });

  it("phản lưới nhà tính cho đội kia, không có kiến tạo", () => {
    const g = makeGame(2);
    g.toPlay();
    const [a] = g.ids; // Đỏ, khung trái là nhà
    setup(g, [300, 500], { [a]: [300 + PLAYER_R + BALL_R + 1, 500] });
    g.input(a, { kick: true });
    g.step(ticks(500));
    g.input(a, { kick: false });
    g.step(ticks(1500));
    expect(g.game.score).toEqual([0, 1]);
    expect(g.game.goals[0]).toMatchObject({ team: "xanh", by: a, own: true, assist: null });
    expect(g.game.field[g.idx(a)].own).toBe(1);
    expect(g.game.field[g.idx(a)].goals).toBe(0);
    expect(g.said.some((t) => t.includes("phản lưới"))).toBe(true);
  });

  it("sút trúng đích được đếm, sút ra ngoài thì không", () => {
    const g = makeGame(2);
    g.toPlay();
    const [a, b] = g.ids;
    // Thủ môn xanh đứng chặn: sút trúng đích nhưng không vào.
    setup(g, [1200, 500], { [a]: [1200 - PLAYER_R - BALL_R - 1, 500], [b]: [1470, 500] });
    g.input(a, { kick: true });
    g.step(2);
    g.input(a, { kick: false });
    g.step(ticks(300));
    expect(g.game.field[g.idx(a)].shots).toBe(1);
    expect(g.game.score).toEqual([0, 0]);
    setup(g, [1200, 300], { [a]: [1200 - PLAYER_R - BALL_R, 330], [b]: [1470, 500] });
    g.input(a, { kick: true });
    g.step(2);
    g.input(a, { kick: false });
    g.step(ticks(300));
    expect(g.game.field[g.idx(a)].shots).toBe(1);
    // Cú sút đi thẳng vào cột thì không tính trúng đích.
    const ball = (y: number) => ({ x: 1300, y, vx: 900, vy: 0 });
    expect(onTarget(ball(500), 0)).toBe(true);
    expect(onTarget(ball(GOAL_Y0 + POST_R + BALL_R - 2), 0)).toBe(false);
  });
});

describe("Bóng đá mini — hết giờ, bàn vàng, giới hạn bàn", () => {
  it("hết giờ mà hòa thì đá bàn thắng vàng, ghi là thắng ngay", () => {
    const g = makeGame(2, 3, { minutes: 2 });
    g.toPlay();
    const [a, b] = g.ids;
    g.step(ticks(2 * 60_000) + 2);
    expect(g.game.phase).toBe("play");
    expect(g.game.golden).toBe(true);
    expect(g.said.some((t) => t.includes("Bàn thắng vàng"))).toBe(true);
    setup(g, [1300, 500], { [b]: [1300 - PLAYER_R - BALL_R - 1, 500], [a]: [200, 850] });
    // B (Xanh) sút phản lưới vào khung phải của mình? Không: Xanh giữ khung phải. Cho B dắt ngược về khung trái.
    setup(g, [300, 500], { [b]: [300 + PLAYER_R + BALL_R + 1, 500], [a]: [200, 850] });
    g.input(b, { kick: true });
    g.step(2);
    g.input(b, { kick: false });
    g.step(ticks(1500));
    expect(g.game.phase).toBe("over");
    expect(g.game.score).toEqual([0, 1]);
    expect(g.game.winner).toBe("xanh");
    expect(g.result()!.map((r) => [r.id, r.points])).toEqual([
      [b, 2],
      [a, 0],
    ]);
    expect(g.game.goals[0].golden).toBe(true);
  });

  it("hết giờ có đội dẫn thì kết thúc", () => {
    const g = makeGame(2, 3, { minutes: 2 });
    g.toPlay();
    g.game.score = [2, 1];
    g.step(ticks(2 * 60_000) + 2);
    expect(g.game.phase).toBe("over");
    expect(g.game.winner).toBe("do");
    expect(g.game.golden).toBe(false);
  });

  it("đạt giới hạn bàn thì kết thúc ngay", () => {
    const g = makeGame(2, 5, { goals: 3 });
    g.toPlay();
    const [a] = g.ids;
    for (let k = 0; k < 3; k++) {
      setup(g, [1300, 500], { [a]: [1300 - PLAYER_R - BALL_R - 1, 500] });
      g.input(a, { kick: true });
      g.step(2);
      g.input(a, { kick: false });
      g.step(ticks(1000));
      if (k < 2) {
        expect(g.game.phase).toBe("goal");
        g.step(ticks(GOAL_MS + KICKOFF_MS) + 3);
        expect(g.game.phase).toBe("play");
      }
    }
    expect(g.game.phase).toBe("over");
    expect(g.game.score).toEqual([3, 0]);
    expect(g.result()![0]).toMatchObject({ id: a, points: 2 });
    expect(g.result()![0].note).toContain("3 bàn");
  });
});

describe("Bóng đá mini — chuẩn bị, input sai, mất kết nối", () => {
  function setupGame(ids: string[], online = (_: string) => true) {
    const host: Host = { update() {}, emit() {}, say() {}, online, isHost: (id) => id === ids[0], finish() {}, rng: rng(1) };
    return new BongGame(
      ids.map((id) => ({ id, name: id })),
      host,
    );
  }

  it("hai đội lệch người thì không bắt đầu được; người lẻ ngồi xem thì được", () => {
    const g = setupGame(["a", "b", "c"]);
    g.act("a", { k: "team", team: "do" });
    g.act("b", { k: "team", team: "do" });
    g.act("c", { k: "team", team: "xanh" });
    expect(() => g.act("a", { k: "begin" })).toThrow(/bằng người/);
    expect(() => g.act("b", { k: "begin" })).toThrow(/chủ phòng/);
    g.act("b", { k: "team", team: "xem" });
    g.act("a", { k: "begin" });
    const v = g.view("a") as BongView;
    expect(v.phase).toBe("count");
    expect(v.players.map((p) => p.id)).toEqual(["a", "c"]);
    expect(new Set(v.players.map((p) => p.skin)).size).toBe(2);
    // Người ngồi xem không điều khiển được.
    expect(() => g.act("b", { k: "input", dx: 1, dy: 0, seq: 1 })).toThrow();
    g.dispose();
  });

  it("người đã rời phòng lúc chuẩn bị không được tính vào đội và không ra sân", () => {
    const away = new Set(["d"]);
    const g = setupGame(["a", "b", "c", "d"], (id) => !away.has(id));
    g.act("a", { k: "team", team: "do" });
    g.act("b", { k: "team", team: "xanh" });
    g.act("c", { k: "team", team: "do" });
    g.act("d", { k: "team", team: "xanh" });
    expect(() => g.act("a", { k: "begin" })).toThrow(/bằng người/);
    g.act("c", { k: "team", team: "xem" });
    g.act("a", { k: "begin" });
    expect((g.view("a") as BongView).players.map((p) => p.id)).toEqual(["a", "b"]);
    g.dispose();
  });

  it("chưa chọn đội thì chờ; đội đủ 3 người thì không vào thêm; chủ phòng chỉnh sân, giờ, giới hạn bàn", () => {
    const g = setupGame(["a", "b", "c", "d", "e", "f"]);
    expect(() => g.act("a", { k: "begin" })).toThrow(/chọn đội/);
    for (const id of ["a", "b", "c"]) g.act(id, { k: "team", team: "do" });
    expect(() => g.act("d", { k: "team", team: "do" })).toThrow(/đủ 3/);
    expect(() => g.act("d", { k: "team", team: "tim" })).toThrow();
    expect(() => g.act("b", { k: "pitch", pitch: "dem" })).toThrow();
    expect(() => g.act("a", { k: "pitch", pitch: "mars" })).toThrow();
    expect(() => g.act("a", { k: "minutes", minutes: 4 })).toThrow();
    expect(() => g.act("a", { k: "goals", goals: 7 })).toThrow();
    g.act("a", { k: "pitch", pitch: "cat" });
    g.act("a", { k: "minutes", minutes: 5 });
    g.act("a", { k: "goals", goals: 0 });
    g.act("a", { k: "skin", skin: "meo" });
    expect(() => g.act("b", { k: "skin", skin: "meo" })).toThrow();
    // Chia đội ngẫu nhiên: 3 đấu 3.
    g.act("a", { k: "shuffle" });
    const v = g.view("a") as BongView;
    expect(v.seats.filter((s) => s.team === "do")).toHaveLength(3);
    expect(v.seats.filter((s) => s.team === "xanh")).toHaveLength(3);
    g.act("a", { k: "begin" });
    const w = g.view("a") as BongView;
    expect([w.pitch, w.minutes, w.goalLimit]).toEqual(["cat", 5, 0]);
    expect(w.snap.tl).toBe(5 * 60_000);
    expect(() => g.act("a", { k: "team", team: "xanh" })).toThrow();
    g.dispose();
  });

  it("chia đội ngẫu nhiên khi lẻ người: một người ngồi xem", () => {
    const g = setupGame(["a", "b", "c", "d", "e"]);
    g.act("a", { k: "shuffle" });
    const v = g.view("a") as BongView;
    expect(v.seats.filter((s) => s.team === "do")).toHaveLength(2);
    expect(v.seats.filter((s) => s.team === "xanh")).toHaveLength(2);
    expect(v.seats.filter((s) => s.team === "xem")).toHaveLength(1);
    g.act("a", { k: "begin" });
    g.dispose();
  });

  it("từ chối input sai, bỏ gói cũ, spam không làm chạy nhanh hơn", () => {
    const g = makeGame(2);
    g.toPlay();
    const [a] = g.ids;
    for (const bad of [null, 5, { k: 1 }, { k: "input", dx: "1", dy: 0, seq: 1 }, { k: "input", dx: NaN, dy: 0, seq: 1 }, { k: "input", dx: 0, dy: Infinity, seq: 1 }, { k: "input", dx: 9, dy: 0, seq: 1 }, { k: "input", dx: 0, dy: 0, seq: -1 }, { k: "input", dx: 0, dy: 0, seq: 1.5 }, { k: "input", dx: 0, dy: 0 }, { k: "input", dx: 0, dy: 0, seq: 1, kick: "yes" }, { k: "input", dx: 0, dy: 0, seq: 1, sprint: 1 }, { k: "nope" }]) {
      expect(() => g.game.act(a, bad)).toThrow();
    }
    expect(() => g.game.act("ai-do", { k: "input", dx: 1, dy: 0, seq: 1 })).toThrow();
    g.game.act(a, { k: "input", dx: 1.5, dy: 1.5, seq: 5 });
    const f = g.game.field[g.idx(a)];
    expect(Math.hypot(f.inp.dx, f.inp.dy)).toBeCloseTo(1, 6);
    g.game.act(a, { k: "input", dx: -1, dy: 0, seq: 4 });
    expect(f.inp.dx).toBeGreaterThan(0);
    expect(f.ack).toBe(5);
    setup(g, [800, 850], { [a]: [300, 300] });
    let seq = 10;
    for (let t = 0; t < 60; t++) {
      for (let k = 0; k < 20; k++) g.game.act(a, { k: "input", dx: 1, dy: 0, sprint: true, kick: k % 2 === 0, seq: ++seq });
      g.step(1);
    }
    expect(g.P(a).x - 300).toBeLessThan(345 + 1);
  });

  it("mất kết nối: đứng yên nhưng vẫn chặn bóng; vào lại chơi tiếp; phòng không còn ai thì dừng vòng mô phỏng", () => {
    const g = makeGame(2);
    g.toPlay();
    const [a, b] = g.ids;
    setup(g, [900, 800], { [a]: [600, 500], [b]: [1300, 300] });
    g.input(a, { dx: 1, sprint: true });
    g.away.add(a);
    g.game.presence();
    g.step(40);
    expect(g.P(a).x).toBe(600);
    g.game.world.b = { x: 900, y: 500, vx: -700, vy: 0 };
    g.step(40);
    expect(g.game.world.b.vx).toBeGreaterThan(0);
    expect(g.game.touches).toContain(g.idx(a));
    expect((g.game as any).loop).not.toBeNull();
    g.away.add(b);
    g.game.presence();
    expect((g.game as any).loop).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const t = g.game.tick;
    vi.advanceTimersByTime(5000);
    expect(g.game.tick).toBe(t);
    g.away.delete(a);
    g.game.presence();
    vi.advanceTimersByTime(1000);
    expect(g.game.tick).toBeGreaterThanOrEqual(t + 59);
    g.input(a, { dx: 0, dy: 1 });
    const y = g.P(a).y;
    vi.advanceTimersByTime(500);
    expect(g.P(a).y).toBeGreaterThan(y + 50);
    g.game.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Bóng đá mini — cả trận qua Lobby", () => {
  /** Bot đơn giản: chạy ra sau bóng theo hướng khung thành đối phương rồi sút. */
  function bot(s: BongSnap, i: number, team: 0 | 1, t: number) {
    const [px, py] = s.p[i];
    const [bx, by] = s.b;
    const side = team === 0 ? 1 : -1;
    let gx = team === 0 ? 1520 : 80;
    // Đổi góc sút mỗi 3 giây để không cứ sút vào người thủ môn đứng giữa khung.
    let gy = Math.floor(t / 3000) % 2 ? 440 : 560;
    // Bóng sát biên ngang gần khung thành: chuyền ngược vào giữa.
    if (Math.abs(gx - bx) < 180 && (by < 380 || by > 620)) {
      gx -= side * 300;
      gy = 500;
    }
    // Bóng sát biên dọc: chỉ đẩy dọc theo biên được.
    if (by < FY0 + 45 || by > 900 - 45) {
      gx = bx + side * 400;
      gy = by;
    }
    const gl = Math.hypot(gx - bx, gy - by) || 1;
    const ux = (gx - bx) / gl;
    const uy = (gy - by) / gl;
    const rx = bx - ux * (PLAYER_R + BALL_R + 4);
    const ry = by - uy * (PLAYER_R + BALL_R + 4);
    // Chỗ đứng sau bóng nằm ngoài sân (bóng kẹt biên): đứng sát nhất có thể rồi cứ sút.
    const tx = Math.max(FX0 + PLAYER_R, Math.min(FX1 - PLAYER_R, rx));
    const ty = Math.max(FY0 + PLAYER_R, Math.min(900 - PLAYER_R, ry));
    const d = Math.hypot(tx - px, ty - py);
    const behind = (bx - px) * ux + (by - py) * uy > 0;
    const gap = Math.hypot(bx - px, by - py) - PLAYER_R - BALL_R;
    if (d < 16 && behind) return { dx: ux, dy: uy, kick: true };
    const bl = Math.hypot(bx - px, by - py) || 1;
    if (tx !== rx || ty !== ry) return { dx: (bx - px) / bl, dy: (by - py) / bl, kick: gap < 10 && t % 400 < 200 };
    // Đi vòng ra sau bóng.
    let dx = tx - px;
    let dy = ty - py;
    if (!behind && Math.hypot(bx - px, by - py) < 90) dy += by > py ? -80 : 80;
    const l = Math.hypot(dx, dy) || 1;
    return { dx: dx / l, dy: dy / l, kick: false, sprint: d > 300 };
  }

  function play(n: number, opts: { goals: number; minutes: number; active: (team: 0 | 1, k: number) => boolean }) {
    const lobby = new Lobby();
    const clients = [...Array(n)].map((_, i) => {
      let room: RoomInfo | null = null;
      let view: BongView | null = null;
      const snaps: { s: BongSnap; at: number }[] = [];
      const events: BongEvent[] = [];
      const session = lobby.connect(
        {
          send(m: S2C) {
            if (m.t === "room") room = m.room;
            if (m.t === "state" && m.game === "bong") view = m.view;
            if (m.t === "ev") {
              events.push(m.e);
              if (m.e.k === "snap") snaps.push({ s: m.e, at: Date.now() });
            }
          },
          close() {},
        },
        `10.0.2.${i + 1}`,
      );
      return { send: (m: C2S) => session.message(m), room: () => room!, view: () => view!, snaps, events, close: session.close };
    });
    clients[0].send({ t: "create", name: "P0", token: "token-bong-0-00000" });
    const code = clients[0].room().code;
    for (let i = 1; i < n; i++) clients[i].send({ t: "join", name: `P${i}`, token: `token-bong-${i}-00000`, code });
    clients[0].send({ t: "pick", game: "bong" });
    clients[0].send({ t: "start" });
    expect(clients[0].view().phase).toBe("setup");
    clients[0].send({ t: "act", a: { k: "pitch", pitch: "dem" } });
    clients[0].send({ t: "act", a: { k: "minutes", minutes: opts.minutes } });
    clients[0].send({ t: "act", a: { k: "goals", goals: opts.goals } });
    clients.forEach((c, i) => c.send({ t: "act", a: { k: "skin", skin: SKIN_IDS[i] } }));
    clients[0].send({ t: "act", a: { k: "shuffle" } });
    clients[0].send({ t: "act", a: { k: "begin" } });
    expect(clients[0].view().phase).toBe("count");
    const players = clients[0].view().players;
    const ids = clients[0].room().players.map((p) => p.id);
    const seq = clients.map(() => 0);
    let elapsed = 0;
    while (clients[0].room().playing && elapsed < 900_000) {
      vi.advanceTimersByTime(50);
      elapsed += 50;
      const s = clients[0].snaps.at(-1)?.s;
      if (!s || (s.ph !== "play" && s.ph !== "goal")) continue;
      players.forEach((p, i) => {
        const team = p.team === "do" ? 0 : 1;
        if (!opts.active(team, i)) return;
        const ci = ids.indexOf(p.id);
        clients[ci].send({ t: "act", a: { k: "input", ...bot(s, i, team, elapsed), seq: ++seq[ci] } });
      });
    }
    return { clients, elapsed };
  }

  it("1v1: một bên tấn công, thắng 3–0 nhờ giới hạn bàn; snapshot 20 lần/giây", () => {
    const { clients } = play(2, { goals: 3, minutes: 5, active: (t) => t === 0 });
    const v = clients[0].view();
    expect(clients[0].room().playing).toBe(false);
    expect(v.phase).toBe("over");
    expect(v.score[0]).toBe(3);
    expect(v.winner).toBe("do");
    expect(v.result).toHaveLength(2);
    expect(v.result!.map((r) => r.points)).toEqual([2, 0]);
    expect(v.players.find((p) => p.team === "do")!.goals + v.players.find((p) => p.team === "xanh")!.own).toBe(3);
    expect(clients[1].events.filter((e) => e.k === "goal")).toHaveLength(3);
    const snaps = clients[1].snaps;
    const mid = snaps[Math.floor(snaps.length / 2)].at;
    const inSecond = snaps.filter((x) => x.at >= mid && x.at < mid + 1000).length;
    expect(inSecond).toBeGreaterThanOrEqual(19);
    expect(inSecond).toBeLessThanOrEqual(21);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });

  it("3v3: cả hai đội đá hết giờ, có kết quả đủ 6 người, đội thắng lên trên", () => {
    const { clients } = play(6, { goals: 0, minutes: 2, active: (_t, i) => i % 3 === 0 });
    const v = clients[0].view();
    expect(v.phase).toBe("over");
    expect(v.players).toHaveLength(6);
    expect(v.score[0]).not.toBe(v.score[1]);
    expect(v.result).toHaveLength(6);
    const winIds = v.players.filter((p) => p.team === v.winner).map((p) => p.id);
    expect(v.result!.slice(0, 3).map((r) => r.id).sort()).toEqual(winIds.sort());
    expect(v.result!.map((r) => r.points)).toEqual([2, 2, 2, 0, 0, 0]);
    expect(clients[0].room().players.map((p) => p.score).sort()).toEqual([0, 0, 0, 2, 2, 2]);
    // Ván mới quay về pha chuẩn bị.
    clients[0].send({ t: "start" });
    expect(clients[0].view().phase).toBe("setup");
    clients.forEach((c) => c.close());
  });
});
