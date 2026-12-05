"""SKILLS: steel book trough with a pointer carriage on two rods, fourteen manuals and the pulled one.
Rebuilds solids/skills.sc + skills.glb from nothing.  Run: python3 -I scripts/build_skills.py
mm; X right, Y away from the reader, Z up; desk Z 0; centred on X 0.
"""
import json, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sc import SolidCraft, ROOT
import glbwrite

OUT = os.path.join(ROOT, "solids")

XE = 191            # outer face of each end
TE = 5              # end / back wall thickness
YF, YB = -10, 105   # base front / back
ZT = 168            # top of back wall and ends (bead tops)
BEAD = 6.0
R_SWEEP = 48        # bookend top front corner
ROD_Y, ROD_Z, ROD_D = (9, -5), 181, 4.8
BOOKS = [  # NN, finish, centre X, thickness, height
    ("01", "cloth0", -169.1, 21.8, 137.3), ("02", "cloth1", -144.2, 25.1, 154.0), ("03", "cloth2", -120.2, 20.2, 137.3),
    ("04", "cloth3", -98.6, 20.2, 137.3), ("05", "cloth0", -77.4, 19.4, 137.3), ("06", "cloth1", -55.9, 20.7, 137.3),
    ("07", "cloth0", -32.0, 24.4, 140.7), ("09", "cloth3", 17.5, 24.9, 150.7), ("10", "cloth2", 41.4, 20.2, 137.3),
    ("11", "cloth0", 63.0, 20.2, 137.3), ("12", "cloth1", 91.9, 34.7, 140.7), ("13", "cloth3", 121.9, 22.3, 139.0),
    ("14", "cloth0", 144.5, 20.2, 137.3), ("15", "cloth2", 168.0, 24.0, 147.3)]
DEPTH = 96

MESH_DEFAULTS = {"default_tol": 0.2, "default_cap": 600}
PLAN = {"frame.trough.teal": (0.2, 7000), "carriage.body.ivory": (0.1, 2600), "carriage.knob.brass": (0.05, 3200),
        "carriage.pointer.brass": (0.1, 300), "carriage.holder.brass": (0.1, 400), "frame.range-holder.brass": (0.1, 400)}
for side in "lr":
    PLAN[f"frame.bracket-{side}.darkSteel"] = (0.1, 700)
for i in (1, 2):
    PLAN[f"frame.rod-{i}.steel"] = (0.1, 800)


def yz(name, x):
    """YZ sketch plane at X = x; sketch x = +Y, y = +Z, normal +X."""
    return dict(plane="YZ", offset=str(x), name=name)


def front(name, y, normal=-1):
    """Plane parallel to XZ at Y = y; sketch x = X, y = Z; normal -Y (out towards the reader) or +Y."""
    xd = [1, 0, 0] if normal < 0 else [-1, 0, 0]
    return dict(plane={"origin": [0, y, 0], "x_dir": xd, "y_dir": [0, 0, 1]}, name=name)


def side(name, x, normal=1):
    """Plane parallel to YZ at X = x, normal +X (sketch x = +Y) or -X (sketch x = -Y); sketch y = Z."""
    xd = [0, 1, 0] if normal > 0 else [0, -1, 0]
    return dict(plane={"origin": [x, 0, 0], "x_dir": xd, "y_dir": [0, 0, 1]}, name=name)


def screw(s, name, centre, axis, d=4.4, h=1.4, slot=True):
    """Slotted round-head screw: head sits on a face, `axis` points out of that face."""
    ax = [float(a) for a in axis]
    base = [centre[i] - ax[i] * 0.3 for i in range(3)]
    s.ex("solid.cylinder", diameter=d, height=h + 0.3, base=base, axis=ax, operation="new", body_name=name, name=name + "-head")
    top = [centre[i] + ax[i] * h for i in range(3)]
    rim = [top[0] + (d / 2 if ax[0] == 0 else 0), top[1] + (d / 2 if ax[0] != 0 else 0), top[2]]
    try:
        s.ex("solid.fillet", body=name, radius=h * 0.6, edges=[rim], name=name + "-dome")
    except Exception as e:
        print("screw dome skipped", name, str(e)[:120])
    if slot:
        size = [0.6 if ax[0] == 0 else 1.0, 0.6 if ax[1] == 0 else 1.0, d + 1]
        if ax[2] != 0:
            size = [d + 1, 0.6, 1.0]
        s.ex("solid.box", length=size[0], width=size[1], height=size[2], center=top, operation="cut", targets=[name], name=name + "-slot")


def trough(s):
    B = "frame.trough.teal"
    zt = ZT - BEAD / 2                      # wall tops at the bead centre line
    s.ex("solid.box", length=2 * XE, width=YB - YF, height=6, center=[0, (YF + YB) / 2, 3], body_name=B, name="Base")
    s.ex("solid.box", length=2 * XE - 2 * TE + 1, width=TE, height=zt - 3, center=[0, YB - TE / 2, 3 + (zt - 3) / 2],
         operation="join", targets=[B], name="BackWall")
    # bookend profile (YZ): front edge at the bead line, R 45 sweep on the bead centre line (R 48 outside)
    yfe = YF + BEAD / 2
    rc = R_SWEEP - BEAD / 2
    cy, cz = yfe + rc, zt - rc
    for nm, x0 in (("EndL", -XE), ("EndR", XE - TE)):
        s.ex("sketch.create", **yz(nm + "Sketch", x0))
        s.ex("sketch.line", points=[[yfe, 0.5], [YB, 0.5], [YB, zt], [cy, zt]])
        s.ex("sketch.arc.center_point", center=[cy, cz], start=[cy, zt], end=[yfe, cz])
        s.ex("sketch.line", points=[[yfe, cz], [yfe, 0.5]])
        s.ex("sketch.finish")
        s.ex("solid.extrude", sketch=nm + "Sketch", distance=TE, operation="join", targets=[B], name=nm)
    # inside corners R 2 (base to back wall, base to ends, back wall to ends)
    for nm, pts in (("InnerBack", [[0, YB - TE, 6]]), ("InnerEnds", [[-XE + TE, 50, 6], [XE - TE, 50, 6]]),
                    ("InnerUprights", [[-XE + TE, YB - TE, 80], [XE - TE, YB - TE, 80]])):
        try:
            s.ex("solid.fillet", body=B, radius=2, edges=pts, name=nm)
        except Exception as e:
            print("inner fillet skipped", nm, str(e)[:160])
    # rolled beads: base front edge (along X), back wall top (along X), each end's free edge
    s.ex("solid.cylinder", diameter=BEAD + 0.6, height=2 * XE - 1, base=[-XE + 0.5, YF + 3.3 - 0.15, 3], axis="X",
         operation="join", targets=[B], name="BaseBead")
    s.ex("solid.cylinder", diameter=BEAD, height=2 * XE - 2 * TE + 1, base=[-XE + TE - 0.5, YB - TE / 2, zt], axis="X",
         operation="join", targets=[B], name="BackBead")
    for nm, xc in (("L", -XE + TE / 2), ("R", XE - TE / 2)):
        s.ex("sketch.create", **yz(f"EndBeadPath{nm}", xc))
        r1 = s.ex("sketch.line", points=[[YB - TE / 2, zt], [cy, zt]])
        r2 = s.ex("sketch.arc.center_point", center=[cy, cz], start=[cy, zt], end=[yfe, cz])
        r3 = s.ex("sketch.line", points=[[yfe, cz], [yfe, 6]])
        s.ex("sketch.finish")
        path = r1["created"]["curves"] + r2["created"]["curves"] + r3["created"]["curves"]
        s.ex("solid.pipe", path_sketch=f"EndBeadPath{nm}", path=path, diameter=BEAD, operation="join", targets=[B], name=f"EndBead{nm}")
        # round the bead's top end into the back bead
        s.ex("solid.sphere", diameter=BEAD + 0.1, center=[xc, YB - TE / 2, zt], operation="join", targets=[B], name=f"BeadKnuckle{nm}")
    return B, (cy, cz, rc, zt)


def edge_z(y, sweep):
    """Z of the bookend's bead centre line at depth y."""
    cy, cz, rc, zt = sweep
    if y >= cy:
        return zt
    return cz + math.sqrt(max(rc * rc - (cy - y) ** 2, 0))


def brackets(s, sweep):
    names = []
    for sd, sg in (("l", -1), ("r", 1)):
        B = f"frame.bracket-{sd}.darkSteel"
        xc = sg * (XE - TE / 2)                 # 188.5
        # head block carrying the two rods: 14 x 30 x 22
        s.ex("solid.box", length=14, width=30, height=22, center=[xc, 2, ROD_Z], body_name=B, name=f"BracketHead{sd}")
        # clamp leg gripping the rolled edge of the bookend under it
        y0, y1 = 3.0, 17.0
        zlow = edge_z(y0, sweep) - 9
        s.ex("solid.box", length=14, width=y1 - y0, height=(ROD_Z - 11) - zlow + 1, center=[xc, (y0 + y1) / 2, (zlow + ROD_Z - 10) / 2],
             operation="join", targets=[B], name=f"BracketLeg{sd}")
        s.ex("sketch.create", **yz(f"ClampSlot{sd}", xc - 3.3))
        pts = [[y, edge_z(y, sweep) + BEAD / 2 + 0.3] for y in (y0 - 1, (y0 + y1) / 2, y1 + 1)]
        s.ex("sketch.line", points=[[y0 - 1, zlow - 1], [y1 + 1, zlow - 1], pts[2]])
        s.ex("sketch.arc.three_point", start=pts[2], through=pts[1], end=pts[0])
        s.ex("sketch.line", points=[pts[0], [y0 - 1, zlow - 1]])
        s.ex("sketch.finish")
        s.ex("solid.extrude", sketch=f"ClampSlot{sd}", distance=6.6, operation="cut", targets=[B], name=f"ClampSlotCut{sd}")
        try:
            s.ex("solid.fillet", body=B, radius=2.5, edges=[[xc, -13, ROD_Z + 11], [xc, 17, ROD_Z + 11]], name=f"BracketRound{sd}")
        except Exception as e:
            print("bracket round skipped", str(e)[:150])
        for i, y in enumerate(ROD_Y):     # bores for the rods (0.1 clear)
            s.ex("solid.cylinder", diameter=ROD_D + 0.2, height=20, base=[xc - 10, y, ROD_Z], axis="X", operation="cut",
                 targets=[B], name=f"Bore{sd}{i}")
        screw(s, f"frame.bracket-screw-{sd}.steel", [sg * (XE - TE / 2 + 7), 10, edge_z(10, sweep) - 3], [sg, 0, 0], d=5.0, h=1.6)
        names += [B, f"frame.bracket-screw-{sd}.steel"]
    for i, y in enumerate(ROD_Y, 1):
        R = f"frame.rod-{i}.steel"
        s.ex("solid.cylinder", diameter=ROD_D, height=396, base=[-198, y, ROD_Z], axis="X", body_name=R, name=f"Rod{i}")
        names.append(R)
    k = 0
    for y in ROD_Y:                      # turned finials: collar + ball, 9 long
        for sg in (-1, 1):
            k += 1
            F = f"frame.finial-{k}.brass"
            s.ex("sketch.create", **front(f"FinialProfile{k}", y, normal=1))   # sketch x = -X here
            x0 = 197.5
            prof = [[x0, 0], [x0, 3.2], [x0 + 1.2, 3.2], [x0 + 2.0, 2.4], [x0 + 3.0, 2.4]]
            pts = [[sg * px, ROD_Z + pz] for px, pz in prof]
            pts = [[-p[0], p[1]] for p in pts]   # plane x_dir is -X
            s.ex("sketch.line", points=pts)
            ball_c = x0 + 6.3
            s.ex("sketch.arc.three_point", start=pts[-1], through=[-(sg * (ball_c)), ROD_Z + 3.6],
                 end=[-(sg * (x0 + 9.5)), ROD_Z])
            s.ex("sketch.line", points=[[-(sg * (x0 + 9.5)), ROD_Z], pts[0]])
            s.ex("sketch.finish")
            s.ex("solid.revolve", sketch=f"FinialProfile{k}", axis={"origin": [0, y, ROD_Z], "dir": [1, 0, 0]},
                 operation="new", body_name=F, name=f"Finial{k}")
            names.append(F)
    return names


def label_holder(s, name, plane, w, h, ww, wh, depth=2.5, pocket=None):
    """Stamped label frame w x h with window ww x wh, `depth` proud; plane: sketch kwargs at the face (sunk 0.5).
    pocket (pw, ph): a 1.0-deep pocket in the back of the frame for the label lying on the face."""
    s.ex("sketch.create", **plane)
    s.ex("sketch.rectangle.rounded", p0=[-w / 2, -h / 2], p1=[w / 2, h / 2], radius=1.8)
    s.ex("sketch.rectangle.rounded", p0=[-ww / 2, -wh / 2], p1=[ww / 2, wh / 2], radius=0.8)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch=plane["name"], distance=depth + 0.5, operation="new", body_name=name, name=name + "-frame")
    if pocket:
        pk = dict(plane=plane["plane"], name=plane["name"] + "Pocket")
        s.ex("sketch.create", **pk)
        s.ex("sketch.rectangle.center", center=[0, 0], corner=[pocket[0] / 2, pocket[1] / 2])
        s.ex("sketch.finish")
        s.ex("solid.extrude", sketch=pk["name"], distance=1.5, operation="cut", targets=[name], name=name + "-pocket")  # 1.0 behind the face plane


def range_holder(s):
    N = "frame.range-holder.brass"
    pl = dict(plane={"origin": [XE - 0.5, 47.5, 132], "x_dir": [0, 1, 0], "y_dir": [0, 0, 1]}, name="RangeHolder")
    # x_dir +Y, y_dir +Z -> normal +X: out of the right end, sunk 0.5, 2.5 proud (X 190.5..193.5)
    label_holder(s, N, pl, 70, 24, 62, 17, depth=2.5, pocket=(64.6, 18.5))
    out = [N]
    for i, dy in enumerate((-33, 33), 1):    # on the frame's end bars
        n = f"frame.range-holder-screw-{i}.brass"
        screw(s, n, [XE + 2.5, 47.5 - dy, 132], [1, 0, 0], d=3.0, h=0.9)
        out.append(n)
    return out


def carriage(s):
    B = "carriage.body.ivory"
    s.ex("solid.box", length=74, width=36, height=24, center=[0, 2, 181], body_name=B, name="CarriageBlock")
    s.ex("solid.fillet", body=B, radius=6, edges=[[0, -16, 193]], name="CarriageTop")      # top edges chain
    try:
        s.ex("solid.fillet", body=B, radius=2, edges=[[37, -16, 175], [-37, -16, 175], [37, 20, 175], [-37, 20, 175]], name="CarriageUprights")
        s.ex("solid.fillet", body=B, radius=2, edges=[[0, -16, 169]], name="CarriageBottom")
    except Exception as e:
        print("carriage small rounds skipped", str(e)[:160])
    for i, y in enumerate(ROD_Y):
        s.ex("solid.cylinder", diameter=ROD_D + 0.4, height=90, base=[-45, y, ROD_Z], axis="X", operation="cut", targets=[B], name=f"CarriageBore{i}")
    names = [B]
    k = 0
    for y in ROD_Y:                     # brass bushings where the rods enter
        for sg in (-1, 1):
            k += 1
            n = f"carriage.bushing-{k}.brass"
            s.ex("sketch.create", **side(f"Bush{k}", sg * 36.5, normal=sg))
            s.ex("sketch.circle.center", center=[sg * y if sg > 0 else -y, ROD_Z], radius=4.2)
            s.ex("sketch.circle.center", center=[sg * y if sg > 0 else -y, ROD_Z], radius=ROD_D / 2 + 0.2)
            s.ex("sketch.finish")
            s.ex("solid.extrude", sketch=f"Bush{k}", distance=2.0, operation="new", body_name=n, name=f"Bushing{k}")
            try:
                s.ex("solid.chamfer", body=n, distance=0.5, edges=[[sg * 38.5, y + 4.2, ROD_Z]], name=f"BushChamfer{k}")
            except Exception:
                pass
            names.append(n)
    # label holder on the front face (Y -16)
    H = "carriage.holder.brass"
    label_holder(s, H, dict(plane={"origin": [0, -15.5, 180], "x_dir": [1, 0, 0], "y_dir": [0, 0, 1]}, name="CarriageHolder"),
                 65, 18.5, 58, 12.5, depth=1.6, pocket=(61.5, 15.5))
    # plane normal = (1,0,0)x(0,0,1) = (0,-1,0): towards the reader
    names.append(H)
    # knurled thumb screw on top: neck, head dia 15 x 7, 24 flutes, chamfered
    K = "carriage.knob.brass"
    s.ex("solid.cylinder", diameter=7, height=3.5, base=[0, 2, 192.5], body_name=K, name="KnobNeck")
    s.ex("solid.cylinder", diameter=15, height=7, base=[0, 2, 195.5], operation="join", targets=[K], name="KnobHead")
    s.ex("solid.chamfer", body=K, distance=0.8, edges=[[7.5, 2, 202.5]], name="KnobTopChamfer")
    s.ex("solid.chamfer", body=K, distance=0.5, edges=[[7.5, 2, 195.5]], name="KnobBottomChamfer")
    s.ex("solid.cylinder", diameter=1.4, height=9, base=[7.75, 2, 195], operation="cut", targets=[K], name="KnobFlute")
    s.ex("solid.pattern.circular", features=["KnobFlute"], axis={"origin": [0, 2, 0], "dir": [0, 0, 1]}, count=24, name="KnobFlutes")
    names.append(K)
    # pointer: flat brass 1.2 thick in the plane Y -15, 6 wide at the top, arrowhead 9 wide, tip Z 143;
    # its top is bent back 90 deg into a tab under the body and held by a screw from below.
    P = "carriage.pointer.brass"
    s.ex("sketch.create", **front("PointerSketch", -14.4))
    s.ex("sketch.line", points=[[-3, 168.8], [3, 168.8], [3, 164], [1.6, 153], [4.5, 153], [0, 143], [-4.5, 153], [-1.6, 153], [-3, 164], [-3, 168.8]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="PointerSketch", distance=1.2, operation="new", body_name=P, name="PointerBlade")
    s.ex("solid.box", length=6, width=12.5, height=1.2, center=[0, -15.6 + 6.25, 168.2], operation="join", targets=[P], name="PointerTab")
    try:
        s.ex("solid.fillet", body=P, radius=1.2, edges=[[0, -15.6, 168.8]], name="PointerBend")
    except Exception as e:
        print("pointer bend round skipped", str(e)[:150])
    names.append(P)
    screw(s, "carriage.pointer-screw.brass", [0, -7.5, 167.6], [0, 0, -1], d=3.6, h=1.1)
    names.append("carriage.pointer-screw.brass")
    return names


def book(s, case, pages, cx, t, h, y0, z0, finish):
    """Cloth case (boards 2 + spine 2, open at head, tail and fore-edge) and page block."""
    s.ex("sketch.create", plane="XY", offset=str(z0), name=case + "-sk")
    s.ex("sketch.line", points=[[cx - t / 2, y0 + DEPTH], [cx - t / 2, y0], [cx + t / 2, y0], [cx + t / 2, y0 + DEPTH],
                                [cx + t / 2 - 2, y0 + DEPTH], [cx + t / 2 - 2, y0 + 2], [cx - t / 2 + 2, y0 + 2],
                                [cx - t / 2 + 2, y0 + DEPTH], [cx - t / 2, y0 + DEPTH]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch=case + "-sk", distance=h, operation="new", body_name=case, name=case + "-case")
    s.ex("solid.fillet", body=case, radius=1.5, edges=[[cx - t / 2, y0, z0 + h / 2], [cx + t / 2, y0, z0 + h / 2]], name=case + "-spine")
    for sg in (-1, 1):     # hinge grooves 1.2 wide, 0.7 deep, 5 behind the spine face
        s.ex("solid.box", length=1.4, width=1.2, height=h + 2, center=[cx + sg * (t / 2 + 0.7 - 0.7), y0 + 5, z0 + h / 2],
             operation="cut", targets=[case], name=case + f"-hinge{sg}")
    s.ex("solid.box", length=t - 4.4, width=DEPTH - 2.2 - 3, height=h - 5, center=[cx, y0 + 2.2 + (DEPTH - 5.2) / 2, z0 + h / 2],
         body_name=pages, name=pages + "-block")


def stack(s):
    names = []
    for nn, fin, cx, t, h in BOOKS:
        c, p = f"stack.book-{nn}.{fin}", f"stack.pages-{nn}.paper"
        book(s, c, p, cx, t, h + 0.5, 0, 5.5, fin)     # sunk 0.5 into the base
        names += [c, p]
    c, p = "pulled.book.oxblood", "pulled.pages.paper"
    book(s, c, p, 0, 22, 139, -48, -69.5, "oxblood")
    names += [c, p]
    return names


def main():
    with SolidCraft(log=os.path.join(OUT, "skills-build.log")) as s:
        s.call("new_design", name="skills")
        B, sweep = trough(s)
        names = [B] + brackets(s, sweep) + range_holder(s) + carriage(s) + stack(s)
        s.ex("browser.visibility", visible=False, folder="sketches")
        for n in names:
            s.color(n)
        s.call("save", path=os.path.join(OUT, "skills.sc"))
        rep = glbwrite.export(s, os.path.join(OUT, "skills.glb"), "skills", PLAN, **MESH_DEFAULTS)
        json.dump(rep, open(os.path.join(OUT, "skills-mesh.json"), "w"), indent=1)
        print("triangles", sum(v["triangles"] for v in rep.values()))
        s.call("export", path=os.path.join(OUT, "skills.step"))
        s.ex("browser.visibility", visible=False, items=["pulled.book.oxblood", "pulled.pages.paper"])
        s.shot(os.path.join(OUT, "skills-view.png"), (500, -880, 620), (0, 0, 95), 1600, 1100, zoom=2.3)
        s.shot(os.path.join(OUT, "skills-close.png"), (500, -880, 620), (60, 0, 170), 1600, 1100, zoom=6)


if __name__ == "__main__":
    main()
