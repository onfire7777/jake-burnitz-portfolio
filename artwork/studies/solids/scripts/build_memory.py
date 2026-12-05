"""MEMORY: steel card-index tray. Rebuilds solids/memory.sc + memory.glb from nothing.

mm; X right, Y away from the reader, Z up; desk Z 0; centred on X 0.
Run: python3 -I scripts/build_memory.py
"""
import json, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sc import SolidCraft, ROOT
import glbwrite

OUT = os.path.join(ROOT, "solids")
os.makedirs(OUT, exist_ok=True)

# ---- dimensions (brief section 3) ---------------------------------------
X0, X1, Y0, Y1, ZB, ZT = -125, 125, -145, 145, 6, 90   # tray outer
FLOOR = 13            # floor top
WALL, FRONT = 4.5, 9  # side/back wall, front wall
R_OUT, R_IN = 7, 3
BEAD = 7.5            # rolled rim bead diameter
ZW = ZT - BEAD / 2    # wall top = bead centre line, so the bead rounds the top
# mesh plan: chord tolerance (mm) and triangle cap per body; budget 12,000 for the object
PLAN = {"tray.shell.teal": (0.15, 7000), "tray.follower.steel": (0.3, 1400), "tray.pull.brass": (0.15, 900),
        "tray.holder.brass": (0.08, 900), "tray.rail.darkSteel": (0.3, 700), "tray.follower-foot.darkSteel": (0.2, 600)}
PLAN.update({f"tray.foot-{i}.rubber": (0.3, 160) for i in range(1, 5)})
PLAN.update({f"tray.{k}-screw-{i}.brass": (0.06, 200) for k in ("holder", "pull") for i in (1, 2)})
LEAN = 9.7            # follower lean, top away from reader
FY = 98               # follower foot line


def shell_tray(s):
    B = "tray.shell.teal"
    s.ex("solid.box", length=X1 - X0, width=Y1 - Y0, height=ZW - ZB, center=[0, 0, (ZW + ZB) / 2],
         body_name=B, name="ShellBlank")
    s.ex("solid.fillet", body=B, radius=R_OUT, name="OuterCorners",
         edges=[[x, y, (ZW + ZB) / 2] for x in (X0, X1) for y in (Y0, Y1)])
    s.ex("solid.fillet", body=B, radius=2, name="BottomEdge", edges=[[0, Y0, ZB]])
    # cavity: floor top at Z 13, side/back walls 4.5, front wall 9, inner corners R 3
    s.ex("sketch.create", plane="XY", offset=str(FLOOR), name="CavitySketch")
    s.ex("sketch.rectangle.rounded", p0=[X0 + WALL, Y0 + FRONT], p1=[X1 - WALL, Y1 - WALL], radius=R_IN)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="CavitySketch", distance=100, operation="cut", targets=[B], name="Cavity")
    # rolled rim: a 7.5 bead swept round the wall tops, tangent to the outer faces all round, so the
    # outer box stays X -125..125, Y -145..145 and the front face stays one clean plane; the roll
    # shows inside (3 proud of the 4.5 walls) and on top.
    r0 = BEAD / 2 - 0.15  # 0.15 proud of the walls: an exact tangency breaks the boolean
    s.ex("sketch.create", plane="XY", offset=str(ZW), name="RimPath")
    r = s.ex("sketch.rectangle.rounded", p0=[X0 + r0, Y0 + r0], p1=[X1 - r0, Y1 - r0], radius=4.0)  # bend radius must exceed the bead radius 3.75
    s.ex("sketch.finish")
    a, sd = r["arcs"], r["sides"]
    s.ex("solid.pipe", path_sketch="RimPath", path=[sd["bottom"], a[1], sd["right"], a[2], sd["top"], a[3], sd["left"], a[0]],
         diameter=BEAD, operation="join", targets=[B], name="RolledRim")
    return B


def feet(s):
    out = []
    for i, (x, y) in enumerate([(-103, -123), (103, -123), (-103, 123), (103, 123)], 1):
        n = f"tray.foot-{i}.rubber"
        s.ex("solid.cylinder", radius=10, height=6.5, base=[x, y, 0], operation="new", body_name=n, name=f"Foot{i}")
        s.ex("solid.fillet", body=n, radius=1.5, edges=[[x + 10, y, 0]], name=f"FootRound{i}")
        out.append(n)
    return out


def front_plane(name, y):
    """Sketch plane parallel to the front face at Y=y, normal -Y (out of the face); sketch x = X, y = Z."""
    return dict(plane={"origin": [0, y, 0], "x_dir": [1, 0, 0], "y_dir": [0, 0, 1]}, name=name)


def round_head_screw(s, name, x, z, y_face, d=6.0, h=1.8):
    """Slotted round-head screw standing on a face at Y=y_face, pointing -Y."""
    s.ex("solid.cylinder", diameter=d, height=h + 0.3, base=[x, y_face + 0.3, z], axis=[0, -1, 0],
         operation="new", body_name=name, name=name + "-head")
    s.ex("solid.fillet", body=name, radius=h * 0.62, edges=[[x + d / 2, y_face - h, z]], name=name + "-dome")
    s.ex("solid.box", length=0.7, width=1.2, height=d + 1, center=[x, y_face - h, z], operation="cut",
         targets=[name], name=name + "-slot")


def holder(s):
    B = "tray.holder.brass"
    yb = Y0 + 0.5           # back of the frame, sunk 0.5 into the face
    s.ex("sketch.create", **front_plane("HolderSketch", yb))
    s.ex("sketch.rectangle.rounded", p0=[-67, 39], p1=[67, 81], radius=2.5)              # frame 134 x 42
    s.ex("sketch.rectangle.rounded", p0=[-62.5, 43.25], p1=[62.5, 76.75], radius=1.0)   # window 125 x 33.5
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="HolderSketch", distance=3.0, operation="new", body_name=B, name="HolderFrame")
    # ears: 1.2-thick tabs round the screws, either side
    s.ex("sketch.create", **front_plane("HolderEars", yb))
    for x in (-72, 72):
        s.ex("sketch.circle.center", center=[x, 60], radius=6)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="HolderEars", distance=1.7, operation="join", targets=[B], name="HolderEarTabs")
    # thumb notch R 7 in the middle of the top bar; the bar is stamped up into a tab round it
    # (R 12) so the notch leaves a 5 mm band of frame above it instead of cutting the bar through
    s.ex("sketch.create", **front_plane("HolderTab", yb))
    s.ex("sketch.circle.center", center=[0, 76.75], radius=12)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="HolderTab", distance=3.0, operation="join", targets=[B], name="HolderNotchTab")
    s.ex("solid.cylinder", radius=7, height=10, base=[0, Y0 + 2, 76.75], axis=[0, -1, 0], operation="cut",
         targets=[B], name="ThumbNotch")
    s.ex("solid.box", length=40, width=10, height=20, center=[0, Y0, 66.75], operation="cut",
         targets=[B], name="TabBelowWindowEdge")  # keep the window opening clear under the tab
    # the label slides behind the lips: a 1.0 pocket in the back of the frame, 127 x 35.4
    s.ex("solid.box", length=127, width=1.5, height=35.4, center=[0, Y0 + 0.5 - 0.25, 60], operation="cut",
         targets=[B], name="LabelPocket")
    try:
        s.ex("solid.fillet", body=B, radius=0.8, edges=[[0, Y0 - 2.5, 39]], name="HolderEdge")
    except Exception as e:
        print("holder edge fillet skipped:", str(e)[:200])
    for i, x in enumerate((-72, 72), 1):
        round_head_screw(s, f"tray.holder-screw-{i}.brass", x, 60, Y0 - 1.2, d=5.6, h=1.6)
    return B


def pull(s):
    B = "tray.pull.brass"
    yb = Y0 + 0.5
    s.ex("sketch.create", **front_plane("PullPlate", yb))
    s.ex("sketch.rectangle.rounded", p0=[-40, 8], p1=[40, 34], radius=4)                 # back plate 80 x 26
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="PullPlate", distance=2.5, operation="new", body_name=B, name="PullPlateSolid")
    try:
        s.ex("solid.fillet", body=B, radius=0.8, edges=[[0, Y0 - 2.0, 34]], name="PullPlateEdge")
    except Exception as e:
        print("pull plate fillet skipped:", str(e)[:200])
    # cup: a half dome 64 wide, 22 tall, 20 deep, open downwards. Side profile in the YZ plane, extruded along X.
    C = "tray.pull-cup"
    yp = Y0 - 2.0           # plate front
    s.ex("sketch.create", plane="YZ", name="CupProfile")            # sketch x = +Y, y = +Z
    s.ex("sketch.line", points=[[yp + 0.5, 10], [yp + 0.5, 32]])
    s.ex("sketch.arc.three_point", start=[yp + 0.5, 32], end=[yp - 20, 10],
         through=[yp - 20 * math.sin(math.radians(45)) + 0.5 * 0, 10 + 22 * math.cos(math.radians(45))])
    s.ex("sketch.line", points=[[yp - 20, 10], [yp + 0.5, 10]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="CupProfile", distance=64, direction="symmetric", operation="new", body_name=C, name="CupSolid")
    th = 22 * math.cos(math.radians(45))
    try:
        s.ex("solid.fillet", body=C, radius=9, name="CupSides",
             edges=[[x, yp - 20 * math.sin(math.radians(45)), 10 + th] for x in (-32, 32)])
    except Exception as e:
        print("cup side fillet failed:", str(e)[:300])
    try:
        s.ex("solid.shell", body=C, thickness=1.6, faces=[[0, yp - 8, 10], [0, yp + 0.5, 20]], name="CupHollow")
    except Exception as e:
        print("cup shell failed (cup left solid):", str(e)[:300])
    s.ex("solid.combine", target=B, tools=[C], operation="join")
    for i, x in enumerate((-36.5, 36.5), 1):
        round_head_screw(s, f"tray.pull-screw-{i}.brass", x, 21, yp, d=4.4, h=1.3)
    return B


def follower(s):
    P, F, R = "tray.follower.steel", "tray.follower-foot.darkSteel", "tray.rail.darkSteel"
    z0 = FLOOR + 0.2
    H = 102
    # upright first, then lean it back about its foot line
    s.ex("solid.box", length=210, width=1.6, height=H, center=[0, FY + 0.8, z0 + H / 2], body_name=P, name="FollowerPlate")
    try:
        s.ex("solid.fillet", body=P, radius=4, name="FollowerCorners",
             edges=[[x, FY + 0.8, z0 + H] for x in (-105, 105)] and [[-105, FY + 0.8, z0 + H - 0.01]])
    except Exception:
        pass
    # rolled top edge, rolled backwards
    s.ex("solid.cylinder", diameter=4.8, height=210, base=[-105, FY + 2.4, z0 + H - 2.4], axis="X",
         operation="join", targets=[P], name="FollowerRoll")
    # two pressed stiffening ribs: half-tubes bulging 2 towards the reader, hollow behind
    for i, x in enumerate((-52, 52), 1):
        zr0, zr1 = z0 + 14, z0 + H - 18
        s.ex("solid.cylinder", radius=8, height=zr1 - zr0, base=[x, FY + 6.4, zr0], operation="join", targets=[P], name=f"Rib{i}")
        for z in (zr0, zr1):
            s.ex("solid.sphere", radius=8, center=[x, FY + 6.4, z], operation="join", targets=[P], name=f"Rib{i}End{int(z)}")
        s.ex("solid.cylinder", radius=6.4, height=zr1 - zr0, base=[x, FY + 6.4, zr0], operation="cut", targets=[P], name=f"Rib{i}Hollow")
        for z in (zr0, zr1):
            s.ex("solid.sphere", radius=6.4, center=[x, FY + 6.4, z], operation="cut", targets=[P], name=f"Rib{i}HollowEnd{int(z)}")
        # trim what the tube put behind the plate (only the 2 mm pressing shows in front)
        s.ex("solid.box", length=18, width=16, height=H, center=[x, FY + 1.6 + 8, z0 + H / 2], operation="cut",
             targets=[P], name=f"Rib{i}Back")
    s.ex("solid.move", bodies=[P], axis=[1, 0, 0], angle=f"{-LEAN} deg", origin=[0, FY + 1.6, z0], name="FollowerLean")  # about the back foot edge, so nothing dips into the floor

    # rail: 12 wide, 2.5 high above the floor, notched every 10 mm
    s.ex("solid.box", length=12, width=270, height=3.0, center=[0, 0, FLOOR - 0.5 + 1.5], body_name=R, name="Rail")
    s.ex("solid.box", length=14, width=2.2, height=1.2, center=[0, -130, FLOOR + 2.5], operation="cut", targets=[R], name="RailNotch")
    s.ex("solid.pattern.rectangular", features=["RailNotch"], dir1=[0, 1, 0], count1=27, spacing1=10, name="RailNotches")

    # sliding block behind the plate, slotted over the rail, with a spring thumb tab
    yb0, yb1 = FY + 3.2, FY + 3.2 + 34
    s.ex("solid.box", length=70, width=34, height=10, center=[0, (yb0 + yb1) / 2, z0 + 5], body_name=F, name="FootBlock")
    s.ex("solid.fillet", body=F, radius=2, edges=[[0, yb1, z0 + 10]], name="FootBlockTop")
    s.ex("solid.box", length=12.8, width=40, height=2.8, center=[0, (yb0 + yb1) / 2, FLOOR + 1.4], operation="cut",
         targets=[F], name="FootRailSlot")
    T = "tray.follower-tab"
    s.ex("solid.box", length=22, width=1.2, height=17, center=[0, yb1 - 2.0, z0 + 10 + 8.5 - 1], body_name=T, name="ThumbTab")
    s.ex("solid.fillet", body=T, radius=4, edges=[[x, yb1 - 2.0, z0 + 26] for x in (-11, 11)], name="ThumbTabRound")  # the short top-corner edges (along Y)
    s.ex("solid.move", bodies=[T], axis=[1, 0, 0], angle="-16 deg", origin=[0, yb1 - 2.0, z0 + 9], name="ThumbTabTilt")
    s.ex("solid.combine", target=F, tools=[T], operation="join")
    return [P, F, R]


def main():
    with SolidCraft(log=os.path.join(OUT, "memory-build.log")) as s:
        s.call("new_design", name="memory")
        names = [shell_tray(s)] + feet(s) + [holder(s)] + ["tray.holder-screw-1.brass", "tray.holder-screw-2.brass"]
        names += [pull(s), "tray.pull-screw-1.brass", "tray.pull-screw-2.brass"] + follower(s)
        s.ex("browser.visibility", visible=False, folder="sketches")
        for n in names:
            s.color(n)
        b = s.bodies()
        print(json.dumps({k: [v["bbox"]["min"], v["bbox"]["max"], v["faces"], round(v.get("volume_mm3", 0))] for k, v in b.items()}, indent=0))
        s.call("save", path=os.path.join(OUT, "memory.sc"))
        rep = glbwrite.export(s, os.path.join(OUT, "memory.glb"), "memory", PLAN)
        print(json.dumps(rep, indent=0)); print("triangles", sum(v["triangles"] for v in rep.values()))
        json.dump(rep, open(os.path.join(OUT, "memory-mesh.json"), "w"), indent=1)
        s.call("export", path=os.path.join(OUT, "memory.step"))
        s.shot(os.path.join(OUT, "memory-view.png"), (450, -850, 550), (0, 0, 62), 1600, 1100, zoom=2.6)
        s.shot(os.path.join(OUT, "memory-close.png"), (450, -850, 550), (0, -145, 45), 1600, 1100, zoom=7)


if __name__ == "__main__":
    main()
