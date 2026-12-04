// Draws Dream Journal's icon (a crescent moon and three stars on deep indigo) as PNGs, with no image libraries.
//   node scripts/make-icons.mjs
// Writes icon-192.png, icon-512.png, icon-maskable-512.png, the F-Droid icon and the Android launcher PNGs.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const clamp = (v) => Math.max(0, Math.min(1, v));

// u, v in 0..1 across the drawing area. `scale` shrinks the art toward the centre (for maskable and round icons).
function art(u, v, { scale = 1, round = false, bg = true } = {}) {
  const x = (u - 0.5) / scale + 0.5;
  const y = (v - 0.5) / scale + 0.5;
  let col = bg ? mix([39, 30, 92], [11, 10, 26], clamp(Math.hypot(u - 0.5, v - 0.15) * 1.2)) : [0, 0, 0];
  let alpha = bg ? 1 : 0;
  // Crescent: a disc minus an offset disc, softened at the edge.
  const d1 = Math.hypot(x - 0.47, y - 0.52) - 0.30;
  const d2 = Math.hypot(x - 0.60, y - 0.42) - 0.26;
  const crescent = clamp(0.5 - d1 * 220 / 2) * clamp(0.5 + d2 * 220 / 2);
  if (crescent > 0) {
    const shade = mix([236, 230, 255], [167, 146, 255], clamp((x - 0.2) * 1.4 + (y - 0.3) * 0.6));
    col = mix(col, shade, crescent);
    alpha = Math.max(alpha, crescent);
  }
  // Stars.
  for (const [sx, sy, r] of [[0.74, 0.62, 0.035], [0.66, 0.78, 0.022], [0.80, 0.38, 0.018]]) {
    const dx = Math.abs(x - sx), dy = Math.abs(y - sy);
    const s = clamp(1 - (Math.sqrt(dx) + Math.sqrt(dy)) / Math.sqrt(r) * 0.9);
    if (s > 0) { col = mix(col, [255, 223, 160], s); alpha = Math.max(alpha, s); }
  }
  if (round) {
    const rr = clamp(0.5 - (Math.hypot(u - 0.5, v - 0.5) - 0.5) * 300);
    alpha *= rr;
  }
  return [...col, Math.round(alpha * 255)];
}

function write(path, size, opts) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png(size, (x, y) => art((x + 0.5) / size, (y + 0.5) / size, opts)));
}

write(join(root, "icon-192.png"), 192, {});
write(join(root, "icon-512.png"), 512, {});
write(join(root, "icon-maskable-512.png"), 512, { scale: 0.8 });
write(join(root, "fastlane/metadata/android/en-US/images/icon.png"), 512, {});
const res = join(root, "android-app/android/app/src/main/res");
for (const [dpi, size] of [["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]]) {
  write(join(res, `mipmap-${dpi}/ic_launcher.png`), size, { scale: 0.86 });
  write(join(res, `mipmap-${dpi}/ic_launcher_round.png`), size, { scale: 0.8, round: true });
}
// Play-style feature graphic (1024x500): the moon on the left of a wide night sky.
const fw = 1024, fh = 500;
{
  const raw = Buffer.alloc((fw * 4 + 1) * fh);
  for (let y = 0; y < fh; y++) {
    raw[y * (fw * 4 + 1)] = 0;
    for (let x = 0; x < fw; x++) {
      const u = (x - (fw - fh) * 0.15) / fh, v = y / fh;
      const [r, g, b] = u >= 0 && u <= 1 ? art(u, v, { scale: 0.7 }) : mix([39, 30, 92], [11, 10, 26], clamp(Math.hypot(x / fw - 0.3, v - 0.2)));
      const o = y * (fw * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(fw, 0); ihdr.writeUInt32BE(fh, 4); ihdr[8] = 8; ihdr[9] = 6;
  const p = join(root, "fastlane/metadata/android/en-US/images/featureGraphic.png");
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]));
}
console.log("icons written");
