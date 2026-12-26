#!/usr/bin/env node
// Tiny local server for the photo booth (no dependencies, Node 14+):
//   * serves the booth on http://localhost:8765 (for the Mac)
//   * serves the same files on https://<your-LAN-IP>:8443 (phones need https to use their camera)
//   * relays WebRTC signaling so a phone can send its camera to the booth over the Wi-Fi
// Run:  node lan-server.js
const http = require("http"), https = require("https"), fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");

const ROOT = __dirname;
const HTTP_PORT = +process.env.PORT || 8765, HTTPS_PORT = +process.env.HTTPS_PORT || 8443;
const DATA = process.env.PB_DATA || ROOT;                         // where the certificate and shared photos live (the packaged apps use a user folder)
fs.mkdirSync(DATA, { recursive: true });
const CERT_DIR = path.join(DATA, "cert");

// The address phones use: real Wi-Fi/Ethernet first; virtual adapters (VirtualBox, VMware, Hyper-V/WSL, VPNs) and self-assigned addresses only if nothing else exists.
const VIRTUAL_NAME = /vethernet|virtual|vmware|vmnet|vbox|wsl|hyper-v|docker|tailscale|zerotier|hamachi|wireguard|openvpn|vpn|\btap\b|\btun\b|^utun|^bridge|^br-|bluetooth/i;
const VIRTUAL_MAC = /^(0a:00:27|08:00:27|00:50:56|00:0c:29|00:05:69|00:15:5d)/i;
function lanAddresses() {      // -> [{ name, address, rank }], best first; rank 3 = virtual or self-assigned
  const found = []; let nets = {}; try { nets = os.networkInterfaces(); } catch {}      // the system can refuse for a moment while the network changes
  for (const name of Object.keys(nets)) for (const n of nets[name] || []) {
    if (n.family !== "IPv4" || n.internal) continue;
    const bad = VIRTUAL_NAME.test(name) || VIRTUAL_MAC.test(n.mac || "") || n.address.startsWith("169.254.");
    found.push({ name, address: n.address, rank: bad ? 3 : /^en0$|wi-?fi|wlan|wireless/i.test(name) ? 0 : 1 });
  }
  found.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  return found;
}
let IP = lanAddresses()[0]?.address || null, httpsServer = null, nextIp = null;
// The laptop moved to another network: use the new address without a restart (the page asks /info and redraws its QR codes).
// By itself (every 4 s) it moves only when the address in use is gone and the new one was seen twice; force = the button in the phone window: take the best address now.
function checkNetwork(force) {
  const all = lanAddresses(), best = all[0];
  if (!best || best.address === IP) { nextIp = null; return; }                      // offline: keep the last address until there is a new one
  if (IP && best.address.startsWith("169.254.")) return;                           // Wi-Fi is still connecting
  if (!force) {
    const now = all.find(a => a.address === IP);
    if (now && (now.rank < 3 || best.rank === 3)) { nextIp = null; return; }
    if (IP && best.rank === 3) return;                                            // only a virtual adapter is left: wait for the real one
    if (nextIp !== best.address) { nextIp = best.address; return; }
  }
  IP = best.address; nextIp = null;
  try { httpsServer?.setSecureContext(ensureCert()); } catch (e) { console.error("Could not renew the certificate:", e.message); }
  console.log(`Network changed. Phones: https://${IP}:${HTTPS_PORT}`);
}
setInterval(checkNetwork, 4000, false);

// ---------- self-signed certificate (phones will show a one-time warning) ----------
// Written with Node alone (no openssl program: Windows does not have one).
function makeCert(ip) {
  const der = (tag, ...parts) => {
    const body = Buffer.concat(parts), n = body.length;
    const len = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 255];
    return Buffer.concat([Buffer.from([tag, ...len]), body]);
  };
  const seq = (...p) => der(0x30, ...p), oid = hex => der(0x06, Buffer.from(hex, "hex"));
  const time = ms => der(0x17, Buffer.from(new Date(ms).toISOString().replace(/[-:T]|\.\d+/g, "").slice(2)));   // YYMMDDHHMMSSZ
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const algorithm = seq(oid("2a864886f70d01010b"), der(0x05));                    // sha256WithRSAEncryption
  const name = seq(der(0x31, seq(oid("550403"), der(0x0c, Buffer.from("photo-booth")))));
  const serial = crypto.randomBytes(16); serial[0] = (serial[0] & 0x7f) | 0x40;   // positive, no leading zero
  const ips = ["127.0.0.1", ...(ip ? [ip] : [])].map(a => der(0x87, Buffer.from(a.split(".").map(Number))));
  const altNames = seq(oid("551d11"), der(0x04, seq(der(0x82, Buffer.from("localhost")), ...ips)));
  const usage = seq(oid("551d25"), der(0x04, seq(oid("2b06010505070301"))));      // serverAuth
  const day = 864e5, now = Date.now();
  const tbs = seq(der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), algorithm, name, seq(time(now - day), time(now + 824 * day)), name,
    publicKey.export({ type: "spki", format: "der" }), der(0xa3, seq(altNames, usage)));
  const cert = seq(tbs, algorithm, der(0x03, Buffer.from([0]), crypto.sign("sha256", tbs, privateKey)));
  return { key: privateKey.export({ type: "pkcs8", format: "pem" }), cert: `-----BEGIN CERTIFICATE-----\n${cert.toString("base64").match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n` };
}
function ensureCert() {
  fs.mkdirSync(CERT_DIR, { recursive: true });
  const key = path.join(CERT_DIR, "key.pem"), cert = path.join(CERT_DIR, "cert.pem"), ipFile = path.join(CERT_DIR, "ip.txt");
  const same = fs.existsSync(key) && fs.existsSync(cert) && fs.existsSync(ipFile) && fs.readFileSync(ipFile, "utf8") === String(IP);
  if (!same) {
    const made = makeCert(IP);
    fs.writeFileSync(key, made.key, { mode: 0o600 }); fs.writeFileSync(cert, made.cert);
    fs.writeFileSync(ipFile, String(IP));
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

const certFp = () => { try { return new crypto.X509Certificate(fs.readFileSync(path.join(CERT_DIR, "cert.pem"))).fingerprint256.replace(/:/g, "").toLowerCase(); } catch { return ""; } };      // the camera app trusts exactly this certificate

// ---------- WebRTC signaling over Server-Sent Events ----------
// GET  /sig/<room>/<role>  -> event stream of messages meant for <role>   (role = booth | phone | phone2 | phone3)
// POST /sig/<room>/<role>  -> body is one JSON message. From the booth it goes to the phone named in "to" (default "phone"); from a phone it goes to the booth, stamped with "from".
const rooms = new Map();
const ROLES = ["booth", "phone", "phone2", "phone3"], PHONES = ["phone", "phone2", "phone3"];
function getRoom(id) {
  let r = rooms.get(id); if (!r) { r = { booth: null, phone: null, phone2: null, phone3: null, q: { booth: [], phone: [], phone2: [], phone3: [] }, t: Date.now() }; rooms.set(id, r); }
  r.t = Date.now(); return r;
}
const queueOf = (r, role) => r.q[role];
function deliver(r, role, msg) {
  const peer = r[role], line = `data: ${JSON.stringify(msg)}\n\n`;
  if (peer) peer.res.write(line);
  else if (!String(msg.type).startsWith("peer-")) { const q = queueOf(r, role); q.push(msg); if (q.length > 100) q.shift(); }   // presence notices are not worth queuing
}
setInterval(() => { for (const [id, r] of rooms) if (Date.now() - r.t > 2 * 3600e3 && ROLES.every(x => !r[x])) rooms.delete(id); }, 600e3);

function handleSignal(req, res, room, role) {
  if (!/^[a-z0-9]{4,40}$/.test(room) || !ROLES.includes(role)) { res.writeHead(400); return res.end("bad room"); }
  const r = getRoom(room);
  if (req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.write(": ok\n\n");
    r[role]?.res.end();                                           // a newer page replaces the older one
    const me = { res }; r[role] = me;
    const q = queueOf(r, role); while (q.length) res.write(`data: ${JSON.stringify(q.shift())}\n\n`);
    if (role === "booth") PHONES.forEach(x => r[x] && deliver(r, x, { type: "peer-joined", role }));   // tell the other side someone is here
    else deliver(r, "booth", { type: "peer-joined", role });
    req.socket.setKeepAlive(true, 5000); req.socket.setNoDelay(true);
    const ping = setInterval(() => res.write(": ping\n\n"), 8000);
    req.on("close", () => { clearInterval(ping); if (r[role] === me) { r[role] = null; if (role === "booth") PHONES.forEach(x => r[x] && deliver(r, x, { type: "peer-left", role })); else deliver(r, "booth", { type: "peer-left", role }); } });
    return;
  }
  if (req.method === "POST") {
    let body = ""; req.on("data", c => { body += c; if (body.length > 200e3) req.destroy(); });
    req.on("end", () => {
      try {
        const m = JSON.parse(body);
        if (role === "booth") deliver(r, PHONES.includes(m.to) ? m.to : "phone", m);
        else { m.from = role; deliver(r, "booth", m); }
        res.writeHead(204); res.end();
      }
      catch { res.writeHead(400); res.end("bad json"); }
    });
    return;
  }
  res.writeHead(405); res.end();
}

// ---------- photos taken with the phone's own camera app (portrait mode etc.) ----------
// POST /snap/<room>        a JPEG from the phone page -> kept in memory for a minute, the booth gets told {type:"snap", id}
// GET  /snap/<room>/<id>   the booth picks it up (and it is deleted)
const snaps = new Map();                                              // id -> { room, buf, t }
setInterval(() => { for (const [id, v] of snaps) if (Date.now() - v.t > 120e3) snaps.delete(id); }, 30e3);
function handleSnap(req, res, room, id) {
  if (!/^[a-z0-9]{4,40}$/.test(room)) return deny(res, 400, "bad room");
  if (req.method === "POST" && !id) {
    const appId = String(req.headers["x-app-photo"] || "");               // from the Android camera app: the photo's own id, so sending it twice cannot make two cards
    if (appId && !APP_ID.test(appId)) return deny(res, 400, "bad id");
    const old = String(req.headers["x-app-old"] || ""), better = appId && APP_ID.test(old) ? { old } : {};      // the camera finished processing a shot that was already sent: this one takes its place
    if (appId && appRoom(room).got.has(appId)) { req.resume(); return json(res, { delivered: true, got: true }); }
    if (snaps.size >= 30) return deny(res, 429, "busy");
    return readBody(req, 25e6, buf => {
      if (!isJpeg(buf)) return deny(res, 400, "not a jpeg");
      const sid = crypto.randomBytes(8).toString("hex");
      snaps.set(sid, { room, buf, t: Date.now() });
      const r = getRoom(room);
      const slot = String(req.headers["x-slot"] || ""); deliver(r, "booth", { type: "snap", id: sid, ...(appId ? { app: appId, ...better } : {}), ...(slot === "2" || slot === "3" ? { from: "phone" + slot } : {}) });
      json(res, { delivered: !!r.booth });
    });
  }
  if (req.method === "GET" && /^[a-f0-9]{16}$/.test(id || "")) {
    const v = snaps.get(id);
    if (!v || v.room !== room) return deny(res, 404, "gone");
    snaps.delete(id);
    res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }); return res.end(v.buf);
  }
  deny(res, 405, "no");
}

// ---------- the Android camera app: it watches the phone's own camera and sends every new photo with POST /snap ----------
// POST /app/<room>/poll    from the app every few seconds: { dev, session, name, state, queue, sent, ask:[photo ids] } -> { booth, camera, ended, got:[ids the booth has], kept:[of those, the ones safely stored] }
// POST /app/<room>/booth   from the booth page (this laptop only): { camera, got:"photo id", kept:true, end:true }
const APP_ID = /^[A-Za-z0-9_-]{4,60}$/, apps = new Map();
function appRoom(room) {
  let a = apps.get(room); if (!a) { a = { camera: false, got: new Map(), kept: new Set(), ended: new Set(), devs: new Map() }; apps.set(room, a); }
  return a;
}
const tellApps = (room, a) => { const r = rooms.get(room); if (r?.booth) deliver(r, "booth", { type: "apps", list: [...a.devs.values()].map(({ name, state, queue, sent }) => ({ name, state, queue, sent })) }); };
setInterval(() => {
  const now = Date.now();
  for (const [room, a] of apps) {
    let gone = false; for (const [k, v] of a.devs) if (now - v.t > 25e3) { a.devs.delete(k); gone = true; }
    for (const [k, t] of a.got) if (now - t > 24 * 3600e3) { a.got.delete(k); a.kept.delete(k); }
    if (gone) tellApps(room, a);
  }
}, 5e3);
function handleApp(req, res, room, what) {
  if (req.method !== "POST" || !/^[a-z0-9]{4,40}$/.test(room)) return deny(res, 405, "no");
  if (what === "booth" && !isLocal(req.socket.remoteAddress)) return deny(res, 403, "booth only");
  readBody(req, 20e3, buf => {
    let b; try { b = JSON.parse(buf.toString()); } catch { return deny(res, 400, "bad json"); }
    const a = appRoom(room);
    if (what === "booth") {
      if (typeof b.camera === "boolean") a.camera = b.camera;
      if (APP_ID.test(b.got || "")) { a.got.set(b.got, Date.now()); if (b.kept === true) a.kept.add(b.got); }
      if (b.end) for (const v of a.devs.values()) a.ended.add(v.session);
      if (b.hello) tellApps(room, a);
      return json(res, { apps: a.devs.size });
    }
    const session = String(b.session || ""), dev = String(b.dev || ""); if (!APP_ID.test(session) || !APP_ID.test(dev)) return deny(res, 400, "bad session");
    if (a.devs.size >= 20 && !a.devs.has(dev)) return deny(res, 429, "busy");
    const old = a.devs.get(dev), me = { session, name: String(b.name || "Android").slice(0, 40), state: ["on", "paused", "bye"].includes(b.state) ? b.state : "on", queue: Math.max(0, b.queue | 0), sent: Math.max(0, b.sent | 0), t: Date.now() };
    if (me.state === "bye") a.devs.delete(dev); else a.devs.set(dev, me);
    const rep = String(b.report || "").replace(/[^\w .=()+-]/g, "").slice(0, 200), gap = +(/gap=(\d+)/.exec(rep) || [])[1] || 0;
    if (rep && (!old || old.state !== me.state || old.sent !== me.sent || gap >= 10)) console.log(`${new Date().toLocaleTimeString("en-GB")} camera app: ${me.state} sent=${me.sent} queue=${me.queue} ${rep}`);      // to see from here when a phone holds the app back
    if (!old || ["state", "queue", "sent"].some(k => old[k] !== me[k])) tellApps(room, a);
    json(res, { booth: !!rooms.get(room)?.booth, camera: a.camera, ended: a.ended.has(session), got: (Array.isArray(b.ask) ? b.ask : []).slice(0, 200).filter(id => a.got.has(id)), kept: (Array.isArray(b.ask) ? b.ask : []).slice(0, 200).filter(id => a.kept.has(id)) });
  });
}

// ---------- photo sharing: each photo gets a long random link (that link IS the password) ----------
// PUT/DELETE /photo/<token>[/thumb|/faces]   only from this Mac (the booth page)   -> store / remove a photo, its thumbnail, its face fingerprints
// GET  /p/<token>                            the little page a phone opens
// GET/PUT /api/promo                        the photos shown on the find page (PUT: booth only)
// GET  /photo/<token>[/thumb]                the JPEG; guessing links is rate-limited per device
// POST /api/find                             {d: selfie fingerprint} -> the photos that show that face (the selfie itself never reaches the server)
const SHARE_DIR = path.join(DATA, "shared");
const SHARE_MS = (+process.env.SHARE_MINUTES || 360) * 60e3;          // links expire (default 6 hours)
const TOKEN_RE = /^[a-z0-9]{20}$/;
const DESC_LEN = 512;                                                  // numbers per face fingerprint (ArcFace MobileFaceNet)
const shares = new Map();                                              // token -> { t, faces: [{ b: [x,y,w,h] (0..1000), d: Int8Array(512) }] }
const misses = new Map(), finds = new Map();                           // ip -> timestamps (unknown links / face searches)
fs.mkdirSync(SHARE_DIR, { recursive: true });
const isLocal = a => a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
const fileOf = (tok, ext) => path.join(SHARE_DIR, tok + ext);
function dropShare(tok) { shares.delete(tok); for (const ext of [".jpg", ".json", ".thumb.jpg", ".faces.dat"]) fs.rm(fileOf(tok, ext), () => {}); }
function parseFaces(arr) {                                             // validate what the booth sends
  const out = [];
  for (const f of Array.isArray(arr) ? arr.slice(0, 12) : []) {
    const raw = Buffer.from(String(f.d || ""), "base64");
    if (raw.length !== DESC_LEN || !Array.isArray(f.b) || f.b.length !== 4) continue;
    out.push({ b: f.b.map(v => Math.max(0, Math.min(1000, Math.round(+v) || 0))), d: new Int8Array(raw.buffer, raw.byteOffset, DESC_LEN) });
  }
  return out;
}
function loadShares() {
  for (const f of fs.readdirSync(SHARE_DIR)) {
    if (!f.endsWith(".json")) continue;
    const tok = f.slice(0, -5);
    try {
      const m = JSON.parse(fs.readFileSync(fileOf(tok, ".json"), "utf8"));
      if (!TOKEN_RE.test(tok) || Date.now() - m.t >= SHARE_MS) { dropShare(tok); continue; }
      let faces = []; try { faces = parseFaces(JSON.parse(fs.readFileSync(fileOf(tok, ".faces.dat"), "utf8"))); } catch {}
      shares.set(tok, { t: m.t, faces });
    } catch { dropShare(tok); }
  }
}
loadShares();
setInterval(() => { for (const [tok, m] of shares) if (Date.now() - m.t > SHARE_MS) dropShare(tok); misses.clear(); finds.clear(); }, 60e3);

function readBody(req, max, cb) {
  const chunks = []; let n = 0, dead = false;
  req.on("data", c => { n += c.length; if (n > max) { dead = true; req.destroy(); } else chunks.push(c); });
  req.on("end", () => { if (!dead) cb(Buffer.concat(chunks)); });
}
const isJpeg = b => b.length > 4 && b[0] === 0xff && b[1] === 0xd8;
const deny = (res, code, msg) => { res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }); res.end(msg); };
const json = (res, obj) => { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(obj)); };

function handlePhoto(req, res, tok, sub) {
  if (req.method === "PUT" || req.method === "DELETE") {
    if (!isLocal(req.socket.remoteAddress)) return deny(res, 403, "booth only");   // nobody else on the Wi-Fi can add or remove anything
    if (req.method === "DELETE") { dropShare(tok); res.writeHead(204); return res.end(); }
    if (!sub) return readBody(req, 12e6, buf => {
      if (!isJpeg(buf)) return deny(res, 400, "not a jpeg");
      const t = Date.now();
      fs.writeFileSync(fileOf(tok, ".jpg"), buf);
      fs.writeFileSync(fileOf(tok, ".json"), JSON.stringify({ t }));
      shares.set(tok, { t, faces: shares.get(tok)?.faces || [] }); res.writeHead(204); res.end();
    });
    const m = shares.get(tok); if (!m) return deny(res, 404, "upload the photo first");
    if (sub === "thumb") return readBody(req, 2e6, buf => {
      if (!isJpeg(buf)) return deny(res, 400, "not a jpeg");
      fs.writeFileSync(fileOf(tok, ".thumb.jpg"), buf); res.writeHead(204); res.end();
    });
    if (sub === "faces") return readBody(req, 200e3, buf => {
      let arr; try { arr = JSON.parse(buf.toString()).faces; } catch { return deny(res, 400, "bad json"); }
      m.faces = parseFaces(arr);
      fs.writeFileSync(fileOf(tok, ".faces.dat"), JSON.stringify(m.faces.map(f => ({ b: f.b, d: Buffer.from(f.d.buffer, f.d.byteOffset, DESC_LEN).toString("base64") }))));
      m.indexed = true; res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ faces: m.faces.length }));
    });
    return deny(res, 404, "not found");
  }
  if (req.method === "GET") {
    const ip = req.socket.remoteAddress, m = shares.get(tok);
    const bad = misses.get(ip) || [];
    if (bad.filter(x => Date.now() - x < 60e3).length >= 20) return deny(res, 429, "too many tries, wait a minute");
    if (!m || Date.now() - m.t > SHARE_MS) { bad.push(Date.now()); misses.set(ip, bad); return deny(res, 404, "not found"); }
    const read = ext => fs.readFile(fileOf(tok, ext), (err, data) => {
      if (err) return deny(res, 404, "not found");
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" }); res.end(data);
    });
    if (sub === "thumb") return fs.existsSync(fileOf(tok, ".thumb.jpg")) ? read(".thumb.jpg") : read(".jpg");
    if (!sub) return read(".jpg");
    return deny(res, 404, "not found");
  }
  deny(res, 405, "method not allowed");
}

// face search: the phone turns the selfie into a 512-number fingerprint ON THE PHONE and only sends that. Same maths as the gallery (1 - cosine).
const distOf = (a, b) => { let dot = 0, na = 0, nb = 0; for (let i = 0; i < DESC_LEN; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; } return 1 - dot / (Math.sqrt(na * nb) || 1); };
const pctFromDist = d => Math.max(0, Math.min(99, Math.round(((1 - d) - 0.15) / 0.40 * 100)));
function handleFind(req, res) {
  if (req.method !== "POST") return deny(res, 405, "POST only");
  const ip = req.socket.remoteAddress, q = (finds.get(ip) || []).filter(x => Date.now() - x < 60e3);
  if (q.length >= 15) return deny(res, 429, "too many searches, wait a minute");
  q.push(Date.now()); finds.set(ip, q);
  readBody(req, 4e3, buf => {
    let body; try { body = JSON.parse(buf.toString()); } catch { return deny(res, 400, "bad json"); }
    const raw = Buffer.from(String(body.d || ""), "base64");
    if (raw.length !== DESC_LEN) return deny(res, 400, "bad fingerprint");
    const me = new Int8Array(raw.buffer, raw.byteOffset, DESC_LEN), min = Math.max(30, Math.min(90, +body.min || 50));
    const out = []; let photos = 0, faces = 0;
    for (const [tok, m] of shares) {
      if (Date.now() - m.t > SHARE_MS) continue;
      photos++; faces += m.faces.length;
      let best = null;
      for (const f of m.faces) { const d = distOf(me, f.d); if (!best || d < best.d) best = { d, b: f.b }; }
      if (best && pctFromDist(best.d) >= min) out.push({ id: tok, pct: pctFromDist(best.d), b: best.b });
    }
    out.sort((a, b) => b.pct - a.pct);
    json(res, { photos, faces, matches: out.slice(0, 60) });
  });
}
// ---- "promo": photos the booth picked to show on the find page (beside the logos, with an entrance animation) ----
const PROMO_FILE = path.join(DATA, "promo.json"), PROMO_STYLES = ["beside", "strip", "stack", "pop"];
let promo = { ids: [], style: "beside" };
try { const p = JSON.parse(fs.readFileSync(PROMO_FILE, "utf8")); if (Array.isArray(p.ids)) promo = { ids: p.ids.filter(t => TOKEN_RE.test(t)).slice(0, 40), style: PROMO_STYLES.includes(p.style) ? p.style : "beside" }; } catch {}
function handlePromo(req, res) {
  if (req.method === "GET") {                                          // public: only the photos that still exist
    return json(res, { style: promo.style, items: promo.ids.filter(t => { const m = shares.get(t); return m && Date.now() - m.t <= SHARE_MS; }) });
  }
  if (req.method !== "PUT") return deny(res, 405, "GET or PUT");
  if (!isLocal(req.socket.remoteAddress)) return deny(res, 403, "booth only");
  readBody(req, 8e3, buf => {
    let b; try { b = JSON.parse(buf.toString()); } catch { return deny(res, 400, "bad json"); }
    promo = { ids: [...new Set((Array.isArray(b.ids) ? b.ids : []).filter(t => TOKEN_RE.test(t)))].slice(0, 40), style: PROMO_STYLES.includes(b.style) ? b.style : promo.style };
    try { fs.writeFileSync(PROMO_FILE, JSON.stringify(promo)); } catch {}
    json(res, { ok: true, count: promo.ids.length, style: promo.style });
  });
}
function handleStats(req, res) {                                       // booth only: how many photos are searchable
  if (!isLocal(req.socket.remoteAddress)) return deny(res, 403, "booth only");
  let photos = 0, indexed = 0, faces = 0; const tokens = [];
  for (const [tok, m] of shares) { photos++; if (m.indexed || m.faces.length) { indexed++; faces += m.faces.length; tokens.push(tok); } }
  json(res, { photos, indexed, faces, tokens });
}

// ---------- static files ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json",
  ".png": "image/png", ".wasm": "application/wasm", ".task": "text/plain", ".onnx": "text/plain", ".weights": "text/plain", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".apk": "application/vnd.android.package-archive", ".md": "text/plain; charset=utf-8" };

function handler(req, res) {                                          // a broken link from anyone on the Wi-Fi must not stop the booth
  try { route(req, res); } catch (e) { console.warn("bad request:", e.message); if (!res.headersSent) res.writeHead(400, { "Content-Type": "text/plain" }); res.end("bad request"); }
}
function route(req, res) {
  const url = new URL(req.url, "http://x");
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "snap" && (parts.length === 2 || parts.length === 3)) return handleSnap(req, res, parts[1], parts[2]);
  if (parts[0] === "app" && parts.length === 3 && (parts[2] === "poll" || parts[2] === "booth")) return handleApp(req, res, parts[1], parts[2]);
  if (parts[0] === "sig" && parts.length === 3) return handleSignal(req, res, parts[1], parts[2]);
  if (parts[0] === "photo" && (parts.length === 2 || parts.length === 3)) {
    if (TOKEN_RE.test(parts[1]) && (parts.length === 2 || parts[2] === "thumb" || parts[2] === "faces")) return handlePhoto(req, res, parts[1], parts[2]);
    res.writeHead(404); return res.end("not found");
  }
  if (url.pathname === "/api/find") return handleFind(req, res);
  if (url.pathname === "/api/stats") return handleStats(req, res);
  if (url.pathname === "/api/promo") return handlePromo(req, res);
  if (url.pathname === "/api/music") return fs.readFile(path.join(ROOT, "christmas-music.mp3"), (err, data) => {   // the video's song as plain text: download managers (IDM on Windows) take over .mp3 requests and the page gets nothing
    res.writeHead(err ? 404 : 200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" }); res.end(err ? "not found" : data.toString("base64"));
  });
  if (parts[0] === "p" && TOKEN_RE.test(parts[1] || "") && parts.length === 2) { req.url = "/p.html"; return handler(req, res); }
  if (url.pathname === "/info") {
    if (url.searchParams.has("refresh")) checkNetwork(true);
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    return res.end(JSON.stringify({ ip: IP, online: lanAddresses().some(a => !a.address.startsWith("169.254.")), httpsPort: HTTPS_PORT, httpPort: HTTP_PORT, certFp: certFp(), app: fs.existsSync(path.join(ROOT, "app", "booth-camera.apk")) }));
  }
  let rel = decodeURIComponent(url.pathname); if (rel.endsWith("/")) rel += "index.html";
  const file = path.normalize(path.join(ROOT, rel));
  const inRoot = file.startsWith(ROOT + path.sep);
  const hidden = path.relative(ROOT, file).split(path.sep).some(p => p.startsWith(".")) || file.startsWith(CERT_DIR) || file.startsWith(SHARE_DIR) || /lan-server\.js$/.test(file);
  if (!inRoot || hidden) { res.writeHead(404); return res.end("not found"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": rel.startsWith("/vendor/") ? "public, max-age=604800" : "no-cache" });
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
  httpsServer = https.createServer(ensureCert(), handler);
  httpsServer.on("error", e => console.error(`Phones cannot connect: port ${HTTPS_PORT} is not available (${e.code}). Close the program that uses it and start again.`));
  httpsServer.listen(HTTPS_PORT, () => {
    console.log(`Phones: https://${IP || "<your-ip>"}:${HTTPS_PORT}   (the browser shows a one-time warning: Advanced → continue)`);
    if (!IP) console.log("! no Wi-Fi/LAN address found — connect the Mac to the network first");
  });
} catch (e) { console.error("HTTPS disabled (could not create a certificate):", e.message); }
