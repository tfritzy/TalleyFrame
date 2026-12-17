from __future__ import annotations

import json
import random
import sys
from pathlib import Path

import numpy as np

MEVA_CREDIT = "MEVA dataset, Kitware and IARPA (mevadata.org)"

TRAIN_CAMS = ["G299", "G300", "G301", "G326", "G328", "G329", "G330", "G331", "G336", "G339", "G340", "G341", "G419", "G420", "G423", "G505", "G506", "G508", "G509"]
TEST_CAMS = ["G421", "G424", "G436"]
TEST_UAV_DATE = "2018-03-13"
OAM_TRAIN = {
    "69210ec4ea6ea70d0301df89/0/69210ec4ea6ea70d0301df8a.tif": ("Sienna Point, Bend, OR", 40),
    "69b6b81ed23b32c8c4cb7023/0/69b6b81ed23b32c8c4cb7024.tif": ("Athletes in Action Campus", 30),
    "69b6b820d23b32c8c4cb7036/0/69b6b820d23b32c8c4cb7037.tif": ("South Monroe Street", 30),
    "6a8750b7510aa7ee517f3ab8/0/6a8750b7510aa7ee517f3ab9.tif": ("Northglenn Strip Mall", 12),
    "6aea86f4b382180109597089/1/6aea86f4b38218010959708c.tif": ("Brgy. Mapulang Lupa, Valenzuela", 25),
    "6aeae13cb3821801095a85b0/0/6aeae13cb3821801095a85b1.tif": ("Texas_Sorie_Town", 35),
    "6a875323510aa7ee517f4081/0/6a875323510aa7ee517f4082.tif": ("Talon Ridge Middle School", 10),
    "6a6d2904fb2f86a653053631/0/6a6d2904fb2f86a653053632.tif": ("Park - Sheridan & 169", 8),
    "6a875a11510aa7ee517f4983/0/6a875a11510aa7ee517f4984.tif": ("Thornton Fire 78", 6),
    "6aa77ed80cae3ffd4298ec89/0/6aa77ed80cae3ffd4298ec8a.tif": ("County Rd 11", 8),
    "6adc21fda1014d3152a8fe4d/0/6adc21fda1014d3152a8fe4e.tif": ("Millhousen North", 6),
}
OAM_TEST = {
    "6a628abdabdbf06dbdf04a8a/0/6a628abdabdbf06dbdf04a8b.tif": ("Restaurant Depot Broomfield", 14),
    "6aea86f4b382180109597089/0/6aea86f4b38218010959708a.tif": ("Bagong Nayon, Bagbaguin, Valenzuela", 10),
}
OUT_W, OUT_H = 1920, 1080


def oam_windows(path: Path, count: int, rng: random.Random) -> list[dict]:
    import rasterio
    from rasterio.enums import Resampling

    with rasterio.open(path) as r:
        res = abs(r.res[0])
        s = 1 / 16
        small = r.read([1, 2, 3], out_shape=(3, max(1, int(r.height * s)), max(1, int(r.width * s))), resampling=Resampling.nearest)
        W, H = r.width, r.height
    empty = (small.max(axis=0) == 0) | (small.min(axis=0) >= 250)
    out = []
    tries = 0
    while len(out) < count and tries < count * 200:
        tries += 1
        gsd = rng.choice([0.06, 0.08, 0.10, 0.12])
        ww = int(OUT_W * gsd / res)
        wh = int(OUT_H * gsd / res)
        if ww >= W or wh >= H:
            continue
        x = rng.randrange(0, W - ww)
        y = rng.randrange(0, H - wh)
        sub = empty[int(y * s) : int((y + wh) * s), int(x * s) : int((x + ww) * s)]
        if sub.size == 0 or sub.mean() > 0.02:
            continue
        if any(abs(o["window"][0] - x) < ww * 0.6 and abs(o["window"][1] - y) < wh * 0.6 for o in out):
            continue
        tgsd = max(res, gsd / 2, 0.03)
        tw = min(int(OUT_W * gsd / tgsd), 3840)
        out.append({"window": [x, y, ww, wh], "gsd": gsd, "teacher_size": [tw, round(tw * OUT_H / OUT_W)]})
    return out


def main(meva: Path, oam: Path, out: Path) -> None:
    rng = random.Random(17)
    sources: dict = {}
    items: list[dict] = []
    for line in (meva / "uav-tar.txt").read_text().splitlines():
        off, size, _, name = line.split()
        name = name.split("/")[-1]
        sources[f"uav:{name}"] = {"kind": "uav", "name": name, "offset": int(off), "size": int(size), "license": "CC BY 4.0", "credit": MEVA_CREDIT}
    durations = dict(l.split() for l in (meva / "durations.txt").read_text().splitlines())
    for name, dur in sorted(durations.items()):
        dur = float(dur)
        test = name.startswith(TEST_UAV_DATE)
        step = 40 if test else 30
        t = 6.0
        while t < dur - 2:
            iid = f"uav-{name[:-9]}-{int(t):04d}"
            views = [{"id": "full", "crop": [0, 0, 1, 1], "size": [OUT_W, OUT_H]}]
            if not test:
                x, y = rng.uniform(0, 0.5), rng.uniform(0, 0.5)
                views.append({"id": "zoom", "crop": [round(x, 4), round(y, 4), 0.5, 0.5], "size": [OUT_W, OUT_H]})
            items.append({"id": iid, "source": f"uav:{name}", "t": t, "kind": "aerial", "split": "test" if test else "train", "views": views})
            t += step
    keys = json.loads((meva / "cam-keys.json").read_text())
    by_cam: dict[str, list[tuple[str, int]]] = {}
    for k, s in keys:
        if k.endswith(".avi") and s > 20_000_000:
            by_cam.setdefault(k.split(".")[-3], []).append((k, s))
    for cam in TRAIN_CAMS + TEST_CAMS:
        test = cam in TEST_CAMS
        files = sorted(by_cam[cam])
        picks = rng.sample(files, 2 if test else 4)
        for k, _ in picks:
            sid = f"cam:{Path(k).name}"
            sources[sid] = {"kind": "cam", "key": k, "license": "CC BY 4.0", "credit": MEVA_CREDIT}
            for t in ([40.0, 160.0, 280.0] if test else [20.0, 80.0, 140.0, 200.0, 260.0]):
                stem = Path(k).name.replace(".r13.avi", "")
                items.append({"id": f"cam-{stem}-{int(t):03d}", "source": sid, "t": t, "kind": "ground", "split": "test" if test else "train", "views": [{"id": "full", "crop": [0, 0, 1, 1], "size": [OUT_W, OUT_H]}]})
    credits = {}
    for table, split in ((OAM_TRAIN, "train"), (OAM_TEST, "test")):
        for key, (title, count) in table.items():
            sid = f"oam:{Path(key).name}"
            sources[sid] = {"kind": "oam", "key": key, "title": title, "license": "CC BY 4.0", "credit": f"{title}, via OpenAerialMap"}
            credits[title] = key
            for i, w in enumerate(oam_windows(oam / Path(key).name, count, rng)):
                views = [{"id": "full", "crop": [0, 0, 1, 1], "size": [OUT_W, OUT_H]}]
                if split == "train":
                    views.append({"id": "rot", "crop": [0, 0, 1, 1], "size": [OUT_W, OUT_H], "rotate": rng.choice([90, 180, 270])})
                items.append({"id": f"oam-{Path(key).stem[:10]}-{i:02d}", "source": sid, "kind": "nadir", "split": split, "views": views, **w})
    manifest = {"sources": sources, "items": items}
    out.write_text(json.dumps(manifest, indent=1))
    from collections import Counter

    print(Counter((i["kind"], i["split"]) for i in items))
    print(sum(len(i["views"]) for i in items if i["split"] == "train"), "train images")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
