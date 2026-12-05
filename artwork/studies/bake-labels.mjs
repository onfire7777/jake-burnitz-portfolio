// Bakes labels.html into one texture per object and records where each label
// sits in it. Run with PLAYWRIGHT_MODULE and CHROME_BIN if needed, then rebuild
// the engine with build.mjs so it picks up labels.json.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const root = new URL("../../", import.meta.url);
const types = {
  html: "text/html",
  js: "text/javascript",
  woff2: "font/woff2",
  otf: "font/otf",
};
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
});
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  page.on("console", (message) => {
    if (message.type() === "error") console.error(message.text());
  });
  // The page and its fonts are read straight from the repository, so the bake
  // needs no server and touches no network.
  await page.route("http://labels.invalid/**", async (route) => {
    const path = new URL(route.request().url()).pathname.slice(1);
    try {
      await route.fulfill({
        body: await readFile(new URL(path, root)),
        contentType: types[path.split(".").pop()],
      });
    } catch {
      await route.fulfill({ status: 404, body: "" });
    }
  });
  await page.goto("http://labels.invalid/artwork/studies/labels.html");
  await page.waitForSelector("html[data-ready]");
  await page.evaluate(() => document.fonts.ready);
  const missing = await page.evaluate(() =>
    ['72px "Typed"', '800 40px "Besley"', '30px "Preussische"'].filter(
      (font) => !document.fonts.check(font),
    ),
  );
  if (missing.length) throw new Error("Fonts not loaded: " + missing);
  const layout = {};
  for (const atlas of await page.$$(".atlas")) {
    const name = await atlas.getAttribute("id");
    layout[name] = await atlas.evaluate((node) => {
      const frame = node.getBoundingClientRect();
      const labels = { size: [frame.width, frame.height] };
      for (const label of node.querySelectorAll("[data-label]")) {
        const box = label.getBoundingClientRect();
        labels[label.dataset.label] = [
          box.left - frame.left,
          box.top - frame.top,
          box.width,
          box.height,
        ];
      }
      // A sheet that is typed while it is watched also records where its
      // lines and letters fall, in texture pixels from its own corner.
      const typed = node.querySelector("[data-typed]");
      if (typed) {
        const box = typed.getBoundingClientRect(),
          style = getComputedStyle(typed),
          top = parseFloat(style.paddingTop),
          probe = document.createElement("span"),
          ruler = document.createElement("span");
        probe.style.cssText = "display:inline-block;width:0;height:0";
        typed.prepend(probe);
        const rise = probe.getBoundingClientRect().bottom - box.top - top;
        probe.remove();
        ruler.textContent = "0".repeat(20);
        typed.append(ruler);
        const advance = ruler.getBoundingClientRect().width / 20;
        ruler.remove();
        labels.typing = {
          top,
          pitch: parseFloat(style.lineHeight),
          rise,
          left: parseFloat(style.paddingLeft),
          advance,
          lines: typed.textContent.split("\n").map((line) => line.length),
        };
      }
      return labels;
    });
    const png = await atlas.screenshot({ type: "png" });
    // Chromium encodes the WebP, as it does for the posters.
    const webp = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", 0.9).split(",")[1];
    }, png.toString("base64"));
    const output = new URL(
      "site/assets/developer/labels-" + name + ".webp",
      root,
    );
    const bytes = Buffer.from(webp, "base64");
    // Assets are cached for a day, so the engine asks for each sheet by the
    // digest of its contents.
    layout[name].version = createHash("sha256")
      .update(bytes)
      .digest("hex")
      .slice(0, 10);
    await writeFile(output, bytes);
    console.log(output.pathname, bytes.length);
  }
  await writeFile(
    new URL("artwork/studies/labels.json", root),
    JSON.stringify(layout, null, 1) + "\n",
  );
} finally {
  await browser.close();
}
