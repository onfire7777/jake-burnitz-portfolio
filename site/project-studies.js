// Posters and the WebGL view share the same physical models and camera. One
// canvas moves between studies; only the visible, changing pose costs a frame.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
const states = new Map();
const visible = new Set();
const near = new Set();
const clamp = (value) => Math.max(0, Math.min(1, value));
let studio,
  loading,
  failed = false,
  active,
  frame = 0,
  lastDraw = 0,
  scrolled = 0,
  pace = 12,
  late = 0,
  slow = 0;

function still() {
  return reduced.matches || navigator.connection?.saveData === true || failed;
}
function fallback(state) {
  const variant = state.pressed ? "-open" : "";
  const source = `assets/developer/study-${state.name}${variant}.webp${state.posterVersion}`;
  if (state.image.getAttribute("src") !== source) state.image.src = source;
}
// Puts an object back to its still.
function shelve(state) {
  state.kept?.remove();
  state.stage.classList.remove("study-live");
  state.drawn = null;
}
function releaseCanvas() {
  for (const state of states.values()) shelve(state);
  studio?.canvas.remove();
  active = null;
}
function requestDraw() {
  if (!frame && !document.hidden && !still() && visible.size)
    frame = requestAnimationFrame(draw);
}
// An object is redrawn on every frame the page moves under it, at most once
// in 12 ms: every frame of a 60 Hz screen, every other one at 120 Hz. A device
// that cannot keep that up gets half as many. Once about four in ten of its
// recent drawn frames have run late, it keeps to that for the visit. A browser
// with no graphics chip to draw on takes a sixth of a second over each frame,
// and scrolling stutters for it. Four slow frames in a row and the page keeps
// to the two stills for the rest of the visit.
function watch(drawn) {
  requestAnimationFrame((next) => {
    const gap = next - drawn;
    late = late * 0.9 + (gap > 25 ? 0.1 : 0);
    if (late > 0.4) pace = 32;
    slow = gap > 50 ? slow + 1 : 0;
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
        "./assets/developer/study-engine.js?v=53ee54bdb4"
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
      primeNear();
      requestDraw();
    }
  })();
  return loading;
}
// An object is built, and its shaders compiled, before a frame of it is asked
// for, while the page carries on. Its still stays up until then.
function ready(state) {
  state.priming ??= studio.prime(state.name).then(
    () => {
      state.warm = true;
      requestDraw();
    },
    () => {
      failed = true;
      releaseCanvas();
    },
  );
  return state.priming;
}
function primeNear() {
  if (studio && !still()) for (const state of near) void ready(state);
}
// Where a stage is in its crossing of the window, and the pose that goes with
// it. The object runs its action while the stage comes up the window and is
// done as the top of the stage reaches the top of the window, so the finished
// pose is seen whole. A stage taller than the window runs until it is centred.
function measure(state) {
  const box = state.stage.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const scroll = clamp((innerHeight - box.top) / (innerHeight + box.height)),
    done = Math.min(
      0.7,
      Math.max(0.5, innerHeight / (innerHeight + box.height)),
    ),
    travel = clamp((scroll - 0.2) / (done - 0.2)),
    dpr = Math.min(devicePixelRatio || 1, 1.5, 1152 / box.width);
  return {
    top: box.top,
    // The control completes the action that scrolling runs most of.
    phase: state.pressed ? 1 : 0.04 + travel * travel * (3 - 2 * travel) * 0.84,
    turn: (scroll - 0.5) * 0.3,
    w: Math.round(box.width * dpr),
    h: Math.round(box.height * dpr),
  };
}
const differs = (drawn, pose) =>
  !drawn ||
  Math.abs(drawn.phase - pose.phase) > 0.001 ||
  Math.abs(drawn.turn - pose.turn) > 0.0008 ||
  drawn.w !== pose.w ||
  drawn.h !== pose.h;
// One canvas serves three objects. An object in view that the canvas is not on
// shows a copy of its own frame, so it never drops back to its still while
// part of it is showing.
function keep(state, pose) {
  const kept = (state.kept ??= document.createElement("canvas")),
    pen = kept.getContext("2d");
  if (!pen) return shelve(state);
  kept.className = "study-canvas";
  kept.width = pose.w;
  kept.height = pose.h;
  studio.draw(state.name, pose.phase, pose.turn, pose.w, pose.h);
  pen.drawImage(studio.canvas, 0, 0);
  state.stage.append(kept);
  state.stage.classList.add("study-live");
  state.drawn = pose;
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
  if (now - lastDraw < pace) {
    requestDraw();
    return;
  }
  // Sheets stack: the lowest stage in view is the one that is moving, and a
  // stage above it is being held in place while the next sheet slides over.
  // The canvas goes to the lowest. A held one keeps a copy of its frame.
  let chosen, place;
  const held = [];
  for (const state of visible) {
    if (!state.warm) {
      void ready(state);
      continue;
    }
    const at = measure(state);
    if (!at) continue;
    if (chosen && at.top < place.top) held.push([state, at]);
    else {
      if (chosen) held.push([chosen, place]);
      chosen = state;
      place = at;
    }
  }
  if (!chosen) return;
  let leaning;
  try {
    let copied = false;
    for (const [state, pose] of held) {
      if (state.kept?.isConnected && !differs(state.drawn, pose)) continue;
      keep(state, pose);
      copied = true;
    }
    if (active !== chosen) {
      chosen.kept?.remove();
      active = chosen;
      chosen.stage.append(studio.canvas);
      chosen.phase = chosen.pressed ? 1 : 0.15;
      chosen.drawn = null;
    }
    // Scroll follows position directly. The discrete button gets a short
    // damped movement, independent of scroll direction. No animation runs at
    // rest.
    if (chosen.buttonMoving) {
      chosen.phase +=
        (place.phase - chosen.phase) *
        (1 - Math.exp(-Math.min(65, now - lastDraw) / 72));
      if (Math.abs(chosen.phase - place.phase) < 0.004)
        chosen.buttonMoving = false;
    } else chosen.phase = place.phase;
    // A fine pointer over the stage turns the object a few degrees toward it,
    // with the same damping, and the loop stops once the lean has settled.
    const leanGap = chosen.leanTarget - chosen.lean;
    leaning = Math.abs(leanGap) > 0.001;
    chosen.lean = leaning
      ? chosen.lean + leanGap * (1 - Math.exp(-Math.min(65, now - lastDraw) / 110))
      : chosen.leanTarget;
    const pose = {
      phase: chosen.phase,
      turn: place.turn + chosen.lean,
      w: place.w,
      h: place.h,
    };
    // A copy made for a held object leaves that object's frame on the canvas.
    if (copied || differs(chosen.drawn, pose)) {
      studio.draw(chosen.name, pose.phase, pose.turn, pose.w, pose.h);
      chosen.stage.classList.add("study-live");
      chosen.drawn = pose;
      lastDraw = now;
      watch(now);
    }
  } catch {
    failed = true;
    releaseCanvas();
    return;
  }
  if (chosen.buttonMoving || leaning) requestDraw();
}
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const state = states.get(entry.target);
    if (entry.isIntersecting) visible.add(state);
    else {
      visible.delete(state);
      shelve(state);
    }
  }
  if (!visible.size) releaseCanvas();
  else requestDraw();
});
// A scroll that does not pause leaves no idle moment to get the next object
// ready in, so that is also done as its stage comes within a window's height.
const ahead = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      const state = states.get(entry.target);
      if (entry.isIntersecting) near.add(state);
      else near.delete(state);
    }
    primeNear();
  },
  { rootMargin: "100% 0px" },
);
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
  ahead.observe(stage);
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
// Start the engine while the page is idle after load. Then, in moments when
// nobody is scrolling, make each object ready and draw it once, which sends
// its geometry and lettering to the graphics card. That keeps the work of a
// first frame off the scroll that first reveals an object, which on a phone
// is the first scroll of the visit.
const whenIdle = () =>
  new Promise((run) =>
    window.requestIdleCallback
      ? requestIdleCallback(run, { timeout: 2500 })
      : setTimeout(run, 400),
  );
async function calm() {
  do await whenIdle();
  while (performance.now() - scrolled < 200);
}
async function warmUp() {
  await whenIdle();
  await prepare();
  for (const state of states.values()) {
    await calm();
    if (!studio || failed) return;
    await ready(state);
    await calm();
    if (failed) return;
    try {
      studio.draw(state.name, 0.15, 0);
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
addEventListener(
  "scroll",
  () => {
    scrolled = performance.now();
    requestDraw();
  },
  { passive: true },
);
addEventListener("resize", requestDraw, { passive: true });
reduced.addEventListener("change", updatePreference);
navigator.connection?.addEventListener("change", updatePreference);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) requestDraw();
});
