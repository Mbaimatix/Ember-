// Crops the five fruit pictures out of the group-project sheet (one folder up) and saves each
// one, background cut out, over the matching product photo in public/products/.
// Only the pictures are taken: the sheet's text labels and numbers are left out of every crop.
// Usage: node scripts/convert-fruit.mjs [outputDir]   (default: public/products)
import sharp from "sharp";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const sheet = path.resolve(here, "..", "..", "image_2895ddd3.jpg");
const out = path.resolve(process.argv[2] ?? path.join(here, "..", "public", "products"));
fs.mkdirSync(out, { recursive: true });

// Box on the 864x1152 sheet -> product it stands for (the sheet's numbering).
const CROPS = [
  { file: "dunhill-double-switch.webp", box: [30, 300, 290, 540] }, // 1. grapes & blueberries
  { file: "dunhill-single-switch.webp", box: [305, 290, 560, 535] }, // 2. dragon fruit, passion fruit & mint
  { file: "oris-double-apple.webp", box: [575, 300, 830, 535] }, // 3. red & green apples
  { file: "oris-strawberry.webp", box: [120, 725, 415, 932] }, // 4. strawberries
  { file: "rothmans-mint.webp", box: [440, 740, 730, 932] }, // 5. blueberries
];

const STEP_TOL = 12; // max colour change between neighbouring background pixels
const MIN_LUM = 150; // the sheet's background and soft shadows are light...
const MAX_SAT = 28; // ...and nearly grey

async function cutOut([x0, y0, x1, y1]) {
  const { data, info } = await sharp(sheet)
    .extract({ left: x0, top: y0, width: x1 - x0, height: y1 - y0 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = info;
  const n = w * h;
  const lum = (i) => (data[i * 3] * 299 + data[i * 3 + 1] * 587 + data[i * 3 + 2] * 114) / 1000;
  const sat = (i) => Math.max(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) - Math.min(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
  const light = (i) => lum(i) >= MIN_LUM && sat(i) <= MAX_SAT;

  // Flood fill from the border through light, smooth pixels: that is the background.
  const bg = new Uint8Array(n);
  const stack = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) stack.push(y * w + x);
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) stack.push(y * w + x);
  for (const i of stack) if (light(i)) bg[i] = 1;
  const seeds = stack.filter((i) => bg[i]);
  while (seeds.length) {
    const i = seeds.pop();
    const x = i % w, y = (i / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (bg[j] || !light(j)) continue;
      const step = Math.abs(lum(i) - lum(j));
      if (step > STEP_TOL) continue;
      bg[j] = 1;
      seeds.push(j);
    }
  }

  // Alpha: background transparent, slightly feathered edge.
  const alpha = Buffer.alloc(n);
  for (let i = 0; i < n; i++) alpha[i] = bg[i] ? 0 : 255;
  const soft = await sharp(alpha, { raw: { width: w, height: h, channels: 1 } }).blur(0.8).extractChannel(0).raw().toBuffer();
  const rgba = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    rgba[i * 4] = data[i * 3];
    rgba[i * 4 + 1] = data[i * 3 + 1];
    rgba[i * 4 + 2] = data[i * 3 + 2];
    rgba[i * 4 + 3] = bg[i] ? Math.min(soft[i], 0) : soft[i];
  }
  return sharp(rgba, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
}

for (const { file, box } of CROPS) {
  const png = await cutOut(box);
  const trimmed = await sharp(png).trim({ threshold: 1 }).toBuffer();
  await sharp(trimmed)
    .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88, alphaQuality: 95, smartSubsample: true })
    .toFile(path.join(out, file));
  const m = await sharp(path.join(out, file)).metadata();
  console.log(`  ${file.padEnd(28)} ${m.width}x${m.height}`);
}
