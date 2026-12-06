import { useEffect, useRef, useState } from "react";
import type { DrawView, Seg } from "../../../shared/protocol.ts";
import { type GameProps, nameOf, Result, useSecondsLeft } from "../common.tsx";
import { net, useNet } from "../net.ts";

const W = 1000;
const H = 750;
const PALETTE = ["#1f1a2e", "#ff5a4e", "#f5a623", "#ffd93b", "#17a673", "#2f80ed", "#9b51e0", "#e84393", "#8d6e63", "#ffffff"];
const SIZES = [4, 10, 22];

function paint(ctx: CanvasRenderingContext2D, g: Seg) {
  ctx.strokeStyle = g.c;
  ctx.fillStyle = g.c;
  ctx.lineWidth = g.w;
  ctx.lineCap = ctx.lineJoin = "round";
  if (g.p.length === 2) {
    ctx.beginPath();
    ctx.arc(g.p[0] * W, g.p[1] * H, g.w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(g.p[0] * W, g.p[1] * H);
  for (let i = 2; i < g.p.length; i += 2) ctx.lineTo(g.p[i] * W, g.p[i + 1] * H);
  ctx.stroke();
}

export function Draw({ view, room, me }: GameProps<DrawView>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(PALETTE[0]);
  const [size, setSize] = useState(SIZES[1]);
  const secs = useSecondsLeft();
  const { status } = useNet();
  const drawing = view.phase === "draw" && view.drawer === me;
  const pen = useRef({ down: false, stroke: 0, pending: [] as number[], last: [0, 0] });

  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    const off = net.onEvent((e) => {
      if (e.k === "seg") paint(ctx, e.seg);
      else if (e.k === "segs") {
        ctx.clearRect(0, 0, W, H);
        (e.segs as Seg[]).forEach((g) => paint(ctx, g));
      }
    });
    return off;
  }, []);

  // Ask for the whole drawing on entry and again after every reconnect.
  useEffect(() => {
    if (status === "open") net.act({ k: "sync" });
  }, [status]);

  // Send what was drawn since the last tick as one piece.
  useEffect(() => {
    if (!drawing) return;
    const h = setInterval(flush, 40);
    return () => clearInterval(h);
  });

  function flush() {
    const p = pen.current;
    if (p.pending.length < 2) return;
    net.act({ k: "seg", s: p.stroke, c: color, w: size, p: p.pending });
    p.pending = p.down ? p.pending.slice(-2) : [];
  }

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };

  const down = (e: React.PointerEvent) => {
    if (!drawing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    const p = pen.current;
    p.down = true;
    p.stroke = Date.now() % 1e9;
    p.pending = [x, y];
    p.last = [x, y];
    paint(canvas.current!.getContext("2d")!, { s: 0, c: color, w: size, p: [x, y] });
  };
  const move = (e: React.PointerEvent) => {
    const p = pen.current;
    if (!drawing || !p.down) return;
    const [x, y] = at(e);
    paint(canvas.current!.getContext("2d")!, { s: 0, c: color, w: size, p: [...p.last, x, y] });
    p.last = [x, y];
    p.pending.push(x, y);
    if (p.pending.length >= 300) flush();
  };
  const up = () => {
    const p = pen.current;
    if (!p.down) return;
    p.down = false;
    // A tap leaves a single point, which is drawn as a dot.
    if (p.pending.length >= 2) net.act({ k: "seg", s: p.stroke, c: color, w: size, p: p.pending });
    p.pending = [];
  };

  const drawerName = view.drawer ? nameOf(room, view.drawer) : "";
  const iGuessed = view.guessed.includes(me);

  return (
    <div className="draw">
      <div className="drawhead">
        <span className="pill">Lượt {view.turn}/{view.turns}</span>
        <div className="word">
          {view.phase === "choose" && (view.drawer === me ? "Chọn một từ để vẽ" : `${drawerName} đang chọn từ…`)}
          {view.phase === "draw" && (view.word ? <b>{view.word}</b> : <b className="hint">{view.hint}</b>)}
          {view.phase === "reveal" && <>Đáp án: <b>{view.word}</b></>}
          {view.phase === "over" && "Hết ván"}
        </div>
        {view.phase !== "over" && <span className={`secs ${secs <= 10 ? "low" : ""}`}>{secs}s</span>}
      </div>

      <div className="canvaswrap">
        <canvas ref={canvas} width={W} height={H} className={drawing ? "pen" : ""} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
        {view.phase === "choose" && view.choices && (
          <div className="overlay">
            <p>Bạn vẽ! Chọn một từ:</p>
            <div className="row">
              {view.choices.map((w) => (
                <button key={w} className="btn primary" onClick={() => net.act({ k: "choose", word: w })}>{w}</button>
              ))}
            </div>
          </div>
        )}
        {view.phase === "over" && view.result && (
          <div className="overlay">
            <Result result={view.result} room={room} me={me} />
          </div>
        )}
      </div>

      {drawing ? (
        <div className="tools">
          {PALETTE.map((c) => (
            <button key={c} className={`swatch ${c === color ? "on" : ""}`} style={{ background: c }} aria-label={`Màu ${c}`} onClick={() => setColor(c)} />
          ))}
          <span className="sep" />
          {SIZES.map((w) => (
            <button key={w} className={`size ${w === size ? "on" : ""}`} aria-label={`Cỡ bút ${w}`} onClick={() => setSize(w)}>
              <i style={{ width: w * 0.8 + 4, height: w * 0.8 + 4 }} />
            </button>
          ))}
          <span className="sep" />
          <button className="btn small" onClick={() => net.act({ k: "undo" })}>Hoàn tác</button>
          <button className="btn small" onClick={() => net.act({ k: "clear" })}>Xóa hết</button>
        </div>
      ) : (
        view.phase === "draw" && (
          <p className="muted center">
            {iGuessed ? "Bạn đã đoán đúng! Chờ mọi người đoán nốt." : `${drawerName} đang vẽ. Gõ đáp án vào khung chat.`}
          </p>
        )
      )}

      <div className="scoreline">
        {Object.entries(view.scores)
          .sort((a, b) => b[1] - a[1])
          .map(([id, sc]) => (
            <span key={id} className={`${id === view.drawer ? "drawer" : ""} ${view.guessed.includes(id) ? "ok" : ""}`}>
              {id === view.drawer && "✏️ "}
              {nameOf(room, id)} <b>{sc}</b>
            </span>
          ))}
      </div>
    </div>
  );
}
