"""Minimal synchronous SolidCraft MCP client shared by the build scripts.

    from sc import SolidCraft
    with SolidCraft() as s:
        s.ex("solid.box", length=10, width=10, height=10, body_name="a")

Starts solidcraft-cli headless: the command comes from the environment variable SOLIDCRAFT_CLI,
else `solidcraft-cli` on PATH. SolidCraft may read and write only inside ROOT. Every call raises
on a tool error.

Two layouts, found from the files around this script:
  repository  <repo>/artwork/studies/solids/scripts/  ROOT = <repo>, OUT_DIR = artwork/studies/solids,
              lettering from artwork/type/wiegel/
  work folder <work>/scripts/                          ROOT = <work>, OUT_DIR = solids/, lettering from dafont/
"""
import json, os, shutil, subprocess, threading, queue, time, math

HERE = os.path.dirname(os.path.abspath(__file__))
_REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
IN_REPO = os.path.exists(os.path.join(_REPO, "artwork", "studies", "pack-solids.mjs"))
ROOT = _REPO if IN_REPO else os.path.dirname(HERE)
OUT_DIR = os.path.dirname(HERE) if IN_REPO else os.path.join(ROOT, "solids")
TYPE_DIR = os.path.join(ROOT, "artwork", "type", "wiegel") if IN_REPO else os.path.join(ROOT, "dafont", "preussischeiv44ausgabe3", "files")


def solidcraft_cli():
    cmd = os.environ.get("SOLIDCRAFT_CLI") or shutil.which("solidcraft-cli")
    if not cmd:
        raise SystemExit("set SOLIDCRAFT_CLI to the solidcraft-cli executable (or put solidcraft-cli on PATH)")
    return cmd
FINISH = {  # contract colours (brief section 2)
    "mint": "#b2cbb5", "teal": "#1f5a53", "ivory": "#f7efd9", "bone": "#e5ddc9", "brass": "#b7995a",
    "copper": "#c0784e", "steel": "#b2b4aa", "chrome": "#d9dcd6", "darkSteel": "#606963",
    "rubber": "#2b302c", "bakelite": "#1d1f1e", "paper": "#efe7d3", "buff": "#cbb588",
    "cloth0": "#d8ceb7", "cloth1": "#86927f", "cloth2": "#3e4440", "cloth3": "#c4b08a", "oxblood": "#7a1d2c",
}
METAL = {"brass": (1, .35), "copper": (1, .35), "steel": (1, .45), "chrome": (1, .12), "darkSteel": (1, .5)}
GLOSS = {"bakelite": .15, "rubber": .9, "paper": .85, "cloth0": .9, "cloth1": .9, "cloth2": .9, "cloth3": .9,
         "oxblood": .85, "buff": .8, "bone": .6, "mint": .4, "teal": .35, "ivory": .35}


class ToolError(RuntimeError):
    pass


class SolidCraft:
    def __init__(self, allow=(ROOT,), log=None, timeout=180):
        argv = [solidcraft_cli(), "mcp", "--headless"]
        for a in allow:
            argv += ["--allow-path", a]
        self.p = subprocess.Popen(argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, cwd=ROOT)
        self.q = queue.Queue()
        threading.Thread(target=lambda: [self.q.put(l) for l in self.p.stdout], daemon=True).start()
        self.n = 0
        self.timeout = timeout
        self.log = open(log, "w") if log else None
        self._rpc("initialize", {"protocolVersion": "2024-11-05", "capabilities": {},
                                 "clientInfo": {"name": "portfolio-build", "version": "1"}})
        self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def __enter__(self):
        return self

    def __exit__(self, *a):
        try:
            self.p.stdin.close(); self.p.wait(timeout=10)
        except Exception:
            self.p.kill()
        if self.log:
            self.log.close()

    def _send(self, o):
        self.p.stdin.write((json.dumps(o) + "\n").encode()); self.p.stdin.flush()

    def _rpc(self, method, params):
        self.n += 1
        rid = self.n
        self._send({"jsonrpc": "2.0", "id": rid, "method": method, "params": params})
        t0 = time.time()
        while time.time() - t0 < self.timeout:
            try:
                line = self.q.get(timeout=0.5)
            except queue.Empty:
                if self.p.poll() is not None:
                    raise ToolError(f"solidcraft exited rc={self.p.returncode}")
                continue
            m = json.loads(line)
            if m.get("id") == rid:
                if "error" in m:
                    raise ToolError(str(m["error"]))
                return m["result"]
        raise ToolError(f"timeout on {method}")

    def call(self, tool, **args):
        r = self._rpc("tools/call", {"name": tool, "arguments": args})
        c = r.get("content", [])
        text = next((x["text"] for x in c if x.get("type") == "text"), None)
        if self.log:
            self.log.write(json.dumps({"tool": tool, "args": args, "error": r.get("isError"),
                                       "reply": (text or "")[:2000]}) + "\n"); self.log.flush()
        if r.get("isError"):
            raise ToolError(f"{tool} {json.dumps(args)[:400]} -> {text}")
        try:
            return json.loads(text) if text else r
        except Exception:
            return text

    def ex(self, command, **params):
        return self.call("execute", command=command, params=params, verbose=False)

    def batch(self, steps):
        """steps: list of (command, params). All-or-nothing."""
        return self.call("batch", commands=[{"command": c, "params": p} for c, p in steps], verbose=False)

    # ---- helpers ---------------------------------------------------------
    def color(self, body):
        fin = body.rsplit(".", 1)[1]
        met, rough = METAL.get(fin, (0, GLOSS.get(fin, .5)))
        self.ex("appearance.assign", bodies=[body], color=FINISH[fin], name=fin,
                pbr={"metallic": met, "roughness": rough, "dielectric_ior": 1.5})

    def bodies(self):
        return {b["name"]: b for b in self.call("measure", summary=True)["bodies"]}

    def shot(self, path, eye, target, w=1600, h=1100, fov=0.0, zoom=1.0):
        """Model render from eye looking at target. yaw/pitch derived from the eye vector."""
        dx, dy, dz = (eye[i] - target[i] for i in range(3))
        dist = math.sqrt(dx * dx + dy * dy + dz * dz)
        # yaw = heading of the line of sight (target - eye): 0 along +Y, pi/2 along +X; pitch = eye elevation
        cam = {"target": list(target), "yaw": math.atan2(-dx, -dy), "pitch": math.asin(dz / dist),
               "distance": dist}
        self.ex("view.perspective", enabled=bool(fov))
        if fov:
            cam["fov"] = fov
        if zoom:  # orthographic: the framed size follows the camera distance, not the eye point
            cam["distance"] = dist / zoom
        return self.call("screenshot", source="model", camera=cam, width=w, height=h,
                         grid=False, axes=False, path=path)
