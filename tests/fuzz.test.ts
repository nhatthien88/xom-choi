import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type C2S, GAMES, type RoomInfo, type S2C } from "../shared/protocol.ts";
import { Lobby } from "../server/rooms.ts";

/** Deterministic random numbers, so a failing seed can be replayed. */
function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Bot {
  room: RoomInfo | null = null;
  view: any = null;
  errors: string[] = [];
  session!: { message(m: C2S): void; close(): void };
  online = false;
  constructor(
    readonly lobby: Lobby,
    readonly name: string,
  ) {}
  connect(code: string | null) {
    this.session = this.lobby.connect({ send: (m) => this.on(m), close: () => {} }, this.name);
    this.online = true;
    this.session.message(code ? { t: "join", name: this.name, token: `token-${this.name}`, code } : { t: "create", name: this.name, token: `token-${this.name}` });
  }
  on(m: S2C) {
    // Every message must survive the trip to the browser.
    JSON.stringify(m);
    if (m.t === "room") this.room = m.room;
    else if (m.t === "state") this.view = m.view;
    else if (m.t === "err") this.errors.push(m.msg);
    else if (m.t === "left") this.online = false;
  }
}

const KINDS = ["sync", "choose", "seg", "clear", "undo", "pass", "play", "roll", "move", "place", "pay", "yes", "no", "pick", "ready", "vote", "bet", "done", "rate", "hit", "stand", "reveal", "in", "stop", "set", "begin", "ask", "accuse", "guess", "addBot", "removeBot", "team", "x"];
const FIELDS = ["id", "h", "q", "r", "f", "n", "cards", "word", "p", "c", "w", "s", "hearts", "tag", "on", "all", "yes", "place", "seq", "lock", "level", "team"];
const WORDS = ["con mèo", "mèo con", "hoa hồng", "hồng hào", "a", "bầu cua tôm cá", "anh em", "em út"];

describe("garbage from clients", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  for (const info of GAMES) {
    it(`${info.id} survives random and malformed play`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const rnd = mulberry(seed * 7919 + info.id.length);
        const int = (n: number) => Math.floor(rnd() * n);
        const any = <T,>(a: T[]) => a[int(a.length)];
        const lobby = new Lobby({ allGames: true });
        const n = info.min + int(info.max - info.min + 1);
        const bots = Array.from({ length: n }, (_, i) => new Bot(lobby, `P${i}`));
        bots[0].connect(null);
        const code = bots[0].room!.code;
        for (const b of bots.slice(1)) b.connect(code);
        const host = () => bots.find((b) => b.room?.host === b.room?.you && b.online) ?? bots[0];
        host().session.message({ t: "pick", game: info.id });
        host().session.message({ t: "start" });

        const ids = bots.map((b) => b.room!.you);
        const value = (): unknown =>
          any<unknown>([null, undefined, -1, 0, 1, 2, 3, 5, 6, 51, 500, 1e9, 1.5, "", "x", "__proto__", "constructor", "#ff0000", true, false, [], {}, [0, 1], [1, 2, 3, 4], [0.1, 0.2, 0.3, 0.4], [10, 20, 30, 40], any(ids), any(ids), any(WORDS)]);
        const junk = (): unknown => {
          if (rnd() < 0.08) return any<unknown>([null, 0, "x", [], [[]], { k: null }, { k: {} }]);
          const a: Record<string, unknown> = { k: any(KINDS) };
          for (const f of FIELDS) if (rnd() < 0.5) a[f] = value();
          return a;
        };
        /** A move the view suggests, so games also move forward. */
        const sensible = (b: Bot): unknown => {
          const v = b.view ?? {};
          return any<unknown>([
            { k: "roll" }, { k: "pass" }, { k: "yes" }, { k: "no" }, { k: "ready" }, { k: "done" }, { k: "pay" },
            { k: "move", h: any(v.legal ?? [0]) },
            { k: "play", cards: [any(v.hand ?? [0])] },
            { k: "place", q: int(11) - 5, r: int(11) - 5 },
            { k: "pick", id: any(v.night?.targets ?? ids) },
            { k: "vote", id: any([...ids, ""]) },
            { k: "bet", f: int(6), n: 1 + int(40) },
            { k: "choose", word: any(v.choices ?? ["x"]) },
            { k: "seg", s: int(5), c: any<unknown>(["#112233", int(11)]), w: int(3), p: [int(1000), int(1000), int(1000), int(1000)] },
            { k: "rate", hearts: 1 + int(3), tag: any([null, 0, 1, 2]) },
            { k: "pick", a: int(9) }, { k: "tap", t: any<unknown>([int(40000), -1, NaN, "x", undefined]) }, { k: "up", t: int(40000) },
            { k: "egg", i: int(4) }, { k: "pick", a: any(["feed", "bath", "play", "sleep", "pet", "x"]), food: any(["ca", "carot", "banh", 0]) },
            { k: "bowl", x: any<unknown>([rnd(), 2, NaN, "x"]) }, { k: "flip", i: int(14) - 1 }, { k: "name", name: any<unknown>(["Bé <b>", "", 7, "x".repeat(99)]) },
          ]);
        };

        for (let step = 0; step < 1500; step++) {
          const b = any(bots);
          const x = rnd();
          if (!b.online) {
            if (x < 0.3) b.connect(code);
          } else if (x < 0.45) b.session.message({ t: "act", a: sensible(b) });
          else if (x < 0.7) b.session.message({ t: "act", a: junk() });
          else if (x < 0.78) b.session.message({ t: "chat", text: any<any>([any(WORDS), value()]) });
          else if (x < 0.8) {
            b.session.close();
            b.online = false;
          } else if (x < 0.805) b.session.message({ t: "leave" });
          else if (x < 0.83) host().session.message({ t: rnd() < 0.1 ? "end" : "start" });
          else if (x < 0.84) host().session.message({ t: "pick", game: any<any>([info.id, info.id, value()]) });
          else if (x < 0.86) b.session.message(any<any>([{ t: "x" }, { t: "act" }, { t: "chat" }, { t: "join", name: 1, token: {}, code: [] }, { t: "create" }]));
          else vi.advanceTimersByTime(any([10, 300, 1600, 3100, 8000, 31000, 130000]));
        }

        for (const b of bots) {
          // A refusal is always a sentence for the player, never a leaked exception text.
          for (const e of b.errors) expect(e, `seed ${seed}`).not.toMatch(/undefined|null|is not|Cannot|NaN|\bof\b/);
          if (b.online) b.session.close();
        }
        vi.advanceTimersByTime(6 * 60_000);
        expect(lobby.rooms.size, `seed ${seed}`).toBe(0);
        expect(vi.getTimerCount(), `seed ${seed}`).toBe(0);
      }
    }, 30_000);
  }
});
