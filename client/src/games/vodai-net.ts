// Netcode phía client của Võ đài.
// - Người đánh: tự chạy cùng hàm mô phỏng với server cho cả hai võ sĩ (đối thủ đoán là giữ nguyên nút
//   đang giữ), rồi mỗi snapshot thì tua lại từ trạng thái server và chạy lại các input chưa được xác nhận.
// - Người xem: lấy snapshot mới nhất rồi chạy tiếp cục bộ tới snapshot sau.
// Vị trí lệch khi hòa giải được trộn dần để không giật.
import type { VodaiSnap } from "../../../server/games/vodai.ts";
import { cloneWorld, type Input, type SimEvent, stepWorld, TICK_MS, type World } from "../../../server/games/vodai-sim.ts";

const HIST = 240;
/** Lệch quá chừng này (đv) thì nhảy thẳng thay vì trộn. */
const SNAP_DIST = 160;
/** Gửi input cách nhau tối thiểu (để không vượt giới hạn hành động của phòng). */
const SEND_GAP = 32;
/** Giữ phím mà không đổi thì gửi lại định kỳ, để server tự hồi phục nếu một gói bị bỏ. */
const RESEND_MS = 250;

interface Hist {
  lt: number;
  inp: Input;
}

export class VodaiNet {
  snap: VodaiSnap | null = null;
  snapAt = 0;
  pred: World | null = null;
  /** Thế giới ở bước trước khi các võ sĩ thực sự chuyển động lần gần nhất (để vẽ mượt cả khi quay chậm). */
  prev: World | null = null;
  private span = 1;
  private since = 0;
  private hist: Hist[] = [];
  private seqStart = new Map<number, number>();
  private lt = 0;
  private acc = 0;
  seq = 0;
  /** Nút đang giữ và nút vừa bấm (chưa gửi). */
  held = 0;
  private latch = 0;
  private sentH = 0;
  private lastSend = -1e9;
  corr: { x: number; y: number }[] = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
  ];
  /** Sự kiện do chính mình đoán (đã vẽ hiệu ứng) để bỏ trùng khi server báo lại. */
  private shown: { k: string; a: number; t: number }[] = [];
  onEvents: (ev: SimEvent[], predicted: boolean) => void = () => {};

  constructor(
    public meIdx: number,
    private send: (a: unknown) => void,
  ) {}

  press(bit: number) {
    if (!(this.held & bit)) this.latch |= bit;
    this.held |= bit;
  }

  release(bit: number) {
    this.held &= ~bit;
  }

  releaseAll() {
    this.held = 0;
  }

  onSnap(s: VodaiSnap, now: number) {
    const last = this.snap;
    if (last && s.t === last.t) return;
    const restart = !last || s.t < last.t || last.ph !== s.ph || s.w.t < last.w.t || (last.ph === "pick" && s.ph === "pick");
    this.snap = s;
    this.snapAt = now;
    // Bỏ các sự kiện server đã báo mà mình đã tự vẽ trước.
    const fresh: SimEvent[] = [];
    for (const e of s.ev) {
      const k = this.shown.findIndex((x) => x.k === e.k && x.a === e.a && Math.abs(x.t - e.t) <= 6);
      if (k >= 0) this.shown.splice(k, 1);
      else fresh.push(e);
    }
    this.shown = this.shown.filter((x) => s.w.t - x.t < 60);
    if (fresh.length) this.onEvents(fresh, false);
    if (restart || !this.pred) return this.reset(s.w);
    if (this.meIdx < 0) return this.adopt(cloneWorld(s.w));
    this.reconcile(s);
  }

  private reset(w: World) {
    this.pred = cloneWorld(w);
    this.prev = cloneWorld(w);
    this.span = 1;
    this.since = 0;
    this.hist = [];
    this.corr = [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ];
  }

  /** Thay thế bản đoán, giữ vị trí vẽ liền mạch bằng độ lệch trộn dần. */
  private adopt(w: World) {
    const old = this.pred!;
    for (const i of [0, 1]) {
      const dx = old.f[i].x - w.f[i].x;
      const dy = old.f[i].y - w.f[i].y;
      const c = this.corr[i];
      if (Math.hypot(dx + c.x, dy + c.y) > SNAP_DIST) this.corr[i] = { x: 0, y: 0 };
      else this.corr[i] = { x: c.x + dx, y: c.y + dy };
      if (this.prev) {
        this.prev.f[i].x -= dx;
        this.prev.f[i].y -= dy;
      }
    }
    // Trạng thái khác hẳn (đang đánh / bị đánh) thì vẽ luôn theo bản mới.
    if (this.prev) for (const i of [0, 1]) if (this.prev.f[i].s !== w.f[i].s) this.prev.f[i] = { ...w.f[i], x: this.prev.f[i].x, y: this.prev.f[i].y, cd: [...w.f[i].cd] };
    this.pred = w;
  }

  private reconcile(s: VodaiSnap) {
    const me = this.meIdx;
    const ack = s.ack[me];
    const n = s.n[me];
    if (this.seq < ack) this.seq = ack;
    for (const k of [...this.seqStart.keys()]) if (k < ack) this.seqStart.delete(k);
    let j: number;
    const start = this.seqStart.get(ack);
    if (start !== undefined) j = start + n - 1;
    else {
      const pending = [...this.seqStart.entries()].filter(([k]) => k > ack).sort((a, b) => a[0] - b[0])[0];
      j = pending ? pending[1] - 1 : this.lt;
    }
    const first = this.hist[0]?.lt ?? this.lt + 1;
    if (j < first - 1 || j > this.lt) return this.adopt(cloneWorld(s.w));
    const w = cloneWorld(s.w);
    const o = me ? 0 : 1;
    for (let k = j + 1; k <= this.lt; k++) {
      const h = this.hist[k - first];
      if (!h) break;
      const inp: Input[] = [];
      inp[me] = h.inp;
      inp[o] = { h: s.h[o], p: 0 };
      stepWorld(w, inp);
    }
    this.adopt(w);
  }

  /** Chạy các bước còn thiếu tới thời điểm hiện tại. */
  advance(now: number, dtMs: number) {
    this.acc = Math.min(this.acc + dtMs, TICK_MS * 8);
    while (this.acc >= TICK_MS) {
      this.acc -= TICK_MS;
      this.localTick(now);
    }
    const k = Math.exp(-dtMs / 80);
    for (const c of this.corr) {
      c.x *= k;
      c.y *= k;
    }
  }

  private localTick(now: number) {
    this.lt++;
    const s = this.snap;
    const me = this.meIdx;
    let mine: Input = { h: this.sentH, p: 0 };
    const changed = this.held !== this.sentH || this.latch;
    const resend = this.held !== 0 && now - this.lastSend >= RESEND_MS;
    if (me >= 0 && (changed || resend) && now - this.lastSend >= SEND_GAP) {
      this.seq++;
      mine = { h: this.held | this.latch, p: this.latch };
      this.send({ k: "in", h: mine.h, p: mine.p, seq: this.seq });
      this.seqStart.set(this.seq, this.lt);
      this.sentH = mine.h;
      this.latch = 0;
      this.lastSend = now;
    }
    const w = this.pred;
    if (!w || !s) return;
    const moves = w.stop <= 0 && (w.slow <= 0 || (w.slow - 1) % 3 === 0);
    if (moves) {
      this.prev = cloneWorld(w);
      this.span = Math.min(3, this.since + 1);
      this.since = 0;
    } else this.since++;
    const inp: Input[] = [0, 1].map((i) => (i === me ? mine : { h: s.h[i] ?? 0, p: 0 }));
    const ev = stepWorld(w, inp);
    if (me >= 0) {
      this.hist.push({ lt: this.lt, inp: mine });
      while (this.hist.length > HIST) this.hist.shift();
      if (ev.length) {
        for (const e of ev) this.shown.push({ k: e.k, a: e.a, t: e.t });
        this.onEvents(ev, true);
      }
    }
  }

  /** Tỉ lệ nội suy giữa `prev` và `pred` cho khung hình hiện tại. */
  alpha() {
    return Math.max(0, Math.min(1, (this.since + this.acc / TICK_MS) / this.span));
  }
}
