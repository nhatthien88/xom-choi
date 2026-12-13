import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ranked } from "../shared/protocol.ts";
import type { Host } from "../server/games/types.ts";
import { VodaiNet } from "../client/src/games/vodai-net.ts";
import { INTRO_MS, KO_MS, OVER_MS, PICKED_MS, ROUND_MS, VodaiGame } from "../server/games/vodai.ts";
import {
  B_BLOCK,
  B_DOWN,
  B_H,
  B_L,
  B_RIGHT,
  B_S1,
  B_ULT,
  CHARS,
  type CharId,
  cloneWorld,
  COMBO_CAP,
  comboScale,
  hurtBox,
  type Input,
  MAX_HP,
  MIN_SCALE,
  newWorld,
  PARRY_WIN,
  type SimEvent,
  stepWorld,
  THROW_DMG,
  TICK_MS,
  type World,
} from "../server/games/vodai-sim.ts";

const ticks = (ms: number) => Math.ceil(ms / TICK_MS);

/** Hai người đứng cách nhau `gap`, người 0 bên trái, đã mở khoá. */
function duel(c0: CharId, c1: CharId, gap: number, mp: [number, number] = [0, 0]): World {
  const w = newWorld(c0, c1, mp);
  w.f[0].x = 800 - gap / 2;
  w.f[1].x = 800 + gap / 2;
  w.lock = 0;
  return w;
}

type Plan = Record<number, [Input?, Input?]>;
const press = (p: number, h = 0): Input => ({ h: h | p, p });
const hold = (h: number): Input => ({ h, p: 0 });

/** Chạy `n` bước; `plan[k]` là input ở bước k, `held` là nút giữ suốt. */
function run(w: World, n: number, plan: Plan = {}, held: [number, number] = [0, 0]) {
  const ev: SimEvent[] = [];
  for (let k = 0; k < n; k++) {
    const p = plan[k] ?? [];
    const inp: Input[] = [0, 1].map((i) => {
      const x = p[i];
      return { h: (x?.h ?? 0) | held[i], p: x?.p ?? 0 };
    });
    ev.push(...stepWorld(w, inp));
  }
  return ev;
}

describe("Võ đài — va chạm đòn", () => {
  it("đòn nhẹ trúng trong tầm, gây choáng và đẩy lùi; ngoài tầm thì hụt", () => {
    const w = duel("kiem", "kiem", 110);
    const mv = CHARS.kiem.moves.l1;
    const x1 = w.f[1].x;
    const ev = run(w, mv.su + 2, { 0: [press(B_L)] });
    expect(w.f[1].hp).toBe(MAX_HP - mv.dmg);
    expect(w.f[1].s).toBe("hit");
    expect(ev.some((e) => e.k === "hit" && e.a === 0)).toBe(true);
    run(w, 10);
    expect(w.f[1].x).toBeGreaterThan(x1);

    const far = duel("kiem", "kiem", 400);
    run(far, 40, { 0: [press(B_L)] });
    expect(far.f[1].hp).toBe(MAX_HP);
  });

  it("đòn chỉ có hiệu lực trong các bước active, không trúng ở startup", () => {
    const w = duel("thuong", "kiem", 200);
    const mv = CHARS.thuong.moves.h;
    run(w, mv.su - 1, { 0: [press(B_H)] });
    expect(w.f[1].hp).toBe(MAX_HP);
    run(w, 3);
    expect(w.f[1].hp).toBe(MAX_HP - mv.dmg);
  });

  it("thương thủ với xa hơn quyền sư", () => {
    const reach = (c: CharId) => CHARS[c].moves.l1.box![2];
    expect(reach("thuong")).toBeGreaterThan(reach("kiem"));
    expect(reach("kiem")).toBeGreaterThan(reach("quyen"));
    const w = duel("thuong", "quyen", 190);
    run(w, 14, { 0: [press(B_L)], 1: [press(B_L)] });
    expect(w.f[1].hp).toBeLessThan(MAX_HP);
    expect(w.f[0].hp).toBe(MAX_HP);
  });

  it("đánh hụt bị phạt: tay đang vươn ra cũng nhận đòn", () => {
    const w = duel("kiem", "thuong", 230);
    // Kiếm khách chém hụt, thương thủ đâm trúng lúc tay kiếm còn duỗi.
    run(w, 22, { 0: [press(B_H)], 6: [undefined, press(B_L)] });
    expect(w.f[0].hp).toBeLessThan(MAX_HP);
  });
});

describe("Võ đài — đỡ và phản đòn", () => {
  it("giữ đỡ thì không mất máu với đòn thường, chỉ bị đẩy và choáng đỡ", () => {
    const w = duel("kiem", "kiem", 110);
    // Bấm đỡ từ sớm để hết khung phản đòn rồi giữ.
    run(w, 40, { 0: [undefined, press(B_BLOCK)] }, [0, B_BLOCK]);
    const ev = run(w, 12, { 0: [press(B_L)] }, [0, B_BLOCK]);
    expect(w.f[1].hp).toBe(MAX_HP);
    expect(w.f[1].s).toBe("block");
    expect(ev.some((e) => e.k === "block")).toBe(true);
  });

  it("đỡ đứng không chặn được đòn thấp, đỡ cúi thì chặn được", () => {
    const stand = duel("kiem", "kiem", 110);
    run(stand, 40, { 0: [undefined, press(B_BLOCK)] }, [0, B_BLOCK]);
    run(stand, 14, { 0: [press(B_L, B_DOWN)] }, [B_DOWN, B_BLOCK]);
    expect(stand.f[1].hp).toBeLessThan(MAX_HP);

    const low = duel("kiem", "kiem", 110);
    run(low, 40, { 0: [undefined, press(B_BLOCK)] }, [0, B_BLOCK | B_DOWN]);
    run(low, 14, { 0: [press(B_L, B_DOWN)] }, [B_DOWN, B_BLOCK | B_DOWN]);
    expect(low.f[1].hp).toBe(MAX_HP);
  });

  it("kỹ năng bị đỡ vẫn mất một ít máu (chip)", () => {
    const w = duel("kiem", "kiem", 200, [100, 0]);
    run(w, 40, { 0: [undefined, press(B_BLOCK)] }, [0, B_BLOCK]);
    run(w, 30, { 0: [press(B_S1)] }, [0, B_BLOCK]);
    const hp = w.f[1].hp;
    expect(hp).toBeLessThan(MAX_HP);
    expect(hp).toBeGreaterThan(MAX_HP - CHARS.kiem.moves.s1.dmg * 0.5);
  });

  it(`bấm đỡ đúng lúc (trong ${PARRY_WIN} bước ≈ 150ms) thì phản đòn: kẻ tấn công choáng`, () => {
    const w = duel("kiem", "kiem", 110);
    const su = CHARS.kiem.moves.l1.su;
    const ev = run(w, su + 3, { 0: [press(B_L)], [su - 3]: [undefined, press(B_BLOCK)] }, [0, 0]);
    expect(ev.some((e) => e.k === "parry" && e.a === 1)).toBe(true);
    expect(w.f[0].s).toBe("stun");
    expect(w.f[1].hp).toBe(MAX_HP);
    // Đang choáng thì bị đánh trả trúng.
    run(w, 50, { 1: [undefined, press(B_H)] });
    expect(w.f[0].hp).toBeLessThan(MAX_HP);
  });

  it("bấm đỡ liên tục không ra phản đòn", () => {
    const w = duel("kiem", "kiem", 110);
    const su = CHARS.kiem.moves.l1.su;
    // Bấm lần 1 quá sớm, lần 2 sát giờ nhưng còn trong thời gian chờ → chỉ là đỡ thường.
    const plan: Plan = { 0: [undefined, press(B_BLOCK)], 12: [undefined, press(B_BLOCK)] };
    plan[16 - su] = [press(B_L)];
    const ev = run(w, 22, plan, [0, B_BLOCK]);
    expect(ev.some((e) => e.k === "parry")).toBe(false);
    expect(ev.some((e) => e.k === "block")).toBe(true);
  });

  it("ném khi áp sát phá được thế đỡ", () => {
    const w = duel("quyen", "kiem", 70);
    run(w, 40, { 0: [undefined, press(B_BLOCK)] }, [0, B_BLOCK]);
    run(w, 6, { 0: [press(B_H, B_RIGHT)] }, [0, B_BLOCK]);
    expect(w.f[1].s).toBe("thrown");
    run(w, 30, {}, [0, B_BLOCK]);
    expect(w.f[1].hp).toBe(MAX_HP - THROW_DMG);
    run(w, 120);
    expect(w.f[1].s).not.toBe("thrown");
  });
});

describe("Võ đài — combo và giới hạn", () => {
  it("nhẹ–nhẹ–nặng nối được thành combo 3 đòn, sát thương giảm dần", () => {
    const w = duel("kiem", "kiem", 100);
    const m = CHARS.kiem.moves;
    const plan: Plan = {};
    for (let k = 0; k < 60; k += 4) plan[k] = [press(k < 24 ? B_L : B_H)];
    const ev = run(w, 70, plan);
    const hits = ev.filter((e) => e.k === "hit" && e.a === 0);
    expect(hits.map((e) => e.c)).toEqual([1, 2, 3]);
    const exp = [m.l1.dmg, Math.round(m.l2.dmg * comboScale(1)), Math.round(m.h3.dmg * comboScale(2))];
    expect(hits.map((e) => e.p)).toEqual(exp);
    expect(w.f[1].hp).toBe(MAX_HP - exp.reduce((a, b) => a + b));
    // Đòn kết của chuỗi làm ngã.
    expect(["air", "down", "getup"]).toContain(w.f[1].s);
  });

  it("quyền sư nối được 5 đòn (4 nhẹ + 1 nặng)", () => {
    const w = duel("quyen", "kiem", 80);
    const plan: Plan = {};
    for (let k = 0; k < 80; k += 3) plan[k] = [press(k < 50 ? B_L : B_H)];
    const ev = run(w, 90, plan);
    expect(ev.filter((e) => e.k === "hit" && e.a === 0).length).toBe(5);
  });

  it("hệ số sát thương combo giảm nhưng không dưới mức sàn", () => {
    expect(comboScale(0)).toBe(1);
    expect(comboScale(3)).toBeCloseTo(0.7);
    expect(comboScale(50)).toBe(MIN_SCALE);
    expect(comboScale(50, true)).toBeGreaterThan(MIN_SCALE);
  });

  it(`combo chạm ${COMBO_CAP} đòn thì đối thủ bị hất ngã và miễn đòn tới khi dậy`, () => {
    const w = duel("kiem", "kiem", 110);
    w.f[1].cmb = COMBO_CAP - 1;
    w.f[1].s = "hit";
    w.f[1].hs = 30;
    run(w, CHARS.kiem.moves.l1.su + 2, { 0: [press(B_L)] });
    expect(w.f[1].s).toBe("air");
    expect(w.f[1].kd).toBe(2);
    expect(hurtBox(w.f[1])).toBeNull();
    const hp = w.f[1].hp;
    run(w, 10, { 0: [press(B_L)] });
    expect(w.f[1].hp).toBe(hp);
  });

  it("ngã xuống rồi tự bật dậy, lúc nằm không bị đánh", () => {
    const w = duel("kiem", "kiem", 110);
    run(w, 30, { 0: [press(B_H, B_DOWN)] }, [0, 0]);
    expect(["air", "down"]).toContain(w.f[1].s);
    let sawDown = false;
    for (let k = 0; k < 200 && w.f[1].s !== "idle"; k++) {
      run(w, 1);
      if (w.f[1].s === "down") {
        sawDown = true;
        expect(hurtBox(w.f[1])).toBeNull();
      }
    }
    expect(sawDown).toBe(true);
    expect(w.f[1].s).toBe("idle");
    expect(w.f[1].cmb).toBe(0);
  });
});

describe("Võ đài — nội lực, kỹ năng, tuyệt chiêu", () => {
  it("thiếu nội lực thì không ra kỹ năng; đủ thì trừ nội lực và tính hồi chiêu", () => {
    const w = duel("kiem", "kiem", 300);
    run(w, 2, { 0: [press(B_S1)] });
    expect(w.f[0].s).not.toBe("atk");
    const w2 = duel("kiem", "kiem", 300, [50, 0]);
    run(w2, 2, { 0: [press(B_S1)] });
    expect(w2.f[0].s).toBe("atk");
    expect(w2.f[0].mv).toBe("s1");
    expect(w2.f[0].mp).toBeLessThan(50 - CHARS.kiem.moves.s1.cost! + 1);
    expect(w2.f[0].cd[0]).toBeGreaterThan(0);
    run(w2, 80);
    run(w2, 2, { 0: [press(B_S1)] });
    expect(w2.f[0].s).not.toBe("atk");
  });

  it("đánh trúng và bị trúng đều tích nội lực", () => {
    const w = duel("kiem", "kiem", 110);
    run(w, 10, { 0: [press(B_L)] });
    expect(w.f[0].mp).toBeGreaterThan(2);
    expect(w.f[1].mp).toBeGreaterThan(2);
  });

  it("tuyệt chiêu tốn đầy nội lực, tối màn hình và đánh nhiều đòn", () => {
    const w = duel("quyen", "kiem", 120, [100, 0]);
    const ev = run(w, 150, { 0: [press(B_ULT)] });
    expect(ev.some((e) => e.k === "ult")).toBe(true);
    expect(w.f[0].mp).toBeLessThan(5);
    expect(ev.filter((e) => e.k === "hit" && e.a === 0).length).toBeGreaterThanOrEqual(5);
  });

  it("ninja phóng phi tiêu trúng từ xa; ảnh bộ dịch chuyển ra sau lưng", () => {
    const w = duel("ninja", "thuong", 500, [100, 0]);
    run(w, 70, { 0: [press(B_S1)] });
    expect(w.f[1].hp).toBeLessThan(MAX_HP);
    const t = duel("ninja", "kiem", 300, [100, 0]);
    const ev = run(t, 12, { 0: [press(B_S1 << 1)] });
    expect(ev.some((e) => e.k === "tele")).toBe(true);
    expect(t.f[0].x).toBeGreaterThan(t.f[1].x);
  });

  it("mô phỏng tất định (client đoán giống hệt server)", () => {
    const a = duel("thuong", "ninja", 260, [60, 60]);
    const b = cloneWorld(a);
    const plan: Plan = { 0: [press(B_L), press(B_RIGHT, B_RIGHT)], 9: [press(B_H)], 20: [undefined, press(B_S1)], 31: [press(B_S1)] };
    run(a, 120, plan);
    run(b, 120, plan);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

class FakeHost implements Host {
  out: Ranked[] | null = null;
  said: string[] = [];
  emits: unknown[] = [];
  off = new Set<string>();
  private s = 1;
  update() {}
  emit(e: unknown) {
    this.emits.push(e);
  }
  say(t: string) {
    this.said.push(t);
  }
  online(id: string) {
    return !this.off.has(id);
  }
  isHost(id: string) {
    return id === "a";
  }
  finish(r: Ranked[]) {
    this.out = r;
  }
  rng() {
    this.s = (this.s * 16807) % 2147483647;
    return this.s / 2147483647;
  }
}

describe("Võ đài — hiệp và trận", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const seats = (n: number) => ["a", "b", "c", "d"].slice(0, n).map((id) => ({ id, name: id.toUpperCase() }));

  function lockIn(g: VodaiGame) {
    g.act(g.fighters[0], { k: "pick", c: "kiem", lock: true });
    g.act(g.fighters[1], { k: "pick", c: "quyen", lock: true });
    for (let k = 0; k < ticks(PICKED_MS + INTRO_MS) + 2; k++) g.step();
    expect(g.phase).toBe("fight");
  }

  /** Người `who` hạ gục đối thủ bằng một đòn nhẹ. */
  function koRound(g: VodaiGame, who: 0 | 1) {
    const w = g.world;
    w.f[who].x = 800;
    w.f[who ? 0 : 1].x = 800 + (who ? -110 : 110);
    w.f[who ? 0 : 1].hp = 10;
    g.act(g.fighters[who], { k: "in", h: B_L, p: B_L, seq: 1000 + g.tick });
    for (let k = 0; k < 20 && g.phase === "fight"; k++) g.step();
    g.act(g.fighters[who], { k: "in", h: 0, p: 0, seq: 1001 + g.tick });
    expect(g.phase).toBe("ko");
    for (let k = 0; k < ticks(KO_MS) + 2; k++) g.step();
  }

  it("3 hiệp thắng 2: K.O. hai hiệp thì thắng trận", () => {
    const h = new FakeHost();
    const g = new VodaiGame(seats(2), h);
    lockIn(g);
    koRound(g, 0);
    expect(g.wins).toEqual([1, 0]);
    expect(g.phase).toBe("intro");
    expect(g.round).toBe(2);
    for (let k = 0; k < ticks(INTRO_MS) + 2; k++) g.step();
    koRound(g, 0);
    expect(g.phase).toBe("over");
    expect(g.matchWin).toBe(0);
    expect(g.players.find((p) => p.id === "a")!.wins).toBe(1);
    g.dispose();
  });

  it("hết giờ thì ai nhiều máu hơn thắng hiệp", () => {
    const h = new FakeHost();
    const g = new VodaiGame(seats(2), h);
    lockIn(g);
    g.world.f[0].hp = 400;
    for (let k = 0; k < ticks(ROUND_MS) + 5 && g.phase === "fight"; k++) g.step();
    expect(g.phase).toBe("ko");
    expect(g.rounds[0]).toMatchObject({ win: 1, why: "time" });
    g.dispose();
  });

  it("phòng >2 người: người thắng ở lại, người thua xuống cuối hàng chờ", () => {
    const h = new FakeHost();
    const g = new VodaiGame(seats(4), h);
    expect(g.fighters).toEqual(["a", "b"]);
    expect(g.queue).toEqual(["c", "d"]);
    expect(() => g.act("c", { k: "pick", c: "kiem" })).toThrow();
    lockIn(g);
    koRound(g, 1);
    for (let k = 0; k < ticks(INTRO_MS) + 2; k++) g.step();
    koRound(g, 1);
    expect(g.phase).toBe("over");
    for (let k = 0; k < ticks(OVER_MS) + 2; k++) g.step();
    expect(g.phase).toBe("pick");
    expect(g.fighters).toEqual(["c", "b"]);
    expect(g.queue).toEqual(["d", "a"]);
    expect(g.picks[1]).toBe("quyen");
    g.dispose();
  });

  it("người thắng rời lúc hết trận: người thua giữ phía của mình, người chờ vào đánh", () => {
    const h = new FakeHost();
    const g = new VodaiGame(seats(4), h);
    lockIn(g);
    koRound(g, 1);
    for (let k = 0; k < ticks(INTRO_MS) + 2; k++) g.step();
    koRound(g, 1);
    expect(g.phase).toBe("over");
    h.off.add("b");
    for (let k = 0; k < ticks(OVER_MS) + 2; k++) g.step();
    expect(g.phase).toBe("pick");
    expect(g.fighters).toEqual(["a", "c"]);
    expect(g.queue).toEqual(["d", "b"]);
    g.dispose();
  });

  it("cả hai người đánh rời mà chỉ còn 1 người chờ thì giữ người đó trong hàng chờ tới khi đủ người", () => {
    const h = new FakeHost();
    const g = new VodaiGame(seats(4), h);
    lockIn(g);
    koRound(g, 1);
    for (let k = 0; k < ticks(INTRO_MS) + 2; k++) g.step();
    koRound(g, 1);
    h.off.add("a");
    h.off.add("b");
    h.off.add("d");
    for (let k = 0; k < ticks(OVER_MS) + ticks(3000); k++) g.step();
    expect(g.phase).toBe("over");
    expect(g.queue).toEqual(["c", "d"]);
    h.off.delete("d");
    for (let k = 0; k < ticks(1500); k++) g.step();
    expect(g.phase).toBe("pick");
    expect(new Set(g.fighters)).toEqual(new Set(["c", "d"]));
    expect(new Set(g.queue)).toEqual(new Set(["a", "b"]));
    g.dispose();
  });

  it("người đánh rời đi lúc chọn nhân vật thì người chờ lên thay; chủ phòng kết thúc thì xếp hạng theo số trận thắng", () => {
    const h = new FakeHost();
    const g = new VodaiGame(seats(3), h);
    h.off.add("b");
    g.presence();
    expect(g.fighters).toEqual(["a", "c"]);
    h.off.delete("b");
    lockIn(g);
    koRound(g, 0);
    for (let k = 0; k < ticks(INTRO_MS) + 2; k++) g.step();
    koRound(g, 0);
    expect(() => g.act("c", { k: "stop" })).toThrow();
    g.act("a", { k: "stop" });
    expect(h.out?.[0]).toMatchObject({ id: "a", points: 1 });
    g.dispose();
  });
});

describe("Võ đài — gửi input", () => {
  it("bấm/thả 100 lần trong 1 giây vẫn gửi không quá 32 gói", () => {
    const sent: { h: number }[] = [];
    const n = new VodaiNet(0, (a) => sent.push(a as { h: number }));
    for (let k = 0; k < 100; k++) {
      if (k % 2) n.release(B_L);
      else n.press(B_L);
      n.advance(k * 10, 10);
    }
    expect(sent.length).toBeGreaterThan(10);
    expect(sent.length).toBeLessThanOrEqual(32);
  });

  it("giữ phím 2 giây không đổi thì gửi lại định kỳ", () => {
    const sent: { h: number }[] = [];
    const n = new VodaiNet(0, (a) => sent.push(a as { h: number }));
    n.press(B_RIGHT);
    for (let ms = 0; ms < 2000; ms += 16) n.advance(ms, 16);
    expect(sent.length).toBeGreaterThanOrEqual(7);
    expect(sent.every((x) => x.h & B_RIGHT)).toBe(true);
    const before = sent.length;
    n.release(B_RIGHT);
    for (let ms = 2000; ms < 3000; ms += 16) n.advance(ms, 16);
    expect(sent.length).toBe(before + 1);
    expect(sent.at(-1)!.h).toBe(0);
  });
});
