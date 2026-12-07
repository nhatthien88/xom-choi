import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { BURST, cleanStroke, createVeChung, DRAW_MS, layout, MAX_NUMS, MAX_PIECE, PICTURES, PROMPT_MS, RATE_MS, revealMs, type Stroke, TALLY_MS, titleFor, type VeChungView } from "../server/games/vechung.ts";
import { PROMPTS } from "../server/games/vechung-prompts.ts";
import type { Host } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view!: VeChungView;
  chat: string[] = [];
  errors: string[] = [];
  events: any[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(
    readonly lobby: Lobby,
    readonly name: string,
    readonly token = `token-${name}`,
  ) {
    this.session = lobby.connect({ send: (m) => this.on(m), close: () => {} });
  }
  on(m: S2C) {
    if (m.t === "room") this.room = m.room;
    else if (m.t === "state") this.view = m.view;
    else if (m.t === "chat") this.chat.push(m.msg.text);
    else if (m.t === "err") this.errors.push(m.msg);
    else if (m.t === "ev") this.events.push(JSON.parse(JSON.stringify(m.e)));
  }
  send(m: C2S) {
    this.session.message(m);
  }
  act(a: unknown) {
    this.send({ t: "act", a });
  }
  get id() {
    return this.room.you;
  }
  last(k: string) {
    return this.events.filter((e) => e.k === k).at(-1);
  }
}

function table(n: number) {
  const lobby = new Lobby({ allGames: true });
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
    bots.push(b);
  }
  host.send({ t: "pick", game: "vechung" });
  host.send({ t: "start" });
  return { lobby, bots, host };
}

/** A game outside any room that records every event with its target. */
function solo(ids: string[]) {
  const online = new Set(ids);
  let finished: { id: string; points: number; note?: string }[] | undefined;
  const said: string[] = [];
  const events: { e: any; only?: string; except?: string }[] = [];
  let seed = 7;
  const host: Host = {
    update() {},
    emit: (e, t) => void events.push({ e: JSON.parse(JSON.stringify(e)), ...t }),
    say: (t) => void said.push(t),
    online: (id) => online.has(id),
    finish: (r) => void (finished = r),
    rng: () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646,
  };
  const game = createVeChung(ids.map((id) => ({ id, name: id.toUpperCase() })), host);
  return { game, online, said, events, view: (id = ids[0]) => game.view(id) as VeChungView, finished: () => finished };
}

const seg = (s: number, p: number[], c = 0, w = 1) => ({ k: "seg", s, c, w, p });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("vẽ chung rules", () => {
  it("has enough different prompts", () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(60);
    expect(new Set(PROMPTS).size).toBe(PROMPTS.length);
  });

  it("splits the picture into one part per player whose seams line up", () => {
    for (const n of [2, 3, 4]) {
      const { parts } = layout(n);
      expect(parts).toHaveLength(n);
      const stack = parts.filter((p) => !p.back);
      expect(stack[0].y0).toBe(0);
      expect(stack.at(-1)!.y1).toBe(1);
      for (let i = 1; i < stack.length; i++) {
        expect(stack[i].y0).toBe(stack[i - 1].y1);
        expect(stack[i].top).toEqual(stack[i - 1].bottom);
        expect(stack[i].top).toHaveLength(2);
      }
    }
    expect(layout(4).parts[3]).toMatchObject({ back: true, y0: 0, y1: 1 });
  });

  it("accepts only well-formed stroke pieces", () => {
    expect(cleanStroke(seg(1, [0, 0, 1000, 1000]))).toEqual({ s: 1, c: 0, w: 1, p: [0, 0, 1000, 1000] });
    expect(cleanStroke(seg(1, [5, 5], -1, 2))).not.toBeNull();
    const bad = [
      seg(1, [1]), seg(1, [1, 2, 3]), seg(1, []), seg(1, [0, 1001]), seg(1, [-1, 0]), seg(1, [0.5, 1]), seg(1, ["1", 2] as any),
      seg(1, Array(MAX_PIECE + 2).fill(1)), seg(1, [1, 2], 11), seg(1, [1, 2], -2), seg(1, [1, 2], 0, 3), seg(1, [1, 2], 0, -1),
      seg(-1, [1, 2]), seg(1.5, [1, 2]), seg(1, [1, 2], "#fff" as any), { k: "seg" }, null, { k: "seg", s: 1, c: 0, w: 0, p: "12" },
    ];
    for (const b of bad) expect(cleanStroke(b)).toBeNull();
  });

  it("names the room by its total hearts", () => {
    expect(titleFor(9, 2)).toBe("Cặp họa sĩ ăn ý");
    expect(titleFor(9, 3)).toBe("Hội họa sĩ ăn ý");
    expect(titleFor(7, 2)).toBe("Xưởng vẽ đáng yêu");
    expect(titleFor(6, 2)).toBe("Họa sĩ tập sự vui tính");
    expect(titleFor(3, 2)).toBe("Trường phái khó hiểu");
  });

  it("keeps each part private until the reveal and swaps parts every picture", () => {
    const g = solo(["a", "b"]);
    expect(g.view()).toMatchObject({ phase: "prompt", pic: 0, pics: PICTURES, left: PROMPT_MS });
    expect(g.view().art).toBeUndefined();
    expect(g.view("a").prompt).toBe(g.view("b").prompt);
    expect(() => g.game.act("a", seg(1, [1, 1, 2, 2]))).toThrow("Đã hết giờ vẽ.");
    vi.advanceTimersByTime(PROMPT_MS);
    expect(g.view()).toMatchObject({ phase: "draw", left: DRAW_MS });
    const mine = { a: g.view("a").mine, b: g.view("b").mine };
    expect([mine.a, mine.b].sort()).toEqual([0, 1]);
    expect(g.view("watcher").mine).toBe(-1);

    g.game.act("a", seg(1, [10, 10, 20, 20]));
    g.game.act("a", seg(1, [20, 20, 30, 30]));
    g.game.act("a", seg(2, [50, 50]));
    g.game.act("b", seg(9, [700, 700, 800, 800], 3, 2));
    g.game.act("watcher", seg(1, [1, 1, 2, 2]));
    for (const bad of [seg(1, [1]), seg(1, [0, 2000]), { k: "nope" }, null, 5]) g.game.act("a", bad);
    // Nothing drawn has left the server, only that someone is drawing.
    expect(g.events.map((x) => x.e.k)).toEqual(["busy", "busy"]);
    expect(g.events[0]).toMatchObject({ e: { k: "busy", id: "a" }, except: "a" });
    expect(JSON.stringify(g.view("b"))).not.toContain("[10,10");

    // Sync gives a player back their own part only.
    g.game.act("b", { k: "sync" });
    expect(g.events.at(-1)).toMatchObject({ only: "b", e: { k: "mine", pic: 0, segs: [{ s: 9, c: 3, w: 2, p: [700, 700, 800, 800] }] } });
    g.game.act("watcher", { k: "sync" });
    expect(g.events).toHaveLength(3);

    // Undo takes the whole last stroke, clear takes everything.
    g.game.act("a", { k: "undo" });
    expect(g.events.at(-1)).toMatchObject({ only: "a", e: { k: "mine", segs: [{ s: 1 }, { s: 1 }] } });
    g.game.act("a", { k: "undo" });
    expect(g.events.at(-1)!.e.segs).toEqual([]);
    g.game.act("a", seg(3, [10, 10, 20, 20]));
    g.game.act("b", { k: "clear" });
    expect(g.events.at(-1)).toMatchObject({ only: "b", e: { segs: [] } });
    g.game.act("b", seg(4, [5, 5, 6, 6]));

    // Done can be taken back; when everyone present is done the picture is joined at once.
    g.game.act("a", { k: "done" });
    expect(() => g.game.act("a", seg(5, [1, 1, 2, 2]))).toThrow("Bạn đã báo vẽ xong rồi.");
    g.game.act("a", { k: "done", on: false });
    g.game.act("a", { k: "done" });
    expect(g.view().phase).toBe("draw");
    g.game.act("b", { k: "done" });
    expect(g.view()).toMatchObject({ phase: "reveal", left: revealMs(2) });
    const shown = g.events.at(-1)!;
    expect(shown.only).toBeUndefined();
    expect(shown.e).toMatchObject({ k: "art", pic: 0 });
    expect(shown.e.parts[mine.a]).toEqual([{ s: 3, c: 0, w: 1, p: [10, 10, 20, 20] }]);
    expect(shown.e.parts[mine.b]).toEqual([{ s: 4, c: 0, w: 1, p: [5, 5, 6, 6] }]);

    expect(() => g.game.act("a", { k: "rate", hearts: 3 })).toThrow("Chưa tới lúc thả tim.");
    vi.advanceTimersByTime(revealMs(2));
    expect(g.view()).toMatchObject({ phase: "rate", left: RATE_MS });
    for (const bad of [{ k: "rate", hearts: 0 }, { k: "rate", hearts: 4 }, { k: "rate", hearts: 2.5 }, { k: "rate", hearts: 3, tag: 3 }, { k: "rate", hearts: 3, tag: "1" }]) g.game.act("a", bad);
    expect(g.view("a").rated).toEqual({});
    g.game.act("a", { k: "rate", hearts: 3, tag: 2 });
    expect(() => g.game.act("a", { k: "rate", hearts: 1 })).toThrow("Bạn đã thả tim rồi.");
    // B sees A's hearts only after giving their own.
    expect(g.view("b").rated).toEqual({});
    expect(g.view("a").rated).toEqual({ a: { hearts: 3, tag: 2 } });
    g.game.act("b", { k: "rate", hearts: 2 });
    expect(g.view("b").rated).toEqual({ a: { hearts: 3, tag: 2 }, b: { hearts: 2, tag: null } });
    expect(g.view().left).toBe(TALLY_MS);
    vi.advanceTimersByTime(TALLY_MS);

    expect(g.view()).toMatchObject({ phase: "prompt", pic: 1, gallery: [{ hearts: 2.5, tag: 2 }], done: [], rated: {} });
    expect(g.view("a").mine).toBe(mine.b);
    expect(g.view("b").mine).toBe(mine.a);
    // A finished picture can be fetched again, by anyone in the room.
    vi.advanceTimersByTime(PROMPT_MS);
    g.game.act("watcher", { k: "sync" });
    expect(g.events.at(-1)).toMatchObject({ only: "watcher", e: { k: "art", pic: 0 } });
  });

  it("limits how much and how fast one player can draw", () => {
    const g = solo(["a", "b"]);
    vi.advanceTimersByTime(PROMPT_MS);
    const piece = Array(MAX_PIECE).fill(500);
    let threw = "";
    for (let i = 0; i < BURST + 1; i++) {
      try {
        g.game.act("a", seg(i, piece));
      } catch (e) {
        threw = (e as Error).message;
      }
    }
    expect(threw).toBe("Bạn vẽ nhanh quá, chậm lại chút nhé.");
    expect(g.events.at(-1)).toMatchObject({ only: "a", e: { k: "mine" } });
    expect(g.events.at(-1)!.e.segs).toHaveLength(BURST);
    // At a human pace the part fills up to its cap and no further.
    let full = "";
    for (let i = 0; i < MAX_NUMS / MAX_PIECE; i++) {
      vi.advanceTimersByTime(100);
      try {
        g.game.act("a", seg(1000 + i, piece));
      } catch (e) {
        full = (e as Error).message;
      }
    }
    expect(full).toBe("Phần của bạn đã quá nhiều nét, hãy xóa bớt.");
    const kept: Stroke[] = g.events.at(-1)!.e.segs;
    expect(kept.reduce((s, x) => s + x.p.length, 0)).toBe(MAX_NUMS);
    // The other player is not held back by it.
    g.game.act("b", seg(1, [1, 1, 2, 2]));
    g.game.act("b", { k: "sync" });
    expect(g.events.at(-1)!.e.segs).toHaveLength(1);
  });

  it("waits the full time for players who are present and only briefly for those away", () => {
    const g = solo(["a", "b", "c"]);
    vi.advanceTimersByTime(PROMPT_MS);
    g.game.act("a", seg(1, [1, 1, 2, 2]));
    g.game.act("a", { k: "done" });
    g.game.act("b", { k: "done" });
    expect(g.view().phase).toBe("draw");
    g.online.delete("c");
    g.game.presence!();
    expect(g.view().left).toBe(3000);
    vi.advanceTimersByTime(3000);
    expect(g.view().phase).toBe("reveal");
    // The absent player's part is simply empty.
    const parts: Stroke[][] = g.events.at(-1)!.e.parts;
    expect(parts.map((p) => p.length).sort()).toEqual([0, 0, 1]);
    vi.advanceTimersByTime(revealMs(3));
    g.game.act("a", { k: "rate", hearts: 3, tag: 0 });
    g.game.act("b", { k: "rate", hearts: 1, tag: 1 });
    expect(g.view().left).toBe(TALLY_MS);
    vi.advanceTimersByTime(TALLY_MS);
    // Missing hearts count as two; a tie between labels goes to the first.
    expect(g.view().gallery).toEqual([{ prompt: expect.any(String), hearts: 2, tag: 0 }]);
    g.online.clear();
    vi.advanceTimersByTime(PROMPT_MS);
    expect(g.view()).toMatchObject({ phase: "draw", left: 3000 });
    vi.advanceTimersByTime(3000 + revealMs(3));
    expect(g.view()).toMatchObject({ phase: "rate", left: 3000 });
  });
});

describe("vẽ chung in a room", () => {
  it.each([2, 3, 4])("plays a whole game with %i players and gives everyone the same points", (n) => {
    const { bots, host } = table(n);
    expect(host.room.playing).toBe(true);
    const had: Record<string, number[]> = Object.fromEntries(bots.map((b) => [b.id, []]));
    const prompts = new Set<string>();
    for (let pic = 0; pic < PICTURES; pic++) {
      expect(host.view).toMatchObject({ phase: "prompt", pic, pics: PICTURES, order: bots.map((b) => b.id) });
      prompts.add(host.view.prompt);
      vi.advanceTimersByTime(PROMPT_MS);
      expect(host.view.phase).toBe("draw");
      expect(host.view.parts).toHaveLength(n);
      // Every part has exactly one owner and nobody keeps the part they just had.
      expect(bots.map((b) => b.view.mine).sort()).toEqual([...Array(n).keys()]);
      for (const b of bots) {
        expect(b.view.parts[b.view.mine].by).toBe(b.id);
        expect(had[b.id].at(-1)).not.toBe(b.view.mine);
        had[b.id].push(b.view.mine);
        b.events.length = 0;
        b.act(seg(1, [b.view.mine * 100, pic, 500, 500], b.view.mine));
      }
      for (const b of bots) expect(b.events.every((e) => e.k === "busy" && e.id !== b.id)).toBe(true);
      bots.forEach((b, i) => i % 2 && b.act({ k: "done" }));
      expect(host.view.phase).toBe("draw");
      vi.advanceTimersByTime(DRAW_MS);
      expect(host.view).toMatchObject({ phase: "reveal", left: revealMs(n) });
      for (const b of bots) {
        const shown = b.last("art");
        expect(shown.pic).toBe(pic);
        expect(shown.parts.map((p: Stroke[]) => p[0].p.slice(0, 2))).toEqual([...Array(n).keys()].map((i) => [i * 100, pic]));
      }
      vi.advanceTimersByTime(revealMs(n));
      expect(host.view.phase).toBe("rate");
      bots.forEach((b) => b.act({ k: "rate", hearts: 3, tag: 2 }));
      expect(host.view.rated[bots[n - 1].id]).toEqual({ hearts: 3, tag: 2 });
      expect(host.room.playing).toBe(true);
      vi.advanceTimersByTime(TALLY_MS);
    }
    const v = host.view;
    expect(host.room.playing).toBe(false);
    expect(prompts.size).toBe(PICTURES);
    expect(v).toMatchObject({ phase: "over", score: 9, title: n === 2 ? "Cặp họa sĩ ăn ý" : "Hội họa sĩ ăn ý" });
    expect(v.gallery).toEqual([...prompts].map((prompt) => ({ prompt, hearts: 3, tag: 2 })));
    expect(v.result).toEqual(bots.map((b) => ({ id: b.id, points: 9, note: "9 tim" })));
    expect(host.room.players.map((p) => p.score)).toEqual(Array(n).fill(9));
    expect(host.chat.at(-1)).toMatch(/9 tim/);
    expect(host.chat.some((t) => t.includes("thắng ván này"))).toBe(false);
    host.act(seg(1, [1, 1, 2, 2]));
    host.act({ k: "rate", hearts: 1 });
    expect(host.view).toEqual(v);
    // The gallery comes with the final view, so a reload after the game still shows it.
    expect(v.art!.map((parts) => parts.map((p) => p[0].p.slice(0, 2)))).toEqual([0, 1, 2].map((pic) => [...Array(n).keys()].map((i) => [i * 100, pic])));
  });

  it("runs to the end on timers alone", () => {
    const { host } = table(2);
    vi.advanceTimersByTime(PICTURES * (PROMPT_MS + DRAW_MS + revealMs(2) + RATE_MS));
    expect(host.room.playing).toBe(false);
    expect(host.view).toMatchObject({ phase: "over", score: 6, title: "Họa sĩ tập sự vui tính" });
    expect(host.room.players.map((p) => p.score)).toEqual([6, 6]);
  });

  it("gives a player who reloads their own part and the time left, and never the other part", () => {
    const { lobby, bots, host } = table(2);
    const [, b] = bots;
    vi.advanceTimersByTime(PROMPT_MS);
    b.act(seg(1, [100, 100, 200, 200], 4, 0));
    host.act(seg(2, [900, 900, 950, 950]));
    vi.advanceTimersByTime(20_000);
    b.session.close();
    // The one still drawing keeps the full time.
    expect(host.view.phase).toBe("draw");

    const back = new Bot(lobby, "P1", b.token);
    back.send({ t: "join", name: "P1", token: b.token, code: host.room.code });
    expect(back.id).toBe(b.id);
    expect(back.view).toMatchObject({ phase: "draw", left: DRAW_MS - 20_000, mine: b.view.mine, prompt: host.view.prompt });
    back.act({ k: "sync" });
    expect(back.events).toEqual([{ k: "mine", game: host.view.game, pic: 0, segs: [{ s: 1, c: 4, w: 0, p: [100, 100, 200, 200] }] }]);
    back.act(seg(3, [300, 300, 400, 400]));

    // Gone when the time runs out: what they drew so far goes into the picture.
    back.session.close();
    host.act({ k: "done" });
    expect(host.view.phase).toBe("draw");
    vi.advanceTimersByTime(3000);
    expect(host.view.phase).toBe("reveal");
    expect(host.last("art").parts[b.view.mine].map((s: Stroke) => s.s)).toEqual([1, 3]);
    vi.advanceTimersByTime(revealMs(2));
    host.act({ k: "rate", hearts: 3 });
    expect(host.view.left).toBe(TALLY_MS);

    // Back in the middle of the game: the finished picture comes with the sync.
    vi.advanceTimersByTime(TALLY_MS + PROMPT_MS);
    const again = new Bot(lobby, "P1", b.token);
    again.send({ t: "join", name: "P1", token: b.token, code: host.room.code });
    again.act({ k: "sync" });
    expect(again.view).toMatchObject({ phase: "draw", pic: 1, gallery: [{ hearts: 2.5, tag: null }] });
    expect(again.events.map((e) => e.k)).toEqual(["art", "mine"]);
    expect(again.events[1].segs).toEqual([]);
  });
});
