(() => {
  const dock = document.querySelector(".sound");
  if (!dock) return;
  const toggle = dock.querySelector(".sound-toggle");
  const panel = dock.querySelector("#music");
  const mount = dock.querySelector("#spotify");
  const origin = "https://open.spotify.com";
  let player;
  let ready = false;
  let attemptOnArrival = true;

  function requestPlayback() {
    if (ready && !document.hidden) {
      player.contentWindow?.postMessage({ command: "play" }, origin);
    }
  }

  function loadPlayer() {
    if (player) return;
    player = document.createElement("iframe");
    player.title = "Lose You by Drake on Spotify";
    player.src = origin + "/embed/track/2Na0z2gfN67Rzf0vp74Wi3?theme=0&utm_source=iframe-api";
    player.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
    player.width = "304";
    player.height = "80";
    player.referrerPolicy = "strict-origin-when-cross-origin";
    mount.replaceChildren(player);
  }

  function hidePlayer() {
    attemptOnArrival = false;
    ready = false;
    mount.replaceChildren();
    player = undefined;
    panel.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open soundtrack player for Lose You by Drake");
    dock.classList.remove("is-playing");
  }

  toggle.addEventListener("click", () => {
    if (!panel.hidden) {
      hidePlayer();
      return;
    }
    panel.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Close soundtrack and stop playback");
    loadPlayer();
    if (!dock.classList.contains("is-playing")) requestPlayback();
  });

  window.addEventListener("message", event => {
    if (!player || event.origin !== origin || event.source !== player.contentWindow) return;
    if (event.data?.type === "ready") {
      ready = true;
      event.source.postMessage({ command: "load_complete_ack" }, origin);
      requestPlayback();
    }
    if (event.data?.type === "playback_update") {
      const state = event.data.payload;
      const playing = state?.isPaused === false && !state.isBuffering && state.position > 0;
      dock.classList.toggle("is-playing", playing);
      if (playing) attemptOnArrival = false;
    }
  });

  dock.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    hidePlayer();
    toggle.focus({ preventScroll: true });
  });

  document.addEventListener("click", event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("[data-film],[data-video]")) {
      hidePlayer();
    } else if (attemptOnArrival && ready && event.isTrusted &&
               !target.closest(".sound,a[href]:not([href^='#'])")) {
      attemptOnArrival = false;
      requestPlayback();
    }
  });

  // Keep Spotify off the first render. A click on the pill can open it immediately.
  function scheduleArrival() {
    const loadIfVisible = () => {
      if (attemptOnArrival && !document.hidden) loadPlayer();
    };
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(loadIfVisible, { timeout: 3000 });
    } else {
      window.setTimeout(loadIfVisible, 900);
    }
  }
  if (document.readyState === "complete") scheduleArrival();
  else window.addEventListener("load", scheduleArrival, { once: true });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && attemptOnArrival) {
      loadPlayer();
      requestPlayback();
    }
  });
})();
