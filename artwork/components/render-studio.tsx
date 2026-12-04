// Compile the shadcn control to plain HTML so the portfolio needs no React runtime.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "./button";
import { WorkLink } from "./work-link";
import { readFile, writeFile } from "node:fs/promises";

const summary = renderToStaticMarkup(React.createElement(Button, { asChild: true, variant: "outline", size: "sm" },
  React.createElement("summary", null, "Watch the studio film")));
const path = "site/index.html";
const html = await readFile(path, "utf8");
const workLink = renderToStaticMarkup(React.createElement(WorkLink));
const slot = /(<!-- component:work-link -->)[\s\S]*?(<!-- \/component:work-link -->)/g;
const hasStudioFilm = /<details class="studio-cut"/.test(html);
const slotCount = [...html.matchAll(slot)].length;
if (slotCount > 1 || (!hasStudioFilm && slotCount !== 1)) {
  throw new Error("Expected one work-link component slot in the developer portfolio.");
}
const result = html
  .replace(slot, (_, start, end) => start + "\n" + workLink + "\n" + end)
  .replace(/(<details class="studio-cut"[^>]*>\s*)<summary[^>]*>.*?<\/summary>/s, (_, start) => start + summary);
if (result !== html) await writeFile(path, result);
