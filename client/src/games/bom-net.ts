// Netcode phía client của Chuyền bom: tự đoán chuyển động của mình rồi hòa giải theo snapshot,
// còn người khác thì nội suy giữa các snapshot.
import { type BomMap, type MoveState, stepMove, TICK_MS } from "../../../server/games/bom-maps.ts";
import { type BomSnap, F_ALIVE } from "../../../server/games/bom.ts";

/** Gửi input tối đa 20 lần/giây. */
const SEND_GAP = 50;
/** Vẽ người khác trễ chừng này để luôn có 2 snapshot kẹp hai bên (snapshot ~66 ms một lần, cộng dao động mạng 4G). */
export const INTERP_MS = 120;
const HIST = 150;
/** Lệch quá xa thì nhảy luôn thay vì kéo mượt (bị đưa về điểm xuất phát, mất kết nối lâu). */
const SNAP_DIST = 120;

interface Hist {
  lt: number;
  seq: number;
  dx: number;
  dy: number;
  dash: boolean;
  moved: boolean;
  s: MoveState;
}

export interface Pose {
  x: number;
  y: number;
  face: number;
  flags: number;
}

export class BomNet {
  snaps: { s: BomSnap; at: number }[] = [];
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
  dashWant = false;
  private lastSend = -1e9;
  private corr = { x: 0, y: 0 };
  /** Vừa lướt ở bước đoán gần nhất (để vẽ bụi). */
  dashedAt = -1e9;

  constructor(
    public meIdx: number,
    public map: BomMap,
    private send: (a: unknown) => void,
  ) {}

  latest(): BomSnap | undefined {
    return this.snaps.at(-1)?.s;
  }

  latestAt(): number {
    return this.snaps.at(-1)?.at ?? 0;
  }

  onSnap(s: BomSnap, now: number) {
    const last = this.latest();
    if (last && s.t <= last.t) return;
    this.snaps.push({ s, at: now });
    while (this.snaps.length > 40) this.snaps.shift();
    const o = now - s.t * TICK_MS;
    this.off = o < this.off ? o : this.off + (o - this.off) * 0.05;
    if (this.meIdx >= 0) this.reconcile(s);
  }

  private reset(st: MoveState) {
    this.pred = { ...st };
    this.prev = { ...st };
    this.hist = [];
    this.corr = { x: 0, y: 0 };
  }

  private reconcile(s: BomSnap) {
    const e = s.p[this.meIdx];
    if (!e) return;
    const [x, y, face, flags, dashCd, boost, ack, n, dashT] = e;
    // Vào lại giữa ván: tiếp tục đánh số từ chỗ server đã nhận.
    if (this.seq < ack) this.seq = ack;
    const server: MoveState = { x, y, face: face < 0 ? -1 : 1, dashT: dashT ?? 0, dashX: 0, dashY: 0, dashCd, boost };
    if (!this.pred || s.ph !== "run" || !(flags & F_ALIVE)) return this.reset(server);
    for (const k of [...this.seqStart.keys()]) if (k < ack) this.seqStart.delete(k);
    let j: number;
    const start = this.seqStart.get(ack);
    if (start !== undefined) j = start + n - 1;
    else {
      // Server chưa nhận input nào mà mình còn giữ: nó đang ở ngay trước input đầu tiên chưa được nhận.
      const pending = [...this.seqStart.entries()].filter(([k]) => k > ack).sort((a, b) => a[0] - b[0])[0];
      if (!pending) return this.reset(server);
      j = pending[1] - 1;
    }
    const first = this.hist[0]?.lt ?? this.lt + 1;
    if (j < first - 1 || j > this.lt) return this.reset(server);
    const ref = j >= first ? this.hist[j - first].s : null;
    const st: MoveState = { ...server, dashX: ref?.dashX ?? 0, dashY: ref?.dashY ?? 0 };
    const holder = s.h === this.meIdx;
    for (let k = j + 1; k <= this.lt; k++) {
      const h = this.hist[k - first];
      if (!h) break;
      if (h.moved) stepMove(st, h, TICK_MS, holder, this.map);
      h.s = { ...st };
    }
    const old = this.pred;
    const dx = old.x - st.x;
    const dy = old.y - st.y;
    if (Math.hypot(dx + this.corr.x, dy + this.corr.y) > SNAP_DIST) this.corr = { x: 0, y: 0 };
    else this.corr = { x: this.corr.x + dx, y: this.corr.y + dy };
    if (this.prev) this.prev = { ...this.prev, x: this.prev.x - dx, y: this.prev.y - dy };
    this.pred = { ...st };
  }

  /** Chạy các bước đoán còn thiếu tới thời điểm `now`. */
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

  private canMove() {
    const s = this.latest();
    if (!s || s.ph !== "run" || this.meIdx < 0) return false;
    return !!((s.p[this.meIdx]?.[3] ?? 0) & F_ALIVE);
  }

  private localTick(now: number) {
    this.lt++;
    const can = this.canMove() && !!this.pred;
    if (this.dashWant && (!can || (this.pred?.dashCd ?? 1) > 0)) this.dashWant = false;
    let dash = false;
    const q = this.want;
    if ((q.dx !== this.sent.dx || q.dy !== this.sent.dy || this.dashWant) && now - this.lastSend >= SEND_GAP && this.meIdx >= 0) {
      this.seq++;
      dash = this.dashWant;
      this.dashWant = false;
      this.sent = { ...q };
      this.send({ k: "input", dx: q.dx, dy: q.dy, ...(dash ? { dash: true } : {}), seq: this.seq });
      this.seqStart.set(this.seq, this.lt);
      this.lastSend = now;
    }
    if (!this.pred) return;
    this.prev = { ...this.pred };
    const holder = this.latest()?.h === this.meIdx;
    if (can && stepMove(this.pred, { dx: this.sent.dx, dy: this.sent.dy, dash }, TICK_MS, holder, this.map)) this.dashedAt = now;
    this.hist.push({ lt: this.lt, seq: this.seq, dx: this.sent.dx, dy: this.sent.dy, dash, moved: can, s: { ...this.pred } });
    while (this.hist.length > HIST) this.hist.shift();
  }

  /** Vị trí vẽ của chính mình. */
  myPose(): { x: number; y: number; face: number; dashing: boolean } | null {
    if (!this.pred || !this.prev) return null;
    const a = this.acc / TICK_MS;
    return {
      x: this.prev.x + (this.pred.x - this.prev.x) * a + this.corr.x,
      y: this.prev.y + (this.pred.y - this.prev.y) * a + this.corr.y,
      face: this.pred.face,
      dashing: this.pred.dashT > 0,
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
    // Bị đưa về điểm xuất phát thì không trượt ngang map.
    const jump = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) > SNAP_DIST;
    return {
      x: jump ? pb[0] : pa[0] + (pb[0] - pa[0]) * f,
      y: jump ? pb[1] : pa[1] + (pb[1] - pa[1]) * f,
      face: f < 0.5 ? pa[2] : pb[2],
      flags: f < 0.5 ? pa[3] : pb[3],
    };
  }
}
