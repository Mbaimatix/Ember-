// Generates the obsidian rock + lava crack texture in code (no stock images).
//   1. Rock: SVG feTurbulence (fractal noise, 0.012, 5 octaves) lit with feDiffuse/feSpecularLighting.
//   2. Cracks: a second turbulence pass, thresholded in JS into thin crack lines (a narrow band
//      around the noise mid-value), plus a finer secondary network.
//   3. Lava: cracks coloured #ffb45c -> #ff5a1f -> #b3200e and blurred at three radii for glow.
// Output (public/textures/):
//   obsidian-lava.webp / obsidian-lava-mobile.webp   full texture, 1920 and 900 wide
//   lava-glow.webp / lava-glow-mobile.webp           glow only, on black (CSS blends it with "screen")
// Usage: node scripts/make-texture.mjs [seed] [--preview path.png]
import sharp from "sharp";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "..", "public", "textures");
fs.mkdirSync(out, { recursive: true });

const args = process.argv.slice(2);
const seed = Number(args.find((a) => /^\d+$/.test(a)) ?? 11);
const previewIdx = args.indexOf("--preview");
const preview = previewIdx >= 0 ? args[previewIdx + 1] : null;

export const W = 1920;
export const H = 1080;
const N = W * H;

// Tunables
const CRACK_MAIN = { freq: "0.0034 0.0046", oct: 4, width: 0.011 };
const CRACK_FINE = { freq: "0.0085 0.0068", oct: 3, width: 0.004, strength: 0.4 };

const lum = (buf, ch) => {
  const g = new Float32Array(N);
  for (let i = 0, j = 0; j < N; i += ch, j++) g[j] = buf[i] / 255;
  return g;
};

async function renderNoise(freq, oct, s) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
   <filter id="f" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${oct}" seed="${s}"/>
    <feColorMatrix type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1"/>
   </filter>
   <rect width="100%" height="100%" filter="url(#f)"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  return lum(data, info.channels);
}

async function renderRock(s) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
   <filter id="rock" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="5" seed="${s}" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="h"/>
    <feDiffuseLighting in="h" surfaceScale="6" diffuseConstant="1" lighting-color="#ffffff" result="lit">
      <feDistantLight azimuth="235" elevation="40"/>
    </feDiffuseLighting>
    <feSpecularLighting in="h" surfaceScale="6" specularConstant="0.7" specularExponent="18" lighting-color="#ffffff" result="spec">
      <feDistantLight azimuth="235" elevation="48"/>
    </feSpecularLighting>
    <feComposite in="lit" in2="spec" operator="arithmetic" k1="0" k2="1" k3="0.6" k4="0"/>
   </filter>
   <rect width="100%" height="100%" filter="url(#rock)"/></svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).raw().toBuffer({ resolveWithObject: true });
  return lum(data, info.channels);
}

async function blur(mask, sigma) {
  const u8 = Buffer.alloc(N);
  for (let i = 0; i < N; i++) u8[i] = Math.min(255, Math.round(mask[i] * 255));
  const data = await sharp(u8, { raw: { width: W, height: H, channels: 1 } }).blur(sigma).extractChannel(0).raw().toBuffer();
  const f = new Float32Array(N);
  for (let i = 0; i < N; i++) f[i] = data[i] / 255;
  return f;
}

const t0 = Date.now();
const [rockL, n1, n2] = await Promise.all([
  renderRock(seed + 2),
  renderNoise(CRACK_MAIN.freq, CRACK_MAIN.oct, seed),
  renderNoise(CRACK_FINE.freq, CRACK_FINE.oct, seed + 5),
]);

// Crack core mask: thin band around each noise field's median value.
const median = (a) => {
  const s = Float32Array.from(a.filter((_, i) => i % 97 === 0)).sort();
  return s[s.length >> 1];
};
const m1 = median(n1), m2 = median(n2);
const core = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const a = Math.max(0, 1 - Math.abs(n1[i] - m1) / CRACK_MAIN.width);
  const b = Math.max(0, 1 - Math.abs(n2[i] - m2) / CRACK_FINE.width) * CRACK_FINE.strength;
  // the fine network only shows where the main noise is near (cracks branch off cracks)
  const near = Math.max(0, 1 - Math.abs(n1[i] - m1) / (CRACK_MAIN.width * 4));
  core[i] = Math.min(1, Math.pow(a, 1.6) + b * near);
}

const [b1, b2, b3, chasm] = await Promise.all([blur(core, 1.6), blur(core, 7), blur(core, 24), blur(core, 4)]);

// Compose: dark rock, darker chasm edges, additive lava light.
const full = Buffer.alloc(N * 3);
const glowOnly = Buffer.alloc(N * 3);
const lava = {
  hot: [255, 196, 120],   // white-hot core
  mid: [255, 180, 92],    // --ember-300
  glow: [255, 90, 31],    // --lava-500
  deep: [179, 32, 14],    // --magma-700
};
let lavaPx = 0;
for (let i = 0; i < N; i++) {
  const x = i % W, y = (i / W) | 0;
  const dx = (x / W - 0.5) * 1.1, dy = (y / H - 0.45) * 1.3;
  const vig = 1 - Math.min(0.55, (dx * dx + dy * dy) * 0.9);

  // obsidian: near-black, faintly warm, glassy highlights
  const r0 = Math.pow(rockL[i], 1.7);
  const base = (0.018 + r0 * 0.13) * vig * (1 - Math.min(0.85, chasm[i] * 2.2));
  let r = base * 1.04, g = base * 0.98, b = base * 0.96;

  const kHot = Math.min(1, core[i] * 0.95);
  const kMid = Math.min(1, b1[i] * 2.0);
  const kGlow = Math.min(1, b2[i] * 2.2);
  const kDeep = Math.min(1, b3[i] * 2.4);
  const lr = (lava.deep[0] * kDeep * 0.85 + lava.glow[0] * kGlow * 0.7 + lava.mid[0] * kMid * 0.6 + lava.hot[0] * kHot) / 255;
  const lg = (lava.deep[1] * kDeep * 0.85 + lava.glow[1] * kGlow * 0.7 + lava.mid[1] * kMid * 0.6 + lava.hot[1] * kHot) / 255;
  const lb = (lava.deep[2] * kDeep * 0.85 + lava.glow[2] * kGlow * 0.7 + lava.mid[2] * kMid * 0.6 + lava.hot[2] * kHot) / 255;

  // lava light grazes the rock: lit rock near cracks picks up an orange rim
  const rim = kGlow * r0 * 0.6;
  r += lr + rim * 1.0; g += lg + rim * 0.35; b += lb + rim * 0.12;

  full[i * 3] = Math.min(255, r * 255);
  full[i * 3 + 1] = Math.min(255, g * 255);
  full[i * 3 + 2] = Math.min(255, b * 255);
  glowOnly[i * 3] = Math.min(255, (lr + rim) * 255);
  glowOnly[i * 3 + 1] = Math.min(255, (lg + rim * 0.35) * 255);
  glowOnly[i * 3 + 2] = Math.min(255, (lb + rim * 0.12) * 255);
  if (full[i * 3] > 90 && full[i * 3] > full[i * 3 + 1] * 1.3) lavaPx++;
}

const raw = { raw: { width: W, height: H, channels: 3 } };
await sharp(full, raw).webp({ quality: 80, smartSubsample: true }).toFile(path.join(out, "obsidian-lava.webp"));
await sharp(full, raw).resize({ width: 900 }).webp({ quality: 78, smartSubsample: true }).toFile(path.join(out, "obsidian-lava-mobile.webp"));
await sharp(glowOnly, raw).webp({ quality: 74, smartSubsample: true }).toFile(path.join(out, "lava-glow.webp"));
await sharp(glowOnly, raw).resize({ width: 900 }).webp({ quality: 72, smartSubsample: true }).toFile(path.join(out, "lava-glow-mobile.webp"));
if (preview) await sharp(full, raw).resize({ width: 1200 }).png().toFile(preview);

console.log(`seed ${seed}  lava coverage ${((100 * lavaPx) / N).toFixed(1)}%  (${Date.now() - t0} ms)`);
for (const f of fs.readdirSync(out)) console.log(`  ${f}  ${(fs.statSync(path.join(out, f)).size / 1024).toFixed(0)} KB`);

// Tiny tileable noise for the glass cards' grain overlay (a PNG is far cheaper to paint
// than an inline SVG feTurbulence filter on every card).
{
  const S = 64;
  const px = Buffer.alloc(S * S);
  let x = seed * 2654435761 >>> 0;
  for (let i = 0; i < S * S; i++) {
    x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
    px[i] = x & 0xe0; // 8 grey levels compress well and read the same at 7% opacity
  }
  await sharp(px, { raw: { width: S, height: S, channels: 1 } }).png({ compressionLevel: 9, palette: true, colours: 8 }).toFile(path.join(out, "noise.png"));
  console.log(`  noise.png  ${(fs.statSync(path.join(out, "noise.png")).size / 1024).toFixed(0)} KB`);
}
