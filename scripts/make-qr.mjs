// Builds the shop QR code and a 1080x1350 poster, both pointing at SITE_URL.
//   public/qr.png        1024px, high error correction, black on white, 4-module quiet zone
//   ../qr-poster.png     poster on the obsidian texture (written to the project root folder)
// Usage: npm run qr     (reads SITE_URL from the environment, or from .dev.vars if it is set there)
//   e.g. SITE_URL=https://ember.example.workers.dev npm run qr
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "..");
const projectRoot = path.resolve(appDir, "..");

if (!process.env.SITE_URL && fs.existsSync(path.join(appDir, ".dev.vars"))) {
  try {
    process.loadEnvFile(path.join(appDir, ".dev.vars"));
  } catch {
    // unreadable .dev.vars: fall through to the error below
  }
}
const url = (process.env.SITE_URL ?? "").trim().replace(/\/+$/, "");
if (!/^https?:\/\//.test(url)) {
  console.error("SITE_URL is not set. Set it to the shop's address first, then run npm run qr:");
  console.error('  PowerShell:  $env:SITE_URL="https://ember.mbaimatrix.workers.dev"; npm run qr');
  console.error("  bash/zsh:    SITE_URL=https://ember.mbaimatrix.workers.dev npm run qr");
  process.exit(1);
}
if (/^https?:\/\/(localhost|127\.|\[::1\])/i.test(url)) {
  console.error(`SITE_URL is ${url}, which only works on this computer. Use the public workers.dev address for a printed QR code.`);
  process.exit(1);
}

// 1) Plain QR for printing anywhere
const qrOpts = { errorCorrectionLevel: "H", margin: 4, color: { dark: "#000000", light: "#ffffff" } };
await QRCode.toFile(path.join(appDir, "public", "qr.png"), url, { ...qrOpts, width: 1024 });

// 2) Poster
const W = 1080, H = 1350;
const fontBold = path.join(appDir, "node_modules/@expo-google-fonts/cinzel/700Bold/Cinzel_700Bold.ttf");
const fontSemi = path.join(appDir, "node_modules/@expo-google-fonts/cinzel/600SemiBold/Cinzel_600SemiBold.ttf");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

async function text(markup, { fontfile, font, width = W - 80, align = "center" }) {
  const buf = await sharp({ text: { text: markup, font, fontfile, rgba: true, width, align, dpi: 72 } }).png().toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, w: meta.width, h: meta.height };
}
const centered = (t, top) => ({ input: t.buf, left: Math.round((W - t.w) / 2), top });

const bg = await sharp(path.join(appDir, "public/textures/obsidian-lava.webp"))
  .resize(W, H, { fit: "cover", position: "centre" })
  .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs><radialGradient id="v" cx="50%" cy="50%" r="70%">
        <stop offset="0" stop-color="#0b0a0a" stop-opacity="0.35"/><stop offset="1" stop-color="#0b0a0a" stop-opacity="0.75"/>
      </radialGradient></defs><rect width="100%" height="100%" fill="url(#v)"/></svg>`) }])
  .png()
  .toBuffer();

// Wordmark with lava glow
const word = await text(`<span foreground="#f3eee9" letter_spacing="24000">EMBER</span>`, { fontfile: fontBold, font: "Cinzel Bold 150" });
const wordGlowSrc = await text(`<span foreground="#ff5a1f" letter_spacing="24000">EMBER</span>`, { fontfile: fontBold, font: "Cinzel Bold 150" });
const wordGlow = { ...wordGlowSrc, buf: await sharp(wordGlowSrc.buf).extend({ top: 40, bottom: 40, left: 40, right: 40, background: { r: 0, g: 0, b: 0, alpha: 0 } }).blur(16).png().toBuffer() };
wordGlow.w += 80;
const sub = await text(`<span foreground="#c9c2bc" letter_spacing="6000">DELIVERED ON CAMPUS</span>`, { fontfile: fontSemi, font: "Cinzel SemiBold 30" });

// QR inside a glowing lava frame
const Q = 560, F = 620;
const qrBuf = await QRCode.toBuffer(url, { ...qrOpts, width: Q });
const frameSvg = (blur) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${F + 120}" height="${F + 120}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffb45c"/><stop offset="0.5" stop-color="#ff7a2e"/><stop offset="1" stop-color="#b3200e"/>
    </linearGradient>
    <filter id="b"><feGaussianBlur stdDeviation="${blur}"/></filter>
  </defs>
  <rect x="60" y="60" width="${F}" height="${F}" rx="34" fill="${blur ? "none" : "#ffffff"}" stroke="url(#g)" stroke-width="${blur ? 22 : 12}" ${blur ? 'filter="url(#b)"' : ""}/>
</svg>`);
const frameTop = 330;
const frameLeft = Math.round((W - F) / 2);

const scan = await text(`<span foreground="#f3eee9" letter_spacing="8000">Scan to preview</span>`, { fontfile: fontBold, font: "Cinzel Bold 56" });
const urlText = await text(`<span foreground="#c9c2bc">${esc(url)}</span>`, { font: "sans 26" });
const warn = await text(`<span foreground="#ffffff" weight="bold">Smoking kills. Tobacco causes cancer, heart disease and lung disease. 18+ only.</span>`, { font: "sans 24", width: W - 140 });

const pillText = await text(`<span foreground="#ffffff" weight="bold" letter_spacing="4000">DEMO PREVIEW · NOT FOR SALE</span>`, { font: "sans 28" });
const pillW = pillText.w + 64, pillH = pillText.h + 26;
const pill = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${pillW}" height="${pillH}">
  <rect width="100%" height="100%" rx="${pillH / 2}" fill="#b3200e"/></svg>`))
  .composite([{ input: pillText.buf, left: 32, top: 13 }])
  .png()
  .toBuffer();

const warnBox = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W - 100}" height="${warn.h + 36}">
  <rect x="1.5" y="1.5" width="${W - 103}" height="${warn.h + 33}" rx="14" fill="#000" stroke="#fff" stroke-width="3"/></svg>`))
  .composite([{ input: warn.buf, left: Math.round((W - 100 - warn.w) / 2), top: 18 }])
  .png()
  .toBuffer();

const poster = await sharp(bg)
  .composite([
    { input: wordGlow.buf, left: Math.round((W - wordGlow.w) / 2), top: 60 - 40 },
    centered(word, 60),
    centered(sub, 60 + word.h + 6),
    { input: frameSvg(18), left: frameLeft - 60, top: frameTop - 60 },
    { input: frameSvg(0), left: frameLeft - 60, top: frameTop - 60 },
    { input: qrBuf, left: Math.round((W - Q) / 2), top: frameTop + (F - Q) / 2 },
    centered(scan, frameTop + F + 44),
    centered(urlText, frameTop + F + 44 + scan.h + 10),
    { input: pill, left: Math.round((W - pillW) / 2), top: H - 100 - warn.h - 36 - pillH - 24 },
    { input: warnBox, left: 50, top: H - 60 - warn.h - 36 },
  ])
  .png()
  .toBuffer();
await sharp(poster).toFile(path.join(projectRoot, "qr-poster.png"));

console.log(`QR points to ${url}`);
console.log(`  public/qr.png`);
console.log(`  ${path.join(projectRoot, "qr-poster.png")}`);
