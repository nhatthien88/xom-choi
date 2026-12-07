import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { BOM_MAPS, collide, DASH_CD, DASH_MS, DASH_SPEED, fuseMs, MAP_IDS, type MapId, PLAYER_R, SKIN_IDS, SPEED, TAG_DIST, TICK_MS } from "../server/games/bom-maps.ts";
import { BOOM_MS, type BomEvent, BomGame, type BomSnap, type BomView, COUNT_MS, F_ALIVE, KNOCK_MS, NO_BACK_MS, NO_TAG_MS } from "../server/games/bom.ts";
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

function makeGame(n: number, map: MapId = "santruong", seed = 7) {
  const ids = [...Array(n)].map((_, i) => `p${i}`);
  const away = new Set<string>();
  const said: string[] = [];
  const events: BomEvent[] = [];
  let result: { id: string; points: number; note?: string }[] | null = null;
  const host: Host = {
    update() {},
    emit: (e) => void events.push(e as BomEvent),
    say: (t) => void said.push(t),
    online: (id) => !away.has(id),
    isHost: (id) => id === ids[0],
    finish: (r) => void (result = r),
    rng: rng(seed),
  };
  const game = new BomGame(
    ids.map((id) => ({ id, name: id.toUpperCase() })),
    host,
  );
  ids.forEach((id, i) => game.act(id, { k: "skin", skin: SKIN_IDS[i] }));
  game.act(ids[0], { k: "map", map });
  game.act(ids[0], { k: "begin" });
  const step = (k: number) => {
    for (let i = 0; i < k; i++) game.step();
  };
  const P = (id: string) => game.players.find((p) => p.id === id)!;
  const holderId = () => game.players[game.holder]?.id ?? null;
  const toRun = () => {
    for (let i = 0; i < ticks(COUNT_MS) + 2 && game.phase === "count"; i++) game.step();
    expect(game.phase).toBe("run");
  };
  /** Đặt người chơi vào chỗ trống, người còn lại xếp xa nhau. */
  const place = (pos: Record<string, [number, number]>) => {
    const far: [number, number][] = [
      [140, 820],
      [1460, 820],
      [1460, 90],
      [140, 90],
      [800, 860],
    ];
    let k = 0;
    for (const p of game.players) {
      const [x, y] = pos[p.id] ?? far[k++];
      p.x = x;
      p.y = y;
    }
  };
  return { game, ids, away, said, events, result: () => result, step, P, holderId, toRun, place };
}

describe("Chuyền bom — chuyền khi chạm", () => {
  it("chuyền bom khi chạm, sau 0,5 giây miễn chạm, ngòi tính lại", () => {
    const g = makeGame(3);
    g.toRun();
    const h = g.holderId()!;
    const other = g.ids.find((id) => id !== h)!;
    g.place({ [h]: [700, 560], [other]: [740, 560] });
    // Vừa nhận bom: 0,5 giây đầu chạm cũng không chuyền.
    g.step(ticks(NO_TAG_MS) - 2);
    expect(g.holderId()).toBe(h);
    const fuseBefore = g.game.fuse;
    expect(fuseBefore).toBeLessThan(fuseMs(0, 0));
    while (g.holderId() === h) g.step(1);
    expect(g.holderId()).toBe(other);
    expect(g.game.now - g.game.roundStart).toBeGreaterThanOrEqual(NO_TAG_MS);
    expect(g.game.fuse).toBe(fuseMs(0, 0));
    expect(g.events.some((e) => e.k === "pass" && e.from === h && e.to === other)).toBe(true);
  });

  it("không chuyền ngược cho người vừa chuyền trong 1 giây, nhưng chuyền cho người khác được sau 0,5 giây", () => {
    const g = makeGame(3);
    g.toRun();
    const a = g.holderId()!;
    const [b, c] = g.ids.filter((id) => id !== a);
    g.place({ [a]: [700, 560], [b]: [740, 560] });
    g.step(ticks(NO_TAG_MS) + 1);
    expect(g.holderId()).toBe(b);
    // Người nhận bị bật ra xa người chuyền.
    g.step(ticks(KNOCK_MS) + 1);
    expect(g.P(b).x - 740).toBeGreaterThan(DASH_SPEED * (KNOCK_MS / 1000) * 0.8);
    // Kéo B về sát A: chưa đủ 1 giây thì không trả lại.
    g.place({ [a]: [700, 560], [b]: [740, 560] });
    g.step(ticks(NO_BACK_MS) - ticks(KNOCK_MS) - 5);
    expect(g.holderId()).toBe(b);
    g.step(4);
    expect(g.holderId()).toBe(a);

    // Lần này C đứng gần B: sau 0,5 giây là chuyền được cho C dù A còn trong 1 giây cấm.
    g.place({ [a]: [700, 560], [b]: [740, 560], [c]: [660, 560] });
    const holdAt = g.game.holdSince;
    // A đang cầm, B vừa chuyền: A không trả lại B nhưng chạm C thì chuyền.
    while (g.holderId() === a) g.step(1);
    expect(g.holderId()).toBe(c);
    expect(g.game.now - holdAt).toBeGreaterThanOrEqual(NO_TAG_MS - TICK_MS);
    expect(g.game.now - holdAt).toBeLessThan(NO_BACK_MS);
  });
});

describe("Chuyền bom — ngòi và nổ", () => {
  it("ngòi rút ngắn theo số người bị loại và theo thời gian, tối thiểu 4 giây", () => {
    expect(fuseMs(0, 0)).toBe(10_000);
    expect(fuseMs(1, 0)).toBe(8500);
    expect(fuseMs(2, 19_999)).toBe(7000);
    expect(fuseMs(0, 20_000)).toBe(9000);
    expect(fuseMs(1, 45_000)).toBe(6500);
    expect(fuseMs(3, 0)).toBe(5500);
    expect(fuseMs(4, 0)).toBe(4000);
    expect(fuseMs(0, 600_000)).toBe(4000);
  });

  it("ngòi sau khi chuyền dùng mức tối đa hiện tại của vòng", () => {
    const g = makeGame(3);
    g.toRun();
    const h = g.holderId()!;
    const other = g.ids.find((id) => id !== h)!;
    // Giả như vòng đã chạy 41 giây.
    g.game.roundStart = g.game.now - 41_000;
    g.place({ [h]: [700, 560], [other]: [740, 560] });
    while (g.holderId() === h) g.step(1);
    expect(g.holderId()).toBe(other);
    expect(g.game.fuse).toBe(8000);
  });

  it("nổ thì loại người cầm bom, nghỉ 2 giây rồi về điểm xuất phát với người cầm bom mới", () => {
    const g = makeGame(3);
    g.toRun();
    const h = g.holderId()!;
    expect(g.game.fuse).toBe(10_000);
    g.place({});
    g.step(ticks(10_000) - 2);
    expect(g.P(h).alive).toBe(true);
    g.step(3);
    expect(g.P(h).alive).toBe(false);
    expect(g.game.phase).toBe("boom");
    expect(g.events.some((e) => e.k === "boom" && e.id === h)).toBe(true);
    expect(g.said.some((t) => t.includes("bị nổ"))).toBe(true);
    // Người chết không bị chuyền bom và không di chuyển.
    g.game.act(h, { k: "input", dx: 1, dy: 0, seq: 99 });
    g.step(ticks(BOOM_MS) - 2);
    expect(g.game.phase).toBe("boom");
    while (g.game.phase === "boom") g.step(1);
    expect(g.game.phase).toBe("run");
    expect(g.game.round).toBe(2);
    const spawns = BOM_MAPS.santruong.spawns.map(([x, y]) => `${x},${y}`);
    for (const p of g.game.players.filter((p) => p.alive)) expect(spawns).toContain(`${p.x},${p.y}`);
    expect(g.game.players[g.game.holder].alive).toBe(true);
    expect(g.game.fuse).toBe(8500);
  });

  it("người sống cuối cùng thắng, xếp hạng theo thứ tự bị loại", () => {
    const g = makeGame(4);
    g.toRun();
    const order: string[] = [];
    while (g.game.phase !== "over") {
      if (g.game.phase === "run") {
        const h = g.holderId();
        if (h && !order.includes(h)) order.push(h);
        g.place({});
      }
      g.step(1);
    }
    expect(order).toHaveLength(3);
    const winner = g.ids.find((id) => !order.includes(id))!;
    const res = g.result()!;
    expect(res.map((r) => r.id)).toEqual([winner, ...[...order].reverse()]);
    expect(res.map((r) => r.points)).toEqual([3, 2, 1, 0]);
    expect(res[0].note).toBe("Sống sót");
    expect(res[3].note).toBe("Nổ thứ 1");
    expect(g.game.view(g.ids[0]).result).toEqual(res);
  });
});

describe("Chuyền bom — di chuyển", () => {
  it("không đi xuyên chướng ngại vật tròn, chữ nhật và biên", () => {
    const g = makeGame(2);
    g.toRun();
    const [a, b] = g.ids;
    g.game.holder = g.game.players.findIndex((p) => p.id === b);
    g.place({ [a]: [700, 450], [b]: [140, 820] });
    // Chạy thẳng vào cột cờ (tròn, r 22 ở x 800).
    g.game.act(a, { k: "input", dx: 1, dy: 0, seq: 1 });
    g.step(ticks(1500));
    expect(g.P(a).x).toBeLessThanOrEqual(800 - 22 - PLAYER_R + 0.01);
    expect(Math.abs(g.P(a).y - 450)).toBeLessThan(1);
    // Ghế đá (chữ nhật 136×40 ở 800,205), chạy từ trên xuống.
    g.place({ [a]: [800, 120], [b]: [140, 820] });
    g.game.act(a, { k: "input", dx: 0, dy: 1, seq: 2 });
    g.step(ticks(1000));
    expect(g.P(a).y).toBeLessThanOrEqual(205 - 20 - PLAYER_R + 0.01);
    // Biên trái và biên dưới.
    g.place({ [a]: [330, 820], [b]: [1460, 90] });
    g.game.act(a, { k: "input", dx: -1, dy: 1, seq: 3 });
    g.step(ticks(3000));
    expect(g.P(a).x).toBeCloseTo(PLAYER_R, 5);
    expect(g.P(a).y).toBeCloseTo(900 - PLAYER_R, 5);
  });

  it("bãi biển: không đi xuống biển ở dải trên cùng", () => {
    const g = makeGame(2, "baibien");
    g.toRun();
    const [a, b] = g.ids;
    g.game.holder = g.game.players.findIndex((p) => p.id === b);
    g.place({ [a]: [900, 250], [b]: [140, 820] });
    g.game.act(a, { k: "input", dx: 0, dy: -1, seq: 1 });
    g.step(ticks(2000));
    expect(g.P(a).y).toBeCloseTo(120 + PLAYER_R, 5);
  });

  it("điểm xuất phát và chỗ giày đều ở chỗ trống, xuất phát không chạm nhau", () => {
    for (const id of MAP_IDS) {
      const m = BOM_MAPS[id];
      for (const [x, y] of [...m.spawns, ...m.shoeSpots]) {
        const s = { x, y };
        collide(s, m);
        expect([id, s.x, s.y]).toEqual([id, x, y]);
      }
      expect(m.spawns).toHaveLength(5);
      for (let i = 0; i < m.spawns.length; i++)
        for (let j = i + 1; j < m.spawns.length; j++) expect(Math.hypot(m.spawns[i][0] - m.spawns[j][0], m.spawns[i][1] - m.spawns[j][1])).toBeGreaterThan(TAG_DIST * 3);
    }
  });

  it("người cầm bom chạy nhanh hơn 15%", () => {
    const g = makeGame(2);
    g.toRun();
    const h = g.holderId()!;
    const o = g.ids.find((id) => id !== h)!;
    g.place({ [h]: [330, 560], [o]: [330, 820] });
    g.game.act(h, { k: "input", dx: 1, dy: 0, seq: 1 });
    g.game.act(o, { k: "input", dx: 1, dy: 0, seq: 1 });
    g.step(ticks(1000));
    const dh = g.P(h).x - 330;
    const dOther = g.P(o).x - 330;
    expect(dh / dOther).toBeCloseTo(1.15, 2);
    expect(dOther).toBeCloseTo(SPEED * ticks(1000) * (TICK_MS / 1000), 0);
  });

  it("lướt đi xa hơn chạy, hồi chiêu 4 giây", () => {
    const g = makeGame(2);
    g.toRun();
    const h = g.holderId()!;
    const a = g.ids.find((id) => id !== h)!;
    g.place({ [a]: [330, 560], [h]: [1460, 90] });
    g.game.act(a, { k: "input", dx: 1, dy: 0, dash: true, seq: 1 });
    g.step(ticks(DASH_MS));
    const dashed = g.P(a).x - 330;
    expect(dashed).toBeGreaterThan(DASH_SPEED * (DASH_MS / 1000) * 0.9);
    expect(g.P(a).dashCd).toBeGreaterThan(DASH_CD - 300);
    // Lướt lại ngay thì không được.
    let x = g.P(a).x;
    g.game.act(a, { k: "input", dx: 1, dy: 0, dash: true, seq: 2 });
    g.step(ticks(DASH_MS));
    expect(g.P(a).x - x).toBeLessThan(SPEED * (DASH_MS / 1000) * 1.3);
    // Hết hồi chiêu thì lướt được, lướt khi đứng yên đi theo hướng mặt.
    g.place({ [a]: [330, 560], [h]: [1460, 90] });
    g.game.act(a, { k: "input", dx: 0, dy: 0, seq: 3 });
    g.step(ticks(DASH_CD));
    expect(g.P(a).dashCd).toBe(0);
    x = g.P(a).x;
    g.game.act(a, { k: "input", dx: 0, dy: 0, dash: true, seq: 4 });
    g.step(ticks(DASH_MS) + 2);
    expect(g.P(a).x - x).toBeGreaterThan(DASH_SPEED * (DASH_MS / 1000) * 0.9);
  });
});

describe("Chuyền bom — input sai, spam và mất kết nối", () => {
  it("từ chối input sai, bỏ gói cũ, chuẩn hóa hướng", () => {
    const g = makeGame(2);
    g.toRun();
    const [a] = g.ids;
    for (const bad of [null, 5, { k: 1 }, { k: "input", dx: "1", dy: 0, seq: 1 }, { k: "input", dx: NaN, dy: 0, seq: 1 }, { k: "input", dx: 0, dy: Infinity, seq: 1 }, { k: "input", dx: 50, dy: 0, seq: 1 }, { k: "input", dx: 0, dy: 0, seq: -1 }, { k: "input", dx: 0, dy: 0, seq: 1.5 }, { k: "input", dx: 0, dy: 0 }, { k: "nope" }]) {
      expect(() => g.game.act(a, bad)).toThrow();
    }
    expect(() => g.game.act("ai-do", { k: "input", dx: 1, dy: 0, seq: 1 })).toThrow();
    expect(() => g.game.act(a, { k: "skin", skin: "meo" })).toThrow();
    g.game.act(a, { k: "input", dx: 1.5, dy: 1.5, seq: 5 });
    expect(Math.hypot(g.P(a).dx, g.P(a).dy)).toBeCloseTo(1, 6);
    // Gói đến muộn bị bỏ.
    g.game.act(a, { k: "input", dx: -1, dy: 0, seq: 4 });
    expect(g.P(a).dx).toBeGreaterThan(0);
    expect(g.P(a).ack).toBe(5);
    g.game.act(a, { k: "input", dx: 0.01, dy: 0, seq: 6 });
    expect([g.P(a).dx, g.P(a).dy]).toEqual([0, 0]);
  });

  it("spam input không làm chạy nhanh hơn", () => {
    const g = makeGame(2);
    g.toRun();
    const h = g.holderId()!;
    const a = g.ids.find((id) => id !== h)!;
    g.place({ [a]: [330, 560], [h]: [1460, 90] });
    let seq = 0;
    for (let t = 0; t < ticks(1000); t++) {
      for (let k = 0; k < 20; k++) g.game.act(a, { k: "input", dx: 1, dy: 0, dash: true, seq: ++seq });
      g.step(1);
    }
    // Một cú lướt + chạy thường trong phần còn lại của 1 giây.
    const max = DASH_SPEED * (DASH_MS / 1000) + SPEED * 1.0 + 1;
    expect(g.P(a).x - 330).toBeLessThan(max);
  });

  it("mất kết nối thì đứng yên, vẫn bị chuyền bom; phòng không còn ai thì dừng vòng mô phỏng", () => {
    const g = makeGame(2);
    g.toRun();
    const h = g.holderId()!;
    const a = g.ids.find((id) => id !== h)!;
    g.place({ [a]: [700, 560], [h]: [740, 560] });
    g.game.act(a, { k: "input", dx: -1, dy: 0, seq: 1 });
    g.away.add(a);
    g.game.presence();
    g.step(ticks(NO_TAG_MS) - 2);
    expect(g.P(a).x).toBe(700);
    g.step(3);
    expect(g.holderId()).toBe(a);
    expect((g.game as any).loop).not.toBeNull();
    g.away.add(h);
    g.game.presence();
    expect((g.game as any).loop).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    const t = g.game.tick;
    vi.advanceTimersByTime(5000);
    expect(g.game.tick).toBe(t);
    g.away.delete(h);
    g.game.presence();
    vi.advanceTimersByTime(1000);
    expect(g.game.tick).toBeGreaterThanOrEqual(t + 29);
    g.game.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("pha chuẩn bị: mỗi con một người, chủ phòng chọn map, hết giờ tự chọn", () => {
    const ids = ["a", "b", "c"];
    const host: Host = { update() {}, emit() {}, say() {}, online: (id) => id !== "c", isHost: (id) => id === "a", finish() {}, rng: rng(1) };
    const game = new BomGame(
      ids.map((id) => ({ id, name: id })),
      host,
    );
    game.act("a", { k: "skin", skin: "meo" });
    expect(() => game.act("b", { k: "skin", skin: "meo" })).toThrow();
    expect(() => game.act("b", { k: "skin", skin: "rong" })).toThrow();
    expect(() => game.act("b", { k: "map", map: "chotet" })).toThrow();
    expect(() => game.act("a", { k: "map", map: "sao hoa" })).toThrow();
    expect(() => game.act("a", { k: "begin" })).toThrow();
    game.act("b", { k: "skin", skin: "heo" });
    game.act("a", { k: "map", map: "baibien" });
    // c đang mất kết nối nên không cần chờ.
    game.act("a", { k: "begin" });
    const v = game.view("a") as BomView;
    expect(v.phase).toBe("count");
    expect(v.map).toBe("baibien");
    expect(new Set(v.players.map((p) => p.skin)).size).toBe(3);
    game.dispose();
  });
});

describe("Chuyền bom — cả ván qua Lobby", () => {
  function play(n: number, chase: boolean) {
    const lobby = new Lobby();
    const clients = [...Array(n)].map((_, i) => {
      let room: RoomInfo | null = null;
      let view: BomView | null = null;
      const snaps: { s: BomSnap; at: number }[] = [];
      const events: BomEvent[] = [];
      const session = lobby.connect(
        {
          send(m: S2C) {
            if (m.t === "room") room = m.room;
            if (m.t === "state" && m.game === "bom") view = m.view;
            if (m.t === "ev") {
              events.push(m.e);
              if (m.e.k === "snap") snaps.push({ s: m.e, at: Date.now() });
            }
          },
          close() {},
        },
        `10.0.1.${i + 1}`,
      );
      return { send: (m: C2S) => session.message(m), room: () => room!, view: () => view!, snaps, events, close: session.close };
    });
    clients[0].send({ t: "create", name: "P0", token: "token-bom-0-000000" });
    const code = clients[0].room().code;
    for (let i = 1; i < n; i++) clients[i].send({ t: "join", name: `P${i}`, token: `token-bom-${i}-000000`, code });
    clients[0].send({ t: "pick", game: "bom" });
    clients[0].send({ t: "start" });
    expect(clients[0].view().phase).toBe("setup");
    clients[0].send({ t: "act", a: { k: "map", map: "chotet" } });
    clients.forEach((c, i) => c.send({ t: "act", a: { k: "skin", skin: SKIN_IDS[i] } }));
    clients[0].send({ t: "act", a: { k: "begin" } });
    expect(clients[0].view().phase).toBe("count");

    const seq = clients.map(() => 0);
    let elapsed = 0;
    while (clients[0].room().playing && elapsed < 200_000) {
      vi.advanceTimersByTime(50);
      elapsed += 50;
      const s = clients[0].snaps.at(-1)?.s;
      if (chase && elapsed === 20_000) clients.forEach((c, i) => c.send({ t: "act", a: { k: "input", dx: 0, dy: 0, seq: ++seq[i] } }));
      if (!chase || !s || s.ph !== "run" || elapsed >= 20_000) continue;
      // Người cầm bom đuổi theo người gần nhất.
      const me = clients[0].room().players;
      const v = clients[0].view();
      const hi = s.h;
      const hp = s.p[hi];
      let best = -1;
      let bd = Infinity;
      s.p.forEach((q, j) => {
        if (j === hi || !(q[3] & F_ALIVE)) return;
        const d = Math.hypot(q[0] - hp[0], q[1] - hp[1]);
        if (d < bd) {
          bd = d;
          best = j;
        }
      });
      if (best < 0) continue;
      const ci = me.findIndex((p) => p.id === v.players[hi].id);
      const l = Math.hypot(s.p[best][0] - hp[0], s.p[best][1] - hp[1]) || 1;
      const dx = (s.p[best][0] - hp[0]) / l;
      const dy = (s.p[best][1] - hp[1]) / l;
      clients[ci].send({ t: "act", a: { k: "input", dx, dy, seq: ++seq[ci] } });
    }
    return clients;
  }

  it("2 người: có chuyền bom, nổ, có người thắng; snapshot khoảng 15 lần/giây", () => {
    const clients = play(2, true);
    const v = clients[0].view();
    expect(clients[0].room().playing).toBe(false);
    expect(v.phase).toBe("over");
    expect(v.result).toHaveLength(2);
    expect(v.result!.map((r) => r.points)).toEqual([1, 0]);
    expect(clients[0].events.some((e) => e.k === "pass")).toBe(true);
    expect(clients[1].events.some((e) => e.k === "boom")).toBe(true);
    const snaps = clients[1].snaps;
    const mid = snaps[Math.floor(snaps.length / 2)].at;
    const inSecond = snaps.filter((x) => x.at >= mid && x.at < mid + 1000).length;
    expect(inSecond).toBeGreaterThanOrEqual(14);
    expect(inSecond).toBeLessThanOrEqual(16);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });

  it("5 người: 4 lần nổ, xếp hạng đủ 5 người, ngòi ngắn dần", () => {
    const clients = play(5, false);
    const v = clients[0].view();
    expect(v.phase).toBe("over");
    expect(v.result).toHaveLength(5);
    expect(v.result!.map((r) => r.points)).toEqual([4, 3, 2, 1, 0]);
    const booms = clients[0].events.filter((e) => e.k === "boom");
    expect(booms).toHaveLength(4);
    const fuses = [...new Set(clients[0].snaps.filter((x) => x.s.ph === "run").map((x) => x.s.fm))];
    expect(fuses).toEqual([10_000, 8500, 7000, 5500]);
    const scores = clients[0].room().players.map((p) => p.score).sort();
    expect(scores).toEqual([0, 1, 2, 3, 4]);
    // Mất kết nối giữa chừng cũng không làm hỏng ván sau.
    clients[0].send({ t: "start" });
    expect(clients[0].view().phase).toBe("setup");
    clients.forEach((c) => c.close());
  });
});
