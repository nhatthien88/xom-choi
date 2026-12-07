// Netcode phía client của Bóng đá mini.
// - Chính mình: tự đoán bằng cùng hàm vật lý với server rồi hòa giải theo snapshot (giống Chuyền bom).
// - Bóng: khi mình đang ở sát bóng hoặc vừa sút, vẽ theo bản tự đoán để sút trên 4G vẫn thấy ngay;
//   bóng ở xa thì vẽ theo bản nội suy của server. Hai bản được trộn mượt khi chuyển qua lại.
// - Người khác: nội suy giữa các snapshot, trễ INTERP_MS.
import { type BongSnap, F_KICK_HELD, F_SPRINT_HELD } from "../../../server/games/bong.ts";
import { BALL_R, cloneWorld, type PInput, PLAYER_R, type PState, stepWorld, TICK_MS, type World } from "../../../server/games/bong-sim.ts";

/** Gửi input tối đa 20 lần/giây. */
const SEND_GAP = 50;
/** Snapshot 50 ms một lần, cộng dao động mạng: trễ chừng này để luôn có 2 snapshot kẹp hai bên. */
export const INTERP_MS = 110;
const HIST = 150;
const SNAP_DIST = 140;
/** Bóng cách mình dưới khoảng hở này (đv) thì vẽ bóng theo bản tự đoán. */
const OWN_GAP = 70;
/** Vừa sút thì giữ bóng tự đoán thêm chừng này. */
const OWN_AFTER_KICK = 450;

interface Hist {
  lt: number;
  inp: PInput;
  moved: boolean;
}

export interface Pose {
  x: number;
  y: number;
  vx: number;
  vy: number;
  st: number;
  ch: number;
  kick: number;
  flags: number;
}

function stateFrom(e: number[]): PState {
  return { x: e[0], y: e[1], vx: e[2], vy: e[3], team: 0, st: e[5] / 1000, ch: e[6], arm: e[7], armP: e[8], kcd: e[9], kick: e[10], spr: false };
}

export class BongNet {
  snaps: { s: BongSnap; at: number }[] = [];
  private off = Infinity;
  /** Thế giới tự đoán ở bước cục bộ `lt`, và bước trước để vẽ mượt giữa hai bước. */
  pred: World | null = null;
  private prev: World | null = null;
  private hist: Hist[] = [];
  private seqStart = new Map<number, number>();
  private lt = 0;
  private acc = 0;
  seq = 0;
  private sent: PInput = { dx: 0, dy: 0, kick: false, sprint: false };
  want = { dx: 0, dy: 0, kick: false, sprint: false };
  /** Có bấm sút từ lần gửi trước (để cú chạm nhanh giữa hai lần gửi không bị mất). */
  private kickLatch = false;
  private lastSend = -1e9;
  private corr = { x: 0, y: 0 };
  private bcorr = { x: 0, y: 0 };
  /** 0 = vẽ bóng theo server, 1 = vẽ theo bản tự đoán. */
  own = 0;
  private ownUntil = -1e9;
  /** Sút ở bước tự đoán gần nhất: thời điểm và lực. */
  kicked: { at: number; power: number; x: number; y: number } | null = null;

  constructor(
    public meIdx: number,
    public teams: (0 | 1)[],
    private send: (a: unknown) => void,
  ) {}

  latest(): BongSnap | undefined {
    return this.snaps.at(-1)?.s;
  }

  latestAt(): number {
    return this.snaps.at(-1)?.at ?? 0;
  }

  pressKick(on: boolean) {
    if (on && !this.want.kick) this.kickLatch = true;
    this.want.kick = on;
  }

  onSnap(s: BongSnap, now: number) {
    const last = this.latest();
    if (last && s.t <= last.t) return;
    this.snaps.push({ s, at: now });
    while (this.snaps.length > 40) this.snaps.shift();
    const o = now - s.t * TICK_MS;
    this.off = o < this.off ? o : this.off + (o - this.off) * 0.05;
    if (this.meIdx >= 0) this.reconcile(s);
  }

  private worldOf(s: BongSnap): World {
    return {
      p: s.p.map((e, i) => ({ ...stateFrom(e), team: this.teams[i] ?? 0 })),
      b: { x: s.b[0], y: s.b[1], vx: s.b[2], vy: s.b[3] },
      ko: s.ko,
    };
  }

  /** Người khác: đoán là giữ nguyên điều khiển cuối cùng server biết. */
  private othersInput(s: BongSnap): PInput[] {
    return s.p.map((e) => ({ dx: e[13] ?? 0, dy: e[14] ?? 0, kick: !!(e[4] & F_KICK_HELD), sprint: !!(e[4] & F_SPRINT_HELD) }));
  }

  private reset(w: World) {
    this.pred = cloneWorld(w);
    this.prev = cloneWorld(w);
    this.hist = [];
    this.corr = { x: 0, y: 0 };
    this.bcorr = { x: 0, y: 0 };
  }

  private live(s: BongSnap | undefined) {
    return !!s && (s.ph === "play" || s.ph === "goal");
  }

  private reconcile(s: BongSnap) {
    const e = s.p[this.meIdx];
    if (!e) return;
    const ack = e[11];
    const n = e[12];
    if (this.seq < ack) this.seq = ack;
    const server = this.worldOf(s);
    if (!this.pred || !this.live(s)) return this.reset(server);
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
    const others = this.othersInput(s);
    const w = server;
    for (let k = j + 1; k <= this.lt; k++) {
      const h = this.hist[k - first];
      if (!h) break;
      if (!h.moved) continue;
      const inp = others.slice();
      inp[this.meIdx] = h.inp;
      stepWorld(w, inp);
    }
    const old = this.pred;
    const me0 = old.p[this.meIdx];
    const me1 = w.p[this.meIdx];
    const dx = me0.x - me1.x;
    const dy = me0.y - me1.y;
    if (Math.hypot(dx + this.corr.x, dy + this.corr.y) > SNAP_DIST) this.corr = { x: 0, y: 0 };
    else this.corr = { x: this.corr.x + dx, y: this.corr.y + dy };
    const bx = old.b.x - w.b.x;
    const by = old.b.y - w.b.y;
    if (Math.hypot(bx + this.bcorr.x, by + this.bcorr.y) > SNAP_DIST * 2) this.bcorr = { x: 0, y: 0 };
    else this.bcorr = { x: this.bcorr.x + bx, y: this.bcorr.y + by };
    if (this.prev) {
      const pm = this.prev.p[this.meIdx];
      pm.x -= dx;
      pm.y -= dy;
      this.prev.b.x -= bx;
      this.prev.b.y -= by;
    }
    this.pred = w;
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
    const kb = Math.exp(-dtMs / 120);
    this.bcorr.x *= kb;
    this.bcorr.y *= kb;
    // Trộn bóng: mình ở sát bóng hoặc vừa sút thì dùng bản tự đoán.
    let target = 0;
    const p = this.pred;
    if (p && this.meIdx >= 0 && this.live(this.latest())) {
      const m = p.p[this.meIdx];
      const gap = Math.hypot(p.b.x - m.x, p.b.y - m.y) - PLAYER_R - BALL_R;
      if (gap < OWN_GAP || now < this.ownUntil) target = 1;
    }
    this.own += (target - this.own) * (1 - Math.exp(-dtMs / (target ? 60 : 200)));
  }

  private localTick(now: number) {
    this.lt++;
    const s = this.latest();
    const can = this.meIdx >= 0 && this.live(s) && !!this.pred;
    const q = this.want;
    const kick = q.kick || this.kickLatch;
    const changed = q.dx !== this.sent.dx || q.dy !== this.sent.dy || kick !== this.sent.kick || q.sprint !== this.sent.sprint;
    if (changed && now - this.lastSend >= SEND_GAP && this.meIdx >= 0) {
      this.seq++;
      this.kickLatch = false;
      this.sent = { dx: q.dx, dy: q.dy, kick, sprint: q.sprint };
      this.send({ k: "input", dx: q.dx, dy: q.dy, ...(kick ? { kick: true } : {}), ...(q.sprint ? { sprint: true } : {}), seq: this.seq });
      this.seqStart.set(this.seq, this.lt);
      this.lastSend = now;
    }
    if (!this.pred || !s) return;
    this.prev = cloneWorld(this.pred);
    if (can) {
      const inp = this.othersInput(s);
      inp[this.meIdx] = this.sent;
      const out = stepWorld(this.pred, inp);
      for (const k of out.kicks) {
        if (k.i !== this.meIdx) continue;
        this.kicked = { at: now, power: k.power, x: this.pred.b.x, y: this.pred.b.y };
        this.ownUntil = now + OWN_AFTER_KICK;
      }
    }
    this.hist.push({ lt: this.lt, inp: { ...this.sent }, moved: can });
    while (this.hist.length > HIST) this.hist.shift();
  }

  /** Vị trí vẽ của chính mình. */
  myPose(): Pose | null {
    if (!this.pred || !this.prev || this.meIdx < 0) return null;
    const a = this.acc / TICK_MS;
    const p = this.pred.p[this.meIdx];
    const q = this.prev.p[this.meIdx];
    if (!p || !q) return null;
    return {
      x: q.x + (p.x - q.x) * a + this.corr.x,
      y: q.y + (p.y - q.y) * a + this.corr.y,
      vx: p.vx,
      vy: p.vy,
      st: p.st,
      ch: p.ch,
      kick: p.kick,
      flags: this.latest()?.p[this.meIdx]?.[4] ?? 0,
    };
  }

  private bracket(now: number) {
    const n = this.snaps.length;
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
    const span = b.t - a.t;
    const f = span > 0 ? Math.max(0, Math.min(1, (rt - a.t) / span)) : 0;
    return { a, b, f };
  }

  /** Vị trí nội suy của cầu thủ thứ `i`. */
  pose(i: number, now: number): Pose | null {
    if (!this.snaps.length) return null;
    const { a, b, f } = this.bracket(now);
    const pa = a.p[i];
    const pb = b.p[i];
    if (!pa || !pb) return null;
    const jump = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) > SNAP_DIST;
    const g = f < 0.5 ? pa : pb;
    return {
      x: jump ? pb[0] : pa[0] + (pb[0] - pa[0]) * f,
      y: jump ? pb[1] : pa[1] + (pb[1] - pa[1]) * f,
      vx: pa[2] + (pb[2] - pa[2]) * f,
      vy: pa[3] + (pb[3] - pa[3]) * f,
      st: g[5] / 1000,
      ch: g[6],
      kick: g[10],
      flags: g[4],
    };
  }

  /** Vị trí vẽ quả bóng (trộn giữa bản nội suy và bản tự đoán). */
  ball(now: number): { x: number; y: number; vx: number; vy: number } | null {
    if (!this.snaps.length) return null;
    const { a, b, f } = this.bracket(now);
    const jump = Math.hypot(b.b[0] - a.b[0], b.b[1] - a.b[1]) > SNAP_DIST * 2;
    const ix = jump ? b.b[0] : a.b[0] + (b.b[0] - a.b[0]) * f;
    const iy = jump ? b.b[1] : a.b[1] + (b.b[1] - a.b[1]) * f;
    const ivx = a.b[2] + (b.b[2] - a.b[2]) * f;
    const ivy = a.b[3] + (b.b[3] - a.b[3]) * f;
    if (!this.pred || !this.prev || this.own < 0.01) return { x: ix, y: iy, vx: ivx, vy: ivy };
    const t = this.acc / TICK_MS;
    const px = this.prev.b.x + (this.pred.b.x - this.prev.b.x) * t + this.bcorr.x;
    const py = this.prev.b.y + (this.pred.b.y - this.prev.b.y) * t + this.bcorr.y;
    const w = this.own;
    return { x: ix + (px - ix) * w, y: iy + (py - iy) * w, vx: ivx + (this.pred.b.vx - ivx) * w, vy: ivy + (this.pred.b.vy - ivy) * w };
  }
}
