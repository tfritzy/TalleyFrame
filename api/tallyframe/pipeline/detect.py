from dataclasses import dataclass
from pathlib import Path

import numpy as np

from ..config import get_settings
from ..models import JobSettings, catalog
from ..pricing import is_broad_narrowed

STANDARD_IMGSZ = 960
TILE_SIZE = 640
TILE_OVERLAP = 0.25
HIGH_FULL_IMGSZ = 1280
CONF = 0.2
IOU = 0.5


@dataclass
class Dets:
    xyxy: np.ndarray
    conf: np.ndarray
    cls: np.ndarray

    @staticmethod
    def empty() -> "Dets":
        return Dets(np.zeros((0, 4), np.float32), np.zeros((0,), np.float32), np.zeros((0,), np.float32))

    @property
    def xywh(self) -> np.ndarray:
        x1, y1, x2, y2 = self.xyxy[:, 0], self.xyxy[:, 1], self.xyxy[:, 2], self.xyxy[:, 3]
        return np.stack([(x1 + x2) / 2, (y1 + y2) / 2, x2 - x1, y2 - y1], axis=1)

    def __len__(self) -> int:
        return int(self.conf.shape[0])

    def __getitem__(self, index: np.ndarray) -> "Dets":
        return Dets(self.xyxy[index], self.conf[index], self.cls[index])


def tiles_for(width: int, height: int, size: int = TILE_SIZE, overlap: float = TILE_OVERLAP) -> list[tuple[int, int, int, int]]:
    if width <= size and height <= size:
        return [(0, 0, width, height)]
    step = max(1, int(size * (1 - overlap)))

    def starts(total: int) -> list[int]:
        if total <= size:
            return [0]
        values = list(range(0, total - size, step))
        values.append(total - size)
        return sorted(set(values))

    return [(x, y, min(x + size, width), min(y + size, height)) for y in starts(height) for x in starts(width)]


def merge_detections(dets: Dets, iou: float = IOU, containment: float = 0.85) -> Dets:
    if len(dets) == 0:
        return dets
    import torch
    from torchvision.ops import batched_nms

    keep = batched_nms(
        torch.from_numpy(dets.xyxy.astype(np.float32)),
        torch.from_numpy(dets.conf.astype(np.float32)),
        torch.from_numpy(dets.cls.astype(np.int64)),
        iou,
    ).numpy()
    kept = dets[np.sort(keep)]
    order = np.argsort(-kept.conf)
    boxes = kept.xyxy[order]
    classes = kept.cls[order]
    areas = (boxes[:, 2] - boxes[:, 0]) * (boxes[:, 3] - boxes[:, 1])
    drop = np.zeros(len(order), dtype=bool)
    for i in range(len(order)):
        if drop[i]:
            continue
        for j in range(len(order)):
            if i == j or drop[j] or classes[i] != classes[j] or areas[j] >= areas[i]:
                continue
            ix1 = max(boxes[i, 0], boxes[j, 0])
            iy1 = max(boxes[i, 1], boxes[j, 1])
            ix2 = min(boxes[i, 2], boxes[j, 2])
            iy2 = min(boxes[i, 3], boxes[j, 3])
            inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
            if areas[j] > 0 and inter / areas[j] >= containment:
                drop[j] = True
    return kept[np.sort(order[~drop])]


def _weights_path(name: str) -> str:
    folder = Path(get_settings().weights_dir)
    candidate = folder / name
    return str(candidate) if candidate.exists() else name


class Detector:
    def __init__(self, settings: JobSettings) -> None:
        from ultralytics import YOLO, YOLOE

        cfg = get_settings()
        self.settings = settings
        self.device = cfg.device or None
        self.class_filter: list[int] | None = None
        if settings.model == "everyday":
            self.model = YOLO(_weights_path(cfg.weights_everyday))
            self.labels = list(catalog("everyday"))
            if settings.classes:
                self.class_filter = [self.labels.index(c) for c in settings.classes]
        elif settings.model == "broad" and not is_broad_narrowed(settings):
            self.model = YOLOE(_weights_path(cfg.weights_broad))
            self.labels = list(catalog("broad"))
            if settings.classes:
                self.class_filter = [self.labels.index(c) for c in settings.classes]
        else:
            names = list(settings.classes) if settings.model == "broad" else list(settings.prompts)
            model = YOLOE(_weights_path(cfg.weights_open))
            model.set_classes(names)
            self.model = model
            self.labels = names

    def _predict(self, images: list[np.ndarray], imgsz: int) -> list[Dets]:
        results = self.model.predict(
            images,
            imgsz=imgsz,
            conf=CONF,
            iou=IOU,
            classes=self.class_filter,
            device=self.device,
            verbose=False,
            retina_masks=False,
        )
        out: list[Dets] = []
        for result in results:
            boxes = result.boxes
            if boxes is None or len(boxes) == 0:
                out.append(Dets.empty())
                continue
            out.append(
                Dets(
                    boxes.xyxy.cpu().numpy().astype(np.float32),
                    boxes.conf.cpu().numpy().astype(np.float32),
                    boxes.cls.cpu().numpy().astype(np.float32),
                )
            )
        return out

    def detect(self, frames: list[np.ndarray]) -> list[Dets]:
        if self.settings.detail == "standard":
            return self._predict(frames, STANDARD_IMGSZ)
        return [self._detect_tiled(frame) for frame in frames]

    def _detect_tiled(self, frame: np.ndarray) -> Dets:
        height, width = frame.shape[:2]
        regions = tiles_for(width, height)
        crops = [frame[y1:y2, x1:x2] for (x1, y1, x2, y2) in regions]
        parts: list[Dets] = []
        for start in range(0, len(crops), 8):
            batch = crops[start : start + 8]
            for (x1, y1, _, _), dets in zip(regions[start : start + 8], self._predict(batch, TILE_SIZE)):
                if len(dets):
                    shifted = dets.xyxy.copy()
                    shifted[:, [0, 2]] += x1
                    shifted[:, [1, 3]] += y1
                    parts.append(Dets(shifted, dets.conf, dets.cls))
        parts.extend(d for d in self._predict([frame], HIGH_FULL_IMGSZ) if len(d))
        if not parts:
            return Dets.empty()
        combined = Dets(
            np.concatenate([p.xyxy for p in parts]),
            np.concatenate([p.conf for p in parts]),
            np.concatenate([p.cls for p in parts]),
        )
        return merge_detections(combined)
