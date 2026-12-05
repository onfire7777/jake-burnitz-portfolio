const canvas = document.getElementById("memory-model");
const context = canvas.getContext("2d");
const poster = document.querySelector(".model-poster");
if (context) {
  canvas.hidden = false;
  poster.hidden = true;
}
const prefersStill = matchMedia("(prefers-reduced-motion:reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
let inView = true;
let frameId = 0;
let lean = 0;
let leanTarget = 0;
const materials = [
  {
    top: "#446f59",
    side: "#31563f",
    end: "#153e32",
    light: "#a4b9a3",
    type: "base",
  },
  {
    top: "#fcf8e9",
    side: "#adaf96",
    end: "#b9b49e",
    light: "#fffff9",
    type: "source",
  },
  {
    top: "#bbd6bf",
    side: "#68927f",
    end: "#54816a",
    light: "#e6efdb",
    type: "result",
  },
];
const points = [
  [-105, -78],
  [103, -78],
  [110, -71],
  [110, 68],
  [101, 77],
  [-104, 77],
  [-110, 71],
  [-110, -72],
];
function render() {
  if (!context) return;
  const box = canvas.getBoundingClientRect();
  if (!box.width || !box.height) return;
  const ratio = Math.min(devicePixelRatio || 1, 2),
    width = box.width,
    height = box.height;
  if (
    canvas.width !== Math.round(width * ratio) ||
    canvas.height !== Math.round(height * ratio)
  ) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  const progression = prefersStill.matches
    ? 0
    : Math.max(
        -0.5,
        Math.min(0.5, 1 - box.bottom / Math.max(innerHeight, 1) - 0.38),
      );
  const yaw = 0.4 + 0.19 * progression + lean;
  const elevation = 0.68 + 0.04 * progression;
  const cosY = Math.cos(yaw),
    sinY = Math.sin(yaw),
    cosE = Math.cos(elevation),
    sinE = Math.sin(elevation);
  const scale = Math.min(width / 320, height / 223);
  const centerX = width * 0.5,
    centerY = height * 0.605;
  function project(x, y, z) {
    return [
      centerX + scale * (x * cosY - z * sinY),
      centerY + scale * ((x * sinY + z * cosY) * sinE - y * cosE),
    ];
  }
  function polygon(coords, fill, stroke) {
    context.beginPath();
    coords.forEach((p, i) => {
      if (i) context.lineTo(p[0], p[1]);
      else context.moveTo(p[0], p[1]);
    });
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = Math.max(0.65, scale * 0.4);
      context.stroke();
    }
  }
  function plane(x, y, z, draw) {
    const o = project(x, y, z),
      h = project(x + 1, y, z),
      d = project(x, y, z + 1);
    context.save();
    context.transform(
      h[0] - o[0],
      h[1] - o[1],
      d[0] - o[0],
      d[1] - o[1],
      o[0],
      o[1],
    );
    draw();
    context.restore();
  }
  function type(text, x, z, size, color, face, weight = "400") {
    context.fillStyle = color;
    context.font = weight + " " + size + "px " + face;
    context.fillText(text, x, z);
  }
  function rule(x, z, w, color) {
    context.fillStyle = color;
    context.fillRect(x, z, w, 0.8);
  }
  const shadow = context.createRadialGradient(
    centerX + scale * 6,
    0,
    1,
    centerX + scale * 6,
    0,
    scale * 132,
  );
  shadow.addColorStop(0, "rgba(48,76,46,.26)");
  shadow.addColorStop(0.65, "rgba(64,78,47,.14)");
  shadow.addColorStop(1, "rgba(64,78,47,0)");
  context.save();
  context.translate(0, centerY + scale * 52);
  context.scale(1, 0.25);
  context.fillStyle = shadow;
  context.fillRect(
    centerX - scale * 160,
    -scale * 170,
    scale * 320,
    scale * 340,
  );
  context.restore();
  materials.forEach((mat, index) => {
    const y = [-7, 13, 35][index],
      thick = [13, 4, 9][index],
      shift = [4, 0, -3][index];
    const pos = (p, level) => project(p[0] + shift, level, p[1]);
    const lower = points.map((p) => pos(p, y - thick)),
      upper = points.map((p) => pos(p, y));
    const faces = points
      .map((p, i) => {
        const ni = (i + 1) % points.length,
          q = points[ni];
        return { i, ni, depth: (p[0] + q[0]) * sinY + (p[1] + q[1]) * cosY };
      })
      .sort((a, b) => a.depth - b.depth);
    faces.forEach(({ i, ni }) =>
      polygon(
        [lower[i], lower[ni], upper[ni], upper[i]],
        i === 4 ? mat.side : mat.end,
      ),
    );
    const grad = context.createLinearGradient(
      upper[0][0],
      upper[0][1],
      upper[4][0],
      upper[4][1],
    );
    grad.addColorStop(0, mat.light);
    grad.addColorStop(0.22, mat.top);
    grad.addColorStop(1, mat.top);
    polygon(upper, grad, mat.light);
    plane(shift, y + 0.02, 0, () => {
      if (mat.type === "base") {
        type("LOCAL MEMORY", -96, 53, 8, "#e8eddb", "Mono");
        rule(-94, 57, 68, "#abc7ac");
      }
      if (mat.type === "source") {
        type("SOURCE EVIDENCE", -97, 59, 8, "#57664f", "Mono");
        [0, 1, 2, 3, 4, 5, 6].forEach((i) =>
          rule(-94, -48 + i * 10, 89 - i * 5, "#b9b5a3"),
        );
      }
      if (mat.type === "result") {
        context.strokeStyle = "#7f9e88";
        context.lineWidth = 0.8;
        context.strokeRect(-96, -64, 190, 126);
        type("MNEMOSYNE", -85, -46, 8, "#385745", "Mono");
        type("RECALL", 56, -46, 8, "#385745", "Mono");
        rule(-85, -37, 167, "#8aa68e");
        type("Scroll fix", -87, 14, 35, "#244b37", "Studio", "580");
        type("Portfolio commit", -84, 39, 10, "#30553e", "Studio", "500");
        rule(42, 25, 37, "#6e8f74");
        type("75fac24", 42, 38, 7, "#486b51", "Mono");
      }
    });
  });
}
// The masthead specimen follows native scroll, leans a few degrees toward a
// fine pointer, and rests between updates.
function requestDraw() {
  if (frameId || !inView) return;
  frameId = requestAnimationFrame(() => {
    frameId = 0;
    const gap = leanTarget - lean;
    lean = Math.abs(gap) > 0.001 ? lean + gap * 0.16 : leanTarget;
    render();
    if (lean !== leanTarget) requestDraw();
  });
}
const specimenLink = canvas.closest(".art-link");
specimenLink.addEventListener("pointermove", (event) => {
  if (!finePointer.matches || prefersStill.matches) return;
  const box = specimenLink.getBoundingClientRect();
  leanTarget = ((event.clientX - box.left) / box.width - 0.5) * 0.3;
  requestDraw();
});
specimenLink.addEventListener("pointerleave", () => {
  leanTarget = 0;
  requestDraw();
});
new ResizeObserver(requestDraw).observe(canvas);
new IntersectionObserver((entries) => {
  inView = entries[0].isIntersecting;
  if (inView) requestDraw();
}).observe(canvas);
addEventListener(
  "scroll",
  () => {
    if (inView && !prefersStill.matches) requestDraw();
  },
  { passive: true },
);
prefersStill.addEventListener("change", requestDraw);
document.fonts.ready.then(requestDraw);
render();

const memoryLink = document.querySelector(".art-link");
const savedSource = document.querySelector(".saved-source");
function openLinkedMemoryTest() {
  if (location.hash === "#memory-test") savedSource.open = true;
}
memoryLink.addEventListener("click", (event) => {
  if (!event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey)
    savedSource.open = true;
});
openLinkedMemoryTest();
window.addEventListener("hashchange", openLinkedMemoryTest);

function openLegacyVideoLink() {
  if (location.hash === "#videos" || location.hash === "#studio") {
    document.querySelector(".film-list").open = true;
    const target = document.querySelector(location.hash);
    requestAnimationFrame(() => target.scrollIntoView({ block: "nearest" }));
  }
}
openLegacyVideoLink();
window.addEventListener("hashchange", openLegacyVideoLink);

function enableVideoPlayback() {
  const dialog = document.getElementById("video-dialog");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const title = dialog.querySelector("#video-title");
  const mount = dialog.querySelector("#video-player");
  const source = dialog.querySelector("#video-source");
  let opener;
  document.querySelector(".film-list").addEventListener("click", (event) => {
    const link = event.target.closest("a[data-video]");
    if (
      !link ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const id = new URL(link.href).searchParams.get("v");
    if (!id) return;
    event.preventDefault();
    opener = link;
    title.textContent = link.textContent.replace(/\s*↗\s*$/, "").trim();
    source.href = link.href;
    const frame = document.createElement("iframe");
    frame.title = title.textContent;
    frame.src =
      "https://www.youtube-nocookie.com/embed/" +
      encodeURIComponent(id) +
      "?autoplay=1&playsinline=1";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
    frame.referrerPolicy = "strict-origin-when-cross-origin";
    mount.replaceChildren(frame);
    dialog.showModal();
  });
  dialog.addEventListener("close", () => {
    mount.replaceChildren();
    opener?.focus({ preventScroll: true });
  });
}
enableVideoPlayback();

// Reveal on enter. Statements marked data-split are wrapped word by word so each
// word can rise out of its line; data-split="chars" titles are wrapped letter by
// letter; data-type labels fade on one character at a time. Everything is
// unwrapped again once it has settled. Anything already on screen at load is
// left as authored, and so is everything when motion is reduced or this script
// does not run.
function enableReveals() {
  if (prefersStill.matches || !("IntersectionObserver" in window)) return;
  const box = (name, ...content) => {
    const node = document.createElement("span");
    if (name) node.className = name;
    node.append(...content);
    return node;
  };
  const textsIn = (root, skipLinks) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        !node.data.trim() || (skipLinks && node.parentElement.closest("a"))
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    return texts;
  };
  // Letters in their own boxes lose the font's kerning. Each pair's spacing is
  // measured before the split and put back as a margin, so nothing shifts when
  // the plain text returns.
  const wrapWords = (root) => {
    const byLetter = root.dataset.split === "chars";
    const range = document.createRange();
    const pairs = [];
    let count = 0;
    for (const text of textsIn(root, true)) {
      let at = 0;
      const parts = text.data
        .split(/(\s+)/)
        .filter(Boolean)
        .map((part) => {
          const from = at;
          at += part.length;
          if (!part.trim()) return " ";
          if (!byLetter) return box("word", box("", part));
          let before = 0;
          const letters = [...part].map((letter, n) => {
            range.setStart(text, from + n);
            range.setEnd(text, from + n + 1);
            const left = range.getBoundingClientRect().left;
            const node = box("ch", letter);
            node.style.setProperty("--c", count++);
            if (n) pairs.push([node, left - before]);
            before = left;
            return node;
          });
          return box("word", box("", ...letters));
        });
      text.replaceWith(...parts);
    }
    for (const link of root.querySelectorAll("a")) {
      const word = box("word", box(""));
      link.replaceWith(word);
      word.firstChild.append(link);
    }
    const gaps = pairs.map(
      ([node]) =>
        node.getBoundingClientRect().left -
        node.previousSibling.getBoundingClientRect().left,
    );
    pairs.forEach(([node, natural], n) => {
      const kern = natural - gaps[n];
      if (Math.abs(kern) > 0.05) node.style.marginLeft = `${kern.toFixed(2)}px`;
    });
  };
  const wrapTicks = (root) => {
    let count = 0;
    for (const text of textsIn(root))
      text.replaceWith(
        ...[...text.data].map((letter) => {
          if (!letter.trim()) return letter;
          const node = box("tick", letter);
          node.style.setProperty("--c", count++);
          return node;
        }),
      );
  };
  // Words on one line share a line number and count along it. Returns the
  // longest delay, in milliseconds, that the stylesheet will derive from them.
  const numberWords = (root) => {
    let line = -1;
    let along = 0;
    let top = null;
    let longest = root.querySelectorAll(".ch").length * 26;
    for (const word of root.querySelectorAll(".word")) {
      const y = Math.round(word.getBoundingClientRect().top);
      if (top === null || Math.abs(y - top) > 4) {
        top = y;
        line += 1;
        along = 0;
      }
      word.style.setProperty("--i", line);
      word.style.setProperty("--w", along);
      longest = Math.max(longest, line * 80 + along * 26);
      along += 1;
    }
    return longest;
  };
  const unwrap = (root) => {
    for (const word of root.querySelectorAll(".word"))
      word.replaceWith(
        ...(word.querySelector(".ch")
          ? [word.textContent]
          : word.firstChild.childNodes),
      );
    for (const tick of root.querySelectorAll(".tick"))
      tick.replaceWith(tick.textContent);
    root.normalize();
  };
  const splitsIn = (item) =>
    item.matches("[data-split]")
      ? [item]
      : [...item.querySelectorAll("[data-split]")];

  // The opening statement joins the masthead sequence while CSS still holds it
  // hidden; if this script arrives later than that, it stays a plain fade.
  const intro = document.querySelector(".intro[data-split]");
  const hold = intro?.getAnimations?.()[0];
  if (hold && hold.currentTime !== null && hold.currentTime < 380) {
    wrapWords(intro);
    const longest = numberWords(intro);
    intro.style.setProperty("--t", `${400 - hold.currentTime}ms`);
    setTimeout(() => unwrap(intro), 1700 + longest);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const item = entry.target;
        observer.unobserve(item);
        const longest = Math.max(600, ...splitsIn(item).map(numberWords));
        item.classList.replace("pending", "in");
        setTimeout(() => unwrap(item), 1300 + longest);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  // Wait for the faces: kerning measured against a fallback font would be wrong.
  document.fonts.ready.then(() => {
    for (const item of document.querySelectorAll("[data-reveal]")) {
      if (item.getBoundingClientRect().top < innerHeight) continue;
      splitsIn(item).forEach(wrapWords);
      item.querySelectorAll("[data-type]").forEach(wrapTicks);
      item.classList.add("pending");
      observer.observe(item);
    }
  });
}
enableReveals();
