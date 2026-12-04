// Serve site/ locally, then run with PLAYWRIGHT_MODULE and CHROME_BIN if needed.
import { writeFile } from "node:fs/promises";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright-core"
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
});
try {
  const page = await browser.newPage();
  page.on("console", (message) => {
    if (message.type() === "error") console.error(message.text());
  });
  const origin = process.argv[2] || "http://localhost:8000";
  // A same-origin empty page guarantees the capture never starts analytics,
  // fetches third-party media, or mounts a second renderer.
  await page.route("**/__pose", (route) =>
    route.fulfill({
      body: "<!DOCTYPE html><title>Studio</title>",
      contentType: "text/html",
    }),
  );
  await page.goto(new URL("/__pose", origin).href);
  await page.evaluate(async () => {
    const { createStudio } = await import("/assets/developer/study-engine.js");
    globalThis.studio = await createStudio();
  });
  for (const name of ["voice", "memory", "skills"]) {
    for (const [pose, phase] of [
      ["", 0.15],
      ["-open", 1],
    ]) {
      const image = await page.evaluate(
        ({ name, phase }) => {
          const width = 1120,
            height = 720;
          studio.draw(name, phase, 0, width * 1.5, height * 1.5);
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(studio.canvas, 0, 0, width, height);
          return canvas.toDataURL("image/webp", 0.92).split(",")[1];
        },
        { name, phase },
      );
      const output = new URL(
        "../../site/assets/developer/study-" + name + pose + ".webp",
        import.meta.url,
      );
      const bytes = Buffer.from(image, "base64");
      if (bytes.length < 8000) throw new Error("Blank pose for " + name);
      await writeFile(output, bytes);
      console.log(output.pathname, bytes.length);
    }
  }
} finally {
  await browser.close();
}
