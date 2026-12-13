import { useSyncExternalStore } from "react";
import type { C2S, ChatMsg, GameId, RoomInfo, S2C } from "../../shared/protocol.ts";

export interface State {
  status: "idle" | "connecting" | "open";
  room: RoomInfo | null;
  game: GameId | null;
  view: any;
  /** Local time by which the current countdown runs out. */
  deadline: number;
  chat: ChatMsg[];
  error: string;
}

const token = (() => {
  let t = localStorage.getItem("xc-token");
  if (!t) {
    // randomUUID is missing on plain http (playing over the local network).
    t = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("xc-token", t);
  }
  return t;
})();

let state: State = { status: "idle", room: null, game: null, view: null, deadline: 0, chat: [], error: "" };
const subs = new Set<() => void>();
const evSubs = new Set<(e: any) => void>();
let ws: WebSocket | null = null;
let wanted: { name: string; code: string | null; quick?: GameId } | null = null;
let retry = 0;
/** The server has put this connection in the room. */
let joined = false;
let errTimer = 0;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}

function showError(msg: string) {
  set({ error: msg });
  clearTimeout(errTimer);
  errTimer = window.setTimeout(() => set({ error: "" }), 3500);
}

function setUrl(code: string | null) {
  const url = new URL(location.href);
  if (code) url.searchParams.set("r", code);
  else url.searchParams.delete("r");
  history.replaceState(null, "", url);
}

function open() {
  if (!wanted) return;
  set({ status: "connecting" });
  const sock = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws = sock;
  sock.onopen = () => {
    if (!wanted) return sock.close();
    retry = 0;
    joined = false;
    set({ status: "open" });
    const { name, code, quick } = wanted;
    const m: C2S = code ? { t: "join", name, token, code } : quick ? { t: "quick", name, token, game: quick } : { t: "create", name, token };
    sock.send(JSON.stringify(m));
  };
  sock.onmessage = (ev) => ws === sock && on(JSON.parse(ev.data) as S2C);
  sock.onclose = () => {
    if (ws !== sock) return;
    ws = null;
    if (!wanted) return set({ status: "idle" });
    set({ status: "connecting" });
    setTimeout(open, Math.min(5000, 500 * 2 ** retry++));
  };
}

function on(m: S2C) {
  switch (m.t) {
    case "room":
      joined = true;
      if (wanted) wanted.code = m.room.code;
      sessionStorage.setItem("xc-room", m.room.code);
      setUrl(m.room.code);
      return set({ room: m.room, ...(m.room.seats.length ? {} : { game: null, view: null }) });
    case "state":
      return set({ game: m.game, view: m.view, deadline: Date.now() + (m.view?.left ?? 0) });
    case "history":
      return set({ chat: m.msgs });
    case "chat":
      return set({ chat: [...state.chat.slice(-199), m.msg] });
    case "ev":
      return evSubs.forEach((f) => f(m.e));
    case "left":
      return reset();
    case "err":
      // The join itself failed (also after a reconnect, when the room is gone): stop trying.
      if (!joined) reset();
      return showError(m.msg);
  }
}

function reset() {
  wanted = null;
  sessionStorage.removeItem("xc-room");
  setUrl(null);
  ws?.close();
  set({ room: null, game: null, view: null, chat: [], status: "idle" });
}

export const net = {
  /** Without a code, `quick` joins a public room waiting for that game (or opens one). */
  enter(name: string, code: string | null, quick?: GameId) {
    localStorage.setItem("xc-name", name);
    wanted = { name, code, quick };
    if (!ws) open();
  },
  send(m: C2S) {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  },
  act(a: unknown) {
    net.send({ t: "act", a });
  },
  leave() {
    net.send({ t: "leave" });
    reset();
  },
  onEvent(f: (e: any) => void) {
    evSubs.add(f);
    return () => void evSubs.delete(f);
  },
  savedName: () => localStorage.getItem("xc-name") ?? "",
  /** The room in the address, and whether this tab was already in it (a reload). */
  urlRoom: () => {
    const code = new URL(location.href).searchParams.get("r")?.toUpperCase() ?? "";
    return { code, rejoin: !!code && sessionStorage.getItem("xc-room") === code };
  },
};

export function useNet(): State {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => state,
  );
}
