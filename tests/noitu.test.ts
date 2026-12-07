import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { C2S, RoomInfo, S2C } from "../shared/protocol.ts";
import { answers, isWord, judge, NOITU_SAFE_ROUNDS, NOITU_TURN_MS, type NoiTuView, syllables } from "../server/games/noitu.ts";
import { AWAY_MS } from "../server/games/types.ts";
import { Lobby } from "../server/rooms.ts";

class Bot {
  room!: RoomInfo;
  view!: NoiTuView;
  chat: string[] = [];
  errors: string[] = [];
  session: { message(m: C2S): void; close(): void };
  constructor(
    lobby: Lobby,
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
  }
  send(m: C2S) {
    this.session.message(m);
  }
  say(text: string) {
    this.send({ t: "chat", text });
  }
  get id() {
    return this.room.you;
  }
}

function table(n: number) {
  const lobby = new Lobby();
  const host = new Bot(lobby, "P0");
  host.send({ t: "create", name: "P0", token: host.token });
  const bots = [host];
  for (let i = 1; i < n; i++) {
    const b = new Bot(lobby, `P${i}`);
    b.send({ t: "join", name: b.name, token: b.token, code: host.room.code });
    bots.push(b);
  }
  host.send({ t: "pick", game: "noitu" });
  host.send({ t: "start" });
  const used = new Set<string>();
  const key = (w: string) => syllables(w).join(" ");
  /** A word nobody has played yet that continues the current one. */
  const next = () => {
    for (const c of host.view.chain) used.add(key(c.word));
    return answers(host.view.word, used)[0];
  };
  const current = () => bots.find((b) => b.id === host.view.turn)!;
  return { lobby, bots, host, next, current };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("nối từ words", () => {
  it("knows words whatever the case, spacing or tone mark placement", () => {
    expect(isWord("hòa bình")).toBe(true);
    expect(isWord("  HOÀ   Bình ")).toBe(true);
    expect(isWord("hoa binh")).toBe(false);
    expect(isWord("hòa")).toBe(false);
    expect(isWord("xyz abc")).toBe(false);
  });

  it("says why a word is refused", () => {
    const none = new Set<string>();
    expect(judge("con cái", "bà con", none)).toMatchObject({ ok: true, word: "con cái" });
    expect(judge("cái", "bà con", none)).toMatchObject({ ok: false, why: expect.stringMatching(/hai tiếng/) });
    expect(judge("cái bàn", "bà con", none)).toMatchObject({ ok: false, why: expect.stringMatching(/bắt đầu bằng tiếng "con"/) });
    expect(judge("con xyz", "bà con", none)).toMatchObject({ ok: false, why: expect.stringMatching(/không có trong từ điển/) });
    expect(judge("con cái", "bà con", new Set([syllables("con cái").join(" ")]))).toMatchObject({ ok: false, why: expect.stringMatching(/đã được dùng/) });
  });

  it("refuses a dead-end word in the first rounds unless only dead ends are left", () => {
    const none = new Set<string>();
    const dead = answers("bà con").find((w) => answers(w).length === 0)!;
    expect(dead).toBeDefined();
    expect(judge(dead, "bà con", none)).toMatchObject({ ok: true, dead: true });
    expect(judge(dead, "bà con", none, true)).toMatchObject({ ok: false, why: expect.stringMatching(/Chưa được dùng từ cụt/) });
    expect(answers("ai mượn")).toEqual(["mượn cớ"]);
    expect(judge("mượn cớ", "ai mượn", none, true)).toMatchObject({ ok: true, dead: true });
    // The hint given on time out is never a dead end while another word works.
    const hint = answers("bài viết")[0];
    expect(answers(hint).length).toBeGreaterThan(0);
    expect(judge(hint, "bài viết", none, true)).toMatchObject({ ok: true, dead: false });
  });

  it("offers answers that are words and continue the chain, the ones that can be continued first", () => {
    const opts = answers("bà con");
    expect(opts.length).toBeGreaterThan(5);
    for (const w of opts) {
      expect(w.startsWith("con ")).toBe(true);
      expect(isWord(w)).toBe(true);
    }
    expect(answers(opts[0]).length).toBeGreaterThan(0);
    const dead = opts.findIndex((w) => answers(w).length === 0);
    if (dead >= 0) expect(opts.slice(dead).every((w) => answers(w).length < 2)).toBe(true);
  });
});

describe("nối từ games", () => {
  it.each([2, 4, 8])("with %i players runs until one player is left", (n) => {
    const { bots, host, next, current } = table(n);
    const lives = n <= 3 ? 3 : 2;
    expect(host.view.maxLives).toBe(lives);
    expect(host.view.order).toHaveLength(n);
    const seen = new Set<string>();
    // Only P0 ever answers; the others let their clock run out.
    for (let step = 0; step < 200 && host.room.playing; step++) {
      const v = host.view;
      expect(v.need).toBe(v.word.split(" ")[1]);
      expect(v.lives[v.turn]).toBeGreaterThan(0);
      if (current() === host) {
        const w = next();
        expect(seen.has(w)).toBe(false);
        seen.add(w);
        host.say(w);
        expect(host.view.word).toBe(w);
        expect(host.view.turn).not.toBe(host.id);
        vi.advanceTimersByTime(1000);
      } else vi.advanceTimersByTime(NOITU_TURN_MS);
    }
    expect(host.room.playing).toBe(false);
    const v = host.view;
    expect(v.result![0].id).toBe(host.id);
    expect(v.result!.map((r) => r.points)).toEqual([...Array(n).keys()].reverse());
    expect(v.result!.slice(1).map((r) => r.id)).toEqual([...v.out].reverse());
    expect(v.out).toHaveLength(n - 1);
    expect(v.lives[host.id]).toBe(lives);
    expect(v.result![0].note).toBe(`${v.linked[host.id]} từ`);
    expect(host.room.players.reduce((s, p) => s + p.score, 0)).toBe((n * (n - 1)) / 2);
    expect(bots.at(-1)!.view).toEqual(v);
  });

  it("takes the word from chat, refuses bad tries and leaves other talk alone", () => {
    const { bots, host, next, current } = table(3);
    const first = host.view.word;
    const me = current();
    const other = bots.find((b) => b !== me)!;
    const good = next();

    other.say(good);
    expect(host.view.word).toBe(first);
    expect(host.view.miss).toBeNull();
    expect(me.chat.at(-1)).toBe(good);

    me.say("chờ mình nghĩ chút đã nhé");
    expect(host.view.miss).toBeNull();
    me.say(`${host.view.need} qwertz`);
    expect(host.view.miss!.why).toMatch(/không có trong từ điển/);
    me.say("qwertz qwertz");
    expect(host.view.miss!.why).toMatch(/bắt đầu bằng tiếng/);
    expect(host.view.turn).toBe(me.id);

    me.say(good.toUpperCase());
    expect(host.view.word).toBe(good);
    expect(host.view.miss).toBeNull();
    expect(host.view.linked[me.id]).toBe(1);
    expect(host.view.chain.map((c) => c.word)).toEqual([first, good]);
    expect(host.view.chain.at(-1)!.by).toBe(me.id);
    expect(other.chat.at(-1)).toBe(good.toUpperCase());

    // A word already played cannot come back, even after a fresh start word.
    vi.advanceTimersByTime(NOITU_TURN_MS);
    expect(host.view.lost!.id).not.toBe(me.id);
    expect(host.view.word).not.toBe(good);
    expect(judge(good, first, new Set([syllables(good).join(" ")]))).toMatchObject({ ok: false });
  });

  it("lets a dead-end word knock the next player", () => {
    const { bots, host, next, current } = table(3);
    for (let i = 0; i < 300; i++) {
      const dead = answers(host.view.word).find((w) => answers(w).length === 0);
      if (!dead || host.view.safeLeft > 0) {
        current().say(next());
        vi.advanceTimersByTime(1000);
        continue;
      }
      expect(judge(dead, host.view.word, new Set())).toMatchObject({ ok: true, dead: true });
      const me = current();
      const order = host.view.order;
      const victim = order[(order.indexOf(me.id) + 1) % 3];
      const after = order[(order.indexOf(me.id) + 2) % 3];
      me.say(dead);
      expect(host.view.lost).toEqual({ id: victim, hint: null, dead });
      expect(host.view.lives[victim]).toBe(2);
      expect(host.view.lives[me.id]).toBe(3);
      expect(host.view.linked[me.id]).toBeGreaterThan(0);
      expect(host.view.turn).toBe(after);
      expect(host.view.word).not.toBe(dead);
      expect(host.view.chain.at(-1)!.by).toBeNull();
      expect(bots[0].chat.some((t) => t.includes("từ cụt"))).toBe(true);
      return;
    }
    throw new Error("no dead-end word within 300 turns");
  });

  it("does not let a dead-end word knock anyone in the first rounds", () => {
    const { host, next, current } = table(3);
    expect(host.view.safeLeft).toBe(NOITU_SAFE_ROUNDS * 3);
    for (let i = 0; i < 300 && host.view.safeLeft > 0; i++) {
      const opts = answers(host.view.word);
      const dead = opts.find((w) => answers(w).length === 0);
      if (!dead || opts.every((w) => answers(w).length === 0)) {
        const left = host.view.safeLeft;
        current().say(next());
        expect(host.view.safeLeft).toBe(left - 1);
        vi.advanceTimersByTime(1000);
        continue;
      }
      const me = current();
      const v = host.view;
      me.say(dead);
      expect(host.view.miss!.why).toMatch(/Chưa được dùng từ cụt/);
      expect(host.view.turn).toBe(me.id);
      expect(host.view.word).toBe(v.word);
      expect(host.view.lives).toEqual(v.lives);
      expect(host.view.safeLeft).toBe(v.safeLeft);
      return;
    }
    throw new Error("no dead-end word during the first rounds");
  });

  it("refuses a word that was used earlier in the game", () => {
    const { host, next, current } = table(2);
    const played: string[] = [host.view.word];
    for (let i = 0; i < 40; i++) {
      const w = next();
      current().say(w);
      played.push(w);
      vi.advanceTimersByTime(1000);
      const back = played.find((p) => p.startsWith(`${host.view.need} `));
      if (!back) continue;
      const turn = host.view.turn;
      current().say(back);
      expect(host.view.miss!.why).toMatch(/đã được dùng/);
      expect(host.view.turn).toBe(turn);
      return;
    }
    throw new Error("no chance to repeat a word in 40 turns");
  });

  it("costs a life on time out, gives a new word and shows the same state after a reconnect", () => {
    const { lobby, bots, host, current } = table(3);
    const idle = current();
    const first = host.view.word;
    expect(host.view.left).toBe(NOITU_TURN_MS);
    vi.advanceTimersByTime(NOITU_TURN_MS - 1);
    expect(host.view.lives[idle.id]).toBe(3);
    vi.advanceTimersByTime(1);
    expect(host.view.lives[idle.id]).toBe(2);
    expect(host.view.lost).toMatchObject({ id: idle.id });
    expect(isWord(host.view.lost!.hint!)).toBe(true);
    expect(host.view.word).not.toBe(first);
    expect(host.view.chain.at(-1)!.by).toBeNull();
    expect(host.view.turn).not.toBe(idle.id);
    expect(host.chat.at(-1)).toMatch(/hết giờ, còn 2 mạng/);

    // The player to move drops: the game only waits AWAY_MS for them.
    const gone = current();
    vi.advanceTimersByTime(5000);
    gone.session.close();
    const watcher = bots.find((b) => b !== gone)!;
    expect(watcher.view.turn).toBe(gone.id);
    vi.advanceTimersByTime(AWAY_MS);
    expect(watcher.view.lives[gone.id]).toBe(2);
    expect(watcher.view.turn).not.toBe(gone.id);

    const back = new Bot(lobby, gone.name, gone.token);
    back.send({ t: "join", name: gone.name, token: gone.token, code: watcher.room.code });
    expect(back.id).toBe(gone.id);
    expect(back.view).toEqual(watcher.view);
    expect(back.view.left).toBe(NOITU_TURN_MS);
  });

  it("knocks out absent players quickly so the game ends", () => {
    const { bots, host } = table(4);
    for (const b of bots.slice(1)) b.session.close();
    vi.advanceTimersByTime(8 * NOITU_TURN_MS);
    expect(host.room.playing).toBe(false);
    expect(host.view.result).toHaveLength(4);
  });

  it("does not let a watcher feed words to the players", () => {
    const { lobby, bots } = table(2);
    const watcher = new Bot(lobby, "Xem");
    watcher.send({ t: "join", name: "Xem", token: watcher.token, code: bots[0].room.code });
    watcher.send({ t: "chat", text: "học sinh" });
    expect(watcher.errors).toEqual(["Bạn đang xem nên không được gợi ý từ khi ván chưa xong."]);
    expect(bots[0].chat).not.toContain("học sinh");
    watcher.send({ t: "chat", text: "hay quá" + " đi" });
    expect(bots[0].chat).toContain("hay quá đi");
  });
});
