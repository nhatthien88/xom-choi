import { useEffect, useRef, useState } from "react";
import type { DuaThuView, Racer } from "../../../server/games/duathu.ts";
import { type GameProps, nameOf, useSecondsLeft } from "../common.tsx";
import { net } from "../net.ts";
import { soundOn } from "../sound.ts";
import { ANIMAL_NAMES, COATS, Confetti, Critter, Flag, Heart, type Mood, Obstacle, Paw, RoadSign, Star } from "./DuaThuCritter.tsx";
import "./duathu.css";

// Marks as the server sends them.
const PERFECT = 1;
const GOOD = 2;
const MISS = 3;
const HOP = 4;
const FALL = 5;
const HOLDING = 6;
const LABELS = ["", "Tuyệt!", "Được", "Trượt", "Nhảy đẹp!", "Ối!", "Giữ…"];
/** How long before its beat a ring shows up. */
const LOOK_MS = 1000;
const SOUND_KEY = "xc-duathu-sound";

export function DuaThuIcon() {
  return (
    <>
      <path d="M17 12c-2.5-5-1.5-8.5.5-8.5S20 7 19.5 11M22.5 11.5c.5-4 2.5-6.5 4.3-5.8s.7 4.8-2 7.3" />
      <path d="M12 20c0-5 4-8.5 9-8.5s8 3.5 8 8-3.5 7.5-8.5 7.5S12 24.5 12 20z" />
      <path d="M22 18.5v.5M26.5 18.5v.5" />
      <path d="M3 14.5h5M2 20h6M4 25.5h5" />
    </>
  );
}

let ctx: AudioContext | null = null;
/** The page's audio, once a tap or click has allowed it. */
function audio() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    // No sound on this device.
  }
  return ctx;
}

function blip(at: number, freq: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.12, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.1);
}

function nearest(beats: number[], t: number) {
  let best = 0;
  for (let i = 1; i < beats.length; i++) if (Math.abs(beats[i] - t) < Math.abs(beats[best] - t)) best = i;
  return best;
}

/** My own racer: what I just did locally shows at once, the server's word replaces it when it arrives. */
function merge(server: Racer, local: Racer | null): Racer {
  if (!local) return server;
  const si = server.mark?.[0] ?? -1;
  const li = local.mark?.[0] ?? -1;
  const serverWins = si > li || (si === li && !(server.mark?.[1] === HOLDING && local.mark?.[1] !== HOLDING));
  return { ...(serverWins ? server : local), pos: Math.max(server.pos, local.pos), done: server.done || local.done };
}

function Pick({ view, room, me }: GameProps<DuaThuView>) {
  const secs = useSecondsLeft();
  const seated = view.order.includes(me);
  const chosen = seated && view.animals[me] !== null;
  return (
    <>
      <div className={`turnbar ${seated && !chosen ? "mine" : ""}`}>
        <strong>{chosen ? "Chờ cả xóm chọn xong" : "Chọn bé thú của bạn"}</strong>
        <span className={`secs ${secs <= 3 ? "low" : ""}`}>{secs}s</span>
      </div>
      <div className="duathu-pick">
        {ANIMAL_NAMES.map((name, k) => {
          const owner = view.order.find((id) => view.animals[id] === k);
          return (
            <button
              key={k}
              className={`duathu-card ${owner === me ? "mine" : owner ? "taken" : ""}`}
              disabled={!seated || (!!owner && owner !== me)}
              onClick={() => {
                audio();
                net.act({ k: "pick", a: k });
              }}
            >
              <Critter kind={k} mood={owner ? "happy" : "normal"} />
              <b>{name}</b>
              <span className="duathu-owner">{owner ? (owner === me ? "Bạn" : nameOf(room, owner)) : "\u00a0"}</span>
            </button>
          );
        })}
      </div>
      <p className="muted center">Bé nào cũng chạy nhanh như nhau, chỉ khác nhau ở độ đáng yêu.</p>
    </>
  );
}

interface Live {
  /** Local clock time of the start flag; the earliest estimate seen is the one with the least network delay in it. */
  start: number;
  seen: DuaThuView | null;
  view: DuaThuView;
  racers: Record<string, Racer>;
  focus: string;
  sound: boolean;
  /** Last beat I pressed for. */
  last: number;
  hold: { i: number; t: number; ms: number; ok: boolean } | null;
  disp: Record<string, number>;
  runUntil: Record<string, number>;
  /** Last beat whose tick is already queued. */
  sched: number;
  count: number;
  sign: number;
  hop: number;
}

function Race({ view, room, me }: GameProps<DuaThuView>) {
  const secs = useSecondsLeft();
  const { order } = view;
  const track = view.track!;
  const seated = order.includes(me);
  const [mine, setMine] = useState<Racer | null>(null);
  const [count, setCount] = useState(-1);
  const [signIdx, setSignIdx] = useState(-1);
  const [hopIdx, setHopIdx] = useState(-1);
  const [down, setDown] = useState(false);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) !== "0");

  const racers: Record<string, Racer> = { ...view.racers };
  if (seated && racers[me]) racers[me] = merge(racers[me], mine);
  const ranked = [...order].sort((a, b) => (racers[a].done || 99) - (racers[b].done || 99) || racers[b].pos - racers[a].pos);
  const lead = racers[ranked[0]].pos;
  const anyDone = order.some((id) => racers[id].done);
  const racing = view.phase === "race";

  const live = useRef<Live>({ start: Infinity, seen: null, view, racers, focus: me, sound, last: -1, hold: null, disp: {}, runUntil: {}, sched: -1, count: -1, sign: -1, hop: -1 });
  const L = live.current;
  L.view = view;
  L.racers = racers;
  L.focus = seated ? me : ranked[0];
  L.sound = sound;
  if (L.seen !== view) {
    L.seen = view;
    if (racing) L.start = Math.min(L.start, performance.now() - view.at);
  }

  const scene = useRef<HTMLDivElement>(null);
  const runners = useRef<Record<string, HTMLDivElement | null>>({});
  const obstacles = useRef<Record<string, HTMLDivElement | null>>({});
  const rings = useRef<(HTMLElement | null)[]>([]);
  const signEl = useRef<HTMLDivElement>(null);
  const finishEl = useRef<HTMLDivElement>(null);
  const pad = useRef<HTMLDivElement>(null);

  useEffect(
    () =>
      net.onEvent((e) => {
        if (e?.g !== "duathu" || e.leg !== view.leg || !e.mark) return;
        setMine((cur) => {
          if (cur?.mark && e.mark[0] < cur.mark[0]) return cur;
          // The hold I already finished locally is not started again by a late acknowledgement.
          if (cur?.mark && e.mark[0] === cur.mark[0] && e.mark[1] === HOLDING && cur.mark[1] !== HOLDING) return cur;
          return { pos: e.pos, streak: e.streak, fire: e.fire, mark: e.mark, done: e.done };
        });
      }),
    [view.leg],
  );

  const press = () => {
    audio();
    setDown(true);
    const r = L.racers[me];
    if (L.view.phase !== "race" || !Number.isFinite(L.start) || !r || r.done) return;
    const { beats, hops } = L.view.track!;
    const [perfect, good, reach] = L.view.windows;
    const t = performance.now() - L.start;
    const i = nearest(beats, t);
    const off = Math.abs(t - beats[i]);
    if (off > reach || i <= L.last) return;
    L.last = i;
    net.act({ k: "tap", t: Math.round(t) });
    const hop = hops.find((h) => h.i === i);
    let mark = off <= perfect ? PERFECT : off <= good ? GOOD : MISS;
    if (hop && mark === MISS) mark = FALL;
    else if (hop) {
      L.hold = { i, t, ms: hop.ms, ok: false };
      mark = HOLDING;
    }
    setMine({ ...r, mark: [i, mark] });
  };

  const release = () => {
    setDown(false);
    const h = L.hold;
    if (!h) return;
    L.hold = null;
    net.act({ k: "up", t: Math.round(performance.now() - L.start) });
    if (!h.ok) setMine((cur) => ({ ...(cur ?? L.racers[me]), mark: [h.i, FALL] }));
  };

  const hands = useRef({ press, release });
  hands.current = { press, release };

  useEffect(() => {
    if (!seated) return;
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const kd = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing(e)) return;
      e.preventDefault();
      if (!e.repeat) hands.current.press();
    };
    const ku = (e: KeyboardEvent) => {
      if (e.code === "Space" && !typing(e)) hands.current.release();
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    };
  }, [seated]);

  useEffect(() => {
    let raf = 0;
    let prev = performance.now();
    const frame = (ts: number) => {
      raf = requestAnimationFrame(frame);
      const box = scene.current;
      if (!box) return;
      const dt = Math.min(100, ts - prev);
      prev = ts;
      const v = L.view;
      const { beats, hops, signs, length } = v.track!;
      const now = v.phase === "race" && Number.isFinite(L.start) ? ts - L.start : 1e9;
      const w = box.clientWidth;
      const ppu = w / 70;
      const anchor = w * 0.28;
      // Half a runner, so one that is far behind or ahead waits whole at the edge of the picture.
      const edge = (runners.current[v.order[0]]?.offsetWidth ?? 24) / 2 + 4;
      /** Things tied to a beat slide towards the racers at this speed. */
      const slide = w * 0.00062;

      const ease = 1 - Math.exp(-dt / 110);
      for (const id of v.order) {
        const target = L.racers[id]?.pos ?? 0;
        const d = L.disp[id] ?? target;
        if (target - d > 0.25) L.runUntil[id] = ts + 420;
        L.disp[id] = d + (target - d) * ease;
      }
      const cam = L.disp[L.focus] ?? 0;
      box.style.setProperty("--cam", (cam * ppu).toFixed(1));

      const hopI = hops.findIndex((h) => now < beats[h.i] + h.ms + 900);
      const hop = hops[hopI];
      for (const id of v.order) {
        const x = Math.max(edge, Math.min(w - edge, anchor + (L.disp[id] - cam) * ppu));
        const el = runners.current[id];
        if (el) {
          el.style.transform = `translateX(${x.toFixed(1)}px)`;
          el.classList.toggle("run", ts < (L.runUntil[id] ?? 0) && !L.racers[id]?.done);
        }
        const ob = obstacles.current[id];
        if (ob) {
          const ox = hop ? x + (beats[hop.i] + hop.ms * 0.7 - now) * slide : w * 2;
          const show = !!hop && ox < w + 80 && !L.racers[id]?.done;
          ob.style.opacity = show ? "1" : "0";
          if (show) ob.style.transform = `translateX(${ox.toFixed(1)}px)`;
        }
      }
      if (hopI !== L.hop) setHopIdx((L.hop = hopI));

      const signI = signs.findIndex((s) => now < beats[s.i] + 1500);
      if (signEl.current) {
        const sx = signI >= 0 ? anchor + (beats[signs[signI].i] - now) * slide : w * 2;
        signEl.current.style.opacity = sx < w + 80 ? "1" : "0";
        signEl.current.style.transform = `translateX(${sx.toFixed(1)}px)`;
      }
      if (signI !== L.sign) setSignIdx((L.sign = signI));

      if (finishEl.current) {
        const fx = anchor + (length - cam) * ppu;
        finishEl.current.style.opacity = fx < w + 80 ? "1" : "0";
        finishEl.current.style.transform = `translateX(${fx.toFixed(1)}px)`;
      }

      // Rings: one per coming beat I have not pressed for yet.
      const [, good] = v.windows;
      let b = L.last + 1;
      while (b < beats.length && beats[b] - now < -good) b++;
      let nextHop = false;
      rings.current.forEach((el, k) => {
        if (!el) return;
        const i = b + k;
        const rel = i < beats.length && !L.racers[me]?.done ? (beats[i] - now) / LOOK_MS : 9;
        if (rel > 1) {
          el.style.opacity = "0";
          return;
        }
        const isHop = hops.some((h) => h.i === i);
        if (k === 0) nextHop = isHop;
        el.style.opacity = rel < 0 ? String(Math.max(0, 1 + (rel * LOOK_MS) / good)) : String(Math.min(1, (1 - rel) * 4));
        el.style.transform = `scale(${(1 + 0.9 * rel).toFixed(3)})`;
        el.classList.toggle("hop", isHop);
      });
      pad.current?.classList.toggle("hop-next", nextHop);

      const h = L.hold;
      if (h) {
        const p = Math.min(1, (now - h.t) / h.ms);
        pad.current?.style.setProperty("--hold", p.toFixed(3));
        if (p >= 1 && !h.ok) {
          h.ok = true;
          setMine((cur) => ({ ...(cur ?? L.racers[me]), mark: [h.i, HOP] }));
        }
      }

      const c = now < 0 ? Math.ceil(-now / 1000) : now < 800 ? 0 : -1;
      if (c !== L.count) setCount((L.count = c));

      if (v.phase === "race" && ctx?.state === "running") {
        while (L.sched + 1 < beats.length && beats[L.sched + 1] - now < 150) {
          L.sched++;
          const ahead = beats[L.sched] - now;
          if (L.sound && soundOn() && ahead > -30) blip(ctx.currentTime + Math.max(0, ahead) / 1000, hops.some((x) => x.i === L.sched) ? 523 : 880);
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const mood = (id: string): Mood => {
    const r = racers[id];
    const m = r.mark?.[1];
    if (r.done) return "happy";
    if (!racing) return id === ranked[0] ? "happy" : id === ranked.at(-1) ? "sad" : "normal";
    if (m === MISS || m === FALL) return "dizzy";
    if (r.fire > 0 || m === PERFECT || m === HOP) return "happy";
    return lead - r.pos > 30 ? "sad" : "normal";
  };
  const my = racers[me];
  const sign = track.signs[signIdx];
  const hop = track.hops[hopIdx];
  const bucket = order.length <= 2 ? 2 : order.length <= 4 ? 4 : order.length <= 6 ? 6 : 8;

  return (
    <>
      <div className="duathu-hud">
        <strong>Chặng {view.leg}/{view.legs}</strong>
        <div className="duathu-map">
          {order.map((id) => (
            <i key={id} className={id === me ? "me" : ""} style={{ left: `${(racers[id].pos / track.length) * 100}%`, background: COATS[view.animals[id] ?? 0] }} />
          ))}
        </div>
        {racing && <span className="secs">{secs}s</span>}
        <button
          className={`duathu-sound ${sound ? "" : "off"}`}
          aria-label={sound ? "Tắt tiếng nhịp" : "Bật tiếng nhịp"}
          title={sound ? "Tắt tiếng nhịp" : "Bật tiếng nhịp"}
          onClick={() => {
            audio();
            localStorage.setItem(SOUND_KEY, sound ? "0" : "1");
            setSound(!sound);
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9.5h4l5-4v13l-5-4H4z" />
            {sound ? <path d="M16.5 8.5c2 2 2 5 0 7M19 6c3.5 3.5 3.5 8.5 0 12" fill="none" /> : <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" />}
          </svg>
        </button>
      </div>

      <div ref={scene} className={`duathu-scene n${bucket}`}>
        <div className="duathu-sky">
          <i className="duathu-layer clouds" />
          <i className="duathu-layer hills" />
          <i className="duathu-layer trees" />
          <i className="duathu-layer fence" />
          <div className="duathu-sign" ref={signEl}>{sign && <RoadSign kind={sign.k} />}</div>
        </div>
        <div className="duathu-lanes">
          <div className={`duathu-finish ${anyDone ? "cut" : ""}`} ref={finishEl}>
            <i className="ribbon a" />
            <i className="ribbon b" />
          </div>
          {order.map((id) => {
            const r = racers[id];
            const away = room.players.find((p) => p.id === id)?.online === false;
            return (
              <div key={id} className={`duathu-lane ${id === me ? "me" : ""}`}>
                <span className="duathu-tag">
                  <b>{ranked.indexOf(id) + 1}</b>
                  {id === me ? "Bạn" : nameOf(room, id)}
                  {away && <em>vắng</em>}
                </span>
                <div className="duathu-obst" ref={(el) => void (obstacles.current[id] = el)}>{hop && <Obstacle kind={hop.k} />}</div>
                <div className={`duathu-runner ${r.fire > 0 ? "fire" : ""} ${r.done ? "cheer" : ""} ${away ? "away" : ""}`} ref={(el) => void (runners.current[id] = el)}>
                  <div className="duathu-trail">
                    <Star />
                    <Star />
                    <Star />
                  </div>
                  <div className="duathu-dust">
                    <i />
                    <i />
                    <i />
                  </div>
                  <div key={r.mark?.join("-") ?? "0"} className={`duathu-fx fx${racing ? (r.mark?.[1] ?? 0) : 0}`}>
                    <Critter kind={view.animals[id] ?? 0} mood={mood(id)} crown={r.done === 1} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {racing && count >= 0 && (
          <div className="duathu-count" key={count}>
            {count > 0 ? <Flag>{count}</Flag> : <b>Chạy!</b>}
          </div>
        )}
        {anyDone && <Confetti n={30} />}
        {view.phase === "board" && view.standing && (
          <div className="duathu-board">
            <h3>{view.leg >= view.legs ? "Chặng cuối xong rồi!" : `Xong chặng ${view.leg}`}</h3>
            <ol>
              {view.standing.map((s, i) => (
                <li key={s.id} className={s.id === me ? "me" : ""}>
                  <span className="place">{i + 1}</span>
                  <span className="mini">
                    <Critter kind={view.animals[s.id] ?? 0} mood={i === 0 ? "happy" : i === order.length - 1 ? "sad" : "normal"} />
                  </span>
                  <span className="who">{nameOf(room, s.id)}</span>
                  <em>+{s.pts}</em>
                  <b>{s.total} điểm</b>
                </li>
              ))}
            </ol>
            <p className="muted">{view.leg >= view.legs ? "Lên bục nhận giải nào…" : `Chặng ${view.leg + 1} bắt đầu sau ${secs}s`}</p>
          </div>
        )}
      </div>

      {seated && my && (
        <div
          ref={pad}
          className={`duathu-pad ${view.phase === "board" ? "resting" : ""} ${down ? "down" : ""} ${my.mark?.[1] === HOLDING ? "holding" : ""} ${my.fire > 0 ? "fire" : ""}`}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest(".duathu-sound")) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            press();
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="duathu-streak">
            {my.fire > 0 ? (
              <b>Bốc lửa!</b>
            ) : (
              [0, 1, 2, 3, 4].map((i) => <Star key={i} className={i < my.streak ? "on" : ""} />)
            )}
          </div>
          <div className="duathu-btnwrap">
            {[0, 1, 2, 3].map((k) => (
              <i key={k} className="duathu-ring" ref={(el) => void (rings.current[k] = el)} />
            ))}
            <button
              className="duathu-tap"
              aria-label="Chạy"
              tabIndex={-1}
              onClick={(e) => {
                // Activated without a pointer, by a screen reader for one.
                if (e.detail !== 0) return;
                press();
                // There is no letting go to wait for, so an obstacle is held for as long as it needs.
                if (L.hold) setTimeout(() => hands.current.release(), L.hold.ms + 80);
                else release();
              }}
            >
              <Paw />
            </button>
            {racing && my.mark && my.mark[1] > 0 && (
              <span key={my.mark.join("-")} className={`duathu-judge j${my.mark[1]}`}>{LABELS[my.mark[1]]}</span>
            )}
          </div>
          <p className="duathu-hint">
            <span className="tap">Bấm (hoặc phím cách) đúng lúc vòng chạm viền nút</span>
            <span className="hold">Vòng hồng: bấm rồi GIỮ để nhảy qua!</span>
          </p>
        </div>
      )}
    </>
  );
}

function Podium({ view, room, me }: GameProps<DuaThuView>) {
  const res = view.result ?? [];
  const duo = res.length === 2;
  const spots = duo ? [0, 1] : [1, 0, 2].filter((i) => i < res.length);
  return (
    <div className="duathu-over">
      <div className="duathu-stage">
        <i className="duathu-layer clouds" />
        <i className="duathu-layer hills" />
        <Confetti n={48} />
        <h2 className="duathu-banner">{nameOf(room, res[0]?.id)} về nhất!</h2>
        <div className={`duathu-podium ${duo ? "duo" : ""}`}>
          {spots.map((i) => {
            const r = res[i];
            const pose = i === 0 ? (duo ? "hug" : "cheer") : duo ? "hugged" : "clap";
            return (
              <div key={r.id} className={`duathu-spot p${i + 1} ${r.id === me ? "me" : ""}`}>
                <div className={`duathu-champ ${pose}`}>
                  {duo && i === 0 && (
                    <span className="duathu-hearts">
                      <Heart />
                      <Heart />
                      <Heart />
                    </span>
                  )}
                  <Critter kind={view.animals[r.id] ?? 0} mood={i === 0 || duo ? "happy" : i === res.length - 1 ? "sad" : "normal"} crown={i === 0} />
                </div>
                <div className="duathu-step">
                  <b>{i + 1}</b>
                </div>
                <div className="duathu-who">
                  {nameOf(room, r.id)}
                  <small>{r.note}</small>
                </div>
              </div>
            );
          })}
        </div>
        {res.length > 3 && (
          <div className="duathu-crowd">
            {res.slice(3).map((r, i) => (
              <div key={r.id} className={`duathu-champ clap ${r.id === me ? "me" : ""}`}>
                <Critter kind={view.animals[r.id] ?? 0} mood={i + 4 === res.length ? "sad" : "normal"} />
                <small>
                  {i + 4}. {nameOf(room, r.id)}
                  <span>{r.note}</span>
                </small>
              </div>
            ))}
          </div>
        )}
      </div>
      {room.host === me ? (
        <div className="row center">
          <button className="btn primary" onClick={() => net.send({ t: "start" })}>Chơi ván nữa</button>
          <button className="btn" onClick={() => net.send({ t: "end" })}>Đổi trò</button>
        </div>
      ) : (
        <p className="muted center">Chờ chủ phòng mở ván mới.</p>
      )}
    </div>
  );
}

export function DuaThu(p: GameProps<DuaThuView>) {
  const { view } = p;
  return <div className="duathu">{view.phase === "pick" ? <Pick {...p} /> : view.phase === "over" ? <Podium {...p} /> : <Race key={view.leg} {...p} />}</div>;
}
