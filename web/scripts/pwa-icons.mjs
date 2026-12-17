// Writes the app icons in public/icons/ from the brand mark
// (components/brand/mark-geometry.generated.ts): the mark in the dark theme's
// --primary on its --background (styles/tokens.generated.css), the app's
// dark-first look. Run from web/: `node scripts/pwa-icons.mjs`.
//
// - icon-192.png, icon-512.png: purpose "any"; the mark fills 72% of the box.
// - icon-maskable-512.png: purpose "maskable"; the mark stays inside the
//   central 80% circle a launcher may crop to (56% of the box).
// - apple-touch-icon.png (180): iOS rounds the corners itself; 64%.
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const BACKGROUND = "#0c0a08";
const MARK = "#3ebc94";

const source = readFileSync(join(web, "components/brand/mark-geometry.generated.ts"), "utf8");
const block = source.match(/MARK_POLYGONS[^=]*=\s*(\[[\s\S]*?\]);/)[1];
const polygons = JSON.parse(block.replace(/,\s*\]/g, "]"));
const path = polygons.map((p) => "M" + p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join("L") + "Z").join("");

function svg(size, markShare) {
  const mark = size * markShare;
  const offset = (size - mark) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
<rect width="${size}" height="${size}" fill="${BACKGROUND}"/>
<g transform="translate(${offset} ${offset}) scale(${mark / 100})"><path d="${path}" fill="${MARK}"/></g>
</svg>`;
}

const out = join(web, "public/icons");
mkdirSync(out, { recursive: true });
const icons = [
  ["icon-192.png", 192, 0.72],
  ["icon-512.png", 512, 0.72],
  ["icon-maskable-512.png", 512, 0.56],
  ["apple-touch-icon.png", 180, 0.64],
];
for (const [name, size, share] of icons) {
  await sharp(Buffer.from(svg(size, share))).png({ compressionLevel: 9 }).toFile(join(out, name));
  console.log(`public/icons/${name}`);
}
