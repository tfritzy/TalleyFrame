from __future__ import annotations

import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

MAX_SHIFT = 0.02
MAX_SCALE = 0.03
MIN_INLIERS = 25


def frames(video: Path, every: float) -> list[np.ndarray]:
    with tempfile.TemporaryDirectory(prefix="still-") as work:
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-vf", f"fps=1/{every},scale=480:-2,format=gray", str(Path(work) / "%03d.png")],
            check=True,
        )
        return [cv2.imread(str(p), cv2.IMREAD_GRAYSCALE) for p in sorted(Path(work).glob("*.png"))]


def camera_motion(video: Path, every: float = 0.5) -> dict:
    images = frames(video, every)
    if len(images) < 2:
        return {"still": False, "shift": None, "scale": None, "reason": "too few frames"}
    clahe = cv2.createCLAHE(clipLimit=3.0, tileGridSize=(8, 8))
    orb = cv2.ORB_create(nfeatures=3000)
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    base = clahe.apply(images[0])
    kp0, des0 = orb.detectAndCompute(base, None)
    h, w = base.shape[:2]
    worst_shift = 0.0
    worst_scale = 0.0
    for image in images[1:]:
        kp, des = orb.detectAndCompute(clahe.apply(image), None)
        if des0 is None or des is None:
            return {"still": False, "shift": None, "scale": None, "reason": "no features"}
        matches = matcher.match(des0, des)
        if len(matches) < MIN_INLIERS:
            return {"still": False, "shift": None, "scale": None, "reason": "scene changed"}
        src = np.float32([kp0[m.queryIdx].pt for m in matches])
        dst = np.float32([kp[m.trainIdx].pt for m in matches])
        affine, inliers = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0)
        if affine is None or int(inliers.sum()) < MIN_INLIERS:
            return {"still": False, "shift": None, "scale": None, "reason": "scene changed"}
        scale = float(np.hypot(affine[0, 0], affine[1, 0]))
        center = np.array([w / 2, h / 2])
        moved = affine[:, :2] @ center + affine[:, 2] - center
        worst_shift = max(worst_shift, float(np.hypot(*moved)) / w)
        worst_scale = max(worst_scale, abs(scale - 1))
    still = worst_shift <= MAX_SHIFT and worst_scale <= MAX_SCALE
    return {"still": still, "shift": round(worst_shift, 4), "scale": round(worst_scale, 4), "reason": "" if still else "camera moves"}


if __name__ == "__main__":
    for arg in sys.argv[1:]:
        print(arg, camera_motion(Path(arg)))
