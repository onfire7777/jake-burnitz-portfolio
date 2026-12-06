// The page works without this file. It adds three things: videos open in a
// dialog instead of leaving the site, a link straight to the Mnemosyne answer
// opens it, and the coloured sheets slide over one another on scroll.

function enableVideoPlayback() {
  const dialog = document.getElementById("video-dialog");
  if (!dialog || typeof dialog.showModal !== "function") return;
  const title = dialog.querySelector("#video-title");
  const mount = dialog.querySelector("#video-player");
  const source = dialog.querySelector("#video-source");
  let opener;
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[data-video]");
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
    const named = link.querySelector(".film-title") ?? link;
    title.textContent =
      named === link && link.id === "studio"
        ? "BurnOS demo"
        : named.textContent.trim();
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

// A link straight to the Mnemosyne answer opens it.
function openLinkedAnswer() {
  if (location.hash !== "#memory-test") return;
  const answer = document.getElementById("memory-test");
  const ask = answer?.closest("details");
  if (!ask) return;
  ask.open = true;
  requestAnimationFrame(() => ask.scrollIntoView({ block: "center" }));
}
openLinkedAnswer();
addEventListener("hashchange", openLinkedAnswer);

// Each sheet stops when its end reaches the bottom of the window, and the next
// one slides over it. The sticking itself is CSS; this measures each sheet,
// and puts a sheet back in its place once the reader is well past it, so that
// find-in-page, links and the Tab key reach it where it really is.
function stackSheets() {
  const sheets = [...document.querySelectorAll("main > .sheet")];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  if (
    sheets.length < 2 ||
    !("ResizeObserver" in window) ||
    !("IntersectionObserver" in window)
  )
    return;
  const sizes = new ResizeObserver((entries) => {
    for (const entry of entries)
      entry.target.style.setProperty(
        "--h",
        entry.target.offsetHeight + "px",
      );
  });
  // A sheet is "past" once the top of the next one is half a window above
  // the top of the window: by then it has been fully covered for a while.
  // The marker reaches from that top edge all the way up the page, so it is
  // out of view exactly then, however the reader got there.
  const edges = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const covered = entry.target.parentElement.previousElementSibling;
        covered.classList.toggle("is-past", !entry.isIntersecting);
      }
    },
    { rootMargin: "50% 0px 0px 0px" },
  );
  for (const [index, sheet] of sheets.entries()) {
    sheet.style.setProperty("--h", sheet.offsetHeight + "px");
    sizes.observe(sheet);
    if (!index) continue;
    const edge = document.createElement("i");
    edge.className = "edge";
    edge.setAttribute("aria-hidden", "true");
    sheet.append(edge);
    edges.observe(edge);
  }
  document.documentElement.classList.toggle("stack", !calm.matches);
  // Keyboard focus never lands underneath the sheet that is sliding over, or
  // above the window in a sheet that has stopped. The sheet that holds the
  // focus goes back to its place in the page, like one the reader is past,
  // and the focused control is then brought into view the ordinary way.
  function hold(target) {
    const sheet = target?.closest?.("main > .sheet");
    const byKeyboard = Boolean(sheet) && target.matches(":focus-visible");
    for (const other of sheets)
      other.classList.toggle("is-held", byKeyboard && other === sheet);
    if (byKeyboard)
      requestAnimationFrame(() =>
        target.scrollIntoView({ block: "nearest", behavior: "instant" }),
      );
  }
  document.addEventListener("focusin", (event) => hold(event.target));
  document.addEventListener("focusout", (event) => {
    if (!event.relatedTarget) hold(null);
  });
  calm.addEventListener("change", () =>
    document.documentElement.classList.toggle("stack", !calm.matches),
  );
}
stackSheets();

// The likeness turns with the scroll: he faces the reader at the top of the
// page and has turned his back by the time the next sheet has risen to his
// chin. The turn is 48 cut-out frames of a recording, packed eight to a sheet
// (artwork/likeness/pack.py). They are fetched once the page has loaded and
// decoded off the main thread; until then, and for readers who ask for less
// motion or less data, he is the still picture. A frame is one small drawImage,
// made only when the scroll has moved him on to another frame.
function turnLikeness() {
  const figure = document.querySelector(".likeness");
  const canvas = figure?.querySelector("canvas");
  const sheet = figure?.closest(".sheet");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  if (
    !canvas ||
    !sheet ||
    !("createImageBitmap" in window) ||
    !("ResizeObserver" in window) ||
    calm.matches ||
    navigator.connection?.saveData
  )
    return;
  const COUNT = 48,
    PER = 8,
    COLUMNS = 4;
  const size = matchMedia("(max-width: 900px)").matches ? "s" : "l";
  const width = size === "s" ? 480 : 640,
    height = size === "s" ? 387 : 516;
  const pen = canvas.getContext("2d");
  let frames,
    travel = 0,
    end = 1,
    shown = 0,
    waiting = false;
  // The scroll by which he has turned his back: when the sheet sliding over
  // this one reaches his chin, or, on a window so short that he leaves by the
  // top of it first, just before his head gets there. This sheet scrolls
  // until its foot meets the foot of the window and then stays, and the next
  // one rises a pixel for every pixel scrolled. How far it scrolls first is
  // read from its own sticky offset, which is in small-window units and so
  // does not change as a phone's address bar comes and goes.
  function measure() {
    const box = figure.getBoundingClientRect();
    const head = box.top - sheet.getBoundingClientRect().top;
    const offset = -parseFloat(getComputedStyle(sheet).top);
    if (Number.isFinite(offset)) travel = offset;
    const covered = sheet.offsetHeight + travel - head - box.height * 0.4;
    end = Math.max(1, travel > head - 16 ? head - 16 : covered);
    turn();
  }
  function draw() {
    waiting = false;
    // A reader who asks for less motion part-way through gets the still back.
    const frame = calm.matches
      ? 0
      : Math.round(Math.min(1, Math.max(0, scrollY / end)) * (COUNT - 1));
    if (frame === shown) return;
    shown = frame;
    figure.classList.toggle("is-turning", frame > 0);
    if (!frame) return;
    pen.clearRect(0, 0, width, height);
    pen.drawImage(frames[frame], 0, 0);
  }
  function turn() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(draw);
  }
  async function load() {
    try {
      const sheets = await Promise.all(
        Array.from({ length: COUNT / PER }, async (_, n) => {
          const answer = await fetch(
            `assets/likeness/turn-${size}-${n}.webp?v=4e63ce75a1`,
          );
          if (!answer.ok) throw new Error(answer.status);
          return createImageBitmap(await answer.blob());
        }),
      );
      // One small picture per frame, so no step of the turn has a whole
      // sheet to hand to the graphics chip.
      frames = await Promise.all(
        Array.from({ length: COUNT }, (_, frame) => {
          const place = frame % PER;
          return createImageBitmap(
            sheets[(frame - place) / PER],
            (place % COLUMNS) * width,
            Math.floor(place / COLUMNS) * height,
            width,
            height,
          );
        }),
      );
      for (const one of sheets) one.close();
    } catch {
      return; // he stays the still picture
    }
    canvas.width = width;
    canvas.height = height;
    canvas.hidden = false;
    new ResizeObserver(measure).observe(sheet);
    addEventListener("resize", measure);
    addEventListener("scroll", turn, { passive: true });
    calm.addEventListener("change", turn);
  }
  if (document.readyState === "complete") load();
  else addEventListener("load", load, { once: true });
}
turnLikeness();
