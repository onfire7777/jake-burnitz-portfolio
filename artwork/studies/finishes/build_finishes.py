"""Four seamless finish tiles built in MaterialCraft: wrinkle, hammertone, cloth, brushed.
Each: 512 x 512 tangent-space normal (OpenGL, green up) + grey roughness (+ height), the graph saved
beside them, a lit preview and a half-tile-offset seam check.  Run: python3 -I scripts/build_finishes.py

Paths: the tiles, graphs and seeds go to finishes/ beside this script's parent folder (the work folder's
finishes/, or artwork/studies/finishes/ in the repository). MaterialCraft comes from MATERIALCRAFT_CLI,
else materialcraft-cli on PATH. The seed images are regenerated on every run from fixed seeds (11, 23,
37), byte for byte the same each time, so the package's resources/ folder need not be kept.

This install of MaterialCraft has only its atomic nodes (no noise generators: the SBS library is not
installed), so the graphs start from seed images written here: tileable white noise (independent
pixels, so it repeats without a seam) and, for the cloth, an SVG plain-weave tile. Everything after
the seeds (blurs, warps, curves, levels, blends, normals, roughness) is MaterialCraft.
"""
import json, os, random, struct, subprocess, sys, threading, queue, time, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "finishes")
N = 512


# ---------------------------------------------------------------- PNG in/out (stdlib only)
def write_png(path, w, h, rows, channels=1):
    raw = b"".join(b"\x00" + bytes(r) for r in rows)
    ct = {1: 0, 3: 2, 4: 6}[channels]
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, ct, 0, 0, 0))
                + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def read_png(path):
    d = open(path, "rb").read()
    assert d[:8] == b"\x89PNG\r\n\x1a\n"
    i, idat, w = 8, b"", None
    while i < len(d):
        ln, t = struct.unpack(">I4s", d[i:i + 8]); body = d[i + 8:i + 8 + ln]; i += 12 + ln
        if t == b"IHDR":
            w, h, bd, ct = struct.unpack(">IIBB", body[:10]); assert bd in (8, 16), bd
            ch = {0: 1, 2: 3, 4: 2, 6: 4}[ct]; bpp = ch * bd // 8
        elif t == b"IDAT":
            idat += body
    raw = zlib.decompress(idat); stride = w * bpp; rows, prev, p = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[p]; line = bytearray(raw[p + 1:p + 1 + stride]); p += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0; b = prev[x]; c = prev[x - bpp] if x >= bpp else 0
            if f == 1: line[x] = (line[x] + a) & 255
            elif f == 2: line[x] = (line[x] + b) & 255
            elif f == 3: line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line); prev = line
    step = bd // 8
    return w, h, ch, [[r[x * bpp: x * bpp + bpp: step] for x in range(w)] for r in rows]   # high byte only


def seam_check(path, name):
    """Half-tile offset image + numbers: mean |edge difference| vs mean |neighbour difference| inside."""
    w, h, ch, px = read_png(path)
    rolled = [[px[(y + h // 2) % h][(x + w // 2) % w] for x in range(w)] for y in range(h)]
    write_png(os.path.join(OUT, name + "_offset.png"), w, h, [[v for p in r for v in p] for r in rolled], ch)
    d = lambda a, b: sum(abs(a[i] - b[i]) for i in range(len(a))) / len(a)
    edge = (sum(d(px[y][w - 1], px[y][0]) for y in range(h)) + sum(d(px[h - 1][x], px[0][x]) for x in range(w))) / (w + h)
    inner = (sum(d(px[y][w // 2 - 1], px[y][w // 2]) for y in range(h)) + sum(d(px[h // 2 - 1][x], px[h // 2][x]) for x in range(w))) / (w + h)
    return round(edge, 2), round(inner, 2)


def seeds():
    for name, seed in (("noise_a", 11), ("noise_b", 23), ("noise_c", 37)):
        r = random.Random(seed)
        write_png(os.path.join(OUT, "seeds", name + ".png"), N, N, [[r.randrange(256) for _ in range(N)] for _ in range(N)])
    # plain weave: 64 threads each way (8 px = 0.3125 mm at 20 mm per tile), over/under alternating
    t, cells = 8, []
    for j in range(N // t):
        for i in range(N // t):
            if (i + j) % 2 == 0:
                cells.append(f'<rect x="{i*t+0.6}" y="{j*t-0.5}" width="{t-1.2}" height="{t+1}" rx="1.2" fill="url(#v)"/>')
            else:
                cells.append(f'<rect x="{i*t-0.5}" y="{j*t+0.6}" width="{t+1}" height="{t-1.2}" ry="1.2" fill="url(#h)"/>')
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}">
<defs>
<linearGradient id="v" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a3a3a"/><stop offset="0.5" stop-color="#ffffff"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
<linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a3a3a"/><stop offset="0.5" stop-color="#f0f0f0"/><stop offset="1" stop-color="#3a3a3a"/></linearGradient>
</defs>
<rect width="{N}" height="{N}" fill="#2a2a2a"/>
{chr(10).join(cells)}
</svg>'''
    open(os.path.join(OUT, "seeds", "weave.svg"), "w").write(svg)   # kept for reference; MaterialCraft refuses SVG import over automation
    # the same weave as a bitmap seed: rounded thread cross-section, a little rise over each crossing
    import math as m
    rows = []
    for y in range(N):
        row = []
        for x in range(N):
            i, j, u, v = x // t, y // t, (x % t + 0.5) / t, (y % t + 0.5) / t
            across, along = (u, v) if (i + j) % 2 == 0 else (v, u)
            val = 0.16 + 0.84 * (m.sin(m.pi * across) ** 0.7) * (0.82 + 0.18 * m.sin(m.pi * along))
            row.append(int(round(255 * val)))
        rows.append(row)
    write_png(os.path.join(OUT, "seeds", "weave.png"), N, N, rows)


# ---------------------------------------------------------------- MaterialCraft client
class MC:
    def __init__(self):
        import shutil
        cmd = os.environ.get("MATERIALCRAFT_CLI") or shutil.which("materialcraft-cli")
        if not cmd:
            raise SystemExit("set MATERIALCRAFT_CLI to the materialcraft-cli executable (or put it on PATH)")
        self.p = subprocess.Popen([cmd, "mcp", "--read-root", OUT, "--write-root", OUT], stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, cwd=OUT)
        self.q = queue.Queue(); threading.Thread(target=lambda: [self.q.put(l) for l in self.p.stdout], daemon=True).start()
        self.n = 0
        self.rpc("initialize", {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "finishes", "version": "1"}})
        self.p.stdin.write(b'{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); self.p.stdin.flush()

    def rpc(self, m, params):
        self.n += 1; rid = self.n
        self.p.stdin.write((json.dumps({"jsonrpc": "2.0", "id": rid, "method": m, "params": params}) + "\n").encode()); self.p.stdin.flush()
        t0 = time.time()
        while time.time() - t0 < 300:
            try:
                l = self.q.get(timeout=0.5)
            except queue.Empty:
                if self.p.poll() is not None:
                    raise RuntimeError("materialcraft exited")
                continue
            r = json.loads(l)
            if r.get("id") == rid:
                if "error" in r:
                    raise RuntimeError(r["error"])
                return r["result"]
        raise RuntimeError("timeout " + m)

    def t(self, _tool, **a):
        name = _tool
        r = self.rpc("tools/call", {"name": name, "arguments": a})
        txt = next((c.get("text") for c in r.get("content", []) if c.get("type") == "text"), None)
        if r.get("isError"):
            raise RuntimeError(f"{name} {json.dumps(a)[:300]} -> {txt}")
        try:
            return json.loads(txt) if txt else r
        except Exception:
            return txt

    def render(self, path, **a):
        """view_render returns the PNG inline: decode it to `path`."""
        import base64
        r = self.rpc("tools/call", {"name": "view_render", "arguments": a})
        if r.get("isError"):
            raise RuntimeError("view_render -> " + str(r.get("content"))[:300])
        img = next(c for c in r["content"] if c.get("type") == "image")
        open(path, "wb").write(base64.b64decode(img["data"]))
        return path

    def node(self, d, src=None, **params):
        kw = {"def": d}
        if params:
            kw["params"] = params
        if src is not None:
            kw["connectFrom"] = {"node": src}
        return self.t("node_add", **kw)["id"]

    def wire(self, a, b, port=None):
        kw = {"from": a, "to": b}
        if port:
            kw["toPort"] = port
        self.t("node_connect", **kw)

    def close(self):
        self.p.stdin.close(); self.p.wait(timeout=10)


def build_wrinkle(mc):
    n = mc.node("bitmap", None, resource="noise_a")
    b1 = mc.node("blur", n, intensity=2.2)
    l1 = mc.node("levels", b1, in_low=[0.36] * 4, in_high=[0.64] * 4)
    ridge = mc.node("curve", l1)
    mc.t("node_param", id=ridge, param="curve", value=[[0, 0], [0.5, 1], [1, 0]])        # raised crests where the noise crosses mid
    nb = mc.node("bitmap", None, resource="noise_b")
    wb = mc.node("blur", nb, intensity=6)
    warp = mc.node("warp", ridge, intensity=3)
    mc.wire(wb, warp, "gradient")
    soft = mc.node("blur", warp, intensity=1.0)
    h = mc.node("levels", soft, in_low=[0.0] * 4, in_high=[1.0] * 4, out_low=[0.15] * 4, out_high=[0.85] * 4)
    rough = mc.node("levels", h, out_low=[0.52] * 4, out_high=[0.38] * 4)                  # crests a little glossier
    return h, rough, 1.6


def build_hammertone(mc):
    """Sparse seed dots (the brightest specks of a lightly blurred noise) grown into round dimples by
    the distance node: each dot is the bottom of a cup about 4 mm across; a fine overlay on top."""
    n = mc.node("bitmap", None, resource="noise_c")
    b = mc.node("blur", n, intensity=0.8)
    dots = mc.node("levels", b, in_low=[0.745] * 4, in_high=[0.75] * 4)
    dist = mc.node("distance", None, distance=28)
    mc.wire(dots, dist, "mask")
    cup = mc.node("curve", dist)
    mc.t("node_param", id=cup, param="curve", value=[[0, 1], [0.35, 0.86], [0.7, 0.35], [1, 0]])   # 1 = rim, 0 = dimple floor
    soft = mc.node("blur", cup, intensity=1.2)
    nf = mc.node("bitmap", None, resource="noise_a")
    fine = mc.node("blur", nf, intensity=1.2)
    fl = mc.node("levels", fine, in_low=[0.42] * 4, in_high=[0.58] * 4)
    h = mc.node("blend", fl, opacity=0.08, mode=9)
    mc.wire(soft, h, "background")
    rough = mc.node("levels", h, out_low=[0.40] * 4, out_high=[0.30] * 4)
    return h, rough, 1.7


def build_cloth(mc):
    weave = mc.node("bitmap", None, resource="weave")
    # slubs: threads thicker and thinner along their length
    na = mc.node("bitmap", None, resource="noise_a")
    sx = mc.node("directional_blur", na, intensity=40, angle=0.0)
    sy = mc.node("directional_blur", na, intensity=40, angle=0.5)
    slub = mc.node("blend", sx, opacity=0.5, mode=0)
    mc.wire(sy, slub, "background")
    sl = mc.node("levels", slub, in_low=[0.45] * 4, in_high=[0.55] * 4, out_low=[0.75] * 4, out_high=[1.0] * 4)
    shaded = mc.node("blend", sl, opacity=1.0, mode=3)    # multiply
    mc.wire(weave, shaded, "background")
    # slight irregularity of the threads' paths
    nb = mc.node("bitmap", None, resource="noise_b")
    wb = mc.node("blur", nb, intensity=10)
    h = mc.node("warp", shaded, intensity=0.6)
    mc.wire(wb, h, "gradient")
    gray = mc.node("grayscale_conversion", h)
    rough = mc.node("levels", gray, out_low=[0.92] * 4, out_high=[0.80] * 4)
    return gray, rough, 2.0


def build_brushed(mc):
    n = mc.node("bitmap", None, resource="noise_b")
    streak = mc.node("directional_blur", n, intensity=64, angle=0.0)      # along U
    streak2 = mc.node("directional_blur", streak, intensity=64, angle=0.0)
    l = mc.node("levels", streak2, in_low=[0.40] * 4, in_high=[0.60] * 4)
    nc = mc.node("bitmap", None, resource="noise_c")
    long_ = mc.node("directional_blur", nc, intensity=64, angle=0.0)
    lb = mc.node("blur", long_, intensity=4)
    ll = mc.node("levels", lb, in_low=[0.48] * 4, in_high=[0.52] * 4)
    h = mc.node("blend", ll, opacity=0.35, mode=9)
    mc.wire(l, h, "background")
    rough = mc.node("levels", h, out_low=[0.40] * 4, out_high=[0.26] * 4)
    return h, rough, 0.18


FINISHES = [("wrinkle", 40, build_wrinkle, "#b2cbb5", 0), ("hammertone", 60, build_hammertone, "#1f5a53", 0),
            ("cloth", 20, build_cloth, "#86927f", 0), ("brushed", 40, build_brushed, "#b2b4aa", 1)]


def main(only):
    os.makedirs(os.path.join(OUT, "seeds"), exist_ok=True)
    seeds()
    rep = {}
    mc = MC()
    try:
        for res in ("noise_a", "noise_b", "noise_c", "weave"):
            mc.t("bitmap_import", path=f"seeds/{res}.png", name=res)
        for name, tile, fn, col, met in FINISHES:
            if only and name not in only:
                continue
            mc.t("graph_new", name=name, size=N, template="empty")
            mc.t("command_run", id="graph.context", params={"physicalSize": [tile, tile, 1], "tiling": [True, True]})
            height, rough, nint = fn(mc)
            nrm = mc.node("normal", height, intensity=nint, opengl=True)
            mc.node("output", nrm, identifier="normal", usage=1)
            mc.node("output", rough, identifier="roughness", usage=2)
            mc.node("output", height, identifier="height", usage=4)
            mc.node("output", mc.node("uniform", None, color=col), identifier="basecolor", usage=0)
            mc.node("output", mc.node("uniform", None, color="#ffffff" if met else "#000000"), identifier="metallic", usage=3)
            files = mc.t("outputs_export", dir=".", format="png", depth=8)
            mc.t("command_run", id="view.3d.outputs", params={"reset": True})
            pv = mc.render(os.path.join(OUT, f"{name}_preview.png"), view="3d", scene="rounded_cube", tiling=2.5, hq=True,
                           full=True, width=1024, height=1024, yaw=35, pitch=28, displacement=0.004)
            seams = {k: seam_check(os.path.join(OUT, f"{name}_{k}.png"), f"{name}_{k}") for k in ("normal", "roughness")}
            rep[name] = {"tile_mm": tile, "files": files, "preview": os.path.basename(pv),
                         "seam_check_edge_vs_inner_mean_abs_diff": seams}
            print(name, seams)
            print(name, json.dumps(files)[:400])
        mc.t("package_save", path="finishes.sbs")
    finally:
        mc.close()
    json.dump(rep, open(os.path.join(OUT, "finishes.json"), "w"), indent=1, default=str)


if __name__ == "__main__":
    main(sys.argv[1:])
