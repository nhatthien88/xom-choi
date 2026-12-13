import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { WebSocketServer } from "ws";
import type { C2S, S2C } from "../shared/protocol.ts";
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
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

const SECURITY_HEADERS = {
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; "),
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

const addrOf = (req: IncomingMessage) => (TRUST_PROXY && String(req.headers["x-forwarded-for"] ?? "").split(",").pop()?.trim()) || (req.socket.remoteAddress ?? "");

const server = createServer((req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if ((req.url ?? "").split("?")[0] === "/api/rooms") {
    if (req.method !== "GET") return void res.writeHead(405, { allow: "GET" }).end();
    const list = lobby.publicRooms(addrOf(req));
    if (!list) return void res.writeHead(429, { "retry-after": "30" }).end();
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(list));
    return;
  }
  let path = "/";
  try {
    path = normalize(decodeURIComponent((req.url ?? "/").split("?")[0]));
  } catch {
    // Bad escape in the address: serve the app.
  }
  let file = join(DIST, path);
  if (!file.startsWith(DIST + sep) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, "index.html");
  if (!existsSync(file)) {
    res.writeHead(404).end("Chưa build giao diện: chạy `npm run build`.");
    return;
  }
  res.writeHead(200, {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": file.includes(`${join(DIST, "assets")}`) ? "public, max-age=31536000, immutable" : "no-cache",
  });
  // The file can vanish between the checks and the read, for example during a rebuild.
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
});

const MAX_BACKLOG = 2 * 1024 * 1024;
/** A message sent to the whole room is turned into text once, not once per player. */
const wire = new WeakMap<S2C, string>();
const encode = (m: S2C) => {
  let s = wire.get(m);
  if (s === undefined) wire.set(m, (s = JSON.stringify(m)));
  return s;
};
const lobby = new Lobby();
/** Browsers always say which page opened the socket; only our own pages may play. */
const sameSite = (origin: string | undefined, host: string | undefined) => {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

const wss = new WebSocketServer({
  server,
  path: "/ws",
  maxPayload: 32 * 1024,
  verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) => sameSite(origin, req.headers.host),
});

/** Generous enough for a classroom behind one router, far too few to exhaust the server. */
const MAX_PER_ADDR = 40;
const open = new Map<string, number>();

wss.on("connection", (ws, req) => {
  const addr = addrOf(req);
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
        ws.send(encode(m));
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

// Every room lives in this process, so one stray error must not take them all down.
process.on("uncaughtException", (e) => console.error("uncaughtException", e));
process.on("unhandledRejection", (e) => console.error("unhandledRejection", e));

// A server that cannot listen (port taken) must exit with an error, not idle as if all is well.
// `ws` passes the HTTP server's errors on to its own "error" event.
wss.on("error", (e) => {
  console.error(e);
  process.exit(1);
});

server.listen(PORT, HOST, () => console.log(`Xóm Chơi đang chạy ở http://localhost:${PORT}`));
