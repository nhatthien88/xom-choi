// Mô phỏng headless Sàn sập với bot để đo thời lượng vòng và chỉnh số.
// - "random": đi lung tung, chỉ né lỗ ngay trước mặt (người chơi không tính toán gì).
// - "smart": chọn hướng còn nhiều ô, nhảy lò cò khi chỗ đáp an toàn (người chơi khá).
// Chạy: npx tsx tests/sansap-bots.ts
import { SKIN_IDS } from "../server/games/bom-maps.ts";
import { SanSapGame } from "../server/games/sansap.ts";
import { type Board, hexCenter, JUMP_MS, SPEED, T_GONE, T_OK } from "../server/games/sansap-sim.ts";
import type { Host } from "../server/games/types.ts";

export type BotKind = "random" | "smart";

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS = [...Array(16)].map((_, k) => [Math.cos((k / 16) * Math.PI * 2), Math.sin((k / 16) * Math.PI * 2)] as const);
const HOP = (SPEED * JUMP_MS) / 1000;

interface Bot {
  kind: BotKind;
  dir: number;
  /** Bước tiếp theo được nghĩ lại. */
  next: number;
  /** Bot "random": bước được đổi hướng tùy ý. */
  turn: number;
  seq: number;
}

/** Một trận với `n` bot, trả về thời lượng từng vòng (ms). */
export function playMatch(n: number, kinds: BotKind[], seed: number, rounds = 1) {
  const r = rng(seed);
  const ids = [...Array(n)].map((_, i) => `b${i}`);
  const host: Host = { update() {}, emit() {}, say() {}, online: () => true, isHost: (id) => id === "b0", finish() {}, rng: r };
  const g = new SanSapGame(
    ids.map((id) => ({ id, name: id })),
    host,
  );
  ids.forEach((id, i) => g.act(id, { k: "skin", skin: SKIN_IDS[i % SKIN_IDS.length] }));
  g.act("b0", { k: "rounds", rounds: rounds === 1 ? 1 : rounds });
  g.act("b0", { k: "begin" });
  (g as any).stopLoop();
  const bots = new Map<string, Bot>(ids.map((id, i) => [id, { kind: kinds[i % kinds.length], dir: Math.floor(r() * 16), next: 0, turn: 0, seq: 0 }]));
  const lens: number[] = [];
  const outs: number[] = [];
  let lastPhase = g.phase;
  for (let t = 0; t < 30 * 60 * 30 && g.phase !== "over"; t++) {
    if (g.phase === "run") for (const p of g.players) think(g, p, bots.get(p.id)!, r);
    g.step();
    if (lastPhase === "run" && g.phase !== "run") lens.push(g.now - g.roundStart);
    lastPhase = g.phase;
  }
  for (const p of g.players) if (!p.alive) outs.push(p.outTick);
  g.dispose();
  return lens;
}

function stateAt(g: SanSapGame, layer: number, x: number, y: number) {
  const i = g.boards[layer].at(x, y);
  return i < 0 ? T_GONE : g.tiles[layer][i];
}

function think(g: SanSapGame, p: SanSapGame["players"][number], b: Bot, r: () => number) {
  if (!p.alive || p.fallT > 0 || g.tick < b.next) return;
  // Đang bay thì giữ hướng (người thật cũng ít bẻ lái giữa không trung).
  if (b.kind === "smart" && p.jumpT > 0) return;
  const L = p.layer;
  const send = (dir: number, jump: boolean) => {
    b.dir = dir;
    const [dx, dy] = dir < 0 ? [0, 0] : DIRS[dir];
    g.act(p.id, { k: "input", dx, dy, ...(jump ? { jump: true } : {}), seq: ++b.seq });
  };
  const here = stateAt(g, L, p.x, p.y);
  if (b.kind === "random") {
    // Đi lung tung, đổi hướng mỗi 0,4–1,2 s; nhìn trước mặt mỗi ~0,15 s, thấy lỗ/mép thì rẽ sang hướng còn ô, hết đường thì nhảy liều.
    const free = (k: number) => stateAt(g, L, p.x + DIRS[k][0] * 50, p.y + DIRS[k][1] * 50) !== T_GONE;
    if (g.tick < b.turn && b.dir >= 0 && free(b.dir)) {
      b.next = g.tick + 4 + Math.floor(r() * 3);
      return;
    }
    b.turn = g.tick + 12 + Math.floor(r() * 24);
    b.next = g.tick + 4;
    let d = r() < 0.7 ? b.dir : Math.floor(r() * 16);
    let jump = here !== T_OK && r() < 0.3;
    if (!free(d)) {
      const ok = DIRS.map((_, k) => k).filter(free);
      if (ok.length) d = ok[Math.floor(r() * ok.length)];
      else jump = true;
    }
    send(d, jump);
    return;
  }
  // "Né lỗ": chấm điểm 16 hướng theo ô ngay trước mặt và số ô còn đi tiếp được quanh chỗ đáp; nhảy lò cò khi chỗ đáp an toàn.
  b.next = g.tick + 3 + Math.floor(r() * 3);
  const board = g.boards[L];
  const tiles = g.tiles[L];
  const nb = neighbors(board);
  let best = 0;
  let bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    const [dx, dy] = DIRS[k];
    let s = 0;
    for (const [dist, w] of [
      [40, 3],
      [80, 2],
    ] as const) {
      const st = stateAt(g, L, p.x + dx * dist, p.y + dy * dist);
      s += st === T_OK ? w : st === T_GONE ? -3 * w : 0;
    }
    const li = board.at(p.x + dx * HOP, p.y + dy * HOP);
    if (li >= 0 && tiles[li] === T_OK) s += 3 + 0.3 * reach(nb, tiles, li, 4);
    else s -= 6;
    if (k === b.dir) s += 1;
    s += r() * 1.5;
    if (s > bestScore) [best, bestScore] = [k, s];
  }
  const [dx, dy] = DIRS[best];
  const land = stateAt(g, L, p.x + dx * HOP, p.y + dy * HOP);
  const grounded = p.jumpT <= 0 && p.jumpCd <= 0;
  send(best, grounded && land === T_OK && (here !== T_OK || r() < 0.85));
}

const nbCache = new Map<Board, number[][]>();
function neighbors(board: Board) {
  let nb = nbCache.get(board);
  if (!nb) {
    nb = board.tiles.map((t) =>
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, -1],
        [-1, 1],
      ]
        .map(([dq, dr]) => board.at(...hexCenter(t.q + dq, t.r + dr)))
        .filter((i) => i >= 0),
    );
    nbCache.set(board, nb);
  }
  return nb;
}

/** Số ô lành đi tới được từ ô `from` trong `depth` bước. */
function reach(nb: number[][], tiles: Uint8Array, from: number, depth: number) {
  const seen = new Set([from]);
  let front = [from];
  for (let d = 0; d < depth; d++) {
    const nx: number[] = [];
    for (const i of front) for (const j of nb[i]) if (!seen.has(j) && tiles[j] === T_OK) (seen.add(j), nx.push(j));
    front = nx;
  }
  return seen.size;
}

function stats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const q = (f: number) => s[Math.min(s.length - 1, Math.floor(f * s.length))];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return { mean: Math.round(mean / 1000), p10: Math.round(q(0.1) / 1000), med: Math.round(q(0.5) / 1000), p90: Math.round(q(0.9) / 1000) };
}

export function report(games = 20) {
  const rows: Record<string, unknown>[] = [];
  for (const n of [2, 3, 4, 6, 8]) {
    for (const mix of [["random"], ["smart"], ["smart", "random"]] as BotKind[][]) {
      const lens: number[] = [];
      for (let s = 0; s < games; s++) lens.push(...playMatch(n, mix, 1000 * n + s * 7 + mix.length));
      rows.push({ n, bot: mix.join("+"), ...stats(lens) });
    }
  }
  return rows;
}

if (process.argv[1]?.endsWith("sansap-bots.ts")) {
  console.table(report(Number(process.env.GAMES ?? 20)));
}
