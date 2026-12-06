"""Cut the figure out of every frame of the low-poly portrait recording.

    python3 artwork/likeness/cut.py FRAMES_DIR SILHOUETTES.npy

FRAMES_DIR holds the recording as f000.png, f001.png and so on (see the
README). The figure turns in place in front of a backdrop that holds still for
the first two thirds of the recording, so what changes between two frames is
the figure in one of them or the other. Needs numpy and opencv-python.
"""

import sys
from concurrent.futures import ProcessPoolExecutor

import cv2
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
LAST = 150  # the back view; after frame 162 the backdrop itself starts to move
CLEAN = 162


def disc(size):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))


def frame(i):
    return cv2.imread(f"{SRC}/f{i:03d}.png")


def largest(mask):
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    if count < 2:
        return mask
    return (labels == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8)


def filled(mask):
    """The mask with its inside filled. The torso runs off the bottom of the
    picture, so the outside is flooded from the other three edges only."""
    padded = cv2.copyMakeBorder(mask, 1, 0, 1, 1, cv2.BORDER_CONSTANT, value=0)
    cv2.floodFill(padded, None, (0, 0), 2)
    return (padded != 2).astype(np.uint8)[1:, 1:-1]


def moved(a, b):
    """Roughly the figure in a together with the figure in b."""
    change = cv2.absdiff(a, b).max(axis=2)
    # The left edge of the picture is always backdrop: what changes there is noise.
    noise = min(30, int(np.percentile(change[:, :160], 95)) + 5)
    mask = (change > max(9, noise)).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, disc(3))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, disc(13))
    return filled(largest(mask))


def snapped(i, rough):
    """The rough silhouette, settled onto the picture's own edges: in a band
    around its edge a colour model of figure and backdrop, learnt from this
    frame, decides (GrabCut)."""
    trimap = np.full(rough.shape, cv2.GC_BGD, np.uint8)
    closed = cv2.morphologyEx(rough, cv2.MORPH_CLOSE, disc(31))
    trimap[cv2.dilate(closed, disc(9)) > 0] = cv2.GC_PR_BGD
    trimap[cv2.erode(rough, disc(5)) > 0] = cv2.GC_PR_FGD
    trimap[cv2.erode(rough, disc(25)) > 0] = cv2.GC_FGD
    cv2.grabCut(
        frame(i), trimap, None, np.zeros((1, 65)), np.zeros((1, 65)), 4,
        cv2.GC_INIT_WITH_MASK,
    )
    figure = ((trimap == cv2.GC_FGD) | (trimap == cv2.GC_PR_FGD)).astype(np.uint8)
    return i, filled(largest(figure))


if __name__ == "__main__":
    frames = [frame(i) for i in range(CLEAN + 1)]
    # The turn starts slowly, so the frames to compare with are chosen by how
    # much has moved in between, not by a count of frames.
    step = [
        cv2.absdiff(frames[i], frames[i + 1])[:, 250:1000].mean()
        for i in range(CLEAN)
    ]
    travel = np.concatenate([[0], np.cumsum(step)])
    unit = np.median(step)
    rough = np.zeros((LAST + 1, *frames[0].shape[:2]), np.uint8)
    for i in range(LAST + 1):
        others = set()
        for amount in (5, 9, 14, 20):
            for sign in (-1, 1):
                j = int(np.argmin(np.abs(travel - travel[i] - sign * amount * unit)))
                if abs(travel[j] - travel[i]) > 0.7 * amount * unit:
                    others.add(j)
        votes = sum(moved(frames[i], frames[j]) for j in others)
        # The figure in this frame is what every pair but one agrees on.
        rough[i] = votes >= len(others) - 1
    del frames
    silhouettes = np.zeros_like(rough)
    with ProcessPoolExecutor() as pool:
        for i, mask in pool.map(snapped, range(LAST + 1), rough):
            silhouettes[i] = mask
    np.save(OUT, silhouettes)
    area = silhouettes.reshape(LAST + 1, -1).sum(1)
    print("silhouette area, every tenth frame:", (area[::10] // 1000).tolist())
