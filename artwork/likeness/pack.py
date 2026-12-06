"""Pack the turn into sprite sheets for the page.

    python3 artwork/likeness/pack.py FRAMES_DIR SILHOUETTES.npy

Writes site/assets/likeness/: still.webp, the first frame at full size, and
the turn as six sheets of eight frames in two sizes. Then stamps a digest of
all of them into the addresses in site/index.html and site/developer.js, so a
browser never draws a new page with sheets it kept from an earlier visit.
Needs numpy, opencv-python and Pillow.
"""

import hashlib
import re
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

SRC, SILHOUETTES = sys.argv[1], sys.argv[2]
SITE = Path(__file__).resolve().parents[2] / "site"
OUT = SITE / "assets" / "likeness"
END, COUNT, PER, COLUMNS = 146, 48, 8, 4  # site/developer.js draws by these
LEFT, RIGHT, TOP, BOTTOM = 222, 1086, 24, 720  # the bust in every frame
SIZES = {"l": (640, 516), "s": (480, 387)}  # wide windows; one column

masks = np.load(SILHOUETTES)
frames = [cv2.imread(f"{SRC}/f{i:03d}.png") for i in range(END + 1)]

# A silhouette that slips for one frame is outvoted by its two neighbours.
steady = masks.copy()
steady[1:-1] = (masks[:-2].astype(np.uint8) + masks[1:-1] + masks[2:]) >= 2

# The scroll should turn him evenly and the recording starts slowly, so frames
# are taken at equal steps of movement rather than equal steps of time.
step = [
    cv2.absdiff(frames[i], frames[i + 1])[:, 250:1000].mean() for i in range(END)
]
travel = np.concatenate([[0], np.cumsum(step)])
picks = [int(np.argmin(np.abs(travel - t))) for t in np.linspace(0, travel[-1], COUNT)]
assert len(set(picks)) == COUNT, "two steps of the turn landed on one frame"


def cut(i):
    """Frame i cropped to the bust, as colour already multiplied by its alpha."""
    inside = cv2.erode(steady[i], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
    alpha = cv2.GaussianBlur(inside.astype(np.float32), (0, 0), 0.8)
    alpha = alpha[TOP:BOTTOM, LEFT:RIGHT]
    # The recording cuts him off at the chest. The last fifth fades out, so
    # he ends in the paper and not on a straight edge.
    height = BOTTOM - TOP
    alpha = alpha * np.clip((height - np.arange(height)) / (0.2 * height), 0, 1)[:, None]
    colour = cv2.cvtColor(frames[i], cv2.COLOR_BGR2RGB)[TOP:BOTTOM, LEFT:RIGHT]
    return colour.astype(np.float32) * alpha[..., None], alpha


def picture(colour, alpha, size=None):
    if size:
        colour = cv2.resize(colour, size, interpolation=cv2.INTER_AREA)
        alpha = cv2.resize(alpha, size, interpolation=cv2.INTER_AREA)
    solid = alpha[..., None] > 1e-3
    colour = np.where(solid, colour / np.maximum(alpha[..., None], 1e-3), 0)
    rgba = np.dstack([np.clip(colour, 0, 255), np.clip(alpha * 255, 0, 255)])
    return rgba.round().astype(np.uint8)


OUT.mkdir(parents=True, exist_ok=True)
cuts = [cut(i) for i in picks]
Image.fromarray(picture(*cuts[0])).save(OUT / "still.webp", quality=86, method=6)
for name, (width, height) in SIZES.items():
    for sheet in range(COUNT // PER):
        page = np.zeros((height * PER // COLUMNS, width * COLUMNS, 4), np.uint8)
        for k in range(PER):
            x, y = (k % COLUMNS) * width, (k // COLUMNS) * height
            page[y : y + height, x : x + width] = picture(
                *cuts[sheet * PER + k], (width, height)
            )
        Image.fromarray(page).save(
            OUT / f"turn-{name}-{sheet}.webp", quality=80, method=6
        )

digest = hashlib.sha256()
for file in sorted(OUT.glob("*.webp")):
    digest.update(file.read_bytes())
version = digest.hexdigest()[:10]
address = re.compile(r"(assets/likeness/[^\"'`\s]+\.webp\?v=)[0-9a-f]+")
for page in ("index.html", "developer.js"):
    source = (SITE / page).read_text()
    stamped, count = address.subn(rf"\g<1>{version}", source)
    if not count:
        raise SystemExit(f"{page} names no picture of the likeness, so nothing was stamped")
    if stamped != source:
        (SITE / page).write_text(stamped)
print("frames", picks)
print("version", version)
