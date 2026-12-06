import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const engine = "site/assets/developer/study-engine.js",
  page = "site/project-studies.js";
await build({
  entryPoints: ["artwork/studies/studio.js"],
  outfile: engine,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  legalComments: "eof",
});

// A browser may keep the engine it fetched on an earlier visit, and the page
// that asks for it changes with it. So the page asks for the engine by the
// digest of its contents, as the engine does for its labels, finishes and
// parts, and a kept engine can never be run by a newer page.
const version = createHash("sha256")
  .update(await readFile(engine))
  .digest("hex")
  .slice(0, 10);
const address = `study-engine.js?v=${version}"`;
const source = await readFile(page, "utf8");
const stamped = source.replace(/study-engine\.js(\?v=[0-9a-f]+)?"/, address);
if (!stamped.includes(address))
  throw new Error(`${page} does not name the engine, so it was not stamped`);
if (stamped !== source) await writeFile(page, stamped);
