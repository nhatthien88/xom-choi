import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Part, Stroke, VeChungView } from "../../../server/games/vechung.ts";
import { type GameProps, nameOf } from "../common.tsx";
import { net, useNet } from "../net.ts";
import { Cat, Confetti, Floaties, Heart, Icon, type Mood, Pencil, Star, Tube } from "./VeChungArt.tsx";
import { BASE, COLOR_NAMES, compose, download, ERASER, GRID, merge, paintPart, paintStroke, PALETTE, SIZES, slug } from "./VeChungPaint.tsx";
import "./vechung.css";

const TAGS = ["Đáng yêu xỉu", "Hơi sai sai", "Kiệt tác"];
const SIZE_NAMES = ["nhỏ", "vừa", "to"];

export function VeChungIcon() {
  return (
    <>
      <path d="M10.5 9.5l-1-4.5 4.5 2M21.5 9.5l1-4.5-4.5 2" />
      <path d="M8.5 14a7.5 6.5 0 0 1 15 0" />
      <path d="M4 15.5h2.5M10 15.5h3M19 15.5h3M25.5 15.5H28" />
      <path d="M10 18.5v4.5a6 5 0 0 0 12 0v-4.5" />
      <circle cx="13" cy="12" r=".8" fill="currentColor" />
      <circle cx="19" cy="12" r=".8" fill="currentColor" />
    </>
  );
}

/** Seconds left and the fraction of the current countdown that remains. */
function useClock(total: number) {
  const { deadline } = useNet();
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(h);
  }, []);
  const ms = Math.max(0, deadline - Date.now());
  return { secs: Math.ceil(ms / 1000), frac: total ? Math.min(1, ms / total) : 0 };
}

interface Tool {
  c: number;
  w: number;
  erase: boolean;
}

/** The player's own part: draws at once on screen and sends the stroke on in small pieces. */
function Pad({ part, ratio, game, pic, tool, locked }: { part: Part; ratio: number; game: number; pic: number; tool: Tool; locked: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const pen = useRef({ down: false, sent: 0, id: Date.now() % 1e8 });
  const W = BASE * 2;
  const H = Math.round(W * ratio);

  useEffect(() => {
    return net.onEvent((e) => {
      if (e.k !== "mine" || e.game !== game || e.pic !== pic) return;
      strokes.current = merge(e.segs as Stroke[]);
      pen.current.down = false;
      paintPart(canvas.current!, strokes.current);
    });
  }, [game, pic]);

  useEffect(() => {
    const h = setInterval(flush, 50);
    return () => {
      clearInterval(h);
      flush();
    };
  }, []);

  /** Send what was drawn since the last tick; each piece starts at the last point already sent. */
  function flush() {
    const g = strokes.current[strokes.current.length - 1];
    const p = pen.current;
    if (!g || g.s !== p.id) return;
    // A stroke that is still a single point waits: it is a dot only if the pen lifts there.
    if (p.sent === 0 && g.p.length < 4 && p.down) return;
    while (p.sent < g.p.length) {
      const from = Math.max(0, p.sent - 2);
      const piece = g.p.slice(from, from + 400);
      net.act({ k: "seg", s: g.s, c: g.c, w: g.w, p: piece });
      p.sent = from + piece.length;
    }
  }

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    const grid = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * GRID);
    return [grid((e.clientX - r.left) / r.width), grid((e.clientY - r.top) / r.height)];
  };

  const down = (e: React.PointerEvent) => {
    if (locked || pen.current.down) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    flush();
    pen.current = { down: true, sent: 0, id: pen.current.id + 1 };
    strokes.current.push({ s: pen.current.id, c: tool.erase ? ERASER : tool.c, w: tool.w, p: at(e) });
  };
  const move = (e: React.PointerEvent) => {
    if (!pen.current.down) return;
    const g = strokes.current[strokes.current.length - 1];
    const [x, y] = at(e);
    const n = g.p.length;
    if (Math.abs(x - g.p[n - 2]) + Math.abs(y - g.p[n - 1]) < 4) return;
    g.p.push(x, y);
    paintStroke(canvas.current!.getContext("2d")!, g, W, H, 2, g.p.length / 2 - 1, false);
  };
  const up = () => {
    if (!pen.current.down) return;
    pen.current.down = false;
    const g = strokes.current[strokes.current.length - 1];
    paintStroke(canvas.current!.getContext("2d")!, g, W, H, 2, g.p.length / 2, true);
    flush();
  };

  const ticks = (xs: number[] | null, edge: "top" | "bottom") =>
    xs?.map((x) => <i key={edge + x} className={`vechung-tick is-${edge}`} style={{ left: `${x * 100}%` }} />);

  return (
    <div className={`vechung-pad ${locked ? "is-locked" : ""} ${tool.erase ? "is-erasing" : ""}`} style={{ aspectRatio: `${W} / ${H}` }}>
      {part.back && <div className="vechung-ghost"><span>Nhân vật sẽ đứng ở đây</span></div>}
      <canvas ref={canvas} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      {ticks(part.top, "top")}
      {ticks(part.bottom, "bottom")}
      {locked && (
        <div className="vechung-locked">
          <Icon name="check" /> Xong rồi!
        </div>
      )}
    </div>
  );
}

/** Someone else's part: a closed curtain that only tells whether they are drawing. */
function Waiting({ part, who, state }: { part: Part; who: string; state: "busy" | "idle" | "done" | "away" }) {
  const text = { busy: `${who} đang vẽ…`, idle: `${who} đang vẽ…`, done: `${who} đã vẽ xong!`, away: `${who} đang vắng` }[state];
  return (
    <div className={`vechung-wait is-${state}`}>
      <span className="vechung-wait-part">{part.label}</span>
      <span className="vechung-wait-text">
        {state === "done" ? <Icon name="check" /> : <Pencil />}
        {text}
      </span>
    </div>
  );
}

function Toolbox({ tool, setTool, locked }: { tool: Tool; setTool: (t: Tool) => void; locked: boolean }) {
  return (
    <div className={`vechung-tools ${locked ? "is-locked" : ""}`}>
      <div className="vechung-swatches">
        {PALETTE.map((c, i) => (
          <button key={c} className={`vechung-swatch ${!tool.erase && tool.c === i ? "is-on" : ""}`} style={{ "--c": c } as CSSProperties} aria-label={`Màu ${COLOR_NAMES[i]}`} aria-pressed={!tool.erase && tool.c === i} disabled={locked} onClick={() => setTool({ ...tool, c: i, erase: false })} />
        ))}
        <button className={`vechung-tool ${tool.erase ? "is-on" : ""}`} aria-label="Tẩy" aria-pressed={tool.erase} disabled={locked} onClick={() => setTool({ ...tool, erase: !tool.erase })}>
          <Icon name="eraser" />
        </button>
      </div>
      <div className="vechung-toolrow">
        {SIZES.map((s, i) => (
          <button key={s} className={`vechung-tool ${tool.w === i ? "is-on" : ""}`} aria-label={`Bút ${SIZE_NAMES[i]}`} aria-pressed={tool.w === i} disabled={locked} onClick={() => setTool({ ...tool, w: i })}>
            <i className="vechung-dot" style={{ width: 5 + i * 8, height: 5 + i * 8, background: tool.erase ? "#fff" : PALETTE[tool.c] }} />
          </button>
        ))}
        <span className="vechung-gap" />
        <button className="vechung-tool" aria-label="Hoàn tác nét cuối" disabled={locked} onClick={() => net.act({ k: "undo" })}>
          <Icon name="undo" />
        </button>
        <button className="vechung-tool" aria-label="Xóa hết" disabled={locked} onClick={() => net.act({ k: "clear" })}>
          <Icon name="trash" />
        </button>
      </div>
    </div>
  );
}

/** One part of a finished picture. */
function Piece({ part, segs, aspect, i, className = "" }: { part: Part; segs: Stroke[] | undefined; aspect: number; i: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    paintPart(ref.current!, segs ?? []);
  }, [segs]);
  const style = { top: `${part.y0 * 100}%`, height: `${(part.y1 - part.y0) * 100}%`, "--i": i, "--dir": i % 2 ? 1 : -1 } as CSSProperties;
  return <canvas ref={ref} width={900} height={Math.round(900 * aspect * (part.y1 - part.y0))} className={`vechung-piece ${part.back ? "is-back" : ""} ${className}`} style={style} />;
}

function Picture({ view, art }: { view: VeChungView; art: Stroke[][] | undefined }) {
  // The backdrop comes in first, then the body from the head down.
  const seq = view.parts.map((p, i) => ({ p, i })).sort((a, b) => Number(b.p.back) - Number(a.p.back));
  return (
    <>
      {seq.map(({ p, i }, k) => (
        <Piece key={i} part={p} segs={art?.[i]} aspect={view.aspect} i={k} />
      ))}
    </>
  );
}

const SPARKS = [
  [8, 12, 0], [86, 9, 120], [16, 46, 60], [90, 52, 200], [6, 84, 260], [80, 88, 40], [48, 4, 180], [52, 94, 100],
];

function savePicture(view: VeChungView, art: Stroke[][] | undefined, prompt: string) {
  download(compose(view.parts, art ?? [], view.aspect, prompt), `ve-chung-${slug(prompt)}`);
}

function Stage({ view, art, me, room }: GameProps<VeChungView> & { art: Stroke[][] | undefined }) {
  // Coming back after the join is over: show the picture as it stands, without replaying it.
  const [still] = useState(view.phase !== "reveal");
  const [hearts, setHearts] = useState(0);
  const [tag, setTag] = useState<number | null>(null);
  const n = view.parts.length;
  const seams = view.parts.filter((p) => !p.back && p.y1 < 1).map((p) => p.y1);
  const mine = view.rated[me];
  const seated = view.order.includes(me);
  const rating = view.phase === "rate";
  return (
    <div className={`vechung-theater ${still ? "is-still" : ""} ${rating ? "is-rating" : ""}`} style={{ "--n": n } as CSSProperties}>
      <div className="vechung-frame" style={{ aspectRatio: `1 / ${view.aspect}`, "--ratio": view.aspect } as CSSProperties}>
        <div className="vechung-paper">
          <Picture view={view} art={art} />
          {seams.map((y) => (
            <i key={y} className="vechung-seam" style={{ top: `${y * 100}%` }} />
          ))}
        </div>
        <div className="vechung-drape is-left" />
        <div className="vechung-drape is-right" />
        <div className="vechung-pelmet" />
        <div className="vechung-sparks" aria-hidden="true">
          {SPARKS.map(([x, y, d]) => (
            <Star key={`${x}-${y}`} style={{ left: `${x}%`, top: `${y}%`, "--d": `${d}ms` } as CSSProperties} />
          ))}
        </div>
        <div className="vechung-tada">{view.prompt}</div>
      </div>

      {rating && (
        <div className="vechung-rate">
          {!seated ? (
            <p className="vechung-note">Cả phòng đang thả tim…</p>
          ) : !mine ? (
            <>
              <h3>Thả tim cho bức tranh chung</h3>
              <div className="vechung-hearts" role="radiogroup" aria-label="Số tim">
                {[1, 2, 3].map((h) => (
                  <button key={h} className={`vechung-heartbtn ${h <= hearts ? "is-on" : ""}`} role="radio" aria-checked={hearts === h} aria-label={`${h} tim`} onClick={() => setHearts(h)}>
                    <Heart on={h <= hearts} />
                  </button>
                ))}
              </div>
              <div className="vechung-tags">
                {TAGS.map((t, i) => (
                  <button key={t} className={`vechung-tag is-t${i} ${tag === i ? "is-on" : ""}`} aria-pressed={tag === i} onClick={() => setTag(tag === i ? null : i)}>
                    {t}
                  </button>
                ))}
              </div>
              <button className="vechung-btn is-main" disabled={!hearts} onClick={() => net.act({ k: "rate", hearts, tag })}>
                Gửi tim
              </button>
            </>
          ) : (
            <>
              <Floaties kind="heart" />
              <h3>Tim đã gửi!</h3>
              <ul className="vechung-given">
                {view.order.map((id) => {
                  const r = view.rated[id];
                  return (
                    <li key={id}>
                      <span>{id === me ? "Bạn" : nameOf(room, id)}</span>
                      {r ? (
                        <>
                          <span className="vechung-minihearts">{[1, 2, 3].map((h) => <Heart key={h} on={h <= r.hearts} />)}</span>
                          {r.tag !== null && <em className={`vechung-tag is-t${r.tag} is-on is-small`}>{TAGS[r.tag]}</em>}
                        </>
                      ) : (
                        <em className="vechung-note">đang ngắm…</em>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <button className="vechung-btn" onClick={() => savePicture(view, art, view.prompt)}>
            <Icon name="save" /> Tải tranh PNG
          </button>
        </div>
      )}
    </div>
  );
}

function Gallery({ view, art, me, room }: GameProps<VeChungView> & { art: Record<number, Stroke[][]> }) {
  const isHost = room.host === me;
  const score = view.score ?? 0;
  const mood: Mood = score >= 7 ? "happy" : score >= 5.5 ? "calm" : "tired";
  const names = view.order.map((id) => nameOf(room, id));
  const by = names.length > 1 ? `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}` : names[0];
  return (
    <div className="vechung-gallery">
      <Confetti />
      <div className="vechung-banner">
        <Cat mood={mood} className="is-big" />
        <div>
          <p className="vechung-banner-kicker">Phòng tranh của {by}</p>
          <h2 className="vechung-title">
            <Star /> {view.title} <Star />
          </h2>
          <p className="vechung-total">
            <Heart /> <b>{score}</b> / {view.pics * 3} tim
          </p>
        </div>
      </div>
      <div className="vechung-wall">
        {view.gallery.map((h, i) => (
          <figure key={i} className="vechung-hung" style={{ "--i": i, "--tilt": `${[-2.5, 1.5, -1][i % 3]}deg` } as CSSProperties}>
            <i className="vechung-nail" />
            <div className="vechung-wood" style={{ aspectRatio: `1 / ${view.aspect}` }}>
              <div className="vechung-paper">
                <Picture view={view} art={art[i]} />
              </div>
              {h.tag !== null && <em className={`vechung-ribbon is-t${h.tag}`}>{TAGS[h.tag]}</em>}
            </div>
            <figcaption>
              <b>{h.prompt}</b>
              <span className="vechung-plate-hearts">
                <Heart /> {h.hearts}
              </span>
            </figcaption>
            <button className="vechung-btn is-small" aria-label={`Tải bức ${h.prompt} về dạng PNG`} onClick={() => savePicture(view, art[i], h.prompt)}>
              <Icon name="save" /> Tải PNG
            </button>
          </figure>
        ))}
      </div>
      {isHost ? (
        <div className="vechung-again">
          <button className="vechung-btn is-main" onClick={() => net.send({ t: "start" })}>Vẽ ván nữa</button>
          <button className="vechung-btn" onClick={() => net.send({ t: "end" })}>Đổi trò</button>
        </div>
      ) : (
        <p className="vechung-note">Chờ chủ phòng mở ván mới.</p>
      )}
    </div>
  );
}

export function VeChung({ view, room, me }: GameProps<VeChungView>) {
  const { status } = useNet();
  const { secs, frac } = useClock(view.total);
  const [arts, setArts] = useState<Record<number, Stroke[][]>>({});
  const [busy, setBusy] = useState<Record<string, number>>({});
  const [tool, setTool] = useState<Tool>({ c: 0, w: 1, erase: false });

  useEffect(() => {
    const timers = new Set<number>();
    const off = net.onEvent((e) => {
      if (e.k === "art" && e.game === view.game) setArts((a) => ({ ...a, [e.pic]: e.parts }));
      else if (e.k === "busy") {
        const at = Date.now();
        setBusy((b) => ({ ...b, [e.id]: at }));
        timers.add(window.setTimeout(() => setBusy((b) => (b[e.id] === at ? { ...b, [e.id]: 0 } : b)), 1300));
      }
    });
    return () => {
      off();
      timers.forEach(clearTimeout);
    };
  }, [view.game]);

  // Ask for the pictures so far (and this player's own part) on entry, on a new game and after every reconnect.
  useEffect(() => {
    setArts({});
    if (status === "open") net.act({ k: "sync" });
  }, [status, view.game]);

  const { phase, parts, mine } = view;
  const myPart = mine >= 0 ? parts[mine] : null;
  const two = view.order.length === 2;
  const done = view.done.includes(me);
  const low = phase === "draw" && secs <= 10;
  const online = (id: string) => !!room.players.find((p) => p.id === id)?.online;
  const who = (id: string) => (two && myPart ? "Người ấy" : nameOf(room, id));
  const stateOf = (id: string) => (view.done.includes(id) ? "done" : !online(id) ? "away" : busy[id] ? "busy" : "idle");
  const allArt = view.art ?? arts;

  let mood: Mood = "calm";
  let say = "";
  if (phase === "prompt") {
    mood = "happy";
    say = myPart ? `Đề mới nè! Bạn vẽ phần ${myPart.label.toLowerCase()}.` : "Đề mới nè!";
  } else if (phase === "draw") {
    if (!myPart) say = "Suỵt, mọi người đang vẽ.";
    else if (low && !done) {
      mood = "tired";
      say = `Còn ${secs} giây!`;
    } else if (done) {
      mood = "happy";
      say = two ? "Đẹp lắm! Chờ người ấy chút nha." : "Đẹp lắm! Chờ mọi người chút nha.";
    } else say = myPart.back ? "Vẽ cảnh nền quanh nhân vật nha." : "Nối nét vào hai vạch nâu ở mép nha.";
  } else if (phase === "reveal") say = "Hồi hộp quá, ghép tranh nào…";
  else if (phase === "rate") {
    mood = "happy";
    say = view.rated[me] ? "Cảm ơn bạn đã thả tim!" : "Tèn ten! Thả tim đi nào.";
  }

  const stack = parts.map((p, i) => ({ p, i })).sort((a, b) => Number(a.p.back) - Number(b.p.back) || a.p.y0 - b.p.y0);
  const ratio = myPart ? view.aspect * (myPart.y1 - myPart.y0) : 0.5;

  return (
    <div className={`vechung is-${phase}`}>
      {phase !== "over" && (
        <header className="vechung-head">
          <Cat mood={mood} key={mood} />
          <div className="vechung-headtext">
            <span className="vechung-pill">Bức {view.pic + 1}/{view.pics}</span>
            <h2 className="vechung-prompt">{view.prompt}</h2>
            <p className="vechung-say" key={say.replace(/\d+/, "")}>{say}</p>
          </div>
          <Tube frac={frac} secs={secs} low={low} />
        </header>
      )}

      {phase === "prompt" && (
        <div className="vechung-card" key={view.pic}>
          <Floaties kind="star" n={6} />
          <p className="vechung-card-kicker">Đề bài</p>
          <h1>{view.prompt}</h1>
          <div className="vechung-body" style={{ aspectRatio: `1 / ${view.aspect}` }}>
            {parts.map((p, i) => (
              <span key={i} className={`${i === mine ? "is-mine" : ""} ${p.back ? "is-back" : ""}`} style={{ top: `${p.y0 * 100}%`, height: `${(p.y1 - p.y0) * 100}%` }}>
                {!p.back && p.label}
              </span>
            ))}
          </div>
          {myPart ? (
            <p className="vechung-card-you">
              Bạn vẽ <b>{myPart.label.toLowerCase()}</b>{myPart.back ? " phía sau nhân vật" : ""}. Không ai thấy phần của ai cho tới lúc ghép!
            </p>
          ) : (
            <p className="vechung-card-you">Mỗi người vẽ một phần, không ai thấy phần của ai.</p>
          )}
        </div>
      )}

      {phase === "draw" && (
        <div className="vechung-board">
          <div className="vechung-stack" style={{ "--ratio": ratio } as CSSProperties}>
            {stack.map(({ p, i }) =>
              i === mine ? (
                <Pad key={i} part={p} ratio={ratio} game={view.game} pic={view.pic} tool={tool} locked={done} />
              ) : (
                <Waiting key={i} part={p} who={who(p.by)} state={stateOf(p.by)} />
              ),
            )}
          </div>
          {myPart && (
            <>
              <Toolbox tool={tool} setTool={setTool} locked={done} />
              <button className={`vechung-btn ${done ? "" : "is-main"}`} onClick={() => net.act({ k: "done", on: !done })}>
                {done ? "Vẽ tiếp" : <><Icon name="check" /> Mình vẽ xong rồi</>}
              </button>
            </>
          )}
        </div>
      )}

      {(phase === "reveal" || phase === "rate") && <Stage key={view.pic} view={view} art={allArt[view.pic]} me={me} room={room} />}

      {phase === "over" && <Gallery view={view} art={allArt} me={me} room={room} />}
    </div>
  );
}
