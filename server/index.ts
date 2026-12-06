import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { WebSocketServer } from "ws";
import type { C2S } from "../shared/protocol.ts";
import { Lobby } from "./rooms.ts";

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST;
/** Set when a reverse proxy on this machine is the only way in: its X-Forwarded-For names the visitor. */
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const DIST = resolve(import.meta.dirname, "../dist");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

const server = createServer((req, res) => {
  let path = "/";
  try {
    path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]));
  } catch {
    // Bad escape in the address: serve the app.
  }
  let file = join(DIST, path);
  if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  if (!existsSync(file)) {
    res.writeHead(404).end("Chưa build giao diện: chạy `npm run build`.");
    return;
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": file.includes(`${join(DIST, "assets")}`) ? "public, max-age=31536000, immutable" : "no-cache",
  });
  createReadStream(file).pipe(res);
});

const MAX_BACKLOG = 4 * 1024 * 1024;
const lobby = new Lobby();
const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 32 * 1024 });

/** Generous enough for a classroom behind one router, far too few to exhaust the server. */
const MAX_PER_ADDR = 40;
const open = new Map<string, number>();

wss.on("connection", (ws, req) => {
  const addr = (TRUST_PROXY && String(req.headers["x-forwarded-for"] ?? "").split(",").pop()?.trim()) || (req.socket.remoteAddress ?? "");
  const n = (open.get(addr) ?? 0) + 1;
  open.set(addr, n);
  ws.on("close", () => {
    const left = open.get(addr)! - 1;
    if (left) open.set(addr, left);
    else open.delete(addr);
  });
  if (n > MAX_PER_ADDR) return ws.close(1013);
  let alive = true;
  const session = lobby.connect(
    {
      send: (m) => {
        if (ws.readyState !== ws.OPEN) return;
        // A client that stopped reading must not make the server hold its backlog.
        if (ws.bufferedAmount > MAX_BACKLOG) return ws.terminate();
        ws.send(JSON.stringify(m));
      },
      close: () => ws.close(),
    },
    addr,
  );
  ws.on("message", (data) => {
    let m: C2S;
    try {
      m = JSON.parse(String(data));
    } catch {
      return;
    }
    if (!m || typeof m !== "object" || typeof m.t !== "string") return;
    try {
      session.message(m);
    } catch (e) {
      console.error(e);
    }
  });
  ws.on("pong", () => (alive = true));
  const ping = setInterval(() => {
    if (!alive) return ws.terminate();
    alive = false;
    ws.ping();
  }, 20_000);
  ws.on("close", () => {
    clearInterval(ping);
    session.close();
  });
  ws.on("error", () => ws.terminate());
});

server.listen(PORT, HOST, () => console.log(`Xóm Chơi đang chạy ở http://localhost:${PORT}`));
