import type { DrawView, Ranked, Seg } from "../../shared/protocol.ts";
import { Countdown, type Factory, shuffle } from "./types.ts";
import { WORDS } from "./words.ts";

const CHOOSE_MS = 15_000;
const DRAW_MS = 80_000;
const REVEAL_MS = 5_000;
const MAX_POINTS = 80_000;
/** Resending the whole drawing is the costly part, so each player may ask for it only this often. */
export const SYNC_MS = 2_000;
export const REDRAW_MS = 250;

/** Lower case, single spaces, and optionally without Vietnamese tone marks. */
export function normalize(s: string, stripMarks = false): string {
  let t = s.normalize("NFC").toLowerCase().trim().replace(/\s+/g, " ");
  if (stripMarks) t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  return t;
}

/** Whole words only, so "cái ông" does not count as saying "cái ô". */
const words = (s: string) => ` ${normalize(s, true).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `;
const mentions = (text: string, word: string) => words(text).includes(words(word));

export const sameWord = (guess: string, word: string) =>
  normalize(guess) === normalize(word) || normalize(guess, true) === normalize(word, true);

export function mask(word: string, shown: Set<number>): string {
  return [...word].map((ch, i) => (ch === " " ? " " : shown.has(i) ? ch : "_")).join("");
}

export const createDraw: Factory = (seats, host) => {
  const order = seats.map((s) => s.id);
  const name = (id: string) => seats.find((s) => s.id === id)!.name;
  const rounds = order.length <= 3 ? 3 : 2;
  const turns = rounds * order.length;
  const scores: Record<string, number> = Object.fromEntries(order.map((id) => [id, 0]));
  const pool = shuffle([...WORDS], host.rng);
  let turn = -1;
  let phase: DrawView["phase"] = "choose";
  let choices: string[] = [];
  let word = "";
  let shown = new Set<number>();
  let guessed: string[] = [];
  let segs: Seg[] = [];
  let points = 0;
  let total = CHOOSE_MS;
  let result: Ranked[] | undefined;
  const clock = new Countdown();
  const hints: ReturnType<typeof setTimeout>[] = [];
  const drawer = () => order[turn % order.length];
  const synced: Record<string, number> = {};
  let redrawn = 0;

  const clearHints = () => hints.splice(0).forEach(clearTimeout);

  function nextTurn() {
    turn++;
    if (turn >= turns) {
      phase = "over";
      const by = [...order].sort((a, b) => scores[b] - scores[a]);
      result = by.map((id, i) => ({ id, points: by.length - 1 - i, note: `${scores[id]} điểm` }));
      clock.clear();
      host.finish(result);
      return;
    }
    phase = "choose";
    choices = pool.splice(0, 3);
    if (choices.length < 3) choices = shuffle([...WORDS], host.rng).slice(0, 3);
    word = "";
    guessed = [];
    segs = [];
    points = 0;
    shown = new Set();
    host.emit({ k: "segs", segs });
    total = host.online(drawer()) ? CHOOSE_MS : 1500;
    clock.set(total, () => {
      if (host.online(drawer())) choose(choices[Math.floor(host.rng() * 3)]);
      else {
        host.say(`${name(drawer())} đang vắng, bỏ qua lượt vẽ.`);
        nextTurn();
      }
      host.update();
    });
  }

  function choose(w: string) {
    word = w;
    phase = "draw";
    total = DRAW_MS;
    clock.set(DRAW_MS, () => {
      reveal();
      host.update();
    });
    const letters = [...word].map((ch, i) => (ch === " " ? -1 : i)).filter((i) => i >= 0);
    const give = letters.length >= 6 ? 2 : letters.length >= 4 ? 1 : 0;
    shuffle(letters, host.rng)
      .slice(0, give)
      .forEach((idx, k) => {
        hints.push(
          setTimeout(() => {
            shown.add(idx);
            host.update();
          }, DRAW_MS * (0.5 + 0.25 * k)),
        );
      });
  }

  function reveal() {
    clearHints();
    phase = "reveal";
    scores[drawer()] += guessed.length * 20;
    host.say(`Đáp án là "${word}".`);
    total = REVEAL_MS;
    clock.set(REVEAL_MS, () => {
      nextTurn();
      host.update();
    });
  }

  nextTurn();

  return {
    view(pid): DrawView {
      const knows = phase !== "draw" || pid === drawer() || guessed.includes(pid);
      return {
        phase,
        drawer: turn < turns ? drawer() : "",
        turn: Math.min(turn + 1, turns),
        turns,
        choices: phase === "choose" && pid === drawer() ? choices : undefined,
        word: word && knows ? word : undefined,
        hint: mask(word, shown),
        guessed,
        scores,
        left: clock.left(),
        total,
        result,
      };
    },
    act(pid, a) {
      if (a?.k === "sync") {
        if (Date.now() - (synced[pid] ?? -Infinity) < SYNC_MS) return;
        synced[pid] = Date.now();
        return host.emit({ k: "segs", segs }, { only: pid });
      }
      if (pid !== drawer() || phase === "over") return;
      if (a?.k === "choose" && phase === "choose" && choices.includes(a.word)) {
        choose(a.word);
        return host.update();
      }
      if (phase !== "draw") return;
      if (a?.k === "seg") {
        const p: unknown = a.p;
        if (!Array.isArray(p) || p.length < 2 || p.length > 400 || p.length % 2 || !p.every((v) => typeof v === "number" && v >= 0 && v <= 1)) return;
        if (points + p.length > MAX_POINTS) throw new Error("Bức vẽ đã quá nhiều nét, hãy xóa bớt.");
        if (typeof a.c !== "string" || !/^#[0-9a-f]{6}$/i.test(a.c)) return;
        // Four decimals is a tenth of a pixel on the canvas and keeps the drawing small on the wire.
        const seg: Seg = { s: Number(a.s) || 0, c: a.c, w: Math.min(40, Math.max(1, Number(a.w) || 4)), p: (p as number[]).map((v) => Math.round(v * 1e4) / 1e4) };
        segs.push(seg);
        points += p.length;
        host.emit({ k: "seg", seg }, { except: pid });
      } else if (a?.k === "clear" || a?.k === "undo") {
        if (Date.now() - redrawn < REDRAW_MS) throw new Error("Từ từ thôi, đợi chút rồi bấm lại nhé.");
        redrawn = Date.now();
        if (a.k === "clear") segs = [];
        else if (segs.length) {
          const s = segs[segs.length - 1].s;
          segs = segs.filter((g) => g.s !== s);
        }
        points = segs.reduce((n, g) => n + g.p.length, 0);
        host.emit({ k: "segs", segs });
      }
    },
    chat(pid, text) {
      if (phase !== "draw") return "pass";
      const inside = mentions(text, word);
      // Someone watching from a second tab must not give the word away.
      if (!order.includes(pid)) return inside ? "block" : "pass";
      if (pid === drawer() || guessed.includes(pid)) return inside ? "block" : "pass";
      if (!sameWord(text, word)) return inside ? "block" : "pass";
      guessed.push(pid);
      scores[pid] += 50 + Math.round((50 * clock.left()) / DRAW_MS);
      host.say(`${name(pid)} đã đoán đúng!`, "good");
      const waiting = order.filter((id) => id !== drawer() && !guessed.includes(id) && host.online(id));
      if (waiting.length === 0) reveal();
      host.update();
      return "block";
    },
    dispose() {
      clock.clear();
      clearHints();
    },
  };
};
