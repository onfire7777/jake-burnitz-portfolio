// Compile the shadcn control to plain HTML so the portfolio needs no React runtime.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "./button";
import { readFile, writeFile } from "node:fs/promises";

const summary = renderToStaticMarkup(React.createElement(Button, { asChild: true, variant: "outline", size: "sm" },
  React.createElement("summary", null, "Watch the studio film")));
const path = "site/index.html";
const html = await readFile(path, "utf8");
await writeFile(path, html.replace(/(<details class="studio-cut"[^>]*>\s*)<summary[^>]*>.*?<\/summary>/s, (_, start) => start + summary));
