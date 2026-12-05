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
