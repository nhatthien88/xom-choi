import { useEffect, useMemo, useRef, useState } from "react";
import { BOM_MAPS, footBottom, MAP_IDS, SKIN_IDS, type SkinId, WORLD_H, WORLD_W } from "../../../server/games/bom-maps.ts";
import { type BomEvent, type BomView, F_ALIVE, F_DASH, F_MOVING, F_ONLINE } from "../../../server/games/bom.ts";
import { type GameProps, Result, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import { FX, MAP_ART, SKIN_ART } from "./bom-art.ts";
import { BomNet } from "./bom-net.ts";
import "./bom.css";

export function BomIcon() {
  return (
    <>
      <circle cx="14" cy="19" r="9" fill="#fff" />
      <path d="M19 11l3-3M22 8q3-3 5 0" />
      <path d="M26 4v2M29 7h-2M28 2l-1 2" />
    </>
  );
}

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

function preload(map: BomView["map"]) {
  const a = MAP_ART[map];
  const list = [a.floor, ...Object.values(a.props), FX.bomb, FX.dust, FX.shoe, ...FX.spark, ...FX.explosion];
  for (const s of SKIN_IDS) {
    const k = SKIN_ART[s];
    list.push(k.idle, ...k.walk, k.scared, k.dead, k.avatar);
  }
  for (const u of list) img(u);
}

let enteredFullscreen = false;

export async function landscapeFullscreen() {
  try {
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
      enteredFullscreen = true;
    }
  } catch {
    // Trình duyệt chặn thì thôi.
  }
  try {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    if (o?.lock) await o.lock("landscape");
  } catch {
    // iOS Safari không khóa được hướng màn hình.
  }
}

export function leaveFullscreen() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    // Không khóa thì thôi.
  }
  if (enteredFullscreen && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
  enteredFullscreen = false;
}

export const isTouch = () => !!window.matchMedia?.("(pointer: coarse)").matches;
/** Điện thoại xoay ngang: zoom theo người chơi. */
const isCompact = () => window.innerHeight <= 500 || isTouch();

export function useCompact() {
  const [c, setC] = useState(isCompact);
  useEffect(() => {
    const f = () => setC(isCompact());
    window.addEventListener("resize", f);
    return () => window.removeEventListener("resize", f);
  }, []);
  return c;
}

export function Bom(props: GameProps<BomView>) {
  const playing = props.view.phase !== "setup";
  useEffect(() => {
    document.body.classList.add("bom-active");
    return () => {
      document.body.classList.remove("bom-active", "bom-play-active");
      leaveFullscreen();
    };
  }, []);
  useEffect(() => {
    document.body.classList.toggle("bom-play-active", playing);
  }, [playing]);
  useEffect(() => preload(props.view.map), [props.view.map]);
  return playing ? <BomPlay {...props} /> : <BomSetup {...props} />;
}

function BomSetup({ view, room, me }: GameProps<BomView>) {
  const secs = useSecondsLeft();
  const isHost = room.host === me;
  const mine = view.players.find((p) => p.id === me);
  const ready = view.players.every((p) => p.skin || !p.online);
  const pick = (skin: SkinId) => {
    if (isTouch()) void landscapeFullscreen();
    net.act({ k: "skin", skin });
  };
  return (
    <div className="bom-setup">
      <div className="bom-setup-head">
        <h2>Chuyền bom</h2>
        <span className="bom-secs">{secs}s</span>
      </div>
      <p className="muted">Cầm bom thì chạy chạm người khác để chuyền đi. Ngòi hết là nổ. Lướt (Space / nút Lướt) để thoát hoặc đuổi kịp.</p>
      <div className="bom-box">
        <h3>Chọn nhân vật</h3>
        <div className="bom-skins">
          {SKIN_IDS.map((s) => {
            const by = view.players.find((p) => p.skin === s);
            const taken = !!by && by.id !== me;
            return (
              <button key={s} className={`bom-skin ${by?.id === me ? "on" : ""}`} disabled={!mine || taken} onClick={() => pick(s)} style={{ ["--c" as string]: SKIN_ART[s].color }}>
                <img src={SKIN_ART[s].idle} alt="" />
                <b>{SKIN_ART[s].name}</b>
                <small>{by ? (by.id === me ? "Bạn" : by.name) : "Còn trống"}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="bom-box">
        <h3>Bản đồ {!isHost && <small className="muted">(chủ phòng chọn)</small>}</h3>
        <div className="bom-maps">
          {(["random", ...MAP_IDS] as const).map((m) => (
            <button key={m} className={`bom-map ${view.mapPick === m ? "on" : ""}`} disabled={!isHost} onClick={() => net.act({ k: "map", map: m })}>
              {m === "random" ? <span className="bom-rand">?</span> : <img src={MAP_ART[m].floor} alt="" />}
              <b>{m === "random" ? "Ngẫu nhiên" : BOM_MAPS[m].name}</b>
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
  kind: "boom" | "dust" | "ring" | "shine";
  x: number;
  y: number;
  at: number;
  life: number;
  vx?: number;
  vy?: number;
}

function BomPlay({ view, room, me }: GameProps<BomView>) {
  const compact = useCompact();
  const touch = compact || isTouch();
  const meIdx = view.players.findIndex((p) => p.id === me);
  const meAlive = meIdx >= 0 && view.players[meIdx].alive;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fuseRef = useRef<HTMLSpanElement>(null);
  const dashRef = useRef<HTMLButtonElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const netRef = useRef<BomNet | null>(null);
  if (!netRef.current || netRef.current.meIdx !== meIdx || netRef.current.map !== BOM_MAPS[view.map]) {
    netRef.current = new BomNet(meIdx, BOM_MAPS[view.map], (a) => net.act(a));
    netRef.current.onSnap(view.snap, performance.now());
  }
  const fxRef = useRef<Fx[]>([]);
  const shakeRef = useRef(0);
  const [holder, setHolder] = useState<number>(view.snap.h);
  const [showResult, setShowResult] = useState(false);
  const [rotateOff, setRotateOff] = useState(false);

  // Snapshot và sự kiện từ server.
  useEffect(() => {
    netRef.current?.onSnap(view.snap, performance.now());
  }, [view.snap]);
  useEffect(
    () =>
      net.onEvent((e: BomEvent) => {
        const n = netRef.current;
        if (!n || !e || typeof e !== "object") return;
        const now = performance.now();
        if (e.k === "snap") {
          n.onSnap(e, now);
          setHolder(e.h);
        } else if (e.k === "boom") {
          fxRef.current.push({ kind: "boom", x: e.x, y: e.y, at: now, life: 700 });
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            fxRef.current.push({ kind: "dust", x: e.x, y: e.y, at: now, life: 700, vx: Math.cos(a) * 240, vy: Math.sin(a) * 160 });
          }
          shakeRef.current = now;
        } else if (e.k === "pass") {
          const i = viewRef.current.players.findIndex((p) => p.id === e.to);
          const p = i === n.meIdx ? n.myPose() : n.pose(i, now);
          if (p) fxRef.current.push({ kind: "ring", x: p.x, y: p.y - 50, at: now, life: 450 });
        } else if (e.k === "shoe") {
          const i = viewRef.current.players.findIndex((p) => p.id === e.id);
          const p = i === n.meIdx ? n.myPose() : n.pose(i, now);
          if (p) fxRef.current.push({ kind: "shine", x: p.x, y: p.y - 40, at: now, life: 600 });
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
        if (!e.repeat) netRef.current!.dashWant = true;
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
      // 32 hướng là đủ mượt mà không phải gửi input liên tục.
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

  const order = useMemo(() => {
    const m = BOM_MAPS[view.map];
    return m.obstacles.map((o) => ({ o, key: o.y }));
  }, [view.map]);

  // Vòng vẽ.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let lastDust = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(100, now - last);
      last = now;
      const cv = canvasRef.current;
      const n = netRef.current;
      if (!cv || !n) return;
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
      const map = BOM_MAPS[v.map];
      const art = MAP_ART[v.map];
      const my = n.myPose();

      // Vị trí mọi người.
      const poses = v.players.map((p, i) => {
        if (i === n.meIdx && my && p.alive) return { x: my.x, y: my.y, face: my.face, flags: (snap.p[i]?.[3] ?? 0) | (my.dashing ? F_DASH : 0) };
        return n.pose(i, now);
      });

      // Camera.
      // Chừa một khoảng phía trên để đầu nhân vật ở sát biên trên không bị cắt.
      const TOP = 60;
      const fit = Math.min(cw / WORLD_W, ch / (WORLD_H + TOP));
      let scale = fit;
      let cx = WORLD_W / 2;
      let cy = (WORLD_H - TOP) / 2;
      const zoomed = compactRef.current;
      if (zoomed) {
        scale = Math.max(fit, ch / 560);
        const focus = (n.meIdx >= 0 && v.players[n.meIdx]?.alive ? poses[n.meIdx] : poses[snap.h]) ?? null;
        if (focus) {
          cx = focus.x;
          cy = focus.y - 30;
        }
        const hw = cw / scale / 2;
        const hh = ch / scale / 2;
        cx = hw * 2 >= WORLD_W ? WORLD_W / 2 : Math.max(hw - 20, Math.min(WORLD_W - hw + 20, cx));
        cy = hh * 2 >= WORLD_H + TOP ? (WORLD_H - TOP) / 2 : Math.max(hh - TOP - 40, Math.min(WORLD_H - hh + 20, cy));
      }
      let sx = 0;
      let sy = 0;
      const shake = now - shakeRef.current;
      if (shake < 500) {
        const m = (1 - shake / 500) * 14;
        sx = (Math.random() - 0.5) * m;
        sy = (Math.random() - 0.5) * m;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = art.border;
      ctx.fillRect(0, 0, cw, ch);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * (cw / 2 - cx * scale + sx), dpr * (ch / 2 - cy * scale + sy));
      const toScreen = (x: number, y: number) => [cw / 2 + (x - cx) * scale, ch / 2 + (y - cy) * scale];

      // Nền.
      const floor = img(art.floor);
      if (floor) ctx.drawImage(floor, 0, 0, WORLD_W, WORLD_H);
      else {
        ctx.fillStyle = "#f3e3c3";
        ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      }
      ctx.strokeStyle = art.border;
      ctx.lineWidth = 10;
      ctx.strokeRect(-5, -5, WORLD_W + 10, WORLD_H + 10);

      // Giày.
      const shoe = img(FX.shoe);
      for (const [x, y] of snap.s) {
        const bob = Math.sin(now / 200) * 4;
        ctx.fillStyle = "rgba(0,0,0,.18)";
        ctx.beginPath();
        ctx.ellipse(x, y + 4, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        if (shoe) ctx.drawImage(shoe, x - 22, y - 40 + bob, 44, 44);
      }

      // Bụi khi lướt.
      if (now - lastDust > 40) {
        lastDust = now;
        poses.forEach((p) => {
          if (p && p.flags & F_DASH && p.flags & F_ALIVE) fxRef.current.push({ kind: "dust", x: p.x + (Math.random() - 0.5) * 20, y: p.y - 4, at: now, life: 420, vx: (Math.random() - 0.5) * 40, vy: -20 });
        });
      }

      // Vẽ theo thứ tự y.
      type Item = { y: number; draw: () => void };
      const items: Item[] = order.map(({ o, key }) => ({
        y: key,
        draw: () => {
          const im = img(art.props[o.kind]);
          const [w, h] = art.propSize[o.kind] ?? [80, 80];
          if (im) ctx.drawImage(im, o.x - w / 2, footBottom(o) - h, w, h);
          else {
            ctx.fillStyle = "rgba(31,26,46,.35)";
            ctx.beginPath();
            if (o.r != null) ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
            else ctx.rect(o.x - (o.w ?? 0) / 2, o.y - (o.h ?? 0) / 2, o.w ?? 0, o.h ?? 0);
            ctx.fill();
          }
        },
      }));
      const ghosts: (() => void)[] = [];
      v.players.forEach((pl, i) => {
        const p = poses[i];
        if (!p || !pl.skin) return;
        const sk = SKIN_ART[pl.skin];
        const alive = !!(p.flags & F_ALIVE) && pl.alive;
        const isHolder = snap.h === i && alive;
        const moving = !!(p.flags & F_MOVING) || (i === n.meIdx && (n.want.dx !== 0 || n.want.dy !== 0) && snap.ph === "run");
        const online = !!(p.flags & F_ONLINE);
        const label = () => {
          ctx.font = "700 15px 'Be Vietnam Pro', system-ui, sans-serif";
          ctx.textAlign = "center";
          const t = i === n.meIdx ? `${pl.name} (bạn)` : pl.name;
          const w = ctx.measureText(t).width + 12;
          ctx.fillStyle = i === n.meIdx ? "#ffc93c" : "rgba(255,250,240,.92)";
          ctx.strokeStyle = "#1f1a2e";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(p.x - w / 2, p.y + 8, w, 20, 8);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = "#1f1a2e";
          ctx.fillText(t, p.x, p.y + 23);
        };
        if (!alive) {
          ghosts.push(() => {
            const im = img(sk.dead);
            const fy = p.y - 30 + Math.sin(now / 400 + i) * 8;
            ctx.globalAlpha = 0.7;
            if (im) ctx.drawImage(im, p.x - 48, fy - 88, 96, 96);
            ctx.globalAlpha = 1;
          });
          return;
        }
        items.push({
          y: p.y,
          draw: () => {
            const bob = moving ? Math.abs(Math.sin(now / 75)) * 7 : Math.sin(now / 300) * 1.2;
            const jitter = isHolder ? Math.sin(now / 30) * 1.5 : 0;
            ctx.fillStyle = "rgba(0,0,0,.2)";
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, 24 - bob, 8, 0, 0, Math.PI * 2);
            ctx.fill();
            const frame = isHolder ? sk.scared : moving ? sk.walk[Math.floor(now / 130) % 2] : sk.idle;
            const im = img(frame) ?? img(sk.idle);
            ctx.save();
            ctx.translate(p.x + jitter, p.y - bob);
            if (p.face < 0) ctx.scale(-1, 1);
            if (!online) ctx.globalAlpha = 0.5;
            if (im) ctx.drawImage(im, -48, -88, 96, 96);
            else {
              ctx.fillStyle = sk.color;
              ctx.beginPath();
              ctx.arc(0, -40, 30, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
            label();
            if (isHolder) drawBomb(ctx, p.x, p.y - 112 - bob, snap, n, now);
          },
        });
      });
      items.sort((a, b) => a.y - b.y);
      for (const it of items) it.draw();
      for (const g of ghosts) g();

      // Hiệu ứng.
      const boomFrames = FX.explosion;
      fxRef.current = fxRef.current.filter((f) => now - f.at < f.life);
      for (const f of fxRef.current) {
        const t = (now - f.at) / f.life;
        if (f.kind === "boom") {
          const im = img(boomFrames[Math.min(boomFrames.length - 1, Math.floor(t * boomFrames.length))]);
          const s = 260;
          if (im) ctx.drawImage(im, f.x - s / 2, f.y - 40 - s / 2, s, s);
        } else if (f.kind === "dust") {
          const im = img(FX.dust);
          const s = 18 + t * 26;
          const x = f.x + (f.vx ?? 0) * t * (f.life / 1000);
          const y = f.y + (f.vy ?? 0) * t * (f.life / 1000);
          ctx.globalAlpha = 1 - t;
          if (im) ctx.drawImage(im, x - s / 2, y - s / 2, s, s);
          ctx.globalAlpha = 1;
        } else if (f.kind === "ring" || f.kind === "shine") {
          ctx.strokeStyle = f.kind === "ring" ? `rgba(255,90,78,${1 - t})` : `rgba(77,171,247,${1 - t})`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(f.x, f.y, 20 + t * 60, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Màn hình: mũi tên chỉ người cầm bom, minimap, chữ to.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const hp = poses[snap.h];
      if (hp && snap.h !== n.meIdx && snap.ph === "run") {
        const [hx, hy] = toScreen(hp.x, hp.y - 40);
        const m = 34;
        const out = 30 * scale;
        if (hx < -out || hy < -out || hx > cw + out || hy > ch + out) {
          const ax = Math.max(m, Math.min(cw - m, hx));
          const ay = Math.max(m, Math.min(ch - m, hy));
          const ang = Math.atan2(hy - ch / 2, hx - cw / 2);
          ctx.save();
          ctx.translate(ax, ay);
          ctx.rotate(ang);
          ctx.fillStyle = "#ff5a4e";
          ctx.strokeStyle = "#1f1a2e";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(22, 0);
          ctx.lineTo(-6, -14);
          ctx.lineTo(-6, 14);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          const b = img(FX.bomb);
          if (b) ctx.drawImage(b, ax - 15 - Math.cos(ang) * 18, ay - 18 - Math.sin(ang) * 18, 30, 30);
        }
      }
      if (zoomed) drawMinimap(ctx, cw, v, poses, snap, n.meIdx, now, { cx, cy, w: cw / scale, h: ch / scale });
      const big = snap.ph === "count" ? String(Math.max(1, Math.ceil((snap.c - (now - n.latestAt())) / 1000))) : null;
      if (big) bigText(ctx, cw, ch, big, 1);
      else if (snap.ph === "run" && now - (n.snaps.find((x) => x.s.ph === "run")?.at ?? 0) < 700) bigText(ctx, cw, ch, "Chạy!", 0.8);
      else if (snap.ph === "boom") bigText(ctx, cw, ch, "Bùm!", 0.8);

      // Ngòi và hồi lướt trên HUD (không cần render lại React).
      if (fuseRef.current) {
        const left = snap.ph === "run" ? Math.max(0, snap.f - (now - n.latestAt())) : 0;
        fuseRef.current.textContent = snap.ph === "run" ? `${(left / 1000).toFixed(1)}s` : "–";
        fuseRef.current.classList.toggle("low", snap.ph === "run" && left < 3000);
      }
      if (dashRef.current && n.pred) {
        const cd = n.pred.dashCd;
        dashRef.current.style.setProperty("--cd", String(cd / 4000));
        dashRef.current.classList.toggle("ready", cd <= 0);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [order]);

  const winner = view.result?.[0] ? view.players.find((p) => p.id === view.result![0].id) : undefined;
  return (
    <div className="bom-play">
      {!rotateOff && view.phase !== "over" && (
        <div className="bom-rotate" role="dialog" aria-label="Xoay ngang điện thoại">
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3.5">
            <rect x="18" y="10" width="28" height="44" rx="6" />
            <path d="M48 22a16 16 0 0 1 6 16" strokeLinecap="round" />
            <path d="M54 32v6h-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <h2>Xoay ngang điện thoại để chơi</h2>
          <p>Chuyền bom chơi trên màn hình ngang cho dễ chạy và lướt.</p>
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
          {view.players.map((p, i) => (
            <span key={p.id} className={`bom-chip ${p.alive ? "" : "dead"} ${i === holder && p.alive ? "holder" : ""} ${p.online ? "" : "off"} ${p.id === me ? "me" : ""}`}>
              {p.skin && <img src={SKIN_ART[p.skin].avatar} alt="" />}
              <span className="nm">{p.name}</span>
              {i === holder && p.alive && <img className="bm" src={FX.bomb} alt="Đang cầm bom" />}
            </span>
          ))}
        </div>
        <span className="bom-fuse" title="Ngòi bom">
          Ngòi <span ref={fuseRef}>–</span>
        </span>
        <span className="bom-round">Vòng {view.round}</span>
      </div>
      <div className="bom-stage">
        <canvas ref={canvasRef} className="bom-canvas" />
        {touch && meAlive && view.phase !== "over" && (
          <>
            <div className="bom-stick-zone" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp}>
              <div className="bom-stick" ref={baseRef}>
                <div className="bom-knob" ref={knobRef} />
              </div>
              <span className="bom-stick-hint">Kéo để chạy</span>
            </div>
            <button
              ref={dashRef}
              className="bom-dash"
              onPointerDown={(e) => {
                e.preventDefault();
                netRef.current!.dashWant = true;
              }}
            >
              Lướt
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
        {meIdx >= 0 && !meAlive && view.phase !== "over" && <div className="bom-note">Bạn đã bị nổ, đang bay xem tiếp…</div>}
        {view.phase === "boom" && <div className="bom-note top">Vòng mới sắp bắt đầu…</div>}
        {showResult && view.result && (
          <div className="bom-result">
            <div className="bom-podium">
              {winner?.skin && <img src={SKIN_ART[winner.skin].idle} alt="" />}
              <b>{winner ? `${winner.name} sống sót!` : "Hết ván"}</b>
            </div>
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>
      {!touch && meIdx >= 0 && <p className="muted center bom-help">WASD hoặc phím mũi tên để chạy, Space để lướt (hồi 4 giây).</p>}
    </div>
  );
}

function drawBomb(ctx: CanvasRenderingContext2D, x: number, y: number, snap: BomView["snap"], n: BomNet, now: number) {
  const left = Math.max(0, snap.f - (now - n.latestAt()));
  const frac = snap.fm > 0 ? Math.min(1, left / snap.fm) : 0;
  const S = 48;
  const k = S / 64;
  const pulse = left < 3000 ? 1 + Math.abs(Math.sin(now / (left < 1500 ? 60 : 120))) * 0.12 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pulse, pulse);
  // Tâm quả bom ở (30,38), đầu ngòi ở (50,9) trong ảnh 64×64.
  const tipX = (50 - 30) * k;
  const tipY = (9 - 38) * k;
  const r = 34;
  const start = Math.atan2(tipY, tipX);
  ctx.lineWidth = 7;
  ctx.strokeStyle = "rgba(31,26,46,.35)";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = frac > 0.5 ? "#40c057" : frac > 0.25 ? "#fab005" : "#ff5a4e";
  ctx.beginPath();
  ctx.arc(0, 0, r, start, start + Math.PI * 2 * frac);
  ctx.stroke();
  const b = img(FX.bomb);
  if (b) ctx.drawImage(b, -30 * k, -38 * k, S, S);
  else {
    ctx.fillStyle = "#343a40";
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
  }
  const sp = img(FX.spark[Math.floor(now / 70) % FX.spark.length]);
  const ss = 26 + Math.random() * 6;
  if (sp) ctx.drawImage(sp, tipX - ss / 2, tipY - ss / 2, ss, ss);
  ctx.restore();
}

function drawMinimap(
  ctx: CanvasRenderingContext2D,
  cw: number,
  v: BomView,
  poses: ({ x: number; y: number } | null)[],
  snap: BomView["snap"],
  meIdx: number,
  now: number,
  cam: { cx: number; cy: number; w: number; h: number },
) {
  const W = 150;
  const H = (W * WORLD_H) / WORLD_W;
  const x0 = cw - W - 8;
  const y0 = 8;
  const s = W / WORLD_W;
  ctx.save();
  ctx.globalAlpha = 0.9;
  const floor = img(MAP_ART[v.map].floor);
  if (floor) ctx.drawImage(floor, x0, y0, W, H);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(31,26,46,.45)";
  for (const o of BOM_MAPS[v.map].obstacles) {
    ctx.beginPath();
    if (o.r != null) ctx.arc(x0 + o.x * s, y0 + o.y * s, Math.max(2, o.r * s), 0, Math.PI * 2);
    else ctx.rect(x0 + (o.x - (o.w ?? 0) / 2) * s, y0 + (o.y - (o.h ?? 0) / 2) * s, (o.w ?? 0) * s, (o.h ?? 0) * s);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,255,255,.9)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x0 + (cam.cx - cam.w / 2) * s, y0 + (cam.cy - cam.h / 2) * s, cam.w * s, cam.h * s);
  v.players.forEach((p, i) => {
    const q = poses[i];
    if (!q || !p.alive || !p.skin) return;
    const holder = snap.h === i;
    ctx.fillStyle = holder ? "#ff5a4e" : SKIN_ART[p.skin].color;
    ctx.strokeStyle = i === meIdx ? "#fff" : "#1f1a2e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x0 + q.x * s, y0 + q.y * s, holder ? 5 + Math.abs(Math.sin(now / 150)) * 2 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  ctx.strokeStyle = "#1f1a2e";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x0, y0, W, H);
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

