import { useEffect, useMemo, useRef, useState } from "react";
import { SKIN_IDS, type SkinId } from "../../../server/games/bom-maps.ts";
import { F_ALIVE, F_MOVING, F_ONLINE, ROUND_CHOICES, type SanSapEvent, type SanSapView } from "../../../server/games/sansap.ts";
import { type Board, HEX_R, JUMP_CD, LAYERS, makeBoard, T_GONE, T_WARN, THEME_IDS, THEME_NAMES } from "../../../server/games/sansap-sim.ts";
import { type GameProps, Result, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import { isTouch, landscapeFullscreen, leaveFullscreen, useCompact } from "./Bom.tsx";
import { SKIN_ART } from "./bom-art.ts";
import { EXTRA_POSE, FX, THEME_ART } from "./sansap-art.ts";
import { type Pose, SanSapNet, TileStore } from "./sansap-net.ts";
import "./sansap.css";

export function SanSapIcon() {
  return (
    <>
      <path d="M9 6h8l4 7-4 7H9l-4-7z" fill="#fff" />
      <path d="M17 13h8l4 7-4 7h-8l-4-7z" />
      <path d="M8 23l-2 4M12 24l1 3" />
    </>
  );
}

/** Góc nhìn 3/4: mặt ô vẽ thẳng từ trên xuống, thành bên lòi xuống dưới; mỗi tầng thấp hơn tầng trên GAP đơn vị. */
const K = 1;
const GAP = 96;
const DARK = [0, 0.22, 0.4];
const CRUMBLE_MS = 520;

const imgs = new Map<string, HTMLImageElement>();
function img(src: string): HTMLImageElement | null {
  let i = imgs.get(src);
  if (!i) {
    i = new Image();
    i.src = src;
    imgs.set(src, i);
  }
  return i.complete && i.naturalWidth > 0 ? i : null;
}

/** Ảnh ô đã phủ tối theo tầng, vẽ sẵn ở độ phân giải gấp đôi cho nét. */
const tinted = new Map<string, HTMLCanvasElement>();
function tileImg(src: string, dark: number, w: number, h: number): CanvasImageSource | null {
  const key = `${src}|${dark}`;
  const c = tinted.get(key);
  if (c) return c;
  const im = img(src);
  if (!im) return null;
  const cv = document.createElement("canvas");
  cv.width = w * 2;
  cv.height = h * 2;
  const x = cv.getContext("2d")!;
  x.drawImage(im, 0, 0, cv.width, cv.height);
  if (dark > 0) {
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = `rgba(20,12,40,${dark})`;
    x.fillRect(0, 0, cv.width, cv.height);
  }
  tinted.set(key, cv);
  return cv;
}

function preload(theme: SanSapView["theme"]) {
  const a = THEME_ART[theme];
  const list = [a.bg, FX.dust, FX.poof, FX.crown];
  for (const l of a.layers) list.push(l.normal, l.warn, ...l.crumble);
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
  useEffect(() => preload(props.view.theme), [props.view.theme]);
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
      <p className="muted">Đứng lên ô nào ô đó sập. Rơi qua lỗ là xuống tầng dưới, rơi khỏi tầng 3 là bị loại. Nhảy (Space / nút Nhảy) để vượt lỗ. Ai trụ lại cuối cùng thắng vòng.</p>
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
                  {THEME_ART[t].layers.map((l, i) => (
                    <img key={i} src={l.normal} alt="" style={{ left: `${18 + i * 22}%`, top: `${14 + i * 18}%` }} />
                  ))}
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
  const board = makeBoard(view.board);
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
  const storeRef = useRef<TileStore | null>(null);
  if (!storeRef.current || storeRef.current.size !== board.tiles.length) {
    storeRef.current = new TileStore(board.tiles.length, (l, i, st) => {
      if (st === T_GONE) crumbleRef.current.push({ l, i, at: performance.now() });
    });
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
          fxRef.current.push({ kind: "poof", x: e.x, y: e.y * K + (LAYERS - 0.4) * GAP, at: now, life: 700 });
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
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(100, now - last);
      last = now;
      const cv = canvasRef.current;
      const n = netRef.current;
      const store = storeRef.current;
      if (!cv || !n || !store) return;
      n.advance(now, dt);
      const v = viewRef.current;
      const snap = n.latest();
      if (!snap) return;
      const ctx = cv.getContext("2d")!;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = cv.clientWidth;
      const ch = cv.clientHeight;
      if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
        cv.width = Math.round(cw * dpr);
        cv.height = Math.round(ch * dpr);
      }
      const theme = THEME_ART[v.theme];
      const my = n.meIdx >= 0 && v.players[n.meIdx]?.alive ? n.myPose(now) : null;
      const poses: (Pose | null)[] = v.players.map((_, i) => (i === n.meIdx && my ? my : n.pose(i, now)));
      const sy = (p: { y: number; depth: number }) => p.y * K + p.depth * GAP;

      // Camera.
      const minY = -board.halfH * K - 100;
      const maxY = board.halfH * K + (LAYERS - 1) * GAP + 70;
      const W = board.halfW * 2 + 40;
      const H = maxY - minY;
      const fit = Math.min(cw / W, ch / H);
      let scale = fit;
      let cx = 0;
      let cy = (minY + maxY) / 2;
      const zoomed = compactRef.current;
      if (zoomed) {
        scale = Math.max(fit, ch / 470);
        const focus = my ?? poses.find((p, i) => p && v.players[i].alive) ?? null;
        if (focus) {
          cx = focus.x;
          cy = sy(focus) - 40;
        }
        const hw = cw / scale / 2;
        const hh = ch / scale / 2;
        cx = hw * 2 >= W ? 0 : Math.max(-W / 2 + hw, Math.min(W / 2 - hw, cx));
        cy = hh * 2 >= H ? (minY + maxY) / 2 : Math.max(minY + hh, Math.min(maxY - hh, cy));
      }

      // Nền phủ kín khung.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = img(theme.bg);
      if (bg) {
        const s = Math.max(cw / 1600, ch / 900);
        ctx.drawImage(bg, (cw - 1600 * s) / 2, (ch - 900 * s) / 2, 1600 * s, 900 * s);
      } else {
        ctx.fillStyle = "#3a3350";
        ctx.fillRect(0, 0, cw, ch);
      }
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (cw / 2 - cx * scale), dpr * (ch / 2 - cy * scale));

      // Bụi khi nhảy và khi đáp đất.
      poses.forEach((p, i) => {
        if (!p) return;
        const was = air[i] ?? false;
        if (p.air !== was && p.flags & F_ALIVE) {
          for (let k = 0; k < 4; k++) fxRef.current.push({ kind: "dust", x: p.x + (k - 1.5) * 10, y: sy(p), at: now, life: 380, vx: (k - 1.5) * 30 });
        }
        air[i] = p.air;
      });

      const [tw, th] = theme.tileSize;
      const [ax, ay] = theme.tileAnchor;
      const scaleR = HEX_R / 48;
      const crumbles = (crumbleRef.current = crumbleRef.current.filter((c) => now - c.at < CRUMBLE_MS));
      const bucket = (p: Pose) => Math.min(LAYERS, Math.ceil(p.depth - 1e-3));

      const drawPlayer = (i: number, p: Pose, ghost: boolean) => {
        const pl = v.players[i];
        if (!pl.skin) return;
        const sk = SKIN_ART[pl.skin];
        const ex = EXTRA_POSE[pl.skin];
        const alive = !!(p.flags & F_ALIVE);
        if (!alive && p.depth >= LAYERS - 1e-3) return;
        const moving = !!(p.flags & F_MOVING) || (i === n.meIdx && (n.want.dx !== 0 || n.want.dy !== 0) && snap.ph === "run");
        const frac = p.depth - Math.floor(p.depth);
        const falling = frac > 1e-3 || p.depth > LAYERS - 1;
        const bx = p.x;
        const by = sy(p);
        let s = 1;
        let alpha = !!(p.flags & F_ONLINE) ? 1 : 0.55;
        if (p.depth > LAYERS - 1) {
          const f = Math.min(1, p.depth - (LAYERS - 1));
          s = 1 - 0.6 * f;
          alpha *= 1 - f;
        } else if (falling) {
          s = 1 - 0.18 * Math.sin(Math.PI * frac);
          alpha *= 1 - 0.35 * Math.sin(Math.PI * frac);
        }
        if (ghost) alpha *= 0.3;
        // Bóng đổ: chỉ khi dưới chân là ô còn nguyên.
        const layer = Math.round(p.depth);
        if (!ghost && !falling && store.solid(layer, board.at(p.x, p.y))) {
          ctx.fillStyle = "rgba(0,0,0,.25)";
          ctx.beginPath();
          ctx.ellipse(bx, by, 22 - p.z * 0.12, 8 - p.z * 0.04, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = pl.color;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        const win = v.phase !== "run" && v.phase !== "count" && v.winner === pl.id;
        const frame = falling ? ex.fall : p.air ? ex.jump : win ? ex.win : moving ? sk.walk[Math.floor(now / 130) % 2] : sk.idle;
        const im = img(frame) ?? img(sk.idle);
        const bob = p.air || falling ? 0 : moving ? Math.abs(Math.sin(now / 75)) * 6 : Math.sin(now / 300) * 1.2;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(bx, by - p.z - bob);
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
          if (c) ctx.drawImage(c, bx + 1 - 24, by - p.z - 74 - 42 + Math.sin(now / 200) * 3, 48, 48);
        }
      };

      // Vẽ từ tầng dưới lên trên. Người đang rơi giữa hai tầng vẽ cùng tầng dưới.
      for (let L = LAYERS; L >= 0; L--) {
        if (L < LAYERS) {
          const art = theme.layers[L];
          const dark = DARK[L];
          const st = store.st[L];
          const broken = new Map<number, number>();
          for (const c of crumbles) if (c.l === L) broken.set(c.i, c.at);
          // Ô theo y tăng dần (cùng y thì x tăng dần) để mặt trên ô dưới che thành bên ô trên.
          for (let i = 0; i < board.tiles.length; i++) {
            const t = board.tiles[i];
            let x = t.x;
            const y = t.y * K + L * GAP;
            let src = art.normal;
            if (st[i] === T_GONE) {
              const at = broken.get(i);
              if (at === undefined) continue;
              const f = (now - at) / CRUMBLE_MS;
              src = art.crumble[Math.min(2, Math.floor(f * 3))];
              ctx.globalAlpha = Math.max(0, 1 - f * f);
            } else if (st[i] === T_WARN) {
              const el = now - store.at[L][i];
              x += Math.sin(now / 22 + i) * (1 + 2 * Math.min(1, el / 800));
              src = art.warn;
            }
            const im = tileImg(src, dark, tw, th);
            if (im) ctx.drawImage(im, x - ax * scaleR, y - ay * scaleR, tw * scaleR, th * scaleR);
            ctx.globalAlpha = 1;
          }
        }
        const here = poses
          .map((p, i) => ({ p, i }))
          .filter((o): o is { p: Pose; i: number } => !!o.p && bucket(o.p) === L)
          .sort((a, b) => a.p.y - b.p.y);
        for (const { p, i } of here) drawPlayer(i, p, false);
      }
      // Bóng mờ cho người ở tầng dưới bị tầng trên che.
      poses.forEach((p, i) => {
        if (p && p.flags & F_ALIVE && bucket(p) > 0) drawPlayer(i, p, true);
      });
      // Tên.
      ctx.font = "700 14px 'Be Vietnam Pro', system-ui, sans-serif";
      ctx.textAlign = "center";
      poses.forEach((p, i) => {
        if (!p || !(p.flags & F_ALIVE)) return;
        const pl = v.players[i];
        const t = i === n.meIdx ? `${pl.name} (bạn)` : pl.name;
        const w = ctx.measureText(t).width + 12;
        const y = sy(p) + 8;
        ctx.fillStyle = i === n.meIdx ? "#ffc93c" : "rgba(255,250,240,.92)";
        ctx.strokeStyle = pl.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(p.x - w / 2, y, w, 19, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#1f1a2e";
        ctx.fillText(t, p.x, y + 14.5);
      });

      // Hiệu ứng.
      fxRef.current = fxRef.current.filter((f) => now - f.at < f.life);
      for (const f of fxRef.current) {
        const t = (now - f.at) / f.life;
        const im = img(f.kind === "dust" ? FX.dust : FX.poof);
        const s = f.kind === "dust" ? 14 + t * 18 : 50 + t * 60;
        ctx.globalAlpha = 1 - t;
        // Tâm bụi ở (16,20)/32, tâm poof ở giữa ảnh.
        const oy = f.kind === "dust" ? (s * 20) / 32 + t * 10 : s / 2;
        if (im) ctx.drawImage(im, f.x + (f.vx ?? 0) * t - s / 2, f.y - oy, s, s);
        ctx.globalAlpha = 1;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (zoomed) drawMinimap(ctx, cw, v, board, store, poses, n.meIdx, my);
      const sinceSnap = now - n.latestAt();
      if (snap.ph === "count") bigText(ctx, cw, ch, String(Math.max(1, Math.ceil((snap.c - sinceSnap) / 1000))), 1);
      else if (snap.ph === "run" && snap.e + sinceSnap < 800) bigText(ctx, cw, ch, "Chạy!", 0.8);

      // HUD không cần render lại React.
      const alive = v.players.filter((_, i) => (snap.p[i]?.[3] ?? 0) & F_ALIVE).length;
      if (aliveRef.current) aliveRef.current.textContent = `${alive}/${v.players.length}`;
      if (layerRef.current) {
        const d = my?.depth ?? (n.meIdx >= 0 ? snap.p[n.meIdx]?.[4] : undefined);
        layerRef.current.textContent = d === undefined ? "Đang xem" : d >= LAYERS ? "Đã rơi" : `Tầng ${Math.min(LAYERS, Math.floor(d) + 1)}/${LAYERS}`;
      }
      if (clockRef.current) {
        const e = snap.ph === "run" ? Math.max(0, snap.e + Math.min(sinceSnap, 200)) : 0;
        clockRef.current.textContent = snap.ph === "run" ? fmt(e) : "0:00";
        clockRef.current.parentElement?.classList.toggle("fast", e >= 60_000);
      }
      if (jumpRef.current && n.pred) {
        jumpRef.current.style.setProperty("--cd", String(Math.max(0, n.pred.jumpCd) / JUMP_CD));
        jumpRef.current.classList.toggle("ready", n.pred.jumpCd <= 0 && n.pred.jumpT <= 0);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [board]);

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
        <span className="bom-round ss-clock" title="Thời gian vòng (sau 1 phút sàn sập nhanh hơn)">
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
      {!touch && meIdx >= 0 && <p className="muted center bom-help">WASD hoặc phím mũi tên để chạy, Space để nhảy qua lỗ. Sau 1 phút sàn sập nhanh hơn.</p>}
    </div>
  );
}

function drawMinimap(ctx: CanvasRenderingContext2D, cw: number, v: SanSapView, board: Board, store: TileStore, poses: (Pose | null)[], meIdx: number, my: Pose | null) {
  const W = 100;
  const s = W / (board.halfW * 2);
  const H = board.halfH * 2 * s;
  const x0 = cw - W - 8;
  const y0 = 8;
  const layer = Math.min(LAYERS - 1, Math.round(my?.depth ?? 0));
  ctx.save();
  ctx.fillStyle = "rgba(31,26,46,.55)";
  ctx.strokeStyle = "#1f1a2e";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x0 - 3, y0 - 3, W + 6, H + 6, 8);
  ctx.fill();
  ctx.stroke();
  const ox = x0 + W / 2;
  const oy = y0 + H / 2;
  const st = store.st[layer];
  for (let i = 0; i < board.tiles.length; i++) {
    if (st[i] === T_GONE) continue;
    const t = board.tiles[i];
    ctx.fillStyle = st[i] === T_WARN ? "#ff8a8a" : ["#fff4e0", "#ffd6e7", "#d9b38c"][layer];
    ctx.beginPath();
    ctx.arc(ox + t.x * s, oy + t.y * s, HEX_R * s * 0.82, 0, Math.PI * 2);
    ctx.fill();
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
