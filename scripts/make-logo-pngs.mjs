// Remakes every PNG from public/meno-logo.svg:  node scripts/make-logo-pngs.mjs
import { readFileSync, copyFileSync } from "node:fs";
import sharp from "sharp";

const svg = readFileSync("public/meno-logo.svg");
copyFileSync("public/meno-logo.svg", "src/app/icon.svg");
for (const [file, size] of [["public/meno-logo.png", 512], ["public/meno-logo-192.png", 192], ["src/app/apple-icon.png", 180]])
  await sharp(svg, { density: 300 }).resize(size, size).png().toFile(file);

// link-preview image: the logo on navy, centred
const logo = await sharp(svg, { density: 300 }).resize(300, 300).png().toBuffer();
const text = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#0F172A"/><text x="470" y="315" font-family="Inter,Segoe UI,Arial,sans-serif" font-weight="700" font-size="110" letter-spacing="-2.2" fill="#FFFFFF">Meno</text><text x="474" y="390" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="38" fill="#CBD5E1">Never miss the cheapest flight again</text></svg>`);
await sharp(text).composite([{ input: logo, left: 120, top: 165 }]).png().toFile("src/app/opengraph-image.png");
console.log("logo PNGs made");
