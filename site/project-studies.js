// Posters and the WebGL view share the same physical models and camera. One
// canvas moves between studies; only the visible, changing pose costs a frame.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
const states = new Map();
const visible = new Set();
const clamp = (value) => Math.max(0, Math.min(1, value));
let studio,
  loading,
  failed = false,
  active,
  frame = 0,
  lastDraw = 0,
  slow = 0;

function still() {
  return reduced.matches || navigator.connection?.saveData === true || failed;
}
function fallback(state) {
  const variant = state.pressed ? "-open" : "";
  const source = `assets/developer/study-${state.name}${variant}.webp${state.posterVersion}`;
  if (state.image.getAttribute("src") !== source) state.image.src = source;
}
function releaseCanvas() {
  if (active) active.stage.classList.remove("study-live");
  studio?.canvas.remove();
  active = null;
}
function requestDraw() {
  if (!frame && !document.hidden && !still() && visible.size)
    frame = requestAnimationFrame(draw);
}
// A browser with no graphics chip to draw on takes a sixth of a second over
// each frame of an object, and scrolling stutters for it. Four slow frames in
// a row and the page keeps to the two stills for the rest of the visit.
function watch(drawn) {
  requestAnimationFrame((next) => {
    slow = next - drawn > 50 ? slow + 1 : 0;
    if (slow < 4 || failed) return;
    failed = true;
    releaseCanvas();
  });
}
function prepare() {
  if (studio || still()) return Promise.resolve();
  loading ??= (async () => {
    try {
      const { createStudio } = await import(
        "./assets/developer/study-engine.js"
      );
      if (still()) return;
      studio = await createStudio();
      studio.canvas.addEventListener("webglcontextlost", () => {
        failed = true;
        releaseCanvas();
      });
    } catch {
      // Both authored poses stay usable when the browser cannot allocate WebGL.
      failed = true;
      releaseCanvas();
    } finally {
      loading = null;
      requestDraw();
    }
  })();
  return loading;
}
function draw(now) {
  frame = 0;
  if (document.hidden || still() || !visible.size) {
    releaseCanvas();
    return;
  }
  if (!studio) {
    void prepare();
    return;
  }
  if (now - lastDraw < 32) {
    requestDraw();
    return;
  }
  let chosen,
    box,
    distance = Infinity;
  for (const state of visible) {
    const rect = state.stage.getBoundingClientRect();
    const middle = Math.abs((rect.top + rect.bottom - innerHeight) / 2);
    if (middle < distance) {
      chosen = state;
      box = rect;
      distance = middle;
    }
  }
  if (!chosen || !box.width || !box.height) return;
  const scroll = clamp((innerHeight - box.top) / (innerHeight + box.height));
  // The object runs most of its action while the stage crosses the middle of
  // the viewport, so the movement is plain to see. The control completes it.
  const travel = clamp((scroll - 0.2) / 0.5);
  const target = chosen.pressed
    ? 1
    : 0.04 + travel * travel * (3 - 2 * travel) * 0.84;
  if (active !== chosen) {
    releaseCanvas();
    active = chosen;
    chosen.stage.append(studio.canvas);
    chosen.phase = chosen.pressed ? 1 : 0.15;
    chosen.drawn = null;
  }
  // Scroll follows position directly. The discrete button gets a short damped
  // movement, independent of scroll direction. No animation runs at rest.
  if (chosen.buttonMoving) {
    chosen.phase +=
      (target - chosen.phase) *
      (1 - Math.exp(-Math.min(65, now - lastDraw) / 72));
    if (Math.abs(chosen.phase - target) < 0.004) chosen.buttonMoving = false;
  } else chosen.phase = target;
  // A fine pointer over the stage turns the object a few degrees toward it,
  // with the same damping, and the loop stops once the lean has settled.
  const leanGap = chosen.leanTarget - chosen.lean;
  const leaning = Math.abs(leanGap) > 0.001;
  chosen.lean = leaning
    ? chosen.lean + leanGap * (1 - Math.exp(-Math.min(65, now - lastDraw) / 110))
    : chosen.leanTarget;
  const turn = (scroll - 0.5) * 0.3 + chosen.lean;
  const dpr = Math.min(devicePixelRatio || 1, 1.5, 1152 / box.width);
  const w = Math.round(box.width * dpr),
    h = Math.round(box.height * dpr);
  const previous = chosen.drawn;
  if (
    !previous ||
    Math.abs(previous.phase - chosen.phase) > 0.001 ||
    Math.abs(previous.turn - turn) > 0.0008 ||
    previous.w !== w ||
    previous.h !== h
  ) {
    try {
      studio.draw(chosen.name, chosen.phase, turn, w, h);
      chosen.stage.classList.add("study-live");
      chosen.drawn = { phase: chosen.phase, turn, w, h };
      lastDraw = now;
      watch(now);
    } catch {
      failed = true;
      releaseCanvas();
      return;
    }
  }
  if (chosen.buttonMoving || leaning) requestDraw();
}
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const state = states.get(entry.target);
    if (entry.isIntersecting) visible.add(state);
    else visible.delete(state);
  }
  if (!visible.size) releaseCanvas();
  else requestDraw();
});
for (const figure of document.querySelectorAll("[data-project-study]")) {
  const stage = figure.querySelector("[data-study-stage]"),
    image = stage?.querySelector("img");
  if (!image) continue;
  const state = {
    stage,
    image,
    posterVersion: new URL(image.src).search,
    name: figure.dataset.projectStudy,
    pressed: false,
    phase: 0.15,
    buttonMoving: false,
    lean: 0,
    leanTarget: 0,
  };
  states.set(stage, state);
  observer.observe(stage);
  stage.addEventListener("pointermove", (event) => {
    if (!finePointer.matches) return;
    const box = stage.getBoundingClientRect();
    state.leanTarget = ((event.clientX - box.left) / box.width - 0.5) * 0.16;
    requestDraw();
  });
  stage.addEventListener("pointerleave", () => {
    state.leanTarget = 0;
    requestDraw();
  });
  const control = figure.querySelector("[data-study-control]");
  if (!control) continue;
  const disclosure = control.closest("details");
  const setPose = (pressed) => {
    state.pressed = pressed;
    state.buttonMoving = true;
    fallback(state);
    requestDraw();
  };
  if (disclosure) {
    // A native disclosure exposes the source even without a GPU or JavaScript.
    if (disclosure.open) setPose(true);
    disclosure.addEventListener("toggle", () => setPose(disclosure.open));
  } else {
    control.hidden = false;
    control.addEventListener("click", () => {
      const pressed = !state.pressed;
      control.setAttribute("aria-pressed", String(pressed));
      setPose(pressed);
    });
  }
}
// Start the engine and draw each object once, small, while the page is idle
// after load. Compiling an object's shaders takes a long frame the first time
// it is drawn; this keeps that frame off the scroll that first reveals it,
// which on a phone is the first scroll of the visit.
const whenIdle = () =>
  new Promise((run) =>
    window.requestIdleCallback
      ? requestIdleCallback(run, { timeout: 2500 })
      : setTimeout(run, 400),
  );
async function warmUp() {
  await whenIdle();
  await prepare();
  for (const state of states.values()) {
    await whenIdle();
    if (!studio || failed) return;
    try {
      studio.draw(state.name, 0.15, 0, 96, 62);
      // The canvas is shared: put back whatever a visible study was showing.
      const shown = active?.drawn;
      if (shown)
        studio.draw(active.name, shown.phase, shown.turn, shown.w, shown.h);
    } catch {
      return;
    }
  }
}
if (document.readyState === "complete") void warmUp();
else addEventListener("load", warmUp, { once: true });
function updatePreference() {
  if (still()) releaseCanvas();
  else requestDraw();
}
addEventListener("scroll", requestDraw, { passive: true });
addEventListener("resize", requestDraw, { passive: true });
reduced.addEventListener("change", updatePreference);
navigator.connection?.addEventListener("change", updatePreference);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) requestDraw();
});
