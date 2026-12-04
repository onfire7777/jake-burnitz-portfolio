import { build } from "esbuild";
await build({
  entryPoints: ["artwork/studies/studio.js"],
  outfile: "site/assets/developer/study-engine.js",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  legalComments: "eof",
});
