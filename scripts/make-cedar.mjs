// Generates the charred cedar (shou sugi ban) texture used only behind the admin page.
// Vertical burnt planks: stretched turbulence for wood grain, a cellular "alligator" char
// pattern, dark plank seams, and a few glowing ember flecks. No stock images.
// Output: public/textures/charred-cedar.webp (1920x1080) and charred-cedar-mobile.webp (900 wide)
import sharp from "sharp";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "..", "public", "textures");
fs.mkdirSync(out, { recursive: true });

const W = 1920, H = 1080, N = W * H;
const seed = Number(process.argv[2] ?? 4);

async function noise(freq, oct, s) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
   <filter id="f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${oct}" seed="${s}"/>
    <feColorMatrix type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1"/>
   </filter><rect width="100%" height="100%" filter="url(#f)"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  const f = new Float32Array(N);
  for (let i = 0, j = 0; j < N; i += info.channels, j++) f[j] = data[i] / 255;
  return f;
}

const t0 = Date.now();
const [grain, crackA, crackB, blot, emberN] = await Promise.all([
  noise("0.0016 0.06", 4, seed), // long vertical grain
  noise("0.02 0.012", 3, seed + 1), // alligator char cells
  noise("0.012 0.02", 3, seed + 2),
  noise("0.004", 3, seed + 3), // large burnt patches
  noise("0.006", 2, seed + 4), // where embers glow
]);

const planks = 6;
const plankW = W / planks;
const buf = Buffer.alloc(N * 3);
for (let i = 0; i < N; i++) {
  const x = i % W, y = (i / W) | 0;
  const px = x % plankW;
  const plankIdx = Math.floor(x / plankW);
  const seamDist = Math.min(px, plankW - px);
  const seam = seamDist < 3 ? 0.15 : seamDist < 10 ? 0.15 + ((seamDist - 3) / 7) * 0.85 : 1;

  // grain bands
  const g = 0.5 + 0.5 * Math.sin((grain[i] * 40 + plankIdx * 1.7) * Math.PI);
  // alligator cracks: thin bands around noise mid-value in two directions
  const ca = Math.max(0, 1 - Math.abs(crackA[i] - 0.5) / 0.012);
  const cb = Math.max(0, 1 - Math.abs(crackB[i] - 0.5) / 0.01);
  const crack = Math.min(1, ca + cb);

  let v = 0.03 + g * g * 0.07 + (blot[i] - 0.5) * 0.06;
  v *= 1 - crack * 0.75;
  v *= seam;
  v = Math.max(0.008, v);

  // burnt wood is very slightly warm
  let r = v * 1.08, gg = v * 0.95, b = v * 0.85;

  // ember flecks: rare hot spots along cracks
  const hot = Math.max(0, emberN[i] - 0.68) / 0.32;
  if (hot > 0) {
    const e = hot * (0.25 + crack * 0.9);
    r += e * 1.0;
    gg += e * 0.32;
    b += e * 0.05;
  }
  buf[i * 3] = Math.min(255, r * 255);
  buf[i * 3 + 1] = Math.min(255, gg * 255);
  buf[i * 3 + 2] = Math.min(255, b * 255);
}

const raw = { raw: { width: W, height: H, channels: 3 } };
const png = await sharp(buf, raw).png().toBuffer();
await sharp(png).webp({ quality: 78, smartSubsample: true }).toFile(path.join(out, "charred-cedar.webp"));
await sharp(png).resize({ width: 900 }).webp({ quality: 76, smartSubsample: true }).toFile(path.join(out, "charred-cedar-mobile.webp"));
if (process.argv.includes("--preview")) await sharp(png).resize({ width: 1200 }).png().toFile(process.argv[process.argv.indexOf("--preview") + 1]);
console.log(`charred cedar done in ${Date.now() - t0} ms`);
