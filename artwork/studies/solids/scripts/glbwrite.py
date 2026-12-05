"""Write a GLB from SolidCraft model.mesh output, with an absolute chord tolerance per body.

SolidCraft's own GLB export only offers tolerances relative to each body's size, which
gives a 6 mm screw ~8,000 triangles. Here each body is meshed with `model.mesh`
(mm, Z up) and written like SolidCraft's export: metres, Y up, X right, reader on +Z
(glTF x = X, y = Z, z = -Y), one named node per body under a root node, PBR material
per finish. Normals come from the faces, smoothed across edges under CREASE degrees.
"""
import json, math, struct
from collections import defaultdict
from sc import FINISH, METAL, GLOSS

CREASE = 34.0


def _hex(c):
    c = c.lstrip("#")
    lin = lambda v: (v / 255) / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4
    return [lin(int(c[i:i + 2], 16)) for i in (0, 2, 4)] + [1.0]


def mesh_body(s, body, tol, cap):
    """Mesh at `tol`; coarsen until the triangle count is under `cap` (or the transfer budget allows)."""
    t = tol
    while True:
        try:
            m = s.ex("model.mesh", body=body, tolerance=t)
            if len(m["triangles"]) <= cap or t > 3:
                return m, t
        except Exception as e:
            if "budget" not in str(e) or t > 3:
                raise
        t = round(t * 1.25, 3)


def smooth(positions, triangles):
    """Split vertices by crease angle; returns flat position/normal lists and index list."""
    P = positions
    fn = []
    for a, b, c in triangles:
        u = [P[b][i] - P[a][i] for i in range(3)]; v = [P[c][i] - P[a][i] for i in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        l = math.sqrt(sum(x * x for x in n)) or 1.0
        fn.append(([x / l for x in n], l / 2))
    # weld coincident points so smoothing crosses B-rep face seams
    key = lambda p: (round(p[0], 4), round(p[1], 4), round(p[2], 4))
    weld = {}
    wid = [weld.setdefault(key(p), len(weld)) for p in P]
    inc = defaultdict(list)
    for f, tri in enumerate(triangles):
        for v in tri:
            inc[wid[v]].append(f)
    cosc = math.cos(math.radians(CREASE))
    out_p, out_n, idx, cache = [], [], [], {}
    for f, tri in enumerate(triangles):
        nf = fn[f][0]
        for v in tri:
            acc = [0.0, 0.0, 0.0]
            group = []
            for g in inc[wid[v]]:
                ng, area = fn[g]
                if sum(nf[i] * ng[i] for i in range(3)) >= cosc:
                    group.append(g)
                    for i in range(3):
                        acc[i] += ng[i] * area
            l = math.sqrt(sum(x * x for x in acc)) or 1.0
            nrm = tuple(round(x / l, 4) for x in acc)
            k = (v, nrm)
            if k not in cache:
                cache[k] = len(out_p)
                out_p.append(P[v]); out_n.append(nrm)
            idx.append(cache[k])
    return out_p, out_n, idx


def write_glb(path, root_name, meshes):
    """meshes: list of (body_name, positions_mm, normals, indices)."""
    bin_ = bytearray()
    acc, views, gmeshes, nodes, mats, mat_index = [], [], [], [], [], {}

    def add_view(data, target):
        while len(bin_) % 4:
            bin_.append(0)
        off = len(bin_); bin_.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1

    for name, P, N, I in meshes:
        fin = name.rsplit(".", 1)[1]
        if fin not in mat_index:
            met, rough = METAL.get(fin, (0, GLOSS.get(fin, .5)))
            mat_index[fin] = len(mats)
            mats.append({"name": fin, "pbrMetallicRoughness": {"baseColorFactor": _hex(FINISH[fin]),
                                                               "metallicFactor": met, "roughnessFactor": rough}})
        gp = [(p[0] / 1000, p[2] / 1000, -p[1] / 1000) for p in P]       # mm Z-up -> m Y-up, reader on +Z
        gn = [(n[0], n[2], -n[1]) for n in N]
        pv = add_view(b"".join(struct.pack("<3f", *p) for p in gp), 34962)
        mn = [min(p[i] for p in gp) for i in range(3)]; mx = [max(p[i] for p in gp) for i in range(3)]
        acc.append({"bufferView": pv, "componentType": 5126, "count": len(gp), "type": "VEC3", "min": mn, "max": mx})
        pa = len(acc) - 1
        nv = add_view(b"".join(struct.pack("<3f", *n) for n in gn), 34962)
        acc.append({"bufferView": nv, "componentType": 5126, "count": len(gn), "type": "VEC3"}); na = len(acc) - 1
        big = len(gp) > 65535
        iv = add_view(b"".join(struct.pack("<I" if big else "<H", i) for i in I), 34963)
        acc.append({"bufferView": iv, "componentType": 5125 if big else 5123, "count": len(I), "type": "SCALAR"}); ia = len(acc) - 1
        gmeshes.append({"name": name, "primitives": [{"attributes": {"POSITION": pa, "NORMAL": na}, "indices": ia,
                                                      "material": mat_index[fin]}]})
        nodes.append({"name": name, "mesh": len(gmeshes) - 1})
    nodes.append({"name": root_name, "children": list(range(len(nodes)))})
    while len(bin_) % 4:
        bin_.append(0)
    gltf = {"asset": {"version": "2.0", "generator": "portfolio-artcraft glbwrite (SolidCraft model.mesh)"},
            "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": gmeshes,
            "materials": mats, "accessors": acc, "bufferViews": views, "buffers": [{"byteLength": len(bin_)}]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(bin_), 0x004E4942)); f.write(bin_)


def export(s, path, root_name, plan, default_tol=0.3, default_cap=2000):
    """plan: {body: (tol, cap)} overrides; every body in the design is written. Returns a report."""
    names = [b if isinstance(b, str) else b["name"] for b in s.call("measure", names_only=True)["bodies"]]
    meshes, rep = [], {}
    for n in names:
        tol, cap = plan.get(n, (default_tol, default_cap))
        m, used = mesh_body(s, n, tol, cap)
        P, N, I = smooth(m["positions"], m["triangles"])
        meshes.append((n, P, N, I))
        rep[n] = {"tolerance_mm": used, "triangles": len(I) // 3}
    write_glb(path, root_name, meshes)
    return rep
