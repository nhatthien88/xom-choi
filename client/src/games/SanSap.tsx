import { useEffect, useMemo, useRef, useState } from "react";
import { SKIN_IDS, type SkinId } from "../../../server/games/bom-maps.ts";
import { F_ALIVE, F_MOVING, F_ONLINE, ROUND_CHOICES, type SanSapEvent, type SanSapView } from "../../../server/games/sansap.ts";
import { type Board, FAST_AFTER_MS, HEX_R, JUMP_CD, makeBoard, T_GONE, T_OK, T_WARN, THEME_IDS, THEME_NAMES } from "../../../server/games/sansap-sim.ts";
import { type GameProps, Result, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import { sfx } from "../sound.ts";
import { isTouch, landscapeFullscreen, leaveFullscreen, useCompact } from "./Bom.tsx";
import { SKIN_ART } from "./bom-art.ts";
import { EXTRA_POSE, FX, THEME_ART } from "./sansap-art.ts";
import { type Pose, SanSapNet, TileStore } from "./sansap-net.ts";
import "./sansap.css";
import { bgScale, img, renderDpr } from "./sprite.ts";

export function SanSapIcon() {
  return (
    <>
      <path d="M9 6h8l4 7-4 7H9l-4-7z" fill="#fff" />
      <path d="M17 13h8l4 7-4 7h-8l-4-7z" />
      <path d="M8 23l-2 4M12 24l1 3" />
    </>
  );
}

/** Nhìn từ trên xuống. Tầng dưới vẽ nhỏ lại theo PAR mỗi tầng (parallax) và tối dần, thấy qua các lỗ. */
const PAR = 0.8;
/** Độ tối trộn sẵn vào màu ô của tầng nằm dưới 1, 2 tầng (vẽ vào cache, không phủ cả màn). */
const DIM = [0, 0.38, 0.62];
/** Nhân vật vẽ to hơn khung gốc 96×96 cho dễ nhìn. */
const CHAR = 1.2;
const CRUMBLE_MS = 380;
/** Canvas cache một tầng không quá chừng này điểm ảnh mỗi chiều. */
const CACHE_MAX = 2048;
/** Số ô vẽ thêm mỗi frame khi dựng lại cache một tầng. */
const BUILD_STEP = 48;
/** Máy chậm (trung bình frame dài hơn mức này) thì hạ độ phân giải canvas từng bước, thấp nhất 1. */
const SLOW_FRAME_MS = 24;

/** Trộn màu `hex` với trắng (t > 0) hoặc đen (t < 0). */
function shade(hex: string, t: number) {
  const n = parseInt(hex.slice(1), 16);
  const m = t < 0 ? 0 : 255;
  const k = Math.abs(t);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (m - v) * k));
  return `#${((1 << 24) | (c[0] << 16) | (c[1] << 8) | c[2]).toString(16).slice(1)}`;
}

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.moveTo(x + r, y);
  for (let k = 1; k < 6; k++) ctx.lineTo(x + r * Math.cos((k * Math.PI) / 3), y + r * Math.sin((k * Math.PI) / 3));
  ctx.closePath();
}

/** Vẽ một ô phẳng: mặt màu, viền đậm, một vòng sáng mảnh bên trong. `white` 0..1 là độ sáng trắng khi bị chạm. */
function drawTile(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, white = 0) {
  const fill = white > 0 ? shade(color, 0.25 + 0.75 * white) : color;
  ctx.beginPath();
  hexPath(ctx, x, y, HEX_R - 3.5);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = white > 0 ? shade(color, -0.2 + 0.6 * white) : shade(color, -0.45);
  ctx.stroke();
  ctx.beginPath();
  hexPath(ctx, x, y, HEX_R * 0.58);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,.35)";
  ctx.stroke();
}

/** Một ô vẽ sẵn ra bitmap (mỗi màu một bản theo độ phân giải đang dùng) để dựng cache tầng nhanh. */
const tileSprites = new Map<string, HTMLCanvasElement>();
function tileSprite(color: string, res: number) {
  const key = `${color}|${res}`;
  let cv = tileSprites.get(key);
  if (!cv) {
    if (tileSprites.size > 80) tileSprites.clear();
    const sz = Math.ceil(HEX_R * 2 * res) + 2;
    cv = document.createElement("canvas");
    cv.width = cv.height = sz;
    const c = cv.getContext("2d")!;
    c.setTransform(res, 0, 0, res, sz / 2, sz / 2);
    drawTile(c, 0, 0, color);
    tileSprites.set(key, cv);
  }
  return cv;
}

/** Cache một tầng: chỉ chứa các ô còn nguyên (T_OK). Ô bị chạm thì xóa khỏi cache và vẽ động. */
interface LayerCache {
  cv: HTMLCanvasElement;
  res: number;
  ver: number;
  color: string;
  /** Độ phân giải đã xin (res có thể nhỏ hơn nếu chạm CACHE_MAX). */
  want: number;
  /** Số ô đã vẽ xong (dựng dần qua nhiều frame). */
  done: number;
}

/** Bắt đầu dựng cache một tầng vào canvas `cv` (có sẵn thì dùng lại). Gọi `stepLayer` để vẽ ô. */
function startLayer(cv: HTMLCanvasElement | undefined, board: Board, color: string, want: number, ver: number): LayerCache {
  const w = Math.min(CACHE_MAX, Math.ceil(board.halfW * 2 * want) + 4);
  const h = Math.min(CACHE_MAX, Math.ceil(board.halfH * 2 * want) + 4);
  const res = Math.min(want, (w - 4) / (board.halfW * 2), (h - 4) / (board.halfH * 2));
  cv ??= document.createElement("canvas");
  if (cv.width !== w || cv.height !== h) {
    cv.width = w;
    cv.height = h;
  }
  const ctx = cv.getContext("2d")!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { cv, res, ver, color, want, done: 0 };
}

/** Vẽ tiếp tối đa `max` ô còn nguyên; trả về true khi xong cả tầng. */
function stepLayer(c: LayerCache, board: Board, st: Uint8Array, max: number) {
  const ctx = c.cv.getContext("2d")!;
  const sp = tileSprite(c.color, c.res);
  const o = sp.width / 2;
  const { width: w, height: h } = c.cv;
  const end = Math.min(board.tiles.length, c.done + max);
  for (let i = c.done; i < end; i++) {
    if (st[i] !== T_OK) continue;
    const t = board.tiles[i];
    ctx.drawImage(sp, w / 2 + t.x * c.res - o, h / 2 + t.y * c.res - o);
  }
  c.done = end;
  return end >= board.tiles.length;
}

/** Xóa một ô khỏi cache (ô vừa bị chạm), không phải vẽ lại cả tầng. */
function eraseTile(c: LayerCache, board: Board, i: number) {
  const ctx = c.cv.getContext("2d")!;
  const t = board.tiles[i];
  ctx.save();
  ctx.setTransform(c.res, 0, 0, c.res, c.cv.width / 2, c.cv.height / 2);
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  hexPath(ctx, t.x, t.y, HEX_R - 0.5);
  ctx.fill();
  ctx.restore();
}

/** Nền (ảnh chủ đề phủ kín + lớp tối) dựng sẵn đúng cỡ canvas: mỗi frame chỉ chép 1:1, canvas đục nên trình duyệt khỏi ghép thêm lớp nền. */
let bgCache: { key: string; cv: HTMLCanvasElement } | null = null;
function bgLayer(src: string, w: number, h: number) {
  const key = `${src}|${w}x${h}`;
  if (bgCache?.key === key) return bgCache.cv;
  const im = img(src, bgScale(Math.max(w / 1600, h / 900)));
  const cv = bgCache?.cv ?? document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d", { alpha: false })!;
  c.fillStyle = "#1d1830";
  c.fillRect(0, 0, w, h);
  if (im) {
    const s = Math.max(w / im.width, h / im.height);
    c.drawImage(im, (w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s);
  }
  c.fillStyle = "rgba(14,10,32,.62)";
  c.fillRect(0, 0, w, h);
  if (im) bgCache = { key, cv };
  return cv;
}

/** Chỉ ghi DOM khi chữ đổi, tránh tính lại layout mỗi frame. */
function setText(el: HTMLElement | null, t: string) {
  if (el && el.textContent !== t) el.textContent = t;
}

function hexPoints(x: number, y: number, r: number) {
  return [...Array(6)].map((_, k) => `${(x + r * Math.cos((k * Math.PI) / 3)).toFixed(1)},${(y + r * Math.sin((k * Math.PI) / 3)).toFixed(1)}`).join(" ");
}

function preload() {
  const list = [FX.dust, FX.poof, FX.crown, ...Object.values(THEME_ART).map((t) => t.bg)];
  for (const s of SKIN_IDS) {
    const k = SKIN_ART[s];
    list.push(k.idle, ...k.walk, k.avatar, EXTRA_POSE[s].jump, EXTRA_POSE[s].fall, EXTRA_POSE[s].win);
  }
  for (const u of list) img(u);
}

export function SanSap(props: GameProps<SanSapView>) {
  const playing = props.view.phase !== "setup";
  useEffect(() => {
    // Dùng chung bố cục mobile ngang (header gọn, chat thu gọn) với Chuyền bom.
    document.body.classList.add("bom-active", "ss-active");
    return () => {
      document.body.classList.remove("bom-active", "bom-play-active", "ss-active");
      leaveFullscreen();
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("bom-play-active", playing);
  }, [playing]);
  useEffect(preload, []);
  return playing ? <SanSapPlay {...props} /> : <SanSapSetup {...props} />;
}

function SanSapSetup({ view, room, me }: GameProps<SanSapView>) {
  const secs = useSecondsLeft();
  const isHost = room.host === me;
  const mine = view.players.find((p) => p.id === me);
  const ready = view.players.every((p) => p.skin || !p.online);
  const cap = Math.ceil(view.players.length / SKIN_IDS.length);
  const pick = (skin: SkinId) => {
    if (isTouch()) void landscapeFullscreen();
    net.act({ k: "skin", skin });
  };
  return (
    <div className="bom-setup">
      <div className="bom-setup-head">
        <h2>Sàn sập</h2>
        <span className="bom-secs">{secs}s</span>
      </div>
      <p className="muted">Chạm chân vào ô nào thì ô đó sáng trắng rồi sập sau khoảng 1 giây. Rơi qua lỗ là xuống tầng dưới (rộng hơn), rơi khỏi tầng cuối là bị loại. Đang bay thì không làm sập ô: nhảy lò cò (Space / nút Nhảy) để tiết kiệm sàn. Ai trụ lại cuối cùng thắng vòng.</p>
      <div className="bom-box">
        <h3>Chọn nhân vật {cap > 1 && <small className="muted">(mỗi con tối đa {cap} người, phân biệt bằng màu tên)</small>}</h3>
        <div className="bom-skins">
          {SKIN_IDS.map((s) => {
            const by = view.players.filter((p) => p.skin === s);
            const meOn = by.some((p) => p.id === me);
            const full = by.length >= cap && !meOn;
            return (
              <button key={s} className={`bom-skin ${meOn ? "on" : ""}`} disabled={!mine || full} onClick={() => pick(s)} style={{ ["--c" as string]: mine?.color ?? SKIN_ART[s].color }}>
                <img src={SKIN_ART[s].idle} alt="" />
                <b>{SKIN_ART[s].name}</b>
                <small>{by.length ? by.map((p) => (p.id === me ? "Bạn" : p.name)).join(", ") : "Còn trống"}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="bom-box">
        <h3>Chủ đề {!isHost && <small className="muted">(chủ phòng chọn)</small>}</h3>
        <div className="bom-maps">
          {(["random", ...THEME_IDS] as const).map((t) => (
            <button key={t} className={`bom-map ${view.themePick === t ? "on" : ""}`} disabled={!isHost} onClick={() => net.act({ k: "theme", theme: t })}>
              {t === "random" ? (
                <span className="bom-rand">?</span>
              ) : (
                <span className="ss-theme" style={{ backgroundImage: `url("${THEME_ART[t].bg}")` }}>
                  <svg viewBox="0 0 160 90" aria-hidden="true">
                    {THEME_ART[t].floors.map((c, i) => (
                      <polygon key={i} points={hexPoints(22 + i * 29, i % 2 ? 56 : 36, 15)} fill={c} stroke={shade(c, -0.45)} strokeWidth="2.5" />
                    ))}
                  </svg>
                </span>
              )}
              <b>{t === "random" ? "Ngẫu nhiên" : THEME_NAMES[t]}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="bom-box">
        <h3>Số vòng {!isHost && <small className="muted">(chủ phòng chọn)</small>}</h3>
        <div className="ss-rounds">
          {ROUND_CHOICES.map((r) => (
            <button key={r} className={`btn ${view.rounds === r ? "primary" : ""}`} disabled={!isHost} onClick={() => net.act({ k: "rounds", rounds: r })}>
              {r} vòng
            </button>
          ))}
        </div>
      </div>
      <div className="bom-start">
        {isHost ? (
          <button className="btn primary big" disabled={!ready} onClick={() => net.act({ k: "begin" })}>
            Bắt đầu
          </button>
        ) : (
          <p className="muted">Chờ chủ phòng bắt đầu.</p>
        )}
        {!ready && <p className="muted">Chờ mọi người chọn nhân vật. Hết giờ sẽ chọn ngẫu nhiên.</p>}
      </div>
    </div>
  );
}

interface Fx {
  kind: "dust" | "poof";
  x: number;
  y: number;
  layer: number;
  at: number;
  life: number;
  vx?: number;
}

const fmt = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

function SanSapPlay({ view, room, me }: GameProps<SanSapView>) {
  const compact = useCompact();
  const touch = compact || isTouch();
  const meIdx = view.players.findIndex((p) => p.id === me);
  const meAlive = meIdx >= 0 && view.players[meIdx].alive;
  const radiiKey = view.radii.join(",");
  const boards = useMemo(() => radiiKey.split(",").map((n) => makeBoard(Number(n))), [radiiKey]);
  const LAYERS = boards.length;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLSpanElement>(null);
  const aliveRef = useRef<HTMLSpanElement>(null);
  const clockRef = useRef<HTMLSpanElement>(null);
  const jumpRef = useRef<HTMLButtonElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const crumbleRef = useRef<{ l: number; i: number; at: number }[]>([]);
  /** Ô vừa rời trạng thái T_OK, chờ xóa khỏi cache tầng. */
  const erasedRef = useRef<{ l: number; i: number }[]>([]);
  const storeRef = useRef<TileStore | null>(null);
  if (!storeRef.current || storeRef.current.sizes.join() !== boards.map((b) => b.tiles.length).join()) {
    storeRef.current = new TileStore(
      boards.map((b) => b.tiles.length),
      (l, i, st, prev) => {
        if (prev === T_OK) erasedRef.current.push({ l, i });
        if (prev === T_OK && st === T_WARN) sfx("crack");
        if (st === T_GONE) crumbleRef.current.push({ l, i, at: performance.now() });
      },
    );
  }
  const netRef = useRef<SanSapNet | null>(null);
  if (!netRef.current || netRef.current.meIdx !== meIdx) {
    netRef.current = new SanSapNet(meIdx, (a) => net.act(a));
    netRef.current.onSnap(view.snap, performance.now());
  }
  const fxRef = useRef<Fx[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [rotateOff, setRotateOff] = useState(false);

  useEffect(() => {
    const now = performance.now();
    storeRef.current?.full(view.round, view.snap.t, view.tiles, now);
    netRef.current?.onSnap(view.snap, now);
  }, [view.snap, view.tiles, view.round]);
  useEffect(
    () =>
      net.onEvent((e: SanSapEvent) => {
        const n = netRef.current;
        if (!n || !e || typeof e !== "object") return;
        const now = performance.now();
        if (e.k === "snap") {
          n.onSnap(e, now);
          storeRef.current?.delta(e.rd, e.t, e.d, now);
        } else if (e.k === "out") {
          sfx("fall");
          fxRef.current.push({ kind: "poof", x: e.x, y: e.y, layer: (storeRef.current?.sizes.length ?? 1) - 1, at: now, life: 700 });
        }
      }),
    [],
  );
  useEffect(() => {
    if (view.phase !== "over") return setShowResult(false);
    const h = setTimeout(() => setShowResult(true), 1300);
    return () => clearTimeout(h);
  }, [view.phase]);

  // Bàn phím.
  useEffect(() => {
    if (meIdx < 0) return;
    const keys = new Set<string>();
    const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
    const onButton = () => document.activeElement?.tagName === "BUTTON";
    const update = () => {
      const n = netRef.current!;
      const dx = (keys.has("right") ? 1 : 0) - (keys.has("left") ? 1 : 0);
      const dy = (keys.has("down") ? 1 : 0) - (keys.has("up") ? 1 : 0);
      const l = Math.hypot(dx, dy) || 1;
      n.want = { dx: dx / l, dy: dy / l };
    };
    const name = (e: KeyboardEvent) =>
      ({ ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down" })[e.code];
    const down = (e: KeyboardEvent) => {
      if (typing()) return;
      const k = name(e);
      if (k) {
        e.preventDefault();
        keys.add(k);
        update();
      } else if (e.code === "Space" && !onButton() && viewRef.current.phase !== "over") {
        e.preventDefault();
        if (!e.repeat) netRef.current!.jumpWant = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = name(e);
      if (k) {
        keys.delete(k);
        update();
      }
    };
    const blur = () => {
      keys.clear();
      update();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [meIdx]);

  // Joystick ảo.
  const stick = useRef<{ id: number; x: number; y: number } | null>(null);
  const setKnob = (dx: number, dy: number, show: boolean, ox?: number, oy?: number) => {
    const b = baseRef.current;
    const k = knobRef.current;
    if (!b || !k) return;
    if (ox !== undefined && oy !== undefined) {
      b.style.left = `${ox}px`;
      b.style.top = `${oy}px`;
    }
    b.classList.toggle("on", show);
    k.style.transform = `translate(${dx}px, ${dy}px)`;
  };
  const onStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stick.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect();
    stick.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setKnob(0, 0, true, e.clientX - r.left, e.clientY - r.top);
  };
  const onStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stick.current;
    if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.x;
    let dy = e.clientY - s.y;
    const l = Math.hypot(dx, dy);
    const R = 46;
    if (l > R) {
      dx = (dx / l) * R;
      dy = (dy / l) * R;
    }
    setKnob(dx, dy, true);
    const n = netRef.current!;
    if (l < 10) n.want = { dx: 0, dy: 0 };
    else {
      // Joystick vẽ trên màn nhìn nghiêng nên kéo lên/xuống là đi lên/xuống bàn. 32 hướng là đủ mượt.
      const a = Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * 32) * ((Math.PI * 2) / 32);
      n.want = { dx: Math.round(Math.cos(a) * 1000) / 1000, dy: Math.round(Math.sin(a) * 1000) / 1000 };
    }
  };
  const onStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null;
    setKnob(0, 0, false);
    netRef.current!.want = { dx: 0, dy: 0 };
  };

  // Joystick bị gỡ khi đang kéo (bị loại, hết trận) thì nhả luôn, không giữ hướng cũ.
  const stickShown = touch && meAlive && view.phase !== "over";
  useEffect(() => {
    if (stickShown || !stick.current) return;
    stick.current = null;
    netRef.current!.want = { dx: 0, dy: 0 };
  }, [stickShown]);

  // Vòng vẽ.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const air: boolean[] = [];
    const NL = boards.length;
    /** Cache từng tầng, kèm độ phân giải mong muốn lúc dựng. */
    const caches: (LayerCache | undefined)[] = [];
    /** Cache đang dựng dần (đổi tầng/độ tối/tỉ lệ): xong mới thay cache cũ, tránh frame giật vì dựng cả tầng một lúc. */
    const pending: (LayerCache | undefined)[] = [];
    const spare: (HTMLCanvasElement | undefined)[] = [];
    let cam: { x: number; y: number; d: number; sc: number } | null = null;
    // Độ phân giải tự hạ khi máy không kịp (chép canvas lên màn tốn tỉ lệ với số điểm ảnh).
    let dprCap = Infinity;
    let slowSum = 0;
    let slowN = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const gap = now - last;
      const dt = Math.min(100, gap);
      last = now;
      const cv = canvasRef.current;
      const n = netRef.current;
      const store = storeRef.current;
      if (!cv || !n || !store) return;
      n.advance(now, dt);
      const v = viewRef.current;
      const snap = n.latest();
      if (!snap) return;
      const ctx = cv.getContext("2d", { alpha: false })!;
      if (gap < 250) {
        slowSum += gap;
        if (++slowN === 40) {
          const cur = Math.min(dprCap, renderDpr());
          if (slowSum / slowN > SLOW_FRAME_MS && cur > 1) dprCap = Math.max(1, cur - 0.25);
          slowSum = slowN = 0;
        }
      }
      const dpr = Math.min(dprCap, renderDpr());
      const cw = cv.clientWidth;
      const ch = cv.clientHeight;
      if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
        cv.width = Math.round(cw * dpr);
        cv.height = Math.round(ch * dpr);
      }
      const theme = THEME_ART[v.theme];
      const my = n.meIdx >= 0 && v.players[n.meIdx]?.alive ? n.myPose(now) : null;
      const poses: (Pose | null)[] = v.players.map((_, i) => (i === n.meIdx && my ? my : n.pose(i, now)));

      // Ô vừa bị chạm: xóa khỏi cache (cache cũ hơn bàn hiện tại thì sẽ dựng lại cả tầng bên dưới).
      for (const e of erasedRef.current.splice(0)) {
        for (const c of [caches[e.l], pending[e.l]]) if (c && c.ver === store.ver) eraseTile(c, boards[e.l], e.i);
      }

      // Camera: bám người chơi (hoặc người còn sống khi đang xem), độ sâu theo tầng người đó, mượt khi rơi tầng.
      const focus = my ?? poses.find((p) => p && p.flags & F_ALIVE) ?? null;
      const fd = Math.min(NL - 1, focus?.depth ?? 0);
      const fb = boards[Math.min(NL - 1, Math.round(fd))];
      const zoomed = compactRef.current;
      const fit = Math.min(cw / (fb.halfW * 2 + 60), ch / (fb.halfH * 2 + 60));
      const tsc = zoomed ? ch / 540 : Math.max(fit, Math.min(cw, ch) / 1100);
      const hw = cw / tsc / 2;
      const hh = ch / tsc / 2;
      const tx = hw >= fb.halfW + 30 ? 0 : Math.max(-fb.halfW - 30 + hw, Math.min(fb.halfW + 30 - hw, focus?.x ?? 0));
      const ty = hh >= fb.halfH + 30 ? 0 : Math.max(-fb.halfH - 30 + hh, Math.min(fb.halfH + 30 - hh, focus?.y ?? 0));
      if (!cam) cam = { x: tx, y: ty, d: fd, sc: tsc };
      const ease = 1 - Math.exp(-dt / 90);
      cam.x += (tx - cam.x) * ease;
      cam.y += (ty - cam.y) * ease;
      cam.d += (fd - cam.d) * Math.min(1, ease * 2);
      if (Math.abs(fd - cam.d) < 0.01) cam.d = fd;
      cam.sc += (tsc - cam.sc) * ease;
      if (Math.abs(tsc - cam.sc) < tsc * 0.002) cam.sc = tsc;
      const C = cam;
      /** Hệ số phóng của vật ở độ sâu `d` (tầng dưới nhỏ lại, tâm phóng là giữa màn). */
      const kAt = (d: number) => C.sc * Math.pow(PAR, d - C.d);
      const world = (d: number) => {
        const k = kAt(d);
        ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (cw / 2 - C.x * k), dpr * (ch / 2 - C.y * k));
        return k;
      };

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(bgLayer(theme.bg, cv.width, cv.height), 0, 0);

      // Bụi khi nhảy và khi đáp đất.
      poses.forEach((p, i) => {
        if (!p) return;
        const was = air[i] ?? false;
        if (p.air !== was && p.flags & F_ALIVE) {
          for (let k = 0; k < 4; k++) fxRef.current.push({ kind: "dust", x: p.x + (k - 1.5) * 10, y: p.y + 6, layer: Math.round(p.depth), at: now, life: 380, vx: (k - 1.5) * 30 });
        }
        air[i] = p.air;
      });

      const crumbles = (crumbleRef.current = crumbleRef.current.filter((c) => now - c.at < CRUMBLE_MS));
      const bucket = (p: Pose) => Math.min(NL, Math.ceil(p.depth - 1e-3));
      const myLayer = Math.round(C.d);

      const drawPlayer = (i: number, p: Pose, ghost: boolean) => {
        const pl = v.players[i];
        if (!pl.skin) return;
        const sk = SKIN_ART[pl.skin];
        const ex = EXTRA_POSE[pl.skin];
        const alive = !!(p.flags & F_ALIVE);
        if (!alive && p.depth >= NL - 1e-3) return;
        const moving = !!(p.flags & F_MOVING) || (i === n.meIdx && (n.want.dx !== 0 || n.want.dy !== 0) && snap.ph === "run");
        const frac = p.depth - Math.floor(p.depth);
        const falling = frac > 1e-3 || p.depth > NL - 1;
        world(p.depth);
        let s = CHAR;
        let alpha = p.flags & F_ONLINE ? 1 : 0.55;
        if (p.depth > NL - 1) {
          const f = Math.min(1, p.depth - (NL - 1));
          s *= 1 - 0.6 * f;
          alpha *= 1 - f;
        }
        if (ghost) alpha *= 0.35;
        ctx.globalAlpha = alpha;
        // Vòng màu dưới chân (luôn ở mặt sàn kể cả khi đang nhảy), kèm bóng khi dưới chân còn ô.
        if (!falling) {
          const layer = Math.round(p.depth);
          if (!ghost && store.solid(layer, boards[layer]?.at(p.x, p.y) ?? -1)) {
            ctx.fillStyle = "rgba(0,0,0,.3)";
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, 25 - p.z * 0.1, 13 - p.z * 0.05, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.lineWidth = 5;
          ctx.strokeStyle = pl.color;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, 27, 14, 0, 0, Math.PI * 2);
          ctx.stroke();
          if (i === n.meIdx) {
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = "#fff";
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, 32, 17.5, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        const win = v.phase !== "run" && v.phase !== "count" && v.winner === pl.id;
        const frame = falling ? ex.fall : p.air ? ex.jump : win ? ex.win : moving ? sk.walk[Math.floor(now / 130) % 2] : sk.idle;
        const im = img(frame) ?? img(sk.idle);
        const bob = p.air || falling ? 0 : moving ? Math.abs(Math.sin(now / 75)) * 6 : Math.sin(now / 300) * 1.2;
        ctx.save();
        ctx.translate(p.x, p.y - p.z - bob);
        ctx.scale(p.face < 0 ? -s : s, s);
        if (im) ctx.drawImage(im, -48, -88, 96, 96);
        else {
          ctx.fillStyle = sk.color;
          ctx.beginPath();
          ctx.arc(0, -40, 30, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        if (win && !ghost) {
          const c = img(FX.crown);
          // Đáy vương miện (24,42) đặt lên đỉnh đầu, khoảng (49,14) trong khung 96×96.
          if (c) ctx.drawImage(c, p.x + CHAR - 24, p.y - p.z - 74 * CHAR - 42 + Math.sin(now / 200) * 3, 48, 48);
        }
        ctx.globalAlpha = 1;
      };

      // Vẽ từ tầng sâu nhất còn thấy (2 tầng dưới) lên tới tầng đang đứng; tầng vừa rơi qua phóng to và mờ đi.
      const top = Math.max(0, Math.floor(C.d - 0.45));
      const bottom = Math.min(NL - 1, Math.floor(C.d) + 2);
      // Cache dựng theo tầng camera sắp tới (không theo lúc đang chuyển), mỗi frame dựng lại tối đa một tầng để khỏi giật.
      const goal = Math.round(fd);
      let rebuilt = false;
      for (let L = NL; L >= top; L--) {
        const rel = L - C.d;
        const alpha = rel < 0 ? Math.max(0, 1 + rel * 2.2) : 1;
        if (L <= bottom && alpha > 0.02) {
          const board = boards[L];
          const color = shade(theme.floors[L % theme.floors.length], -DIM[Math.max(0, Math.min(2, L - goal))]);
          const k = kAt(L);
          // Cache dựng đúng tỉ lệ màn lúc camera đứng yên để blit 1:1 (nhanh nhất); đang chuyển thì blit co giãn cache cũ.
          const want = tsc * Math.pow(PAR, L - goal) * dpr;
          let c = caches[L];
          if (!c || c.ver !== store.ver) {
            c = caches[L] = startLayer(c?.cv, board, color, want, store.ver);
            stepLayer(c, board, store.st[L], Infinity);
            pending[L] = undefined;
          } else if (c.color !== color || c.want !== want) {
            let p = pending[L];
            if (!p || p.ver !== store.ver || p.color !== color || p.want !== want) p = pending[L] = startLayer(p?.cv ?? spare[L], board, color, want, store.ver);
            if (!rebuilt && stepLayer(p, board, store.st[L], BUILD_STEP)) {
              spare[L] = c.cv;
              c = caches[L] = p;
              pending[L] = undefined;
            }
            rebuilt = true;
          }
          ctx.globalAlpha = alpha;
          if (Math.abs(c.res - k * dpr) < 1e-6) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.drawImage(c.cv, Math.round(dpr * (cw / 2 - C.x * k) - c.cv.width / 2), Math.round(dpr * (ch / 2 - C.y * k) - c.cv.height / 2));
          } else {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const w = (c.cv.width / c.res) * k;
            const h = (c.cv.height / c.res) * k;
            ctx.drawImage(c.cv, cw / 2 - C.x * k - w / 2, ch / 2 - C.y * k - h / 2, w, h);
          }
          // Ô bị chạm: sáng trắng, rung mạnh dần; ô sập: co lại, rơi xuống, mờ đi.
          world(L);
          const st = store.st[L];
          const at = store.at[L];
          for (let i = 0; i < st.length; i++) {
            if (st[i] !== T_WARN) continue;
            const t = board.tiles[i];
            const el = now - at[i];
            const white = el < 120 ? el / 120 : 0.8 + 0.2 * Math.sin(el / 40);
            const amp = 0.8 + 3.2 * Math.min(1, el / 900);
            drawTile(ctx, t.x + Math.sin(now / 24 + i * 1.7) * amp, t.y + Math.cos(now / 31 + i) * amp * 0.5, color, white);
          }
          for (const cr of crumbles) {
            if (cr.l !== L) continue;
            const t = board.tiles[cr.i];
            const f = (now - cr.at) / CRUMBLE_MS;
            ctx.save();
            ctx.globalAlpha = alpha * (1 - f);
            ctx.translate(t.x, t.y + f * 16);
            ctx.rotate((cr.i % 2 ? 1 : -1) * f * 0.5);
            ctx.scale(1 - 0.4 * f, 1 - 0.4 * f);
            drawTile(ctx, 0, 0, color, 1 - f * 0.7);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        }
        const here = poses
          .map((p, i) => ({ p, i }))
          .filter((o): o is { p: Pose; i: number } => !!o.p && bucket(o.p) === L)
          .sort((a, b) => a.p.y - b.p.y);
        for (const { p, i } of here) drawPlayer(i, p, false);
      }
      // Bóng mờ cho người ở tầng dưới bị sàn che.
      poses.forEach((p, i) => {
        if (p && p.flags & F_ALIVE && bucket(p) > myLayer) drawPlayer(i, p, true);
      });

      // Hiệu ứng.
      fxRef.current = fxRef.current.filter((f) => now - f.at < f.life);
      for (const f of fxRef.current) {
        const t = (now - f.at) / f.life;
        const im = img(f.kind === "dust" ? FX.dust : FX.poof);
        if (!im) continue;
        world(f.layer);
        const s = f.kind === "dust" ? 14 + t * 18 : 50 + t * 60;
        ctx.globalAlpha = 1 - t;
        // Tâm bụi ở (16,20)/32, tâm poof ở giữa ảnh.
        const oy = f.kind === "dust" ? (s * 20) / 32 + t * 10 : s / 2;
        ctx.drawImage(im, f.x + (f.vx ?? 0) * t - s / 2, f.y - oy, s, s);
        ctx.globalAlpha = 1;
      }

      // Tên (cỡ chữ cố định trên màn, theo vị trí đã phóng của từng người).
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = "700 13px 'Be Vietnam Pro', system-ui, sans-serif";
      ctx.textAlign = "center";
      poses.forEach((p, i) => {
        if (!p || !(p.flags & F_ALIVE)) return;
        const pl = v.players[i];
        const k = kAt(p.depth);
        const x = cw / 2 + (p.x - C.x) * k;
        const y = ch / 2 + (p.y - C.y) * k + 18 * k + 2;
        const t = i === n.meIdx ? `${pl.name} (bạn)` : pl.name;
        const w = ctx.measureText(t).width + 12;
        ctx.globalAlpha = bucket(p) > myLayer ? 0.55 : 1;
        ctx.fillStyle = i === n.meIdx ? "#ffc93c" : "rgba(255,250,240,.92)";
        ctx.strokeStyle = pl.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(x - w / 2, y, w, 18, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#1f1a2e";
        ctx.fillText(t, x, y + 13.5);
      });
      ctx.globalAlpha = 1;

      if (zoomed) drawMinimap(ctx, cw, v, boards, caches[Math.min(NL - 1, myLayer)], poses, n.meIdx, Math.min(NL - 1, myLayer));
      const sinceSnap = now - n.latestAt();
      if (snap.ph === "count") bigText(ctx, cw, ch, String(Math.max(1, Math.ceil((snap.c - sinceSnap) / 1000))), 1);
      else if (snap.ph === "run" && snap.e + sinceSnap < 800) bigText(ctx, cw, ch, "Chạy!", 0.8);

      // HUD không cần render lại React.
      const alive = v.players.filter((_, i) => (snap.p[i]?.[3] ?? 0) & F_ALIVE).length;
      setText(aliveRef.current, `${alive}/${v.players.length}`);
      if (layerRef.current) {
        const d = my?.depth ?? (n.meIdx >= 0 ? snap.p[n.meIdx]?.[4] : undefined);
        setText(layerRef.current, d === undefined ? "Đang xem" : d >= NL ? "Đã rơi" : `Tầng ${Math.min(NL, Math.floor(d) + 1)}/${NL}`);
      }
      if (clockRef.current) {
        const e = snap.ph === "run" ? Math.max(0, snap.e + Math.min(sinceSnap, 200)) : 0;
        setText(clockRef.current, snap.ph === "run" ? fmt(e) : "0:00");
        const fast = e >= FAST_AFTER_MS;
        const box = clockRef.current.parentElement;
        if (box && box.classList.contains("fast") !== fast) box.classList.toggle("fast", fast);
      }
      if (jumpRef.current && n.pred) {
        const cd = (Math.round((Math.max(0, n.pred.jumpCd) / JUMP_CD) * 20) / 20).toString();
        if (jumpRef.current.style.getPropertyValue("--cd") !== cd) jumpRef.current.style.setProperty("--cd", cd);
        const ready = n.pred.jumpCd <= 0 && n.pred.jumpT <= 0;
        if (jumpRef.current.classList.contains("ready") !== ready) jumpRef.current.classList.toggle("ready", ready);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [boards]);

  const standings = useMemo(() => [...view.players].sort((a, b) => b.total - a.total || b.wins - a.wins || (b.last ?? 0) - (a.last ?? 0)), [view.players]);
  const winner = view.winner ? view.players.find((p) => p.id === view.winner) : undefined;
  const champ = view.result?.[0] ? view.players.find((p) => p.id === view.result![0].id) : undefined;
  return (
    <div className="bom-play ss-play">
      {!rotateOff && view.phase !== "over" && (
        <div className="bom-rotate" role="dialog" aria-label="Xoay ngang điện thoại">
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5">
            <rect x="18" y="10" width="28" height="44" rx="6" />
            <path d="M48 22a16 16 0 0 1 6 16" strokeLinecap="round" />
            <path d="M54 32v6h-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h2>Xoay ngang điện thoại để chơi</h2>
          <p>Sàn sập chơi trên màn hình ngang cho dễ chạy và nhảy.</p>
          <button className="btn primary" onClick={() => void landscapeFullscreen()}>
            Mở toàn màn hình ngang
          </button>
          <button className="btn ghost" onClick={() => setRotateOff(true)}>
            Xem màn dọc
          </button>
        </div>
      )}
      <div className="bom-hud">
        <div className="bom-chips">
          {view.players.map((p) => (
            <span key={p.id} className={`bom-chip ${p.alive ? "" : "dead"} ${p.online ? "" : "off"} ${p.id === me ? "me" : ""}`} style={{ borderColor: p.color }}>
              {p.skin && <img src={SKIN_ART[p.skin].avatar} alt="" />}
              <span className="nm">{p.name}</span>
            </span>
          ))}
        </div>
        <span className="bom-round ss-layer" ref={layerRef}>
          Tầng 1/{LAYERS}
        </span>
        <span className="bom-round" title="Số người còn trên sàn">
          Còn <span ref={aliveRef}>{view.players.length}</span>
        </span>
        <span className="bom-round ss-clock" title="Thời gian vòng (sau 1 phút ô sập nhanh dần, sau 1 phút rưỡi có ô tự nứt)">
          <span ref={clockRef}>0:00</span>
        </span>
        <span className="bom-round">
          Vòng {view.round}/{view.rounds}
        </span>
      </div>
      <div className="bom-stage">
        <canvas ref={canvasRef} className="bom-canvas" />
        {stickShown && (
          <>
            <div className="bom-stick-zone" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp}>
              <div className="bom-stick" ref={baseRef}>
                <div className="bom-knob" ref={knobRef} />
              </div>
              <span className="bom-stick-hint">Kéo để chạy</span>
            </div>
            <button
              ref={jumpRef}
              className="bom-dash ss-jump"
              onPointerDown={(e) => {
                e.preventDefault();
                netRef.current!.jumpWant = true;
              }}
              onClick={(e) => {
                // Bấm bằng bàn phím (Enter/Space khi nút đang được chọn).
                if (e.detail === 0) netRef.current!.jumpWant = true;
              }}
            >
              Nhảy
            </button>
          </>
        )}
        {touch && (
          <button className="bom-fs" title="Toàn màn hình ngang" onClick={() => void landscapeFullscreen()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        )}
        {meIdx >= 0 && !meAlive && view.phase === "run" && <div className="bom-note">Bạn đã rơi khỏi sàn, xem mọi người tiếp nhé…</div>}
        {view.phase === "score" && (
          <div className="bom-result">
            <div className="ss-board">
              <h3>{winner ? `${winner.name} thắng vòng ${view.round}!` : `Vòng ${view.round}: không ai trụ lại`}</h3>
              <ol>
                {standings.map((p) => (
                  <li key={p.id} className={p.id === me ? "me" : ""} style={{ borderColor: p.color }}>
                    {p.skin && <img src={SKIN_ART[p.skin].avatar} alt="" />}
                    <span className="nm">{p.name}</span>
                    {p.id === view.winner && <img className="cr" src={FX.crown} alt="Thắng vòng" />}
                    <span className="pl">+{p.last ?? 0}</span>
                    <b>{p.total}</b>
                  </li>
                ))}
              </ol>
              <p className="muted">
                Vòng {view.round + 1}/{view.rounds} bắt đầu sau ít giây…
              </p>
            </div>
          </div>
        )}
        {showResult && view.result && (
          <div className="bom-result">
            <div className="bom-podium">
              {champ?.skin && <img src={EXTRA_POSE[champ.skin].win} alt="" />}
              <b>{champ ? `${champ.name} vô địch Sàn sập!` : "Hết trận"}</b>
            </div>
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>
      {!touch && meIdx >= 0 && <p className="muted center bom-help">WASD hoặc phím mũi tên để chạy, Space để nhảy. Đang bay không làm sập ô: nhảy lò cò để tiết kiệm sàn. Sau 1 phút ô sập nhanh dần.</p>}
    </div>
  );
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  cw: number,
  v: SanSapView,
  boards: Board[],
  cache: LayerCache | undefined,
  poses: (Pose | null)[],
  meIdx: number,
  layer: number,
) {
  const board = boards[layer];
  const W = 100;
  const s = W / (board.halfW * 2);
  const H = board.halfH * 2 * s;
  const x0 = cw - W - 8;
  const y0 = 8;
  ctx.save();
  ctx.fillStyle = "rgba(31,26,46,.6)";
  ctx.strokeStyle = "#1f1a2e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x0 - 3, y0 - 3, W + 6, H + 6, 8);
  ctx.fill();
  ctx.stroke();
  const ox = x0 + W / 2;
  const oy = y0 + H / 2;
  // Thu nhỏ luôn cache của tầng, không vẽ lại từng ô.
  if (cache) {
    const w = (cache.cv.width / cache.res) * s;
    const h = (cache.cv.height / cache.res) * s;
    ctx.drawImage(cache.cv, ox - w / 2, oy - h / 2, w, h);
  }
  v.players.forEach((p, i) => {
    const q = poses[i];
    if (!q || !(q.flags & F_ALIVE) || Math.round(q.depth) !== layer) return;
    ctx.fillStyle = p.color;
    ctx.strokeStyle = i === meIdx ? "#fff" : "#1f1a2e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + q.x * s, oy + q.y * s, i === meIdx ? 4.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.fillStyle = "#fff";
  ctx.font = "800 11px 'Be Vietnam Pro', system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`T${layer + 1}`, x0 + 2, y0 + 11);
  ctx.restore();
}

function bigText(ctx: CanvasRenderingContext2D, cw: number, ch: number, t: string, scale: number) {
  ctx.save();
  ctx.font = `800 ${Math.round(Math.min(cw, ch * 1.6) * 0.12 * scale)}px 'Be Vietnam Pro', system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#1f1a2e";
  ctx.fillStyle = "#ffc93c";
  ctx.strokeText(t, cw / 2, ch / 2);
  ctx.fillText(t, cw / 2, ch / 2);
  ctx.restore();
}
