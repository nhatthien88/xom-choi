import { useSyncExternalStore } from "react";

/** Âm thanh tự tổng hợp bằng WebAudio: không dùng file, nhẹ, giới hạn số âm cùng lúc. */

export type Sfx =
  | "tick"
  | "pass"
  | "boom"
  | "kick"
  | "goal"
  | "whistle"
  | "crack"
  | "jump"
  | "fall"
  | "fire"
  | "explode"
  | "card"
  | "skip"
  | "chat"
  | "count"
  | "go"
  | "win"
  | "lose";

interface Settings {
  on: boolean;
  vol: number;
}

const MAX_VOICES = 6;
/** Khoảng cách tối thiểu (ms) giữa hai lần phát cùng một âm, tránh dồn dập. */
const GAP: Partial<Record<Sfx, number>> = { crack: 70, tick: 60, kick: 60, card: 80, jump: 120, fall: 120, explode: 60, chat: 1500, pass: 100 };

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* chế độ riêng tư / bị chặn bộ nhớ: chỉ không lưu được cài đặt */
  }
}

let settings: Settings = (() => {
  const raw = safeGet("xc-vol");
  const vol = Number(raw);
  return { on: safeGet("xc-sound") !== "0", vol: raw != null && Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 0.6 };
})();
const subs = new Set<() => void>();

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let voices = 0;
const lastAt: Partial<Record<Sfx, number>> = {};

function applyVol() {
  if (master && ctx) master.gain.setTargetAtTime(settings.on ? settings.vol * 0.5 : 0, ctx.currentTime, 0.02);
}

function unlock() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
    } catch {
      return;
    }
    master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    applyVol();
  }
  if (ctx.state === "suspended") void ctx.resume();
  // iOS: phát một buffer rỗng trong chính lần chạm để "mở khóa" âm thanh.
  const src = ctx.createBufferSource();
  src.buffer = ctx.createBuffer(1, 1, 22050);
  src.connect(ctx.destination);
  src.start();
}

if (typeof window !== "undefined") {
  const once = () => {
    unlock();
    ctx
      ?.resume()
      .then(() => {
        if (ctx?.state === "running") ["pointerdown", "touchend", "keydown"].forEach((e) => window.removeEventListener(e, once, true));
      })
      .catch(() => {});
  };
  ["pointerdown", "touchend", "keydown"].forEach((e) => window.addEventListener(e, once, true));
}

function voice(node: AudioScheduledSourceNode) {
  voices++;
  node.onended = () => voices--;
}

/** Một nốt có đường bao nhẹ (attack ngắn, tắt dần). */
function tone(freq: number, dur: number, opt: { type?: OscillatorType; vol?: number; to?: number; at?: number } = {}) {
  const c = ctx!;
  const t = c.currentTime + (opt.at ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opt.type ?? "sine";
  o.frequency.setValueAtTime(freq, t);
  if (opt.to) o.frequency.exponentialRampToValueAtTime(opt.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opt.vol ?? 0.3, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  voice(o);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** Tiếng ồn qua bộ lọc: nổ, sút, nứt. */
function noise(dur: number, opt: { freq?: number; to?: number; q?: number; vol?: number; type?: BiquadFilterType; at?: number } = {}) {
  const c = ctx!;
  const t = c.currentTime + (opt.at ?? 0);
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = opt.type ?? "lowpass";
  f.frequency.setValueAtTime(opt.freq ?? 1000, t);
  if (opt.to) f.frequency.exponentialRampToValueAtTime(opt.to, t + dur);
  f.Q.value = opt.q ?? 0.7;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opt.vol ?? 0.3, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master!);
  voice(s);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

const SOUNDS: Record<Sfx, () => void> = {
  tick: () => tone(1500, 0.04, { type: "triangle", vol: 0.12 }),
  pass: () => tone(500, 0.12, { type: "triangle", to: 900, vol: 0.2 }),
  boom: () => {
    noise(0.7, { freq: 1200, to: 80, vol: 0.55 });
    tone(110, 0.5, { to: 40, vol: 0.4 });
  },
  kick: () => {
    noise(0.07, { freq: 900, vol: 0.3 });
    tone(160, 0.08, { to: 70, vol: 0.3 });
  },
  goal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: "triangle", vol: 0.18, at: i * 0.09 })),
  whistle: () => {
    tone(2100, 0.35, { type: "sine", vol: 0.12 });
    tone(2160, 0.35, { type: "sine", vol: 0.08 });
  },
  crack: () => noise(0.06, { freq: 2500, type: "bandpass", q: 3, vol: 0.18 }),
  jump: () => tone(300, 0.14, { type: "sine", to: 650, vol: 0.18 }),
  fall: () => tone(700, 0.45, { type: "triangle", to: 120, vol: 0.18 }),
  fire: () => {
    noise(0.18, { freq: 1800, to: 300, vol: 0.3 });
    tone(220, 0.12, { to: 90, vol: 0.25 });
  },
  explode: () => noise(0.5, { freq: 900, to: 70, vol: 0.45 }),
  card: () => noise(0.06, { freq: 3500, type: "highpass", vol: 0.15 }),
  skip: () => tone(420, 0.15, { type: "triangle", to: 300, vol: 0.14 }),
  chat: () => {
    tone(880, 0.1, { vol: 0.12 });
    tone(1320, 0.14, { vol: 0.1, at: 0.08 });
  },
  count: () => tone(660, 0.12, { type: "triangle", vol: 0.18 }),
  go: () => tone(990, 0.3, { type: "triangle", vol: 0.2 }),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: "triangle", vol: 0.16, at: i * 0.12 })),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, { type: "triangle", vol: 0.14, at: i * 0.16 })),
};

/** Phát một hiệu ứng. Bỏ qua khi tắt tiếng, chưa mở khóa, quá nhiều âm đang phát hoặc gọi quá dày. */
export function sfx(name: Sfx) {
  if (!settings.on || settings.vol <= 0 || !ctx || ctx.state !== "running" || voices >= MAX_VOICES) return;
  if (name !== "chat" && document.hidden) return;
  const now = performance.now();
  if (now - (lastAt[name] ?? -1e9) < (GAP[name] ?? 40)) return;
  lastAt[name] = now;
  try {
    SOUNDS[name]();
  } catch {
    /* bỏ qua lỗi WebAudio */
  }
}

const pending = new Set<number>();

/** Phát sau `ms` mili giây (ví dụ tiếng nổ khi đạn chạm đất). Trả về id để hủy bằng `cancelSfx`. */
export function sfxAt(name: Sfx, ms: number): number {
  const id = window.setTimeout(() => {
    pending.delete(id);
    sfx(name);
  }, Math.max(0, ms));
  pending.add(id);
  return id;
}

/** Hủy một âm đã hẹn, hoặc mọi âm đang chờ nếu không truyền id. */
export function cancelSfx(id?: number) {
  for (const h of id === undefined ? [...pending] : [id]) {
    clearTimeout(h);
    pending.delete(h);
  }
}

let lastTick = 0;
/** Tích tắc của bom, nhanh dần khi ngòi gần hết. Gọi mỗi khung hình. */
export function fuseTick(left: number, max: number) {
  const frac = max > 0 ? Math.min(1, Math.max(0, left / max)) : 1;
  const now = performance.now();
  if (left > 0 && now - lastTick >= 110 + 640 * frac) {
    lastTick = now;
    sfx("tick");
  }
}

function set(patch: Partial<Settings>) {
  settings = { ...settings, ...patch };
  safeSet("xc-sound", settings.on ? "1" : "0");
  safeSet("xc-vol", String(settings.vol));
  applyVol();
  subs.forEach((f) => f());
}

/** Âm thanh chung đang bật (để các trò có âm riêng cũng tắt theo). */
export const soundOn = () => settings.on && settings.vol > 0;

export const sound = {
  toggle: () => set({ on: !settings.on }),
  setVolume: (vol: number) => set({ vol: Math.min(1, Math.max(0, vol)), on: vol > 0 ? true : settings.on }),
};

export function useSound(): Settings {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => settings,
  );
}
