// Converts the original .jfif product photos (one folder up) to .webp in public/products/.
// The photos sit on white/grey studio backgrounds, so the background is cut out locally:
// a flood fill from the image border grows through smooth, light pixels and stops at the
// pack's hard edges. The mask is feathered, the result trimmed and saved with transparency
// so the pack sits directly on the dark stone plinth. Max 800px wide.
import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(here, "..", "..");
const out = path.resolve(here, "..", "public", "products");
fs.mkdirSync(out, { recursive: true });

const map = {
  "Oris double apple.jfif": "oris-double-apple.webp",
  "Oris Strawberry.jfif": "oris-strawberry.webp",
  "rothman mint.jfif": "rothmans-mint.webp",
  "Dunhill single switch mint.jfif": "dunhill-single-switch.webp",
  "dunhill double switch.jfif": "dunhill-double-switch.webp",
};

// White packs on a white backdrop have edges too faint to detect, so their outline is
// measured by hand (pixel corners in the original 447x447 photos).
const MANUAL_OUTLINES = {
  "Oris double apple.jfif": [[104, 14], [120, 7], [358, 21], [356, 125], [345, 419], [120, 435], [107, 431]],
  "Oris Strawberry.jfif": [[97, 22], [108, 19], [344, 37], [343, 417], [110, 429], [97, 425]],
};

const STEP_TOL = Number(process.env.STEP_TOL ?? 3); // max colour change between neighbouring background pixels
const MIN_LUM = 120; // background is light
const MAX_SAT = 40; // and nearly grey

async function cutOut(file, manual) {
  const { data, info } = await sharp(file).rotate().removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const bg = new Uint8Array(n);
  const px = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
  const okBg = (i) => {
    const [r, g, b] = px(i);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum >= MIN_LUM && Math.max(r, g, b) - Math.min(r, g, b) <= MAX_SAT;
  };
  const queue = new Int32Array(n);
  let head = 0, tail = 0;
  const seed = (i) => {
    if (!bg[i] && okBg(i)) {
      bg[i] = 1;
      queue[tail++] = i;
    }
  };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w, y = (i / w) | 0;
    const [r, g, b] = px(i);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (bg[j] || !okBg(j)) continue;
      const [r2, g2, b2] = px(j);
      if (Math.abs(r - r2) + Math.abs(g - g2) + Math.abs(b - b2) > STEP_TOL * 3) continue;
      bg[j] = 1;
      queue[tail++] = j;
    }
  }
  // Packs are convex boxes: keep the largest foreground blob (drops dust and shadow specks),
  // then use its convex hull as the silhouette so pale areas inside the pack stay opaque.
  const label = new Int32Array(n).fill(-1);
  let best = { id: -1, size: 0 };
  for (let i = 0, id = 0; i < n; i++) {
    if (bg[i] || label[i] >= 0) continue;
    let qh = 0, qt = 0, size = 0;
    queue[qt++] = i;
    label[i] = id;
    while (qh < qt) {
      const k = queue[qh++];
      size++;
      const x = k % w, y = (k / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (bg[j] || label[j] >= 0) continue;
        label[j] = id;
        queue[qt++] = j;
      }
    }
    if (size > best.size) best = { id, size };
    id++;
  }
  // Extreme points per row of the main blob -> convex hull (monotone chain).
  const pts = [];
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (label[y * w + x] === best.id) { if (a < 0) a = x; b = x; }
    if (a >= 0) pts.push([a, y], [b, y]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const pt of pts) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), pt) <= 0) lower.pop(); lower.push(pt); }
  for (const pt of [...pts].reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), pt) <= 0) upper.pop(); upper.push(pt); }
  const hull = manual ?? lower.slice(0, -1).concat(upper.slice(0, -1));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="black"/><polygon fill="white" points="${hull.map((q) => q.join(",")).join(" ")}"/></svg>`;
  const mask = await sharp(Buffer.from(svg)).extractChannel(0).raw().toBuffer();
  const soft = await sharp(mask, { raw: { width: w, height: h, channels: 1 } })
    .blur(1.2)
    .linear(1.25, -40) // pull the edge in a touch so no light fringe remains
    .extractChannel(0)
    .raw()
    .toBuffer();
  const rgba = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    rgba[i * 4] = data[i * 3];
    rgba[i * 4 + 1] = data[i * 3 + 1];
    rgba[i * 4 + 2] = data[i * 3 + 2];
    rgba[i * 4 + 3] = soft[i];
  }
  const removed = (100 * bg.reduce((s, v) => s + v, 0)) / n;
  return { img: sharp(rgba, { raw: { width: w, height: h, channels: 4 } }), removed };
}

for (const [from, to] of Object.entries(map)) {
  const { img, removed } = await cutOut(path.join(src, from), MANUAL_OUTLINES[from]);
  const trimmed = await img.png().toBuffer().then((b) => sharp(b).trim({ threshold: 10 }).png().toBuffer());
  const info = await sharp(trimmed)
    .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84, alphaQuality: 90, smartSubsample: true })
    .toFile(path.join(out, to));
  console.log(`${to}  ${info.width}x${info.height}  ${(info.size / 1024).toFixed(1)} KB  background removed ${removed.toFixed(0)}%`);
}
