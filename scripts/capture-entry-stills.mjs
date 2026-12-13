// Captures each exhibition's room as a visitor first sees it, for the walk-in loading screen
// (apps/web-gateway/public/stage/entry/<slug>.webp). Run it again after hanging, moving or removing works, or publishing a new
// exhibition: without a capture (or with an old one) the loading screen shows the room's plain render (or yesterday's hang).
//
//   node scripts/capture-entry-stills.mjs [site url] [slug...]        default: http://localhost:3000, every listed exhibition
//
// Needs Chrome and Playwright (not a dependency of the repo): set PLAYWRIGHT to an installed package's folder if `playwright`
// does not resolve from here. The viewer's camera keeps its height (60 degrees) whatever the screen, so one 2.2:1 picture,
// cropped at the sides, lines up with every narrower screen.
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright");
const sharp = createRequire(new URL("../apps/web-gateway/package.json", import.meta.url))("sharp");
const [base = "http://localhost:3000", ...only] = process.argv.slice(2);
const out = fileURLToPath(new URL("../apps/web-gateway/public/stage/entry/", import.meta.url));
const OVERLAY = '[role="status"][aria-label^="Entering"]';
const CARD = "[data-entry-card] a[data-entry-image]";

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--mute-audio"] });
const context = () => browser.newContext({ viewport: { width: 1980, height: 900 } });

const list = await (await context()).newPage();
await list.goto(`${base}/exhibitions`);
await list.waitForSelector(CARD);
const hrefs = new Set(await list.$$eval(CARD, (links) => links.map((link) => link.getAttribute("href"))));
await list.context().close();

for (const href of hrefs) {
  const slug = href.split("?")[0].split("/").pop();
  if (only.length && !only.includes(slug)) continue;
  const page = await (await context()).newPage();
  try {
    await page.goto(`${base}/exhibitions`);
    await page.waitForSelector(CARD);
    const card = page.locator(`${CARD}[href="${href}"]`).first();
    if (!(await card.isVisible())) {
      // the AI exhibitions sit in the page's other tab; the hash opens it on load
      await page.goto(`${base}/exhibitions#ai-exhibitions`);
      await page.reload();
    }
    await page.waitForTimeout(1500); // the page has to be interactive before the click walks in
    await card.click();
    await page.waitForSelector(OVERLAY);
    await page.waitForSelector(OVERLAY, { state: "detached", timeout: 40_000 });
    await page.waitForTimeout(6000); // late pictures and lights
    // only the 3D canvas: no title bar, buttons or hint
    await page.addStyleTag({ content: "body * { visibility: hidden !important } body canvas { visibility: visible !important }" });
    await page.waitForTimeout(500);
    const shot = await sharp(await page.screenshot({ timeout: 60_000 })).webp({ quality: 78 }).toBuffer();
    // a room that had not drawn yet shoots as a flat colour of a few KB; keep the old picture then
    if (shot.length < 10_000) throw new Error("blank picture, run this slug again");
    await writeFile(`${out}${slug}.webp`, shot);
    console.log(`${slug}  ${Math.round(shot.length / 1024)} KB`);
  } catch (error) {
    console.log(`${slug}  FAILED: ${error.message.split("\n")[0]}`);
  }
  await page.context().close();
}
await browser.close();
