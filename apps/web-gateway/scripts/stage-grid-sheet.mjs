// 2-column contact sheet of room photos with a 10% grid and numbered axes (0.1 .. 0.9), used to
// measure the arch boxes in src/lib/stage/stage-rooms.ts. Read an arch's cx/cy/w/h straight off the numbers.
// Usage: node scripts/stage-grid-sheet.mjs --out sheet.png <image...>
import sharp from "sharp";

const args = process.argv.slice(2);
const flag = args.indexOf("--out");
const out = flag >= 0 ? args.splice(flag, 2)[1] : "stage-grid-sheet.png";
if (!args.length) throw new Error("usage: stage-grid-sheet.mjs --out <file.png> <image...>");

const W = 960, H = 540, M = 36; // tile size, margin that holds the axis numbers
const cols = Math.min(2, args.length);
const rows = Math.ceil(args.length / 2);
const cell = (i) => ({ x: M + (i % 2) * (W + M), y: M + Math.floor(i / 2) * (H + M) });

const grid = args.map((_, i) => {
  const { x, y } = cell(i);
  return Array.from({ length: 9 }, (_, k) => {
    const f = (k + 1) / 10;
    return (
      `<line x1="${x + f * W}" y1="${y}" x2="${x + f * W}" y2="${y + H}"/><text x="${x + f * W}" y="${y - 10}" text-anchor="middle">${f.toFixed(1)}</text>` +
      `<line x1="${x}" y1="${y + f * H}" x2="${x + W}" y2="${y + f * H}"/><text x="${x - 6}" y="${y + f * H + 4}" text-anchor="end">${f.toFixed(1)}</text>`
    );
  }).join("");
});
const sheetW = M + cols * (W + M), sheetH = M + rows * (H + M);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}"><g stroke="#ff2d55" stroke-width="1" fill="#222" font-family="sans-serif" font-size="13">${grid.join("")}</g></svg>`;

const tiles = await Promise.all(
  args.map(async (file, i) => ({ input: await sharp(file).resize(W, H, { fit: "fill" }).toBuffer(), left: cell(i).x, top: cell(i).y })),
);
await sharp({ create: { width: sheetW, height: sheetH, channels: 3, background: "#fff" } })
  .composite([...tiles, { input: Buffer.from(svg) }])
  .png()
  .toFile(out);
console.log(out);
