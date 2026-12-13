import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const sharpRoot = process.env.SHARP_ROOT;
const require = createRequire(
  path.join(sharpRoot || process.cwd(), "package.json")
);
const sharp = require("sharp");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcPath =
  process.argv[2] || path.join(root, "assets", "logo-carnet.png");

function isCream(r, g, b) {
  return r > 232 && g > 224 && b > 212 && Math.abs(r - g) < 28 && Math.abs(g - b) < 32;
}

function floodClearCream(data, width, height) {
  const seen = new Uint8Array(width * height);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (seen[i]) return;
    const o = i * 4;
    if (!isCream(data[o], data[o + 1], data[o + 2])) return;
    seen[i] = 1;
    stack.push(i);
  };
  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }
  while (stack.length) {
    const i = stack.pop();
    const o = i * 4;
    data[o + 3] = 0;
    const x = i % width;
    const y = (i - x) / width;
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
}

function pngsToIco(pngs) {
  const count = pngs.length;
  let offset = 6 + 16 * count;
  const entries = pngs.map((png) => {
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const entry = {
      width: width >= 256 ? 0 : width,
      height: height >= 256 ? 0 : height,
      size: png.length,
      offset,
      png,
    };
    offset += png.length;
    return entry;
  });
  const buf = Buffer.alloc(offset);
  buf.writeUInt16LE(0, 0);
  buf.writeUInt16LE(1, 2);
  buf.writeUInt16LE(count, 4);
  let cursor = 6;
  for (const entry of entries) {
    buf[cursor] = entry.width;
    buf[cursor + 1] = entry.height;
    buf[cursor + 2] = 0;
    buf[cursor + 3] = 0;
    buf.writeUInt16LE(1, cursor + 4);
    buf.writeUInt16LE(32, cursor + 6);
    buf.writeUInt32LE(entry.size, cursor + 8);
    buf.writeUInt32LE(entry.offset, cursor + 12);
    entry.png.copy(buf, entry.offset);
    cursor += 16;
  }
  return buf;
}

const raw = await sharp(srcPath).ensureAlpha().raw().toBuffer({
  resolveWithObject: true,
});
floodClearCream(raw.data, raw.info.width, raw.info.height);

const cleared = await sharp(raw.data, {
  raw: {
    width: raw.info.width,
    height: raw.info.height,
    channels: 4,
  },
})
  .trim()
  .png()
  .toBuffer();

const logoPath = path.join(root, "assets", "logo-carnet.png");
await sharp(cleared).resize(512, 512, { fit: "contain" }).png().toFile(logoPath);

const pngs = [];
for (const size of [16, 32, 48]) {
  pngs.push(await sharp(cleared).resize(size, size).png().toBuffer());
}
fs.writeFileSync(path.join(root, "favicon.ico"), pngsToIco(pngs));

await sharp(cleared)
  .resize(180, 180, { fit: "contain", background: { r: 252, g: 246, b: 236, alpha: 1 } })
  .flatten({ background: "#fffbf8" })
  .png()
  .toFile(path.join(root, "assets", "apple-touch-icon.png"));

console.log("logo-carnet.png, favicon.ico, apple-touch-icon.png");
