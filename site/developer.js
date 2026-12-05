// The page works without this file. It adds two things: videos open in a
// dialog instead of leaving the site, and a link straight to the Mnemosyne
// answer opens it.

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
