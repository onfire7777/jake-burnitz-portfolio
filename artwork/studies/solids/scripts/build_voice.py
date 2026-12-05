"""VOICE: portable typewriter with a studio microphone where the keys would be.
Rebuilds solids/voice.sc + voice.glb from nothing.  Run: python3 -I scripts/build_voice.py
mm; X right, Y away from the reader, Z up; desk Z 0; centred on X 0.
"""
import json, os, sys, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sc import SolidCraft, ROOT, OUT_DIR, TYPE_DIR
import glbwrite

OUT = OUT_DIR
BADGE_FONT = os.path.join(TYPE_DIR, "Pr_IV_44_Ausg3.otf")     # Preussische IV 44 Ausgabe 3 (Peter Wiegel, CC BY 3.0 DE)

# fixed points (brief section 5)
AY, AZ = 72, 109        # platen axis
DECK, HOUSE, FRONT = 53, 98, -129
SX, SY0, SY1 = 228, -129, 126    # shell plan
SPLIT = 18              # deck / housing
BADGE_TEXT, BADGE_CAP, BADGE_X, BADGE_Z = "BurnOS", 14, -150, 34.5
BADGE_SPACING = 0.5     # letter spacing in mm
BADGE_MARGIN, BADGE_H = 13, 24   # field = word width + 2 x margin (whole mm), field height

MESH_DEFAULTS = {"default_tol": 0.15, "default_cap": 1500}
PLAN = {"body.shell.mint": (0.2, 9000), "body.base.darkSteel": (0.25, 1200), "roller.platen.rubber": (0.15, 1500),
        "stand.capsule.steel": (0.12, 9000), "stand.core.rubber": (0.3, 600), "body.badge-relief.ivory": (0.03, 7000),
        "body.badge-field.bakelite": (0.1, 200), "body.wire.steel": (0.15, 1200), "meter.bezel.rubber": (0.1, 900)}
for sd in "lr":
    PLAN[f"roller.knob-{sd}.bakelite"] = (0.1, 2600)


def plane(origin, xd, yd, name):
    return dict(plane={"origin": list(origin), "x_dir": list(xd), "y_dir": list(yd)}, name=name)


def tryf(label, fn):
    try:
        return fn()
    except Exception as e:
        print(f"SKIPPED {label}: {str(e)[:220]}")


def revolve_z(s, name, body, cx, cy, prof, op="new", targets=None):
    """Turned part about a vertical axis through (cx, cy): prof = [(r, z), …] closed by the axis."""
    s.ex("sketch.create", **plane([cx, cy, 0], [1, 0, 0], [0, 0, 1], name))
    s.ex("sketch.line", points=[list(p) for p in prof] + [list(prof[0])])
    s.ex("sketch.finish")
    kw = dict(sketch=name, axis="y", operation=op, name=name + "-rev")
    if op == "new":
        kw["body_name"] = body
    else:
        kw["targets"] = targets or [body]
    s.ex("solid.revolve", **kw)


def revolve_x(s, name, body, prof, op="new", targets=None):
    """Turned part about the platen axis: prof = [(x, r), …]."""
    s.ex("sketch.create", **plane([0, AY, AZ], [1, 0, 0], [0, 0, 1], name))
    s.ex("sketch.line", points=[list(p) for p in prof] + [list(prof[0])])
    s.ex("sketch.finish")
    kw = dict(sketch=name, axis="x", operation=op, name=name + "-rev")
    if op == "new":
        kw["body_name"] = body
    else:
        kw["targets"] = targets or [body]
    s.ex("solid.revolve", **kw)


def screw_y(s, name, x, z, y_face, d, h=1.0, slot=True):
    """Round-head screw/rivet on a face at Y=y_face looking -Y."""
    s.ex("solid.cylinder", diameter=d, height=h + 0.4, base=[x, y_face + 0.4, z], axis=[0, -1, 0], body_name=name, name=name + "-h")
    tryf(name + " dome", lambda: s.ex("solid.fillet", body=name, radius=h * 0.7, edges=[[x + d / 2, y_face - h, z]], name=name + "-dome"))
    if slot:
        s.ex("solid.box", length=0.6, width=1.0, height=d + 1, center=[x, y_face - h, z], operation="cut", targets=[name], name=name + "-slot")


# ---------------------------------------------------------------- body group
def base_and_feet(s):
    B = "body.base.darkSteel"
    s.ex("sketch.create", plane="XY", offset="6.5", name="BasePlan")
    s.ex("sketch.rectangle.two_point", p0=[-234, -134], p1=[234, 132])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="BasePlan", distance=10, body_name=B, name="BasePan")
    s.ex("solid.fillet", body=B, radius=26, edges=[[-234, -134, 11], [234, -134, 11]], name="BaseFrontCorners")
    s.ex("solid.fillet", body=B, radius=20, edges=[[-234, 132, 11], [234, 132, 11]], name="BaseBackCorners")
    tryf("base top edge", lambda: s.ex("solid.fillet", body=B, radius=2, edges=[[0, -134, 16.5]], name="BaseTopEdge"))
    tryf("base bottom edge", lambda: s.ex("solid.fillet", body=B, radius=3, edges=[[0, -134, 6.5]], name="BaseBottomEdge"))
    names = [B]
    for i, (x, y) in enumerate([(-195, -102), (195, -102), (-195, 98), (195, 98)], 1):
        n = f"body.foot-{i}.rubber"
        revolve_z(s, f"Foot{i}", n, x, y, [(0, 0), (12.5, 0), (14, 1.5), (14, 7.0), (0, 7.0)])
        names.append(n)
    return names


def shell(s):
    S = "body.shell.mint"
    # plan: deck + housing as one prism to the deck top, front corners R 20, back R 14
    s.ex("sketch.create", plane="XY", offset="18", name="ShellPlan")
    s.ex("sketch.line", points=[[-SX + 20, SY0], [SX - 20, SY0]])
    s.ex("sketch.arc.center_point", center=[SX - 20, SY0 + 20], start=[SX - 20, SY0], end=[SX, SY0 + 20])
    s.ex("sketch.line", points=[[SX, SY0 + 20], [SX, SY1 - 14]])
    s.ex("sketch.arc.center_point", center=[SX - 14, SY1 - 14], start=[SX, SY1 - 14], end=[SX - 14, SY1])
    s.ex("sketch.line", points=[[SX - 14, SY1], [-SX + 14, SY1]])
    s.ex("sketch.arc.center_point", center=[-SX + 14, SY1 - 14], start=[-SX + 14, SY1], end=[-SX, SY1 - 14])
    s.ex("sketch.line", points=[[-SX, SY1 - 14], [-SX, SY0 + 20]])
    s.ex("sketch.arc.center_point", center=[-SX + 20, SY0 + 20], start=[-SX, SY0 + 20], end=[-SX + 20, SY0])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="ShellPlan", distance=DECK - 18, body_name=S, name="Deck")
    # housing: Y 18..126 up to Z 98 (front corners square: the side is one flat panel)
    s.ex("sketch.create", plane="XY", offset=str(DECK - 1), name="HousingPlan")
    s.ex("sketch.line", points=[[-SX, SPLIT], [SX, SPLIT], [SX, SY1 - 14]])
    s.ex("sketch.arc.center_point", center=[SX - 14, SY1 - 14], start=[SX, SY1 - 14], end=[SX - 14, SY1])
    s.ex("sketch.line", points=[[SX - 14, SY1], [-SX + 14, SY1]])
    s.ex("sketch.arc.center_point", center=[-SX + 14, SY1 - 14], start=[-SX + 14, SY1], end=[-SX, SY1 - 14])
    s.ex("sketch.line", points=[[-SX, SY1 - 14], [-SX, SPLIT]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="HousingPlan", distance=HOUSE - DECK + 1, operation="join", targets=[S], name="Housing")
    # radii, each on its own so one refusal does not lose the rest
    tryf("deck front top R9", lambda: s.ex("solid.fillet", body=S, radius=9, tangent_chain=False, edges=[[0, SY0, DECK]], name="DeckFrontTop"))
    tryf("deck side top R6", lambda: s.ex("solid.fillet", body=S, radius=6, edges=[[SX, -60, DECK]], name="DeckSideTop"))
    # housing: round its two front vertical corners first, so the whole top edge is one tangent chain
    tryf("housing front corners R6", lambda: s.ex("solid.fillet", body=S, radius=6, edges=[[-SX, SPLIT, 76], [SX, SPLIT, 76]], name="HousingFrontCorners"))
    # the whole housing top edge in one chain (front, sides, back): R 6. A separate R 9 on the front edge
    # leaves the kernel unable to run R 6 into it along the sides ("fillet larger than the faces beside").
    if tryf("housing top chain R6", lambda: s.ex("solid.fillet", body=S, radius=6, edges=[[0, SY1, HOUSE]], name="HousingTopChain")) is None:
        tryf("housing top front R9", lambda: s.ex("solid.fillet", body=S, radius=9, tangent_chain=False, edges=[[0, SPLIT, HOUSE]], name="HousingTopFront"))
    tryf("cove R14", lambda: s.ex("solid.fillet", body=S, radius=14, edges=[[0, SPLIT, DECK]], name="Cove"))
    # shadow gap: a plinth inset 2 all round, Z 16..18 (0.5 into the base)
    s.ex("sketch.create", plane="XY", offset="16", name="Plinth")
    s.ex("sketch.rectangle.rounded", p0=[-SX + 2, SY0 + 2], p1=[SX - 2, SY1 - 2], radius=12)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="Plinth", distance=2.4, operation="join", targets=[S], name="ShadowGapPlinth")
    # carriage well: R 31 channel about the platen axis, X -203..203, edges R 1.5 (0.2 deeper for the liner)
    s.ex("solid.cylinder", radius=31.2, height=406, base=[-203, AY, AZ], axis="X", operation="cut", targets=[S], name="CarriageWell")
    tryf("well edges R1.5", lambda: s.ex("solid.fillet", body=S, radius=1.5,
                                         edges=[[0, AY - math.sqrt(31.2 ** 2 - (AZ - HOUSE) ** 2), HOUSE],
                                                [0, AY + math.sqrt(31.2 ** 2 - (AZ - HOUSE) ** 2), HOUSE]], name="WellEdges"))
    W = "body.well.rubber"
    s.ex("solid.cylinder", radius=31.0, height=405, base=[-202.5, AY, AZ], axis="X", body_name=W, name="Liner")
    s.ex("solid.cylinder", radius=30.0, height=410, base=[-205, AY, AZ], axis="X", operation="cut", targets=[W], name="LinerBore")
    s.ex("solid.box", length=420, width=80, height=60, center=[0, AY, HOUSE - 0.3 + 30], operation="cut", targets=[W], name="LinerTop")
    return [S, W]


def endplates(s):
    names = []
    for sd, sg in (("l", -1), ("r", 1)):
        n = f"body.endplate-{sd}.darkSteel"
        s.ex("sketch.create", plane="YZ", offset=str(sg * 210 - 2.5), name=f"EndPlate{sd}")
        s.ex("sketch.rectangle.two_point", p0=[43, 89], p1=[101, 131])
        s.ex("sketch.finish")
        s.ex("solid.extrude", sketch=f"EndPlate{sd}", distance=5, body_name=n, name=f"EndPlateSolid{sd}")
        tryf("endplate corners", lambda: s.ex("solid.fillet", body=n, radius=12, edges=[[sg * 210, 43, 131], [sg * 210, 101, 131]], name=f"EndPlateCorners{sd}"))
        s.ex("solid.cylinder", radius=10, height=3, base=[sg * (210 + 2.3), AY, AZ], axis=[sg, 0, 0], operation="join", targets=[n], name=f"Boss{sd}")
        tryf("boss chamfer", lambda: s.ex("solid.chamfer", body=n, distance=0.8, edges=[[sg * 215.3, AY + 10, AZ]], name=f"BossChamfer{sd}"))
        s.ex("solid.cylinder", diameter=9.4, height=20, base=[sg * 200, AY, AZ], axis=[sg, 0, 0], operation="cut", targets=[n], name=f"ShaftBore{sd}")
        names.append(n)
    return names


def table_and_wire(s):
    T, W = "body.table.darkSteel", "body.wire.steel"
    y0, z0, L = 101, 98.6, 52
    s.ex("solid.box", length=350, width=1.6, height=L, center=[0, y0 + 0.8, z0 + L / 2], body_name=T, name="PaperTable")
    tryf("table corners R4", lambda: s.ex("solid.fillet", body=T, radius=4, tangent_chain=False,
                                         edges=[[-175, y0 + 0.8, z0 + L], [175, y0 + 0.8, z0 + L]], name="TableCorners"))
    s.ex("solid.cylinder", diameter=4.2, height=342, base=[-171, y0 + 2.1, z0 + L - 2.1], axis="X", operation="join", targets=[T], name="TableRoll")
    # paper support: Ø3.6 wire U in a plane 6 behind the table's front face
    pl = plane([0, y0 + 6, z0], [1, 0, 0], [0, 0, 1], "WirePath")
    s.ex("sketch.create", **pl)
    c = []
    c += s.ex("sketch.line", points=[[-82, 36], [-82, 110 - 9]])["created"]["curves"]
    c += s.ex("sketch.arc.center_point", center=[-73, 110 - 9], start=[-82, 110 - 9], end=[-73, 110], clockwise=True)["created"]["curves"]
    c += s.ex("sketch.line", points=[[-73, 110], [73, 110]])["created"]["curves"]
    c += s.ex("sketch.arc.center_point", center=[73, 110 - 9], start=[73, 110], end=[82, 110 - 9], clockwise=True)["created"]["curves"]
    c += s.ex("sketch.line", points=[[82, 110 - 9], [82, 36]])["created"]["curves"]
    s.ex("sketch.finish")
    s.ex("solid.pipe", path_sketch="WirePath", path=c, diameter=3.6, body_name=W, name="PaperSupport")
    # the legs ride in two clips on the back of the table
    for i, x in enumerate((-82, 82), 1):
        s.ex("solid.box", length=9, width=6.4, height=7, center=[x, y0 + 1.6 + 2.6, z0 + 40], operation="join", targets=[T], name=f"WireClip{i}")
        s.ex("solid.cylinder", diameter=4.0, height=12, base=[x, y0 + 6, z0 + 34], operation="cut", targets=[T], name=f"WireClipBore{i}")
    for b in (T, W):
        s.ex("solid.move", bodies=[b], axis=[1, 0, 0], angle="-13.75 deg", origin=[0, y0, z0], name=b + "-lean")
    return [T, W]


def deck_parts(s):
    names = []
    R = "body.speaker-ring.copper"
    revolve_z(s, "SpeakerRing", R, -142, -51, [(54.5, 52.5), (60, 52.5), (60, 54.6), (59.2, 55.4), (55.3, 55.4), (54.5, 54.6)])
    names.append(R)
    L = "body.lamp-bezel.brass"
    revolve_z(s, "LampBezel", L, 86, -102, [(0, 52.5), (8.5, 52.5), (8.5, 53.4), (7.8, 56), (5.6, 56), (5.6, 54.6), (0, 54.6)])
    names.append(L)
    # meter case: wedge with the slanted face exactly on the brief's plane, back at Y -12, 2 into the deck
    M = "body.meter-case.mint"
    zf = lambda y: 73.6 + (0.4755 / 0.8797) * (y + 50.4)
    yb = -12
    ylow = -50.4 + (51 - 73.6) / (0.4755 / 0.8797)
    s.ex("sketch.create", plane="YZ", offset="-50", name="MeterCase")
    s.ex("sketch.line", points=[[ylow, 51], [yb, 51], [yb, zf(yb)], [ylow, 51]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="MeterCase", distance=106, body_name=M, name="MeterWedge")
    tryf("meter case top edge R3", lambda: s.ex("solid.fillet", body=M, radius=3, edges=[[3, yb, zf(yb)]], name="MeterTop"))
    tryf("meter case side edges R3", lambda: s.ex("solid.fillet", body=M, radius=3,
                                                 edges=[[-50, -40, zf(-40)], [56, -40, zf(-40)], [-50, yb, 70], [56, yb, 70]], name="MeterSides"))
    names.append(M)
    # meter bezel in the slanted face's frame: s along X, t up the slope, h out of the face
    n = (0, -0.4755, 0.8797)
    t = (0, 0.8797, 0.4755)
    C = (3, -50.4, 73.6)
    P = lambda s_, t_, h_: [C[i] + s_ * (1, 0, 0)[i] + t_ * t[i] + h_ * n[i] for i in range(3)]
    Bz = "meter.bezel.rubber"
    s.ex("sketch.create", **plane(P(0, 0, -0.5), (1, 0, 0), t, "Bezel"))
    s.ex("sketch.rectangle.rounded", p0=[-48, -31], p1=[48, 29.5], radius=2)
    s.ex("sketch.rectangle.rounded", p0=[-42, -24.5], p1=[42, 24.5], radius=1)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="Bezel", distance=5.0, body_name=Bz, name="BezelSolid")
    tryf("bezel window chamfer 0.9", lambda: s.ex("solid.chamfer", body=Bz, distance=0.9, edges=[P(0, 24.5, 4.5)], name="BezelWindow"))  # window clear below h 3.6
    tryf("bezel outer R1", lambda: s.ex("solid.fillet", body=Bz, radius=1, edges=[P(0, 29.5, 4.5)], name="BezelOuter"))
    names.append(Bz)
    Sc = "meter.screw.steel"
    base = P(0, -28, 4.0)
    s.ex("solid.cylinder", diameter=6, height=1.5, base=base, axis=list(n), body_name=Sc, name="ZeroScrew")
    tryf("zero screw dome", lambda: s.ex("solid.fillet", body=Sc, radius=0.6, edges=[P(3, -28, 5.5)], name="ZeroScrewEdge"))
    top = P(0, -28, 5.5)
    s.ex("sketch.create", **plane(P(0, -28, 5.6), (1, 0, 0), t, "ZeroSlot"))
    s.ex("sketch.rectangle.center", center=[0, 0], corner=[3.5, 0.35])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="ZeroSlot", distance=0.8, direction="negative", operation="cut", targets=[Sc], name="ZeroSlotCut")
    names.append(Sc)
    # rating plate (text printed by the page) with two domed rivets
    Pl = "body.plate.steel"
    s.ex("sketch.create", **plane([150, FRONT + 0.5, 34.5], (1, 0, 0), (0, 0, 1), "RatingPlate"))  # normal -Y
    s.ex("sketch.rectangle.rounded", p0=[-45, -10], p1=[45, 10], radius=2)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="RatingPlate", distance=1.5, body_name=Pl, name="RatingPlateSolid")
    tryf("plate edge", lambda: s.ex("solid.fillet", body=Pl, radius=0.4, edges=[[150, FRONT - 1, 44.5]], name="PlateEdge"))
    names.append(Pl)
    for i, x in enumerate((150 - 40, 150 + 40), 1):
        r = f"body.plate-rivet-{i}.brass"
        s.ex("solid.sphere", diameter=3, center=[x, FRONT - 0.5, 34.5], body_name=r, name=f"Rivet{i}")
        s.ex("solid.box", length=4, width=2, height=4, center=[x, FRONT + 0.5, 34.5], operation="cut", targets=[r], name=f"RivetBack{i}")
        names.append(r)
    return names


def badge(s, font=BADGE_FONT, spacing=None, prefix="", cap=None, relief="body.badge-relief.ivory"):
    """Name plate on the front face, like a locomotive plate: black bakelite field, raised ivory-enamel
    frame and letters 0.8 proud of the field. The word is set first and measured; the field is the
    word's width + 2 x BADGE_MARGIN rounded to a whole mm, BADGE_H high; the frame overhangs it 1 mm.
    Returns ([field, relief], {"word_mm", "field_mm"})."""
    F, R, T = "body.badge-field.bakelite", relief, "body.badge-letters"
    sp = BADGE_SPACING if spacing is None else spacing
    yb = FRONT + 0.5
    s.ex("sketch.create", **plane([BADGE_X, FRONT - 0.7, BADGE_Z], (1, 0, 0), (0, 0, 1), prefix + "BadgeText"))
    kw = dict(text=BADGE_TEXT, at=[0, 0], height=cap or BADGE_CAP, font=font, align="center", vertical_align="middle")
    if sp:
        kw["letter_spacing"] = sp
    s.ex("sketch.text", **kw)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch=prefix + "BadgeText", distance=1.1, body_name=T, name=prefix + "BadgeLetters")
    pieces = {k: v for k, v in s.bodies().items() if k == T or k.startswith(T + " (")}   # one body per glyph
    bb = {"min": [min(v["bbox"]["min"][i] for v in pieces.values()) for i in range(3)],
          "max": [max(v["bbox"]["max"][i] for v in pieces.values()) for i in range(3)]}
    word = bb["max"][0] - bb["min"][0]
    shift = BADGE_X - (bb["max"][0] + bb["min"][0]) / 2     # centre the inked word, not its advance widths
    if abs(shift) > 0.01:
        s.ex("solid.move", bodies=list(pieces), translate=[shift, 0, 0], name=prefix + "BadgeCentre")
        bb["min"][0] += shift; bb["max"][0] += shift
    W = float(round(word + 2 * BADGE_MARGIN))
    s.ex("sketch.create", **plane([BADGE_X, yb, BADGE_Z], (1, 0, 0), (0, 0, 1), prefix + "BadgeField"))
    s.ex("sketch.rectangle.rounded", p0=[-W / 2, -BADGE_H / 2], p1=[W / 2, BADGE_H / 2], radius=1.0)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch=prefix + "BadgeField", distance=1.5, body_name=F, name=prefix + "BadgeFieldSolid")
    s.ex("sketch.create", **plane([BADGE_X, yb, BADGE_Z], (1, 0, 0), (0, 0, 1), prefix + "BadgeFrame"))
    s.ex("sketch.rectangle.rounded", p0=[-W / 2 - 1, -BADGE_H / 2 - 1], p1=[W / 2 + 1, BADGE_H / 2 + 1], radius=1.6)
    s.ex("sketch.rectangle.rounded", p0=[-W / 2 + 0.6, -BADGE_H / 2 + 0.6], p1=[W / 2 - 0.6, BADGE_H / 2 - 0.6], radius=0.4)
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch=prefix + "BadgeFrame", distance=2.3, body_name=R, name=prefix + "BadgeFrameSolid")
    s.ex("solid.combine", target=R, tools=list(pieces), operation="join", touching="one_body")
    return [F, R], {"word_mm": round(word, 2), "word_centre_x": round((bb["max"][0] + bb["min"][0]) / 2, 2),
                    "word_z": [round(bb["min"][2], 2), round(bb["max"][2], 2)], "field_mm": [W, BADGE_H],
                    "frame_mm": [W + 2, BADGE_H + 2]}


# ---------------------------------------------------------------- roller group
def roller(s):
    names = []
    P = "roller.platen.rubber"
    revolve_x(s, "Platen", P, [(-195, 0), (195, 0), (195, 24), (193, 26), (-193, 26), (-195, 24)])
    names.append(P)
    for sd, sg in (("l", -1), ("r", 1)):
        c = f"roller.cap-{sd}.steel"
        revolve_x(s, f"Cap{sd}", c, [(sg * 194.5, 0), (sg * 200, 0), (sg * 200, 19), (sg * 199.2, 20), (sg * 194.5, 20)])
        names.append(c)
        sh = f"roller.shaft-{sd}.steel"
        revolve_x(s, f"Shaft{sd}", sh, [(sg * 199.5, 0), (sg * 246.5, 0), (sg * 246.5, 4.5), (sg * 199.5, 4.5)])
        names.append(sh)
        k = f"roller.knob-{sd}.bakelite"
        # turned knob, X 246..266: hub, body R 23 with rounded rims, slightly domed outer face
        a, b = sg * 246, sg * 266
        prof = [(a, 0), (a, 9), (sg * 247.5, 9), (sg * 248.5, 21), (sg * 250.5, 23), (sg * 262.5, 23), (sg * 264.6, 21.2),
                (sg * 265.4, 16), (b, 8), (b, 0)]
        revolve_x(s, f"Knob{sd}", k, prof)
        # 20 scalloped finger flutes
        s.ex("solid.cylinder", radius=2.6, height=13, base=[sg * 250.2, AY, AZ + 24.6], axis=[sg, 0, 0], operation="cut", targets=[k], name=f"Flute{sd}")
        s.ex("solid.pattern.circular", features=[f"Flute{sd}"], axis={"origin": [0, AY, AZ], "dir": [1, 0, 0]}, count=20, name=f"Flutes{sd}")
        # recess for the brass cap disc in the outer face
        s.ex("solid.cylinder", radius=14.2, height=3, base=[sg * 264.5, AY, AZ], axis=[sg, 0, 0], operation="cut", targets=[k], name=f"CapRecess{sd}")
        names.append(k)
        kc = f"roller.knob-cap-{sd}.brass"
        revolve_x(s, f"KnobCap{sd}", kc, [(sg * 264.3, 0), (sg * 266.2, 0), (sg * 266.2, 13.2), (sg * 265.6, 14), (sg * 264.3, 14)])
        names.append(kc)
    return names


def carrier(s):
    """Type guide: a shoe on the scale bar (31 from the axis at 21.8 deg on the reader's side) and a 1 mm plate
    18 wide, 1.5 clear of the platen, up to 42 deg, with a V notch in its top edge."""
    G = "carrier.guide.steel"
    def pt(r, deg):
        a = math.radians(deg)
        return [AY - r * math.cos(a), AZ + r * math.sin(a)]
    def poly(r0, r1, a0, a1, n=10):
        out = [pt(r0, a0 + (a1 - a0) * i / n) for i in range(n + 1)]
        out += [pt(r1, a1 - (a1 - a0) * i / n) for i in range(n + 1)]
        return out + [out[0]]
    # curved plate: r 27.5..28.5, from 18 deg (inside the shoe) to 42 deg; drawn as arcs
    s.ex("sketch.create", plane="YZ", offset="-9", name="GuidePlate")
    p0, p1, q1, q0 = pt(27.5, 18), pt(27.5, 42), pt(28.5, 42), pt(28.5, 18)
    s.ex("sketch.arc.three_point", start=p0, through=pt(27.5, 30), end=p1)
    s.ex("sketch.line", points=[p1, q1])
    s.ex("sketch.arc.three_point", start=q1, through=pt(28.5, 30), end=q0)
    s.ex("sketch.line", points=[q0, p0])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="GuidePlate", distance=18, body_name=G, name="GuidePlateSolid")
    # shoe round the bar (bar 13 x 3, centred r 31 at 21.8 deg; 13 along the tangent, 3 radial)
    def box_poly(rc, deg, half_r, half_t):
        a = math.radians(deg); ur = (-math.cos(a), math.sin(a)); ut = (math.sin(a), math.cos(a))
        c = pt(rc, deg)
        return [[c[0] + sr * half_r * ur[0] + st * half_t * ut[0], c[1] + sr * half_r * ur[1] + st * half_t * ut[1]]
                for sr, st in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1))]
    s.ex("sketch.create", plane="YZ", offset="-8", name="Shoe")
    s.ex("sketch.line", points=box_poly(31.0, 21.8, 3.9, 8.6))
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="Shoe", distance=16, operation="join", targets=[G], name="ShoeBlock")
    s.ex("sketch.create", plane="YZ", offset="-10", name="ShoeSlot")
    s.ex("sketch.line", points=box_poly(31.0, 21.8, 1.7, 6.7))
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="ShoeSlot", distance=20, operation="cut", targets=[G], name="ShoeSlotCut")
    # V notch 7 wide, 5 deep in the top edge
    a = math.radians(42)
    top = [0, AY - 28 * math.cos(a), AZ + 28 * math.sin(a)]
    s.ex("sketch.create", **plane(top, (1, 0, 0), (0, math.sin(a), math.cos(a)), "VNotch"))
    s.ex("sketch.line", points=[[-3.5, 0.6], [3.5, 0.6], [0, -5], [-3.5, 0.6]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="VNotch", distance=4, direction="symmetric", operation="cut", targets=[G], name="VNotchCut")
    return [G]


# ---------------------------------------------------------------- stand group
def stand(s):
    cx, cy = 150, -58
    names = []
    revolve_z(s, "StandBase", "stand.base.brass", cx, cy, [(0, 52.5), (23, 52.5), (23, 54.2), (21.5, 58), (0, 58)])
    tryf("stand base top round", lambda: s.ex("solid.fillet", body="stand.base.brass", radius=0.8, edges=[[cx + 21.5, cy, 58]], name="StandBaseTop"))
    revolve_z(s, "StandCollar", "stand.collar.darkSteel", cx, cy, [(0, 57.5), (13, 57.5), (13, 63.2), (12.2, 64), (0, 64)])
    revolve_z(s, "StandStem", "stand.stem.steel", cx, cy, [(0, 63.5), (4.5, 63.5), (4.5, 92.5), (0, 92.5)])
    names += ["stand.base.brass", "stand.collar.darkSteel", "stand.stem.steel"]
    # yoke: 8 x 3 flat bar, cross bar Z 92..96, arms 56 apart inside, up to the pivots at Z 142
    Y = "stand.yoke.darkSteel"
    s.ex("sketch.create", **plane([cx, cy + 4, 0], (1, 0, 0), (0, 0, 1), "Yoke"))   # normal -Y, extrude 8 towards the reader
    w, zi, zp = 28, 92, 142
    s.ex("sketch.line", points=[[-w - 3, zi], [w + 3, zi], [w + 3, zp], [w, zp], [w, zi + 4], [-w, zi + 4], [-w, zp], [-w - 3, zp], [-w - 3, zi]])
    s.ex("sketch.finish")
    s.ex("solid.extrude", sketch="Yoke", distance=8, body_name=Y, name="YokeBar")
    for sg in (-1, 1):   # rounded arm tops round the pivots
        s.ex("solid.cylinder", radius=4, height=3, base=[cx + sg * w, cy, zp], axis=[sg, 0, 0], operation="join", targets=[Y], name=f"YokeEye{sg}")
    tryf("yoke bends", lambda: s.ex("solid.fillet", body=Y, radius=4, edges=[[cx - w - 3, cy, zi], [cx + w + 3, cy, zi]], name="YokeOuterBends"))
    tryf("yoke inner bends", lambda: s.ex("solid.fillet", body=Y, radius=1.5, edges=[[cx - w, cy, zi + 4], [cx + w, cy, zi + 4]], name="YokeInnerBends"))
    names.append(Y)
    for sd, sg in (("l", -1), ("r", 1)):
        n = f"stand.screw-{sd}.brass"
        x0 = cx + sg * (w + 2.5)
        s.ex("solid.cylinder", diameter=11, height=5, base=[x0, cy, zp], axis=[sg, 0, 0], body_name=n, name=f"Thumb{sd}")
        s.ex("solid.cylinder", diameter=5, height=3.5, base=[x0 - sg * 3, cy, zp], axis=[sg, 0, 0], operation="join", targets=[n], name=f"ThumbPin{sd}")
        tryf("thumb chamfer", lambda: s.ex("solid.chamfer", body=n, distance=0.6, edges=[[x0 + sg * 5, cy + 5.5, zp]], name=f"ThumbCh{sd}"))
        s.ex("solid.cylinder", diameter=1.2, height=7, base=[x0 - sg * 0.5, cy + 5.6, zp], axis=[sg, 0, 0], operation="cut", targets=[n], name=f"Knurl{sd}")
        s.ex("solid.pattern.circular", features=[f"Knurl{sd}"], axis={"origin": [0, cy, zp], "dir": [1, 0, 0]}, count=18, name=f"Knurls{sd}")
        names.append(n)
    # capsule: pill Ø50 x 82 (domed ends), built upright about the pivot line, then leaned 12 deg
    zc = zp
    Cr, Cs, Bd = "stand.core.rubber", "stand.capsule.steel", "stand.band.copper"
    def pill(body, r, half, op="new", targets=None, name=""):
        kw = dict(operation=op)
        if op == "new":
            kw["body_name"] = body
        else:
            kw["targets"] = targets
        s.ex("solid.cylinder", radius=r, height=2 * (half - r), base=[cx, cy, zc - (half - r)], name=name + "c", **kw)
        kw2 = dict(operation="join" if op == "new" else op, targets=[body] if op == "new" else targets)
        for z in (zc - (half - r), zc + (half - r)):
            s.ex("solid.sphere", radius=r, center=[cx, cy, z], name=name + f"s{int(z)}", **kw2)
    pill(Cr, 22.5, 38.5, name="Core")
    pill(Cs, 25, 41, name="Capsule")
    pill(Cs, 23.6, 39.6, op="cut", targets=[Cs], name="CapsuleHollow")
    # grille: ten slats 2.6 with 2.2 gaps from the lower third up into the dome, four spines 3.2 wide
    u0 = -41 + 82 / 3.0
    gaps = [u0 + 2.6 + i * 4.8 for i in range(10)]
    for k, (lx, wy) in enumerate(((70, 3.2), (3.2, 70))):   # spines: copies of the plain shell cut to 3.2-wide slabs
        r = s.ex("solid.move", bodies=[Cs], copy=True, translate=[0, 0, 0], name=f"SpineCopy{k}")
        sp = r["created_bodies"][0]
        s.ex("body.rename", body=sp, name=f"stand.spine-{k}")
        s.ex("solid.box", length=lx, width=wy, height=90, center=[cx, cy, zc], operation="intersect", targets=[f"stand.spine-{k}"], name=f"SpineSlab{k}")
    K = "stand.grille-cutter"
    for i, u in enumerate(gaps):    # all ten gap discs as one cutter body, then one cut
        kw = dict(body_name=K) if i == 0 else dict(operation="join", targets=[K], touching="one_body")
        s.ex("solid.cylinder", radius=30, height=2.2, base=[cx, cy, zc + u], name=f"Gap{i}", **kw)
    s.ex("solid.combine", target=Cs, tools=[K], operation="cut")
    pieces = [n for n in s.bodies() if n.startswith(Cs + " (") or n.startswith("stand.spine-")]
    s.ex("solid.combine", target=Cs, tools=pieces, operation="join", touching="one_body")
    left = [n for n in s.bodies() if n.startswith(Cs + " (") or n.startswith("stand.spine")]
    if left:
        print("SKIPPED: grille pieces not joined:", left)
    # copper band 9 high round the pivots, with the two pivot bosses
    s.ex("solid.cylinder", radius=26.2, height=9, base=[cx, cy, zc - 4.5], body_name=Bd, name="Band")
    s.ex("solid.cylinder", radius=24.6, height=12, base=[cx, cy, zc - 6], operation="cut", targets=[Bd], name="BandBore")
    tryf("band edges", lambda: s.ex("solid.chamfer", body=Bd, distance=0.4, edges=[[cx + 26.2, cy, zc + 4.5], [cx + 26.2, cy, zc - 4.5]], name="BandCh"))
    for sg in (-1, 1):
        s.ex("solid.cylinder", radius=4, height=3.0, base=[cx + sg * 25.6, cy, zc], axis=[sg, 0, 0], operation="join", targets=[Bd], name=f"PivotBoss{sg}")
    for b in (Cr, Cs, Bd):
        s.ex("solid.move", bodies=[b], axis=[1, 0, 0], angle="12 deg", origin=[cx, cy, zc], name=b + "-lean")
    names += [Cr, Cs, Bd]
    return names


def main():
    with SolidCraft(log=os.path.join(OUT, "voice-build.log"), timeout=400) as s:
        s.call("new_design", name="voice")
        bnames, binfo = badge(s)
        print("badge", binfo)
        json.dump(binfo, open(os.path.join(OUT, "voice-badge.json"), "w"), indent=1)
        names = base_and_feet(s) + shell(s) + endplates(s) + table_and_wire(s) + deck_parts(s) + bnames
        names += roller(s) + carrier(s) + stand(s)
        s.ex("browser.visibility", visible=False, folder="sketches")
        for n in names:
            s.color(n)
        s.call("save", path=os.path.join(OUT, "voice.sc"))
        rep = glbwrite.export(s, os.path.join(OUT, "voice.glb"), "voice", PLAN, **MESH_DEFAULTS)
        json.dump(rep, open(os.path.join(OUT, "voice-mesh.json"), "w"), indent=1)
        print("triangles", sum(v["triangles"] for v in rep.values()))
        s.call("export", path=os.path.join(OUT, "voice.step"))
        s.shot(os.path.join(OUT, "voice-view.png"), (540, -890, 610), (0, 0, 95), 1600, 1100, zoom=2.4)
        s.shot(os.path.join(OUT, "voice-close.png"), (540, -890, 610), (-140, -120, 45), 1600, 1100, zoom=7.5)  # front left, badge about a third of the width


if __name__ == "__main__":
    main()
