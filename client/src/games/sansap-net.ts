// Netcode phía client của Sàn sập (cùng cách làm với Chuyền bom): tự đoán chuyển động của mình rồi hòa giải
// theo snapshot, người khác thì nội suy giữa các snapshot. Trạng thái ô nhận theo kiểu delta.
import { FALL_MS, jumpZ, type MoveState, stepMove, T_GONE, T_OK, TICK_MS } from "../../../server/games/sansap-sim.ts";
import { F_ALIVE, F_FALL, type SanSapSnap } from "../../../server/games/sansap.ts";
import { sfx } from "../sound.ts";

/** Gửi input tối đa 20 lần/giây. */
const SEND_GAP = 50;
export const INTERP_MS = 120;
const HIST = 150;
const SNAP_DIST = 120;

interface Hist {
  lt: number;
  dx: number;
  dy: number;
  jump: boolean;
  moved: boolean;
}

export interface Pose {
  x: number;
  y: number;
  face: number;
  flags: number;
  /** Tầng kèm phần đã rơi: 0.5 là đang rơi giữa tầng 0 và tầng 1, bằng số tầng là đã rơi khỏi tầng cuối. */
  depth: number;
  /** Độ cao khi nhảy. */
  z: number;
  air: boolean;
}

const depthOf = (e: number[]) => (e[3] & F_FALL ? e[4] + 1 - Math.max(0, e[7]) / FALL_MS : e[4]);

/** Trạng thái các ô phía client, mỗi tầng một mảng (tầng dưới nhiều ô hơn). */
export class TileStore {
  round = -1;
  tick = -1;
  st: Uint8Array[] = [];
  /** Lúc (performance.now) ô đổi trạng thái gần nhất. */
  at: Float64Array[] = [];
  /** Tăng mỗi khi nạp lại cả bàn (vòng mới, bản đầy đủ từ `view`): renderer vẽ lại cache các tầng. */
  ver = 0;
  constructor(
    public sizes: number[],
    private onChange?: (layer: number, i: number, st: number, prev: number) => void,
  ) {
    this.reset(0);
  }

  private reset(round: number) {
    this.round = round;
    this.tick = -1;
    this.st = this.sizes.map((n) => new Uint8Array(n));
    this.at = this.sizes.map((n) => new Float64Array(n));
    this.ver++;
  }

  /** Bản đầy đủ từ `view`. Chỉ dùng khi mới hơn những gì đã có. */
  full(round: number, tick: number, tiles: string[], now: number) {
    if (round < this.round) return;
    if (round > this.round) this.reset(round);
    if (tick <= this.tick) return;
    this.tick = tick;
    let changed = false;
    tiles.forEach((s, l) => {
      const st = this.st[l];
      if (!st) return;
      for (let i = 0; i < s.length && i < st.length; i++) {
        const v = s.charCodeAt(i) - 48;
        if (st[i] !== v) {
          st[i] = v;
          this.at[l][i] = now;
          changed = true;
        }
      }
    });
    if (changed) this.ver++;
  }

  delta(round: number, tick: number, d: number[], now: number) {
    if (round < this.round) return;
    if (round > this.round) this.reset(round);
    this.tick = Math.max(this.tick, tick);
    for (let k = 0; k + 2 < d.length; k += 3) {
      const [l, i, v] = [d[k], d[k + 1], d[k + 2]];
      const st = this.st[l];
      if (!st || i < 0 || i >= st.length || st[i] === v) continue;
      const prev = st[i];
      st[i] = v;
      this.at[l][i] = now;
      this.onChange?.(l, i, v, prev);
    }
  }

  solid(layer: number, i: number) {
    return i >= 0 && layer >= 0 && layer < this.st.length && i < this.st[layer].length && this.st[layer][i] !== T_GONE;
  }

  ok(layer: number, i: number) {
    return this.solid(layer, i) && this.st[layer][i] === T_OK;
  }
}

export class SanSapNet {
  snaps: { s: SanSapSnap; at: number }[] = [];
  private off = Infinity;
  pred: MoveState | null = null;
  private prev: MoveState | null = null;
  private hist: Hist[] = [];
  private seqStart = new Map<number, number>();
  private lt = 0;
  private acc = 0;
  seq = 0;
  private sent = { dx: 0, dy: 0 };
  want = { dx: 0, dy: 0 };
  jumpWant = false;
  private lastSend = -1e9;
  private corr = { x: 0, y: 0 };
  /** Lúc mình nhảy gần nhất (để vẽ bụi). */
  jumpedAt = -1e9;

  constructor(
    public meIdx: number,
    private send: (a: unknown) => void,
  ) {}

  latest(): SanSapSnap | undefined {
    return this.snaps.at(-1)?.s;
  }

  latestAt(): number {
    return this.snaps.at(-1)?.at ?? 0;
  }

  onSnap(s: SanSapSnap, now: number) {
    const last = this.latest();
    if (last && s.t <= last.t) return false;
    this.snaps.push({ s, at: now });
    while (this.snaps.length > 40) this.snaps.shift();
    const o = now - s.t * TICK_MS;
    this.off = o < this.off ? o : this.off + (o - this.off) * 0.05;
    if (this.meIdx >= 0) this.reconcile(s);
    return true;
  }

  private reset(st: MoveState) {
    this.pred = { ...st };
    this.prev = { ...st };
    this.hist = [];
    this.corr = { x: 0, y: 0 };
  }

  private reconcile(s: SanSapSnap) {
    const e = s.p[this.meIdx];
    if (!e) return;
    const [x, y, face, flags, , jumpT, jumpCd, , ack, n] = e;
    if (this.seq < ack) this.seq = ack;
    const server: MoveState = { x, y, face: face < 0 ? -1 : 1, jumpT, jumpCd };
    if (!this.pred || s.ph !== "run" || !(flags & F_ALIVE) || flags & F_FALL) return this.reset(server);
    for (const k of [...this.seqStart.keys()]) if (k < ack) this.seqStart.delete(k);
    let j: number;
    const start = this.seqStart.get(ack);
    if (start !== undefined) j = start + n - 1;
    else {
      const pending = [...this.seqStart.entries()].filter(([k]) => k > ack).sort((a, b) => a[0] - b[0])[0];
      if (!pending) return this.reset(server);
      j = pending[1] - 1;
    }
    const first = this.hist[0]?.lt ?? this.lt + 1;
    if (j < first - 1 || j > this.lt) return this.reset(server);
    const st: MoveState = { ...server };
    for (let k = j + 1; k <= this.lt; k++) {
      const h = this.hist[k - first];
      if (!h) break;
      if (h.moved) stepMove(st, h, TICK_MS);
    }
    const old = this.pred;
    const dx = old.x - st.x;
    const dy = old.y - st.y;
    if (Math.hypot(dx + this.corr.x, dy + this.corr.y) > SNAP_DIST) this.corr = { x: 0, y: 0 };
    else this.corr = { x: this.corr.x + dx, y: this.corr.y + dy };
    if (this.prev) this.prev = { ...this.prev, x: this.prev.x - dx, y: this.prev.y - dy, jumpT: this.prev.jumpT - (old.jumpT - st.jumpT) };
    this.pred = { ...st };
  }

  advance(now: number, dtMs: number) {
    this.acc = Math.min(this.acc + dtMs, TICK_MS * 6);
    while (this.acc >= TICK_MS) {
      this.acc -= TICK_MS;
      this.localTick(now);
    }
    const k = Math.exp(-dtMs / 90);
    this.corr.x *= k;
    this.corr.y *= k;
  }

  canMove() {
    const s = this.latest();
    if (!s || s.ph !== "run" || this.meIdx < 0) return false;
    const f = s.p[this.meIdx]?.[3] ?? 0;
    return !!(f & F_ALIVE) && !(f & F_FALL);
  }

  private localTick(now: number) {
    this.lt++;
    const can = this.canMove() && !!this.pred;
    if (this.jumpWant && (!can || (this.pred?.jumpT ?? 0) > 0 || (this.pred?.jumpCd ?? 1) > 1e-6)) this.jumpWant = false;
    let jump = false;
    const q = this.want;
    if ((q.dx !== this.sent.dx || q.dy !== this.sent.dy || this.jumpWant) && now - this.lastSend >= SEND_GAP && this.meIdx >= 0) {
      this.seq++;
      jump = this.jumpWant;
      if (jump) sfx("jump");
      this.jumpWant = false;
      this.sent = { ...q };
      this.send({ k: "input", dx: q.dx, dy: q.dy, ...(jump ? { jump: true } : {}), seq: this.seq });
      this.seqStart.set(this.seq, this.lt);
      this.lastSend = now;
    }
    if (!this.pred) return;
    this.prev = { ...this.pred };
    if (can && stepMove(this.pred, { dx: this.sent.dx, dy: this.sent.dy, jump }, TICK_MS)) this.jumpedAt = now;
    this.hist.push({ lt: this.lt, dx: this.sent.dx, dy: this.sent.dy, jump, moved: can });
    while (this.hist.length > HIST) this.hist.shift();
  }

  /** Vị trí vẽ của chính mình (tầng và rơi lấy theo snapshot mới nhất). */
  myPose(now: number): Pose | null {
    const s = this.latest();
    const e = s?.p[this.meIdx];
    if (!this.pred || !this.prev || !e) return null;
    const a = this.acc / TICK_MS;
    const falling = !!(e[3] & F_FALL);
    const fallLeft = falling ? Math.max(0, e[7] - (now - this.latestAt())) : 0;
    return {
      x: this.prev.x + (this.pred.x - this.prev.x) * a + this.corr.x,
      y: this.prev.y + (this.pred.y - this.prev.y) * a + this.corr.y,
      face: this.pred.face,
      flags: e[3],
      depth: falling ? e[4] + 1 - fallLeft / FALL_MS : e[4],
      z: jumpZ(this.prev.jumpT) + (jumpZ(this.pred.jumpT) - jumpZ(this.prev.jumpT)) * a,
      air: this.pred.jumpT > 0 || this.prev.jumpT > 0,
    };
  }

  /** Vị trí nội suy của người thứ `i` tại thời điểm vẽ. */
  pose(i: number, now: number): Pose | null {
    const n = this.snaps.length;
    if (!n) return null;
    const rt = (now - this.off - INTERP_MS) / TICK_MS;
    let a = this.snaps[0].s;
    let b = a;
    for (let k = n - 1; k >= 0; k--) {
      if (this.snaps[k].s.t <= rt) {
        a = this.snaps[k].s;
        b = this.snaps[Math.min(n - 1, k + 1)].s;
        break;
      }
    }
    const pa = a.p[i];
    const pb = b.p[i];
    if (!pa || !pb) return null;
    const span = b.t - a.t;
    const f = span > 0 ? Math.max(0, Math.min(1, (rt - a.t) / span)) : 0;
    const jump = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) > SNAP_DIST || a.rd !== b.rd;
    const da = depthOf(pa);
    const db = depthOf(pb);
    return {
      x: jump ? pb[0] : pa[0] + (pb[0] - pa[0]) * f,
      y: jump ? pb[1] : pa[1] + (pb[1] - pa[1]) * f,
      face: f < 0.5 ? pa[2] : pb[2],
      flags: f < 0.5 ? pa[3] : pb[3],
      depth: jump || db < da ? db : da + (db - da) * f,
      z: jump ? jumpZ(pb[5]) : jumpZ(pa[5]) + (jumpZ(pb[5]) - jumpZ(pa[5])) * f,
      air: pa[5] > 0 || pb[5] > 0,
    };
  }
}
