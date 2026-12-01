#!/usr/bin/env node
// Tiny local server for the photo booth (no dependencies, Node 14+):
//   * serves the booth on http://localhost:8765 (for the Mac)
//   * serves the same files on https://<your-LAN-IP>:8443 (phones need https to use their camera)
//   * relays WebRTC signaling so a phone can send its camera to the booth over the Wi-Fi
// Run:  node lan-server.js
const http = require("http"), https = require("https"), fs = require("fs"), path = require("path"), os = require("os");
const { execFileSync } = require("child_process");

const ROOT = __dirname;
const HTTP_PORT = +process.env.PORT || 8765, HTTPS_PORT = +process.env.HTTPS_PORT || 8443;
const DATA = process.env.PB_DATA || ROOT;                         // where the certificate and shared photos live (the packaged apps use a user folder)
fs.mkdirSync(DATA, { recursive: true });
const CERT_DIR = path.join(DATA, "cert");

function lanIp() {
  const nets = os.networkInterfaces();
  const names = Object.keys(nets).sort((a, b) => (/^en0$/.test(b) - /^en0$/.test(a)) || a.localeCompare(b));
  for (const name of names) for (const n of nets[name] || []) if (n.family === "IPv4" && !n.internal) return n.address;
  return null;
}
const IP = lanIp();

// ---------- self-signed certificate (phones will show a one-time warning) ----------
function ensureCert() {
  fs.mkdirSync(CERT_DIR, { recursive: true });
  const key = path.join(CERT_DIR, "key.pem"), cert = path.join(CERT_DIR, "cert.pem"), ipFile = path.join(CERT_DIR, "ip.txt");
  const same = fs.existsSync(key) && fs.existsSync(cert) && fs.existsSync(ipFile) && fs.readFileSync(ipFile, "utf8") === String(IP);
  if (!same) {
    const cnf = path.join(CERT_DIR, "openssl.cnf");
    fs.writeFileSync(cnf, `[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=photo-booth\n[v3]\nsubjectAltName=@alt\n[alt]\nDNS.1=localhost\nIP.1=127.0.0.1\n${IP ? `IP.2=${IP}\n` : ""}`);
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "825", "-config", cnf], { stdio: "ignore" });
    fs.writeFileSync(ipFile, String(IP));
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

// ---------- WebRTC signaling over Server-Sent Events ----------
// GET  /sig/<room>/<role>  -> event stream of messages meant for <role>   (role = booth | phone)
// POST /sig/<room>/<role>  -> body is one JSON message, delivered to the OTHER role
const rooms = new Map();
const other = r => (r === "booth" ? "phone" : "booth");
function getRoom(id) {
  let r = rooms.get(id); if (!r) { r = { booth: null, phone: null, qBooth: [], qPhone: [], t: Date.now() }; rooms.set(id, r); }
  r.t = Date.now(); return r;
}
const queueOf = (r, role) => (role === "booth" ? r.qBooth : r.qPhone);
function deliver(r, role, msg) {
  const peer = r[role], line = `data: ${JSON.stringify(msg)}\n\n`;
  if (peer) peer.res.write(line);
  else if (!String(msg.type).startsWith("peer-")) { const q = queueOf(r, role); q.push(msg); if (q.length > 100) q.shift(); }   // presence notices are not worth queuing
}
setInterval(() => { for (const [id, r] of rooms) if (Date.now() - r.t > 2 * 3600e3 && !r.booth && !r.phone) rooms.delete(id); }, 600e3);

function handleSignal(req, res, room, role) {
  if (!/^[a-z0-9]{4,40}$/.test(room) || !/^(booth|phone)$/.test(role)) { res.writeHead(400); return res.end("bad room"); }
  const r = getRoom(room);
  if (req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(": ok\n\n");
    r[role]?.res.end();                                           // a newer page replaces the older one
    const me = { res }; r[role] = me;
    const q = queueOf(r, role); while (q.length) res.write(`data: ${JSON.stringify(q.shift())}\n\n`);
    deliver(r, other(role), { type: "peer-joined", role });       // tell the other side someone is here
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    req.on("close", () => { clearInterval(ping); if (r[role] === me) { r[role] = null; deliver(r, other(role), { type: "peer-left", role }); } });
    return;
  }
  if (req.method === "POST") {
    let body = ""; req.on("data", c => { body += c; if (body.length > 200e3) req.destroy(); });
    req.on("end", () => {
      try { deliver(r, other(role), JSON.parse(body)); res.writeHead(204); res.end(); }
      catch { res.writeHead(400); res.end("bad json"); }
    });
    return;
  }
  res.writeHead(405); res.end();
}

// ---------- photo sharing: each photo gets a long random link (that link IS the password) ----------
// PUT/DELETE /photo/<token>   only from this Mac (the booth page)   -> store / remove a photo
// GET  /p/<token>             the little page a phone opens
// GET  /photo/<token>         the JPEG; guessing links is rate-limited per device
const SHARE_DIR = path.join(DATA, "shared");
const SHARE_MS = (+process.env.SHARE_MINUTES || 360) * 60e3;          // links expire (default 6 hours)
const TOKEN_RE = /^[a-z0-9]{20}$/;
const shares = new Map();                                              // token -> { t }
const misses = new Map();                                              // ip -> timestamps of unknown-link requests
fs.mkdirSync(SHARE_DIR, { recursive: true });
const isLocal = a => a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
function dropShare(tok) { shares.delete(tok); for (const ext of [".jpg", ".json"]) fs.rm(path.join(SHARE_DIR, tok + ext), () => {}); }
function loadShares() {
  for (const f of fs.readdirSync(SHARE_DIR)) {
    if (!f.endsWith(".json")) continue;
    const tok = f.slice(0, -5);
    try { const m = JSON.parse(fs.readFileSync(path.join(SHARE_DIR, f), "utf8")); if (TOKEN_RE.test(tok) && Date.now() - m.t < SHARE_MS) shares.set(tok, { t: m.t }); else dropShare(tok); }
    catch { dropShare(tok); }
  }
}
loadShares();
setInterval(() => { for (const [tok, m] of shares) if (Date.now() - m.t > SHARE_MS) dropShare(tok); misses.clear(); }, 60e3);

function readBody(req, max, cb) {
  const chunks = []; let n = 0, dead = false;
  req.on("data", c => { n += c.length; if (n > max) { dead = true; req.destroy(); } else chunks.push(c); });
  req.on("end", () => { if (!dead) cb(Buffer.concat(chunks)); });
}
function handlePhoto(req, res, tok) {
  const deny = (code, msg) => { res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }); res.end(msg); };
  if (req.method === "PUT" || req.method === "DELETE") {
    if (!isLocal(req.socket.remoteAddress)) return deny(403, "booth only");      // nobody else on the Wi-Fi can add or remove photos
    if (req.method === "DELETE") { dropShare(tok); res.writeHead(204); return res.end(); }
    return readBody(req, 12e6, buf => {
      if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return deny(400, "not a jpeg");
      const t = Date.now();
      fs.writeFileSync(path.join(SHARE_DIR, tok + ".jpg"), buf);
      fs.writeFileSync(path.join(SHARE_DIR, tok + ".json"), JSON.stringify({ t }));
      shares.set(tok, { t }); res.writeHead(204); res.end();
    });
  }
  if (req.method === "GET") {
    const ip = req.socket.remoteAddress, m = shares.get(tok);
    const bad = misses.get(ip) || [];
    if (bad.filter(x => Date.now() - x < 60e3).length >= 20) return deny(429, "too many tries, wait a minute");
    if (!m || Date.now() - m.t > SHARE_MS) { bad.push(Date.now()); misses.set(ip, bad); return deny(404, "not found"); }
    return fs.readFile(path.join(SHARE_DIR, tok + ".jpg"), (err, data) => {
      if (err) return deny(404, "not found");
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }); res.end(data);
    });
  }
  deny(405, "method not allowed");
}

// ---------- static files ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".wasm": "application/wasm", ".task": "application/octet-stream", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".md": "text/plain; charset=utf-8" };

function handler(req, res) {
  const url = new URL(req.url, "http://x");
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "sig" && parts.length === 3) return handleSignal(req, res, parts[1], parts[2]);
  if (parts[0] === "photo" && parts.length === 2) { if (TOKEN_RE.test(parts[1])) return handlePhoto(req, res, parts[1]); res.writeHead(404); return res.end("not found"); }
  if (parts[0] === "p" && TOKEN_RE.test(parts[1] || "") && parts.length === 2) { req.url = "/p.html"; return handler(req, res); }
  if (url.pathname === "/info") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ ip: IP, httpsPort: HTTPS_PORT, httpPort: HTTP_PORT }));
  }
  let rel = decodeURIComponent(url.pathname); if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(ROOT, rel));
  const inRoot = file.startsWith(ROOT + path.sep);
  const hidden = path.relative(ROOT, file).split(path.sep).some(p => p.startsWith(".")) || file.startsWith(CERT_DIR) || file.startsWith(SHARE_DIR) || /lan-server\.js$/.test(file);
  if (!inRoot || hidden) { res.writeHead(404); return res.end("not found"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  });
}

function openBrowser(url) {                                             // PB_OPEN=1 (set by the packaged apps) opens the booth by itself
  const cmd = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { require("child_process").spawn(cmd[0], cmd[1], { stdio: "ignore", detached: true }).unref(); } catch {}
}
const httpServer = http.createServer(handler);
httpServer.on("error", e => {
  if (e.code === "EADDRINUSE") {                                          // already running: just show it
    console.log(`Photo Booth is already running at http://localhost:${HTTP_PORT}`);
    if (process.env.PB_OPEN) openBrowser(`http://localhost:${HTTP_PORT}`);
    setTimeout(() => process.exit(0), 300);
  } else { console.error(e); process.exit(1); }
});
httpServer.listen(HTTP_PORT, () => {
  console.log(`Mac   : http://localhost:${HTTP_PORT}`);
  if (process.env.PB_OPEN) openBrowser(`http://localhost:${HTTP_PORT}`);
});
try {
  https.createServer(ensureCert(), handler).listen(HTTPS_PORT, () => {
    console.log(`Phones: https://${IP || "<your-ip>"}:${HTTPS_PORT}   (the browser shows a one-time warning: Advanced → continue)`);
    if (!IP) console.log("! no Wi-Fi/LAN address found — connect the Mac to the network first");
  });
} catch (e) { console.error("HTTPS disabled (could not create a certificate):", e.message); }
