// Makes the page's copies of the finishes made in MaterialCraft. Each
// artwork/studies/finishes/<name>_normal.png is a tile that repeats. It is cut
// down to the size it is seen at and written as
// site/assets/developer/finish-<name>.webp, and artwork/studies/finishes.json
// records a digest of each for its address. Run with PLAYWRIGHT_MODULE and
// CHROME_BIN if needed, then rebuild the engine with build.mjs.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const root = new URL("../../", import.meta.url),
  source = new URL("artwork/studies/finishes/", root),
  ending = "_normal.png",
  // On the page one tile covers about a hundred pixels of the screen.
  size = 128;
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
});
try {
  const page = await browser.newPage(),
    versions = {};
  for (const file of (await readdir(source)).sort()) {
    if (!file.endsWith(ending)) continue;
    const name = file.slice(0, -ending.length),
      png = await readFile(new URL(file, source)),
      // Chromium scales the tile and encodes the WebP, as it does for the
      // labels and the posters.
      webp = await page.evaluate(
        async ([data, size]) => {
          const image = new Image();
          image.src = "data:image/png;base64," + data;
          await image.decode();
          // Scaled among copies of itself, so that its edges are weighed
          // against what lies across them and the small tile still repeats
          // without a seam.
          const { naturalWidth: w, naturalHeight: h } = image,
            field = document.createElement("canvas"),
            small = document.createElement("canvas"),
            tile = document.createElement("canvas");
          field.width = 3 * w;
          field.height = 3 * h;
          for (let i = 0; i < 9; i++)
            field.getContext("2d").drawImage(image, (i % 3) * w, Math.floor(i / 3) * h);
          small.width = small.height = 3 * size;
          const ctx = small.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(field, 0, 0, 3 * size, 3 * size);
          tile.width = tile.height = size;
          tile.getContext("2d").drawImage(small, -size, -size);
          return tile.toDataURL("image/webp", 0.92).split(",")[1];
        },
        [png.toString("base64"), size],
      ),
      bytes = Buffer.from(webp, "base64"),
      output = new URL("site/assets/developer/finish-" + name + ".webp", root);
    // Assets are cached for a day, so the engine asks for each tile by the
    // digest of its contents.
    versions[name] = createHash("sha256").update(bytes).digest("hex").slice(0, 10);
    await writeFile(output, bytes);
    console.log(output.pathname, bytes.length);
  }
  await writeFile(
    new URL("artwork/studies/finishes.json", root),
    JSON.stringify(versions, null, 1) + "\n",
  );
} finally {
  await browser.close();
}
