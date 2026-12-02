// Face fingerprints for the booth. Same models and the same maths as the Together 11 gallery (faces.js there):
// Human (face + mesh) aligns the face, ArcFace MobileFaceNet gives 512 numbers, and two faces are compared with 1 - cosine.
// The models run inside a hidden page (face-frame.html) and are loaded from this laptop, so nothing needs the internet.

export const DESC_LEN = 512;           // numbers per face
export const DESC_B64 = 684;           // the same, as base64

// ---------- talking to the hidden page ----------
let frame = null, msgId = 0, readyP = null;
const waiting = new Map(), progressCbs = new Set();
const prog = { done: 0, total: 28.4e6, text: "", ready: false };

export function onModelProgress(fn) { progressCbs.add(fn); return () => progressCbs.delete(fn); }
function emit() {
  const info = { pct: Math.min(100, Math.floor(prog.done / prog.total * 100)), doneMB: prog.done / 1e6, totalMB: prog.total / 1e6, text: prog.text, ready: prog.ready };
  progressCbs.forEach((f) => { try { f(info); } catch {} });
}
function ensureFrame() {
  if (frame) return frame;
  frame = document.createElement("iframe");
  frame.src = new URL("face-frame.html", document.baseURI).href;
  frame.style.cssText = "position:fixed;width:1px;height:1px;left:-10px;top:-10px;border:0;opacity:0;pointer-events:none";
  frame.setAttribute("aria-hidden", "true");
  document.body.appendChild(frame);
  addEventListener("message", (ev) => {
    if (ev.source !== frame.contentWindow) return;
    const m = ev.data || {};
    if (m.progress) { prog.done = m.progress.done; prog.total = m.progress.total; prog.text = m.progress.text; emit(); return; }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    m.error ? w.rej(new Error(m.error)) : w.res(m);
  });
  return frame;
}
function call(op, payload, transfer) {
  ensureFrame();
  return new Promise((res, rej) => {
    const id = ++msgId;
    waiting.set(id, { res, rej });
    const send = () => frame.contentWindow.postMessage({ id, op, ...payload }, "*", transfer || []);
    if (frame.contentWindow && frame.dataset.loaded) send();
    else frame.addEventListener("load", () => { frame.dataset.loaded = "1"; send(); }, { once: true });
  });
}

// loads the models once (about 28 MB from this laptop, then kept in the browser)
export function loadModels() {
  if (!readyP) {
    readyP = call("init", {}).then(() => { prog.done = prog.total; prog.ready = true; prog.text = "جاهز"; emit(); });
    readyP.catch(() => { readyP = null; });
  }
  emit();
  return readyP;
}
export const modelsReady = () => prog.ready;

// ---------- images ----------
export async function loadBitmap(file) {                    // respects the phone's EXIF rotation
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch {
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await img.decode(); return img; }
    finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
}
const dim = (s) => ({ w: s.naturalWidth || s.videoWidth || s.width, h: s.naturalHeight || s.videoHeight || s.height });
export function toCanvas(src, maxSide) {
  const { w, h } = dim(src), k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

// ---------- fingerprints ----------
// the visitor's selfie: the biggest face -> { d: Int8Array(512), count } or null
export async function selfieEmbedding(src) {
  await loadModels();
  const bmp = await createImageBitmap(toCanvas(src, 720));
  const r = await call("selfie", { bitmap: bmp }, [bmp]);
  return r.emb ? { d: new Int8Array(r.emb), count: r.count } : null;
}
// a booth photo (a canvas/bitmap/image): every face in it -> [{ b: [x, y, w, h] in the source's pixels, d: Int8Array(512) }]
export async function facesIn(src) {
  await loadModels();
  const bmp = await createImageBitmap(toCanvas(src, 1280));
  const k = dim(src).w / bmp.width;                         // back to the source's pixels
  const r = await call("faces", { bitmap: bmp }, [bmp]);
  return r.faces.map((f) => ({ b: f.box.map((v) => Math.round(v * k)), d: new Int8Array(f.emb) }));
}

export function packDesc(a) {                               // Int8Array -> base64
  const u8 = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unpackDesc(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return new Int8Array(u.buffer);
}
// distance = 1 - cosine (smaller = more alike)
export function dist(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return 1 - dot / (Math.sqrt(na * nb) || 1);
}
// rough percentage (not a real probability): similarity 0.15 = 0%, 0.55 = 100% (same person is usually 0.40-0.48, other people below 0.25)
export const pctFromDist = (d) => Math.max(0, Math.min(99, Math.round(((1 - d) - 0.15) / 0.40 * 100)));
export const distFromPct = (p) => 1 - (0.15 + (p / 100) * 0.40);
